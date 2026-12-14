import { NotificationService } from '../push/notification.service.js';
import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';
import { PlaceService } from '../place/place.service.js';
import { isPgError, PG_UNIQUE_VIOLATION, withTx, type Db } from '../db/tx.js';
import { BoxConfigService } from '../box/box-config.service.js';
import { exceedsPatrolLimit, windowMinutes, type BoxStatus } from '../box/box-config.js';
import { likeContains } from '../common/like.js';
import { AgencyService, type MemberDto } from './agency.service.js';

/** api.md §8.3 `Zone` */
/** จังหวัด + เขต/อำเภอ (+ แขวง/ตำบล) ที่โซนดูแล */
export interface ZoneArea {
  province: string;
  district: string;
  subdistrict: string | null;
}

export interface ZoneDto {
  id: string;
  name: string;
  windows: [string, string][];
  tz: string;
  houses_count: number;
  /** คำขอเพิ่มบ้านที่รอเจ้าของยืนยัน (ยังไม่นับใน houses_count) */
  pending_count: number;
  officers_count: number;
  /** พื้นที่ครอบคลุม (null = ยังไม่ตั้ง → เพิ่มบ้านไม่ได้) · ✅ 2026-11-06 */
  area: ZoneArea | null;
  /** เพดานเวลาตรวจรวมต่อวันต่อตู้ (ชม.) — บันทึกเวลาตรวจ/เพิ่มบ้านที่ทำให้ตู้เกินเพดาน = 400 PATROL_HOURS_LIMIT */
  patrol_limit_hours: number;
  /** หัวหน้าคนที่เรียกอยู่ในโซนนี้ (ป้าย "โซนที่ฉันอยู่" — ตรวจตู้ได้เฉพาะโซนนี้) */
  is_mine: boolean;
  updated_at: string;
}

/** api.md §8.3 `ZoneHouse` — หัวหน้าเห็นแค่บ้านเลขที่ + ชื่อตู้ (ไม่เห็นชื่อ/เบอร์เจ้าของบ้าน) */
export interface ZoneHouseDto {
  box_id: string;
  house_no: string | null;
  box_name: string | null;
  /** ย่าน/หมู่บ้านที่เจ้าของระบุ (ไม่ระบุ = null) */
  area: string | null;
  box_status: BoxStatus;
  /** ✅ 2026-11-04 true = รอเจ้าของบ้านกดยอมรับ (ยังไม่อยู่ในโซน ยังตรวจไม่ได้) */
  pending: boolean;
  /** พิกัดบ้าน (null = เจ้าของยังไม่ปักหมุด) */
  lat: number | null;
  lng: number | null;
}

/** api.md §8.3 ผลค้นบ้าน — ใช้ตอนเพิ่มบ้านเข้าโซน · zones = โซนที่บ้านนี้อยู่แล้ว (ทุกหน่วยงาน) */
export interface HouseSearchDto {
  box_id: string;
  house_no: string | null;
  box_name: string | null;
  area: string | null;
  /** แขวง/ตำบล + เขต/อำเภอ (✅ 2026-11-04 ไม่มีบ้านเลขที่/ซอย) — ให้หัวหน้าแยกบ้านได้ */
  locality: string;
  /** มีคำขอเข้าโซนของหน่วยงานเรารออยู่ */
  pending_mine: boolean;
  /** ตู้ออนไลน์ไหม / ปิดบริการไหม — ให้หัวหน้าเห็นว่าเพิ่มบ้านที่ตรวจได้จริงหรือเปล่า */
  box_status: BoxStatus;
  /** โซนที่บ้านนี้อยู่แล้ว (ทุกหน่วยงาน) · mine = ของหน่วยงานเรา */
  zones: { agency_name: string; zone_name: string; mine: boolean }[];
  /** พิกัดบ้าน (null = เจ้าของยังไม่ปักหมุด) — ใช้แสดงบนแผนที่ตอนเพิ่มบ้าน */
  lat: number | null;
  lng: number | null;
  /** ✅ 2026-11-16 ข้อมูลครบ (ที่อยู่ + จังหวัด/เขต/แขวงตรงตารางกลาง + หมุด) = เพิ่มเข้าโซนได้ · ไม่ครบเพิ่มไม่ได้ (400 HOUSE_INCOMPLETE) */
  complete: boolean;
  /** ข้อมูลที่ยังขาด: address = ที่อยู่ซอย/ถนน · place = จังหวัด/เขต/แขวงไม่ตรงรายชื่อมาตรฐาน · pin = ยังไม่ปักหมุด */
  missing: ('address' | 'place' | 'pin')[];
}

/** ผลค้นบ้านสูงสุดต่อครั้ง */
export const HOUSE_SEARCH_LIMIT = 20;
/** รายการ "บ้านที่แนะนำ" ต่อครั้ง */
export const HOUSE_SUGGEST_LIMIT = 50;

export { likeContains };

export type ZoneFilter = 'mine' | 'all';

/** เวลาตรวจสูงสุดต่อโซน (✅ เลือก 2026-10-27) */
export const MAX_WINDOWS = 4;

/** ความยาวสูงสุดของแต่ละช่วงเวลาตรวจ (นาที) — ✅ ผู้ใช้สั่ง 2026-11-20 */
export const MAX_WINDOW_MINUTES = 30;

/** "HH:mm" → นาทีนับจากเที่ยงคืน */
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * ตรวจช่วงเวลาตรวจ: "HH:mm" · start < end (ไม่ข้ามเที่ยงคืน — ตรวจข้ามคืนให้แยก 2 ช่วง) · ช่วงละไม่เกิน 30 นาที · ไม่ทับกัน · ไม่เกิน 4 ช่วง
 * คืนช่วงที่เรียงตามเวลาเริ่มแล้ว · ผิด → 400 WINDOWS_INVALID
 */
export function normalizeWindows(input: unknown): [string, string][] {
  const bad = (why: string) => new AppError(HttpStatus.BAD_REQUEST, 'WINDOWS_INVALID', why);
  if (!Array.isArray(input)) throw bad('windows must be an array of ["HH:mm","HH:mm"]');
  if (input.length > MAX_WINDOWS) throw bad(`at most ${MAX_WINDOWS} windows`);
  const list = input.map((w) => {
    if (!Array.isArray(w) || w.length !== 2 || !HHMM.test(String(w[0])) || !HHMM.test(String(w[1])))
      throw bad('each window must be ["HH:mm","HH:mm"]');
    const [s, e] = [String(w[0]), String(w[1])];
    if (s >= e) throw bad('start must be before end (split overnight windows in two)');
    // แต่ละช่วงยาวได้ไม่เกิน 30 นาที
    if (minutesOf(e) - minutesOf(s) > MAX_WINDOW_MINUTES) throw bad(`each window must be at most ${MAX_WINDOW_MINUTES} minutes`);
    return [s, e] as [string, string];
  });
  list.sort((a, b) => a[0].localeCompare(b[0]));
  for (let i = 1; i < list.length; i++) if (list[i][0] < list[i - 1][1]) throw bad('windows must not overlap');
  return list;
}

export interface ZoneAreaInput {
  province?: string | null;
  district?: string | null;
  subdistrict?: string | null;
}

/** ว่างทั้งหมด = ไม่ตั้ง (null) · ต้องมีจังหวัด + เขต/อำเภอคู่กัน ไม่งั้น 400 ZONE_AREA_INVALID */
export function normalizeArea(input?: ZoneAreaInput | null): ZoneArea | null {
  const t = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 100) : null);
  const province = t(input?.province);
  const district = t(input?.district);
  const subdistrict = t(input?.subdistrict);
  if (!province && !district && !subdistrict) return null;
  if (!province || !district) throw new AppError(HttpStatus.BAD_REQUEST, 'ZONE_AREA_INVALID', 'province and district are required together');
  return { province, district, subdistrict };
}

const toTime = (hhmm: string) => `${hhmm}:00`;
const fromTime = (t: string) => t.slice(0, 5);

/**
 * โซนของหน่วยงาน (api.md §8.3) — หัวหน้าทำได้ทุกโซนของหน่วยงานตัวเอง
 * โซนของหน่วยงานอื่น / ที่ลบแล้ว → 404 · กรองหน่วยงานใน SQL ทุกคำสั่ง (CLAUDE.md กฎข้อ 9)
 * บ้านหลังเดียวอยู่ในโซนของหลายหน่วยงานได้ (✅ ผู้ใช้ตอบ 2026-10-28 เช่น ตำรวจ + รปภ.หมู่บ้าน)
 */
@Injectable()
export class ZoneService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly agency: AgencyService,
    private readonly boxConfigs: BoxConfigService,
    private readonly notifications: NotificationService,
    private readonly place: PlaceService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get patrolLimitDefault(): number {
    return this.config.get('PATROL_HOURS_LIMIT', { infer: true });
  }

  /**
   * ✅ 2026-11-16 เพดานเวลาตรวจรวมต่อวันต่อตู้ (ตู้ตื่นเฉพาะช่วงตรวจ — กินไฟ ~0.3 A) · คิดรวมทุกโซน/หน่วยงานที่ตู้อยู่ (ช่วงทับกันนับครั้งเดียว)
   * ปฏิเสธเฉพาะตู้ที่ "เกินเพดานและมากกว่าเดิม" · แอดมินทับเพดานต่อตู้ได้ (config_override.patrol_hours_limit)
   * zoneId = โซนที่กำลังแก้ (ไม่นับเวลาเดิมของโซนนี้ แล้วใส่ before/after แทน)
   */
  private async assertPatrolLimit(db: Db, boxIds: string[], zoneId: string, before: [string, string][], after: [string, string][]): Promise<void> {
    if (!boxIds.length) return;
    const { rows } = await db.query<{ box_id: string; s: string; e: string }>(
      `SELECT zb.box_id, to_char(w.start_time, 'HH24:MI') AS s, to_char(w.end_time, 'HH24:MI') AS e
       FROM app.zone_box_tb zb
       JOIN app.zone_tb z ON z.zone_id = zb.zone_id AND z.deleted_date IS NULL
       JOIN app.zone_window_tb w ON w.zone_id = z.zone_id
       WHERE zb.box_id = ANY($1::text[]) AND z.zone_id <> $2::uuid`,
      [boxIds, zoneId],
    );
    const others = new Map<string, [string, string][]>();
    for (const r of rows) others.set(r.box_id, [...(others.get(r.box_id) ?? []), [r.s, r.e]]);
    const { rows: limits } = await db.query<{ box_id: string; lim: number | null }>(
      `SELECT box_id, (config_override->>'patrol_hours_limit')::int AS lim FROM app.box_tb WHERE box_id = ANY($1::text[])`,
      [boxIds],
    );
    const limitOf = new Map(limits.map((l) => [l.box_id, l.lim ?? this.patrolLimitDefault]));
    const over: { id: string; limit: number }[] = [];
    for (const id of boxIds) {
      const o = others.get(id) ?? [];
      const limit = limitOf.get(id) ?? this.patrolLimitDefault;
      if (exceedsPatrolLimit(windowMinutes([...o, ...before]), windowMinutes([...o, ...after]), limit)) over.push({ id, limit });
    }
    if (over.length) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'PATROL_HOURS_LIMIT', `patrol hours per box are limited to ${over[0].limit} h/day (over: ${over.map((o) => o.id).join(', ')})`);
    }
  }

  private async windowsOf(db: Db, zoneId: string): Promise<[string, string][]> {
    const { rows } = await db.query<{ s: string; e: string }>(
      `SELECT to_char(start_time, 'HH24:MI') AS s, to_char(end_time, 'HH24:MI') AS e FROM app.zone_window_tb WHERE zone_id = $1::uuid`,
      [zoneId],
    );
    return rows.map((r) => [r.s, r.e] as [string, string]);
  }

  /** ตรวจพื้นที่โซนกับตารางพื้นที่กลาง → ชื่อมาตรฐาน (ไม่ตรง → 400 PLACE_INVALID) · ต้องเรียกก่อนเปิด transaction */
  private async canonArea(a: ZoneArea | null): Promise<ZoneArea | null> {
    if (!a) return null;
    const r = await this.place.resolve(a);
    return { province: r.province!, district: r.district!, subdistrict: r.subdistrict };
  }

  async list(agencyId: string, userId: string, filter: ZoneFilter = 'all'): Promise<ZoneDto[]> {
    return this.query(this.pool, agencyId, userId, { mine: filter === 'mine' });
  }

  async get(agencyId: string, userId: string, zoneId: string): Promise<ZoneDto & { houses: ZoneHouseDto[]; officers: MemberDto[] }> {
    const [zone] = await this.query(this.pool, agencyId, userId, { zoneId });
    if (!zone) throw new NotFoundException();
    const [houses, officers] = await Promise.all([this.housesOf(zoneId), this.officersOf(agencyId, zoneId)]);
    return { ...zone, houses, officers };
  }

  /**
   * แทนที่บ้านในโซนทั้งชุด (`L07-b`) — ต้องเป็นตู้ที่มีเจ้าของผูกแล้ว ไม่งั้น 400 HOUSE_NOT_FOUND
   * บ้านที่อยู่ในโซนของหน่วยงานอื่นอยู่แล้วใส่ได้ (✅ 2026-10-28) · เวลาตรวจของตู้ = รวมทุกโซน → ตู้รับค่าใหม่ตอนรายงานรายวัน
   * ✅ 2026-11-04 บ้านใหม่ = ส่งคำขอให้เจ้าของบ้านกดยอมรับก่อน (zone_box_request_tb) · เอาออก = ออกทันที + ยกเลิกคำขอที่ค้าง
   */
  async setHouses(agencyId: string, zoneId: string, boxIds: string[], requestedBy: string): Promise<ZoneHouseDto[]> {
    const ids = [...new Set(boxIds)];
    const before = await this.pool.query<{ box_id: string }>(`SELECT box_id FROM app.zone_box_tb WHERE zone_id = $1`, [zoneId]);
    const asked = await withTx(this.pool, async (db) => {
      await this.lock(db, agencyId, zoneId);
      if (ids.length) {
        const { rows } = await db.query<{ box_id: string }>(
          `SELECT box_id FROM app.box_tb WHERE box_id = ANY($1::text[]) AND owner_user_id IS NOT NULL`,
          [ids],
        );
        if (rows.length !== ids.length) {
          throw new AppError(HttpStatus.BAD_REQUEST, 'HOUSE_NOT_FOUND', 'every box must exist and be bound to an owner');
        }
        // ✅ 2026-11-16 ตู้ที่เพิ่มเข้าโซนนี้ใหม่ต้องไม่ทำให้เวลาตรวจรวมต่อวันเกินเพดาน (ตู้ที่อยู่ในโซนแล้วไม่ถูกเช็ก)
        const { rows: fresh } = await db.query<{ box_id: string }>(
          `SELECT x AS box_id FROM unnest($1::text[]) AS x WHERE NOT EXISTS (SELECT 1 FROM app.zone_box_tb zb WHERE zb.zone_id = $2 AND zb.box_id = x)`,
          [ids, zoneId],
        );
        await this.assertPatrolLimit(db, fresh.map((f) => f.box_id), zoneId, [], await this.windowsOf(db, zoneId));
        // ✅ 2026-11-16 บ้านที่จะเพิ่มใหม่ต้องข้อมูลครบ (บ้านที่อยู่ในโซนอยู่แล้วไม่ถูกเช็ก — เอาออกได้เสมอ)
        const { rows: incomplete } = await db.query<{ box_id: string }>(
          `SELECT b.box_id FROM app.box_tb b
           WHERE b.box_id = ANY($1::text[])
             AND NOT EXISTS (SELECT 1 FROM app.zone_box_tb zb WHERE zb.zone_id = $2 AND zb.box_id = b.box_id)
             AND NOT (coalesce(b.address_line, '') <> '' AND b.lat IS NOT NULL AND app.place_standard(b.province, b.district, b.subdistrict))`,
          [ids, zoneId],
        );
        if (incomplete.length) {
          throw new AppError(HttpStatus.BAD_REQUEST, 'HOUSE_INCOMPLETE', `house data is incomplete: ${incomplete.map((r) => r.box_id).join(', ')}`);
        }
      }
      await db.query(`DELETE FROM app.zone_box_tb WHERE zone_id = $1 AND NOT (box_id = ANY($2::text[]))`, [zoneId, ids]);
      await db.query(
        `UPDATE app.zone_box_request_tb SET status = 'cancelled', decided_by = $3, decided_date = now()
         WHERE zone_id = $1 AND status = 'pending' AND NOT (box_id = ANY($2::text[]))`,
        [zoneId, ids, requestedBy],
      );
      const { rows: created } = await db.query<{ zone_box_request_id: string; box_id: string; owner_user_id: string }>(
        `INSERT INTO app.zone_box_request_tb (zone_id, box_id, agency_id, requested_by)
         SELECT $1, x, (SELECT agency_id FROM app.zone_tb WHERE zone_id = $1), $3 FROM unnest($2::text[]) AS x
         WHERE NOT EXISTS (SELECT 1 FROM app.zone_box_tb zb WHERE zb.zone_id = $1 AND zb.box_id = x)
         ON CONFLICT DO NOTHING
         RETURNING zone_box_request_id, box_id, (SELECT owner_user_id FROM app.box_tb b WHERE b.box_id = zone_box_request_tb.box_id)`,
        [zoneId, ids, requestedBy],
      );
      await db.query(`UPDATE app.zone_tb SET updated_date = now() WHERE zone_id = $1`, [zoneId]);
      return created;
    });
    this.boxConfigs.wakeBoxes(before.rows.map((r) => r.box_id)); // ตู้ในโซน (รวมที่ถูกเอาออก) รับค่าใหม่ทันที
    if (asked.length) {
      const { rows } = await this.pool.query<{ agency_name: string; zone_name: string }>(
        `SELECT a.name AS agency_name, z.name AS zone_name FROM app.zone_tb z JOIN app.agency_tb a ON a.agency_id = z.agency_id WHERE z.zone_id = $1`,
        [zoneId],
      );
      for (const r of asked) {
        await this.notifications
          .notify([r.owner_user_id], {
            type: 'zone_join_request',
            data: { request_id: r.zone_box_request_id, box_id: r.box_id, agency_name: rows[0]?.agency_name ?? '', zone_name: rows[0]?.zone_name ?? '' },
            link: '/home/settings',
          })
          .catch(() => undefined);
      }
    }
    return this.housesOf(zoneId);
  }

  /**
   * ค้นบ้านจากบ้านเลขที่ (หรือรหัสตู้) เพื่อเพิ่มเข้าโซน — เฉพาะตู้ที่มีเจ้าของแล้ว · ไม่เห็นชื่อ/เบอร์เจ้าของบ้าน
   * บอกว่าบ้านนี้อยู่โซนไหนแล้วบ้าง (รวมหน่วยงานอื่น) ให้หัวหน้าเห็นว่ามีใครดูแลอยู่
   * ไม่ใส่คำค้น = บ้านที่ยังไม่มีหน่วยงานไหนดูแล (ไล่ดูแล้วเพิ่มได้เลย โดยไม่ต้องรู้บ้านเลขที่) · ตรงต้นคำขึ้นก่อน
   */
  async searchHouses(agencyId: string, q?: string, opt: { unzoned?: boolean; online?: boolean; zoneId?: string; suggest?: boolean } = {}): Promise<{ data: HouseSearchDto[]; total: number }> {
    const term = q?.trim() ?? '';
    // ระบุโซน = เห็นเฉพาะบ้านที่อยู่ในพื้นที่ของโซนนั้น (โซนของหน่วยงานอื่น/ไม่มี → 404 · ยังไม่ตั้งพื้นที่ → ไม่มีผล)
    let area: ZoneArea | null = null;
    if (opt.zoneId) {
      const z = await this.pool.query<{ province: string | null; district: string | null; subdistrict: string | null }>(
        `SELECT province, district, subdistrict FROM app.zone_tb WHERE zone_id = $1::uuid AND agency_id = $2 AND deleted_date IS NULL`,
        [opt.zoneId, agencyId],
      );
      if (!z.rows[0]) throw new NotFoundException();
      if (!z.rows[0].province || !z.rows[0].district) return { data: [], total: 0 };
      area = { province: z.rows[0].province, district: z.rows[0].district, subdistrict: z.rows[0].subdistrict };
    }
    // Suggest (✅ 2026-11-16) = ต้องระบุโซน · บ้านในพื้นที่โซนที่ข้อมูลครบ ยังไม่อยู่/ไม่รอยืนยันในโซนนี้ · บ้านที่ยังไม่มีใครดูแลขึ้นก่อน
    const suggest = opt.suggest === true && !!opt.zoneId && !!area;
    if (opt.suggest && !suggest) return { data: [], total: 0 };
    // ไม่ใส่คำค้นและไม่ระบุตัวกรอง = บ้านที่ยังไม่มีใครดูแล (พฤติกรรมเดิม)
    const unzoned = suggest ? false : (opt.unzoned ?? term === '');
    const { rows } = await this.pool.query<{
      box_id: string;
      house_no: string | null;
      name: string | null;
      area: string | null;
      owner_user_id: string | null;
      service_active: boolean;
      last_poll_date: Date | null;
      last_seen_date: Date | null;
      config_override: Record<string, unknown>;
      zones: HouseSearchDto['zones'];
      locality: string;
      pending_mine: boolean;
      lat: string | null;
      lng: string | null;
      has_line: boolean;
      place_ok: boolean;
      total: number;
    }>(
      `SELECT b.box_id, b.house_no, b.name, b.area, b.owner_user_id, b.service_active, b.last_poll_date, b.last_seen_date, b.config_override, b.lat, b.lng,
              coalesce(b.address_line, '') <> '' AS has_line, app.place_standard(b.province, b.district, b.subdistrict) AS place_ok,
              count(*) OVER() AS total,
              coalesce((SELECT json_agg(json_build_object('agency_name', a.name, 'zone_name', z.name, 'mine', a.agency_id = $3) ORDER BY a.name, z.name)
                FROM app.zone_box_tb zb
                JOIN app.zone_tb z ON z.zone_id = zb.zone_id AND z.deleted_date IS NULL
                JOIN app.agency_tb a ON a.agency_id = z.agency_id AND a.status = 'approved'
                WHERE zb.box_id = b.box_id), '[]') AS zones,
              concat_ws(' ', b.subdistrict, b.district) AS locality,
              EXISTS (SELECT 1 FROM app.zone_box_request_tb r JOIN app.zone_tb z ON z.zone_id = r.zone_id
                      WHERE r.box_id = b.box_id AND r.status = 'pending' AND z.agency_id = $3) AS pending_mine
       FROM app.box_tb b
       WHERE b.owner_user_id IS NOT NULL
         AND (
           $4::boolean
           OR (b.house_no ILIKE $1 OR b.box_id ILIKE $1 OR replace(b.box_id, '-', '') ILIKE $1 OR b.area ILIKE $1
               OR b.subdistrict ILIKE $1 OR b.district ILIKE $1 OR b.province ILIKE $1 OR b.address_line ILIKE $1)
         )
         AND ($7::text IS NULL OR (
           app.norm_place(b.province) = app.norm_place($7) AND app.norm_place(b.district) = app.norm_place($8)
           AND ($9::text IS NULL OR app.norm_place(b.subdistrict) = app.norm_place($9))))
         AND (NOT $10::boolean OR (
           coalesce(b.address_line, '') <> '' AND b.lat IS NOT NULL AND app.place_standard(b.province, b.district, b.subdistrict)
           AND NOT EXISTS (SELECT 1 FROM app.zone_box_tb zb WHERE zb.zone_id = $11::uuid AND zb.box_id = b.box_id)
           AND NOT EXISTS (SELECT 1 FROM app.zone_box_request_tb r WHERE r.zone_id = $11::uuid AND r.box_id = b.box_id AND r.status = 'pending')))
         AND (NOT $6::boolean OR NOT EXISTS (
           SELECT 1 FROM app.zone_box_tb zb
           JOIN app.zone_tb z ON z.zone_id = zb.zone_id AND z.deleted_date IS NULL
           JOIN app.agency_tb a ON a.agency_id = z.agency_id AND a.status = 'approved'
           WHERE zb.box_id = b.box_id))
       ORDER BY
         CASE WHEN $10::boolean AND EXISTS (SELECT 1 FROM app.zone_box_tb zb2 JOIN app.zone_tb z2 ON z2.zone_id = zb2.zone_id AND z2.deleted_date IS NULL WHERE zb2.box_id = b.box_id) THEN 1 ELSE 0 END,
         (b.house_no ILIKE $5 OR b.box_id ILIKE $5) DESC, b.subdistrict NULLS LAST, b.house_no NULLS LAST, b.box_id
       LIMIT $2`,
      [likeContains(term), suggest ? HOUSE_SUGGEST_LIMIT : HOUSE_SEARCH_LIMIT, agencyId, term === '', likeContains(term).slice(1), unzoned, area?.province ?? null, area?.district ?? null, area?.subdistrict ?? null, suggest, suggest ? opt.zoneId : null],
    );
    const status = await this.boxConfigs.statusOf(rows);
    const data = rows
      .map((r) => ({
        box_id: r.box_id,
        house_no: r.house_no,
        box_name: r.name,
        area: r.area,
        locality: r.locality,
        pending_mine: r.pending_mine,
        box_status: status.get(r.box_id)!,
        zones: r.zones,
        lat: r.lat === null ? null : Number(r.lat),
        lng: r.lng === null ? null : Number(r.lng),
        complete: r.has_line && r.place_ok && r.lat !== null,
        missing: [...(r.has_line ? [] : ['address' as const]), ...(r.place_ok ? [] : ['place' as const]), ...(r.lat === null ? ['pin' as const] : [])],
      }))
      .filter((r) => !opt.online || r.box_status === 'online');
    return { data, total: opt.online ? data.length : rows[0]?.total ?? 0 };
  }

  async create(agencyId: string, userId: string, name: string, windows: unknown, area?: ZoneAreaInput): Promise<ZoneDto> {
    const list = normalizeWindows(windows);
    const a = await this.canonArea(normalizeArea(area));
    const zoneId = await withTx(this.pool, async (db) => {
      const { rows } = await this.uniqueName(() =>
        db.query<{ zone_id: string }>(
          `INSERT INTO app.zone_tb (agency_id, name, province, district, subdistrict) VALUES ($1, $2, $3, $4, $5) RETURNING zone_id`,
          [agencyId, name, a?.province ?? null, a?.district ?? null, a?.subdistrict ?? null],
        ),
      );
      await this.writeWindows(db, rows[0].zone_id, list);
      return rows[0].zone_id;
    });
    const [zone] = await this.query(this.pool, agencyId, userId, { zoneId });
    return zone;
  }

  async update(agencyId: string, userId: string, zoneId: string, patch: { name?: string; windows?: unknown; area?: ZoneAreaInput }): Promise<ZoneDto> {
    const list = patch.windows === undefined ? undefined : normalizeWindows(patch.windows);
    const a = patch.area === undefined ? undefined : await this.canonArea(normalizeArea(patch.area));
    let affected: string[] = [];
    await withTx(this.pool, async (db) => {
      await this.lock(db, agencyId, zoneId);
      if (patch.name !== undefined) {
        await this.uniqueName(() => db.query(`UPDATE app.zone_tb SET name = $2 WHERE zone_id = $1`, [zoneId, patch.name]));
      }
      if (a !== undefined) {
        await db.query(`UPDATE app.zone_tb SET province = $2, district = $3, subdistrict = $4 WHERE zone_id = $1`, [zoneId, a?.province ?? null, a?.district ?? null, a?.subdistrict ?? null]);
      }
      if (list) {
        const current = await this.windowsOf(db, zoneId);
        // เวลาตรวจเปลี่ยนจริง → ตู้ในโซนนี้ต้องไม่เกินเพดานเวลาตรวจต่อวัน (ไม่เปลี่ยน/ย่อลง = ผ่านเสมอ)
        const { rows: inZone } = await db.query<{ box_id: string }>(`SELECT box_id FROM app.zone_box_tb WHERE zone_id = $1`, [zoneId]);
        await this.assertPatrolLimit(db, inZone.map((b) => b.box_id), zoneId, current, list);
        affected = inZone.map((b) => b.box_id);
        await db.query(`DELETE FROM app.zone_window_tb WHERE zone_id = $1`, [zoneId]);
        await this.writeWindows(db, zoneId, list);
        // แตะ updated_date ของโซน (ตู้ในโซนรับเวลาตรวจใหม่ตอนรายงานรายวัน — เฟส 2)
        await db.query(`UPDATE app.zone_tb SET updated_date = now() WHERE zone_id = $1`, [zoneId]);
      }
    });
    this.boxConfigs.wakeBoxes(affected); // เวลาตรวจใหม่ถึงตู้ที่ออนไลน์ทันที
    const [zone] = await this.query(this.pool, agencyId, userId, { zoneId });
    return zone;
  }

  /** แทนที่เจ้าหน้าที่ทั้งชุด — ทุกคนต้องเป็นสมาชิก active ของหน่วยงานนี้ (ไม่งั้น 400 OFFICER_NOT_MEMBER) */
  async setOfficers(agencyId: string, zoneId: string, userIds: string[]): Promise<MemberDto[]> {
    const ids = [...new Set(userIds)];
    await withTx(this.pool, async (db) => {
      await this.lock(db, agencyId, zoneId);
      if (ids.length) {
        const { rows } = await db.query<{ user_id: string }>(
          `SELECT m.user_id FROM app.agency_member_tb m
           JOIN app.user_role_tb r ON r.user_id = m.user_id AND r.role = 'officer' AND r.status = 'active'
           WHERE m.agency_id = $1 AND m.status = 'active' AND m.user_id = ANY($2::text[])`,
          [agencyId, ids],
        );
        if (rows.length !== ids.length) {
          throw new AppError(HttpStatus.BAD_REQUEST, 'OFFICER_NOT_MEMBER', 'every officer must be an active member of this agency');
        }
      }
      await db.query(`DELETE FROM app.zone_officer_tb WHERE zone_id = $1 AND NOT (user_id = ANY($2::text[]))`, [zoneId, ids]);
      await db.query(
        `INSERT INTO app.zone_officer_tb (zone_id, user_id) SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [zoneId, ids],
      );
      await db.query(`UPDATE app.zone_tb SET updated_date = now() WHERE zone_id = $1`, [zoneId]);
    });
    return this.officersOf(agencyId, zoneId);
  }

  /** ลบแบบเก็บประวัติ (log การตรวจยังอ้างถึงได้) · บ้านที่ไม่เหลือโซนไหนกลับเป็น "ยังไม่มีเจ้าหน้าที่ดูแล" */
  async remove(agencyId: string, zoneId: string): Promise<void> {
    let affected: string[] = [];
    await withTx(this.pool, async (db) => {
      await this.lock(db, agencyId, zoneId);
      affected = (await db.query<{ box_id: string }>(`SELECT box_id FROM app.zone_box_tb WHERE zone_id = $1`, [zoneId])).rows.map((r) => r.box_id);
      await db.query(`UPDATE app.zone_tb SET deleted_date = now() WHERE zone_id = $1`, [zoneId]);
      await db.query(`DELETE FROM app.zone_officer_tb WHERE zone_id = $1`, [zoneId]);
      await db.query(`DELETE FROM app.zone_box_tb WHERE zone_id = $1`, [zoneId]);
      await db.query(`UPDATE app.zone_box_request_tb SET status = 'cancelled', decided_date = now() WHERE zone_id = $1 AND status = 'pending'`, [zoneId]);
    });
    this.boxConfigs.wakeBoxes(affected);
  }

  // ── ภายใน ─────────────────────────────────────────────────────────────

  /** โซนนี้ต้องเป็นของหน่วยงานนี้และยังไม่ถูกลบ — ไม่ใช่ = 404 · ล็อกแถวกันแก้พร้อมกัน */
  private async lock(db: Db, agencyId: string, zoneId: string): Promise<void> {
    const { rows } = await db.query(
      `SELECT 1 FROM app.zone_tb WHERE zone_id = $1 AND agency_id = $2 AND deleted_date IS NULL FOR UPDATE`,
      [zoneId, agencyId],
    );
    if (!rows[0]) throw new NotFoundException();
  }

  private async uniqueName<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (
        isPgError(err, PG_UNIQUE_VIOLATION, 'zone_name_per_agency') ||
        isPgError(err, PG_UNIQUE_VIOLATION, 'uq_zone_name')
      ) {
        throw new AppError(HttpStatus.CONFLICT, 'ZONE_NAME_TAKEN', 'another zone of this agency already has this name');
      }
      throw err;
    }
  }

  private async writeWindows(db: Db, zoneId: string, list: [string, string][]): Promise<void> {
    for (const [s, e] of list) {
      await db.query(`INSERT INTO app.zone_window_tb (zone_id, start_time, end_time) VALUES ($1, $2, $3)`, [zoneId, toTime(s), toTime(e)]);
    }
  }

  private async housesOf(zoneId: string): Promise<ZoneHouseDto[]> {
    const { rows } = await this.pool.query<{
      box_id: string;
      house_no: string | null;
      name: string | null;
      area: string | null;
      owner_user_id: string | null;
      service_active: boolean;
      last_poll_date: Date | null;
      last_seen_date: Date | null;
      config_override: Record<string, unknown>;
      pending: boolean;
      lat: string | null;
      lng: string | null;
    }>(
      `SELECT b.box_id, b.house_no, b.name, b.area, b.owner_user_id, b.service_active, b.last_poll_date, b.last_seen_date, b.config_override, b.lat, b.lng,
              m.pending
       FROM (SELECT box_id, false AS pending FROM app.zone_box_tb WHERE zone_id = $1
             UNION ALL
             SELECT box_id, true FROM app.zone_box_request_tb WHERE zone_id = $1 AND status = 'pending') m
       JOIN app.box_tb b ON b.box_id = m.box_id
       ORDER BY m.pending, b.house_no NULLS LAST, b.box_id`,
      [zoneId],
    );
    const status = await this.boxConfigs.statusOf(rows);
    return rows.map((r) => ({
      box_id: r.box_id,
      house_no: r.house_no,
      box_name: r.name,
      area: r.area,
      box_status: status.get(r.box_id)!,
      pending: r.pending,
      lat: r.lat === null ? null : Number(r.lat),
      lng: r.lng === null ? null : Number(r.lng),
    }));
  }

  private async officersOf(agencyId: string, zoneId: string): Promise<MemberDto[]> {
    const members = await this.agency.listMembers(agencyId, 'active');
    return members.filter((m) => m.zones.some((z) => z.id === zoneId));
  }

  private async query(db: Db, agencyId: string, userId: string, opt: { zoneId?: string; mine?: boolean }): Promise<ZoneDto[]> {
    const { rows } = await db.query<{
      zone_id: string;
      name: string;
      tz: string;
      updated_date: Date;
      windows: [string, string][] | null;
      houses_count: number;
      pending_count: number;
      officers_count: number;
      is_mine: boolean;
      province: string | null;
      district: string | null;
      subdistrict: string | null;
    }>(
      `SELECT z.zone_id, z.name, z.tz, z.updated_date, z.province, z.district, z.subdistrict,
              (SELECT json_agg(json_build_array(to_char(w.start_time, 'HH24:MI'), to_char(w.end_time, 'HH24:MI')) ORDER BY w.start_time)
                 FROM app.zone_window_tb w WHERE w.zone_id = z.zone_id) AS windows,
              (SELECT count(*)::int FROM app.zone_box_tb zb WHERE zb.zone_id = z.zone_id) AS houses_count,
              (SELECT count(*)::int FROM app.zone_officer_tb zo WHERE zo.zone_id = z.zone_id) AS officers_count,
              (SELECT count(*)::int FROM app.zone_box_request_tb r WHERE r.zone_id = z.zone_id AND r.status = 'pending') AS pending_count,
              EXISTS (SELECT 1 FROM app.zone_officer_tb zo WHERE zo.zone_id = z.zone_id AND zo.user_id = $2) AS is_mine
       FROM app.zone_tb z
       WHERE z.agency_id = $1 AND z.deleted_date IS NULL
         AND ($3::uuid IS NULL OR z.zone_id = $3::uuid)
         AND (NOT $4::boolean OR EXISTS (SELECT 1 FROM app.zone_officer_tb zo WHERE zo.zone_id = z.zone_id AND zo.user_id = $2))
       ORDER BY lower(z.name)`,
      [agencyId, userId, opt.zoneId ?? null, opt.mine ?? false],
    );
    return rows.map((r) => ({
      id: r.zone_id,
      name: r.name,
      windows: (r.windows ?? []).map(([s, e]) => [fromTime(s), fromTime(e)] as [string, string]),
      tz: r.tz,
      houses_count: r.houses_count,
      officers_count: r.officers_count,
      pending_count: r.pending_count,
      area: r.province && r.district ? { province: r.province, district: r.district, subdistrict: r.subdistrict } : null,
      patrol_limit_hours: this.patrolLimitDefault,
      is_mine: r.is_mine,
      updated_at: r.updated_date.toISOString(),
    }));
  }
}

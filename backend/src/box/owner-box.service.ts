import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import type { Env } from '../config/env.js';
import { PG_POOL } from '../db/db.module.js';
import { PlaceService } from '../place/place.service.js';
import { withTx, type Db } from '../db/tx.js';
import { CodeAttempts } from '../rate-limit/code-attempts.js';
import type { BoxStatus } from './box-config.js';
import { BoxConfigService } from './box-config.service.js';
import { BOX_TZ, minutesIntoWindow } from './box-config.js';
import { SosService, type SosStage, type SosStatus } from '../sos/sos.service.js';
import { JobHub } from './job-hub.js';
import { setupApName, WIFI_RESET_TTL_H } from './box-protocol.service.js';

/** แก้ชื่อ / ย่าน / ที่อยู่ / พิกัดบ้าน (ไม่ส่ง = ไม่แตะ · สตริง '' = ล้าง · lat+lng มาเป็นคู่ · clear_location = ล้างหมุด) */
export interface BoxPatch {
  name?: string;
  area?: string;
  address_line?: string;
  subdistrict?: string;
  district?: string;
  province?: string;
  lat?: number;
  lng?: number;
  clear_location?: boolean;
}

/** api.md §4.2 `BoxSummary` */
export interface BoxSummary {
  id: string;
  name: string;
  house_no: string;
  /** ย่าน/หมู่บ้าน (ว่าง = ไม่ได้ระบุ) */
  area: string;
  /** ที่อยู่บ้าน (✅ 2026-11-04 · ว่าง = ไม่ได้ระบุ) */
  address: { line: string; subdistrict: string; district: string; province: string };
  /** พิกัดบ้านที่เจ้าของปักหมุด (null = ยังไม่ปัก) — เห็นเฉพาะเจ้าของ · เจ้าหน้าที่เห็นเฉพาะตอน SOS */
  location: { lat: number; lng: number } | null;
  status: BoxStatus;
}

/** api.md §4.3 `BoxEvent` — ส่งของไม่มีข้อมูลไรเดอร์ · เจ้าหน้าที่เห็นแค่หน่วยงาน + ชื่อที่แสดง (ไม่มีเบอร์) */
export interface BoxEventDto {
  id: string;
  type: 'inspected' | 'delivered';
  at: string;
  officer?: { agency_type: string; agency_name: string; display_name: string };
  qr_slot?: 1 | 2;
  method?: 'scan' | 'code';
  /** ✅ 2026-11-04 มีรูปยืนยันตัวเจ้าหน้าที่ (ดูที่ GET /me/inspection-photos/:id · เก็บ 30 วัน) */
  has_photo?: boolean;
}

/** api.md §4.2 `BoxDetail` (ฉบับย่อ) */
export interface BoxDetailDto extends BoxSummary {
  battery: { pct: number; charging: boolean | null; reported_at: string | null } | null;
  last_seen_at: string | null;
  /** false = "ยังไม่มีเจ้าหน้าที่ดูแล" → SOS ไปทาง 191/1669 ทันที */
  coverage: { has_officer: boolean; agency_names: string[] };
  patrol: { in_window: boolean; windows: [string, string][]; tz: string };
  latest_events: BoxEventDto[];
  /** เวลาตรวจผ่านล่าสุด (ไม่จำกัด 5 เหตุการณ์) — ใช้บนหน้าหลัก */
  last_inspected_at: string | null;
  /** จำนวนของมาส่งวันนี้ตามเวลาไทย (นับจากตาราง delivery ไม่ใช่ 5 เหตุการณ์ล่าสุด) */
  deliveries_today: number;
  open_sos: { id: string; stage: SosStage; status: SosStatus } | null;
  qr_task: { case_id: string; health: string; requested_at: string } | null;
  wifi_reset: WifiResetDto;
}

/**
 * เจ้าของกด "เปลี่ยน Wi-Fi" (api.md §4.4) — idle ไม่มีคำสั่ง · pending รอตู้รับ (ตู้ต้องออนไลน์หรือตื่นมารายงาน) ·
 * done ตู้ตอบรับแล้ว กำลังรอตั้ง Wi-Fi ใหม่ (แสดง 30 นาที) · expired ค้างเกิน 24 ชม. ตู้ไม่ตอบ
 */
export interface WifiResetDto {
  status: 'idle' | 'pending' | 'done' | 'expired';
  requested_at: string | null;
  done_at: string | null;
  /** ชื่อ Wi-Fi ที่ตู้จะปล่อย (ให้เจ้าของต่อมือถือ) */
  ap_name: string;
}

/** แสดงสถานะ "ตู้เข้าโหมดตั้ง Wi-Fi แล้ว" นานเท่านี้ หลังตู้ตอบรับ */
const WIFI_RESET_DONE_SHOW_MIN = 30;

type ActivateOutcome =
  | { result: 'ok' | 'already_mine'; boxId: string; qrId: string }
  | { result: 'invalid' | 'not_system'; boxId: null; qrId: null }
  | { result: 'already_owned'; boxId: string; qrId: string };

/** token ของ QR เปิดใช้ตู้ = 16 ตัวจากชุดตัวอักษรที่ไม่สับสน */
const ACTIVATE_TOKEN = /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{16}$/;

/** ตู้ของเจ้าของบ้าน: ผูกตู้ (Activate) · ตั้งชื่อ · รายการ (api.md §4.1–4.2) */
@Injectable()
export class OwnerBoxService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly config: ConfigService<Env, true>,
    private readonly configs: BoxConfigService,
    private readonly codes: CodeAttempts,
    private readonly sos: SosService,
    private readonly hub: JobHub,
    private readonly place: PlaceService,
  ) {}

  /** หน้าหลักเจ้าของบ้าน (H03) — ตู้ของคนอื่น → 404 */
  async detail(userId: string, boxId: string): Promise<BoxDetailDto> {
    const [box] = await this.summaries(userId, boxId);
    if (!box) throw new NotFoundException();
    const [row, cfg, coverage, events, summary, openSos, qrTask] = await Promise.all([
      this.pool.query<{
        battery_pct: number | null;
        charging: boolean | null;
        battery_date: Date | null;
        last_seen_date: Date | null;
        wifi_reset_requested_date: Date | null;
        wifi_reset_done_date: Date | null;
      }>(
        `SELECT battery_pct, charging, battery_date, last_seen_date, wifi_reset_requested_date, wifi_reset_done_date FROM app.box_tb WHERE box_id = $1`,
        [boxId],
      ),
      this.configs.forBox(boxId),
      this.pool.query<{ agency_name: string; officers: number }>(
        `SELECT a.name AS agency_name,
                (SELECT count(*)::int FROM app.zone_officer_tb zo
                  JOIN app.agency_member_tb m ON m.user_id = zo.user_id AND m.agency_id = a.agency_id AND m.status = 'active'
                  WHERE zo.zone_id = z.zone_id AND zo.user_id <> $2) AS officers
         FROM app.zone_box_tb zb
         JOIN app.zone_tb z ON z.zone_id = zb.zone_id AND z.deleted_date IS NULL
         JOIN app.agency_tb a ON a.agency_id = z.agency_id AND a.status = 'approved'
         WHERE zb.box_id = $1`,
        [boxId, userId],
      ),
      this.eventsOf(boxId, 5, 0),
      this.pool.query<{ last_inspected: Date | null; deliveries_today: number }>(
        `SELECT
           (SELECT max(i.checked_date) FROM app.inspection_tb i
             WHERE i.box_id = $1 AND i.status = 'passed'
               AND i.checked_date >= coalesce((SELECT bound_date FROM app.box_tb WHERE box_id = $1), '-infinity')) AS last_inspected,
           (SELECT count(*)::int FROM app.delivery_tb d
             WHERE d.box_id = $1
               AND (d.created_date AT TIME ZONE 'Asia/Bangkok')::date = (now() AT TIME ZONE 'Asia/Bangkok')::date) AS deliveries_today`,
        [boxId],
      ),
      this.sos.openForBox(boxId),
      this.pool.query<{ case_id: string; health: string; created_date: Date }>(
        `SELECT c.qr_issue_case_id::text AS case_id, q.health, c.created_date
         FROM app.qr_issue_case_tb c
         JOIN app.box_qr_code_tb q ON q.box_qr_code_id = c.box_qr_code_id
         WHERE q.box_id = $1 AND c.fix = 'swap' AND c.status = 'owner_notified'
         ORDER BY c.created_date DESC LIMIT 1`,
        [boxId],
      ),
    ]);
    const r = row.rows[0];
    return {
      ...box,
      battery: r.battery_pct === null ? null : { pct: r.battery_pct, charging: r.charging, reported_at: r.battery_date?.toISOString() ?? null },
      last_seen_at: r.last_seen_date?.toISOString() ?? null,
      coverage: {
        has_officer: coverage.rows.some((c) => c.officers > 0),
        agency_names: [...new Set(coverage.rows.map((c) => c.agency_name))],
      },
      patrol: { in_window: minutesIntoWindow(cfg.config.windows, new Date()) !== null, windows: cfg.config.windows, tz: BOX_TZ },
      latest_events: events,
      last_inspected_at: summary.rows[0]?.last_inspected?.toISOString() ?? null,
      deliveries_today: summary.rows[0]?.deliveries_today ?? 0,
      open_sos: openSos,
      qr_task: qrTask.rows[0]
        ? { case_id: qrTask.rows[0].case_id, health: qrTask.rows[0].health, requested_at: qrTask.rows[0].created_date.toISOString() }
        : null,
      wifi_reset: this.wifiResetOf(boxId, r.wifi_reset_requested_date, r.wifi_reset_done_date),
    };
  }

  private wifiResetOf(boxId: string, requested: Date | null, done: Date | null): WifiResetDto {
    const now = Date.now();
    const base = { ap_name: setupApName(boxId), requested_at: requested?.toISOString() ?? null, done_at: done?.toISOString() ?? null };
    if (requested) {
      return { ...base, status: now - requested.getTime() > WIFI_RESET_TTL_H * 3600_000 ? 'expired' : 'pending' };
    }
    if (done && now - done.getTime() < WIFI_RESET_DONE_SHOW_MIN * 60_000) return { ...base, status: 'done' };
    return { ...base, status: 'idle' };
  }

  /**
   * เจ้าของกด "เปลี่ยน Wi-Fi": จดคำสั่งไว้ที่ตู้ + ปลุก long-poll ของตู้ทันที (ตู้ที่หลับอยู่จะรับตอน boot/report ครั้งถัดไป)
   * ตู้ของคนอื่น/ไม่ใช่ตู้ที่ผูก → 404 · มีคำสั่งรออยู่แล้ว → คืนสถานะเดิม (ไม่ออกคำสั่งใหม่ ตู้จะได้ไม่เห็น id สองค่า)
   */
  async requestWifiReset(userId: string, boxId: string, force = false): Promise<WifiResetDto> {
    // ตู้ออฟไลน์ (ไม่ใช่แค่หลับตามเวลา) = คำสั่งจะค้างไว้เฉยๆ → ต้องยืนยันด้วย force ชัดเจน
    const [box] = await this.summaries(userId, boxId);
    if (!box) throw new NotFoundException();
    if (box.status === 'offline' && !force) {
      throw new AppError(HttpStatus.SERVICE_UNAVAILABLE, 'BOX_OFFLINE', 'the mailbox is offline — send force=true to queue the command anyway');
    }
    const { rows } = await this.pool.query<{ requested: Date | null; done: Date | null }>(
      `UPDATE app.box_tb SET
         wifi_reset_requested_date = CASE WHEN wifi_reset_requested_date > now() - make_interval(hours => $3) THEN wifi_reset_requested_date ELSE now() END,
         wifi_reset_requested_by   = CASE WHEN wifi_reset_requested_date > now() - make_interval(hours => $3) THEN wifi_reset_requested_by ELSE $2 END,
         wifi_reset_done_date      = NULL
       WHERE box_id = $1 AND owner_user_id = $2
       RETURNING wifi_reset_requested_date AS requested, wifi_reset_done_date AS done`,
      [boxId, userId, WIFI_RESET_TTL_H],
    );
    if (!rows[0]) throw new NotFoundException();
    this.hub.wake(boxId);
    return this.wifiResetOf(boxId, rows[0].requested, rows[0].done);
  }

  /** ยกเลิกคำสั่งที่ตู้ยังไม่ได้รับ (ตู้รับแล้ว = ยกเลิกไม่ได้ — ตู้ตัด Wi-Fi ไปแล้ว) */
  async cancelWifiReset(userId: string, boxId: string): Promise<WifiResetDto> {
    const { rows } = await this.pool.query<{ requested: Date | null; done: Date | null }>(
      `UPDATE app.box_tb SET wifi_reset_requested_date = NULL WHERE box_id = $1 AND owner_user_id = $2
       RETURNING wifi_reset_requested_date AS requested, wifi_reset_done_date AS done`,
      [boxId, userId],
    );
    if (!rows[0]) throw new NotFoundException();
    this.hub.wake(boxId);
    return this.wifiResetOf(boxId, rows[0].requested, rows[0].done);
  }

  /** ประวัติ (H12) — การตรวจที่ผ่าน + การส่งของ · เฉพาะตั้งแต่ผูกตู้ (เจ้าของเก่าไม่เห็นของเจ้าของใหม่ และกลับกัน) */
  async events(
    userId: string,
    boxId: string,
    page: number,
    perPage: number,
    filter: { from?: string; to?: string; type?: 'inspected' | 'delivered' } = {},
  ): Promise<{ data: BoxEventDto[]; page: number; per_page: number }> {
    const [box] = await this.summaries(userId, boxId);
    if (!box) throw new NotFoundException();
    const days = await this.historyDays(userId);
    return { data: await this.eventsOf(boxId, perPage, (page - 1) * perPage, filter, days), page, per_page: perPage };
  }

  /** จำนวนวันย้อนหลังตามแพ็กปัจจุบัน (features.history_days) — ข้อมูลเก่าไม่ลบ แค่ไม่แสดงเกินสิทธิ์ */
  private async historyDays(userId: string, db: Db = this.pool): Promise<number> {
    const { rows } = await db.query<{ days: number | null }>(
      `SELECT (p.features->>'history_days')::int AS days
       FROM app.user_plan_tb up JOIN app.plan_tb p ON p.plan_code = up.plan_code
       WHERE up.user_id = $1 AND p.product = 'box' AND tstzrange(up.start_date, up.end_date) @> now()
       ORDER BY up.start_date DESC LIMIT 1`,
      [userId],
    );
    const days = rows[0]?.days ?? 30;
    return Math.min(Math.max(days, 1), 3650);
  }

  private async eventsOf(
    boxId: string,
    limit: number,
    offset: number,
    filter: { from?: string; to?: string; type?: 'inspected' | 'delivered' } = {},
    days = 30,
  ): Promise<BoxEventDto[]> {
    const { rows } = await this.pool.query<{
      id: string;
      type: 'inspected' | 'delivered';
      at: Date;
      agency_type: string | null;
      agency_name: string | null;
      display_name: string | null;
      slot: string;
      method: 'scan' | 'code';
      has_photo: boolean;
    }>(
      `SELECT * FROM (
         SELECT i.inspection_id::text AS id, 'inspected' AS type, i.checked_date AS at, a.type AS agency_type, a.name AS agency_name,
                u.display_name, q.slot, i.method,
                EXISTS (SELECT 1 FROM app.inspection_photo_tb p WHERE p.inspection_id = i.inspection_id AND p.created_date > now() - interval '30 days') AS has_photo
         FROM app.inspection_tb i
         JOIN app.agency_tb a ON a.agency_id = i.agency_id
         JOIN app.user_tb u ON u.user_id = i.officer_user_id
         JOIN app.box_qr_code_tb q ON q.box_qr_code_id = i.box_qr_code_id
         WHERE i.box_id = $1 AND i.status = 'passed'
           AND i.checked_date >= coalesce((SELECT bound_date FROM app.box_tb WHERE box_id = $1), '-infinity')
         UNION ALL
         SELECT d.delivery_id::text, 'delivered', d.created_date, NULL, NULL, NULL, q.slot, d.method, false
         FROM app.delivery_tb d JOIN app.box_qr_code_tb q ON q.box_qr_code_id = d.box_qr_code_id
         WHERE d.box_id = $1
           AND d.created_date >= coalesce((SELECT bound_date FROM app.box_tb WHERE box_id = $1), '-infinity')
       ) e
       WHERE ($4::date IS NULL OR (e.at AT TIME ZONE 'Asia/Bangkok')::date >= $4::date)
         AND ($5::date IS NULL OR (e.at AT TIME ZONE 'Asia/Bangkok')::date <= $5::date)
         AND ($6::text IS NULL OR e.type = $6)
         AND e.at >= now() - make_interval(days => $7)
       ORDER BY at DESC LIMIT $2 OFFSET $3`,
      [boxId, limit, offset, filter.from ?? null, filter.to ?? null, filter.type ?? null, days],
    );
    return rows.map((e) => ({
      id: e.id,
      type: e.type,
      at: e.at.toISOString(),
      ...(e.type === 'inspected' ? { officer: { agency_type: e.agency_type ?? '', agency_name: e.agency_name ?? '', display_name: e.display_name ?? '' } } : {}),
      qr_slot: Number(e.slot) as 1 | 2,
      method: e.method,
      ...(e.type === 'inspected' ? { has_photo: e.has_photo } : {}),
    }));
  }

  /**
   * ผูกตู้ด้วย QR เปิดใช้ตู้ (สแกนลิงก์ /a/<16 ตัว> หรือพิมพ์รหัสใต้ QR) — ใช้ได้ครั้งเดียว ตายใน transaction เดียวกับการผูก
   * ทุกครั้งบันทึก scan_log_tb แม้ไม่ผ่าน (CLAUDE.md กฎข้อ 6)
   */
  async activate(userId: string, input: { qr_text?: string; code?: string }, ip: string | null): Promise<{ box: BoxSummary; needs_name: true }> {
    const method = input.code !== undefined ? 'code' : 'scan';
    const raw = (input.code ?? input.qr_text ?? '').slice(0, 300);
    if (method === 'code') await this.codes.check(ip ?? 'unknown');

    const lookup = method === 'code' ? { printCode: raw.replace(/[\s-]/g, '').toUpperCase() } : { token: this.tokenFromUrl(raw) };
    const outcome = await withTx(this.pool, (db) => this.bind(db, userId, lookup));

    await this.pool.query(
      `INSERT INTO app.scan_log_tb (actor_kind, user_id, box_id, box_qr_code_id, qr_kind, method, raw, result, ip)
       VALUES ('owner', $1, $2, $3, 'activate', $4, $5, $6, $7)`,
      [userId, outcome.boxId, outcome.qrId, method, raw, outcome.result, ip],
    );

    if (outcome.result === 'already_owned') {
      throw new AppError(HttpStatus.CONFLICT, 'BOX_ALREADY_OWNED', 'box already bound — contact support');
    }
    if (outcome.result !== 'ok' && outcome.result !== 'already_mine') {
      if (method === 'code') await this.codes.fail(ip ?? 'unknown');
      throw new AppError(HttpStatus.NOT_FOUND, 'QR_INVALID', 'this activation QR is not valid');
    }
    if (method === 'code') await this.codes.succeed(ip ?? 'unknown');
    const [box] = await this.summaries(userId, outcome.boxId);
    return { box, needs_name: true };
  }

  async list(userId: string): Promise<BoxSummary[]> {
    return this.summaries(userId);
  }

  /** ตั้งชื่อตู้ / ย่าน — ตู้ของคนอื่น → 404 · area = '' ล้างค่า · ไม่ส่งฟิลด์ = ไม่แตะ */
  async update(userId: string, boxId: string, rawPatch: BoxPatch): Promise<BoxSummary> {
    let patch = rawPatch;
    // จังหวัด/เขต/แขวง เปลี่ยนเป็นชุดเดียว: ตรวจกับตารางพื้นที่กลาง (ไม่ตรง → 400 PLACE_INVALID) แล้วเก็บชื่อมาตรฐาน · ว่างทั้งหมด = ล้างที่อยู่ส่วนนี้
    if (rawPatch.province !== undefined || rawPatch.district !== undefined || rawPatch.subdistrict !== undefined) {
      // ตู้ของคนอื่น → 404 ก่อนเสมอ (กฎขอบเขตข้อมูล) ไม่ให้ตรวจพื้นที่แล้วตอบ 400 จนรู้ว่าตู้นั้นมีอยู่
      const mine = await this.pool.query(`SELECT 1 FROM app.box_tb WHERE box_id = $1 AND owner_user_id = $2`, [boxId, userId]);
      if (!mine.rowCount) throw new NotFoundException();
      const r = await this.place.resolve(rawPatch);
      patch = { ...rawPatch, province: r.province ?? '', district: r.district ?? '', subdistrict: r.subdistrict ?? '' };
    }
    const { rowCount } = await this.pool.query(
      `UPDATE app.box_tb SET
         name = coalesce($3, name),
         area = CASE WHEN $4::boolean THEN nullif($5, '') ELSE area END,
         address_line = CASE WHEN $6::boolean THEN nullif($7, '') ELSE address_line END,
         subdistrict = CASE WHEN $8::boolean THEN nullif($9, '') ELSE subdistrict END,
         district = CASE WHEN $10::boolean THEN nullif($11, '') ELSE district END,
         province = CASE WHEN $12::boolean THEN nullif($13, '') ELSE province END,
         lat = CASE WHEN $14::boolean THEN $15::numeric ELSE lat END,
         lng = CASE WHEN $14::boolean THEN $16::numeric ELSE lng END
       WHERE box_id = $1 AND owner_user_id = $2`,
      [
        boxId, userId, patch.name ?? null, patch.area !== undefined, patch.area ?? null,
        patch.address_line !== undefined, patch.address_line ?? null,
        patch.subdistrict !== undefined, patch.subdistrict ?? null,
        patch.district !== undefined, patch.district ?? null,
        patch.province !== undefined, patch.province ?? null,
        patch.lat !== undefined || patch.clear_location === true, patch.clear_location ? null : (patch.lat ?? null), patch.clear_location ? null : (patch.lng ?? null),
      ],
    );
    if (!rowCount) throw new NotFoundException();
    const [box] = await this.summaries(userId, boxId);
    return box;
  }

  // ── ภายใน ─────────────────────────────────────────────────────────────

  /**
   * ลิงก์ต้องมาจากโดเมนใน QR_ALLOWED_HOSTS และ path ลงท้าย /a/<token> · อย่างอื่น = ไม่ใช่ QR ของระบบ
   * เว็บอาจอยู่ใต้ path (PUBLIC_BASE_URL = https://example.com/smmb → /smmb/a/<token>) จึงไม่บังคับให้ /a อยู่ต้น path
   */
  private tokenFromUrl(text: string): string | null {
    let url: URL;
    try {
      url = new URL(text.trim());
    } catch {
      return null;
    }
    if (!this.config.get('QR_ALLOWED_HOSTS', { infer: true }).includes(url.hostname.toLowerCase())) return null;
    const m = /\/a\/([^/]+)\/?$/.exec(url.pathname);
    return m && ACTIVATE_TOKEN.test(m[1]) ? m[1] : null;
  }

  private async bind(db: Db, userId: string, by: { token?: string | null; printCode?: string }): Promise<ActivateOutcome> {
    if (by.token === null) return { result: 'not_system', boxId: null, qrId: null };
    const { rows } = await db.query<{ box_qr_code_id: string; box_id: string; status: string; owner_user_id: string | null }>(
      `SELECT q.box_qr_code_id, q.box_id, q.status, b.owner_user_id
       FROM app.box_qr_code_tb q JOIN app.box_tb b ON b.box_id = q.box_id
       WHERE q.slot = 'activate' AND ($1::text IS NULL OR q.token = $1) AND ($2::text IS NULL OR q.print_code = $2)
       FOR UPDATE OF q, b`,
      [by.token ?? null, by.printCode ?? null],
    );
    const qr = rows[0];
    if (!qr || qr.status === 'revoked') return { result: 'invalid', boxId: null, qrId: null };
    // ผูกกับบัญชีนี้อยู่แล้ว (เช่น กดย้อนกลับก่อนตั้งชื่อแล้วสแกนซ้ำ) → ถือว่าสำเร็จ ไปตั้งชื่อต่อได้ ไม่เปลี่ยนอะไร
    if (qr.owner_user_id === userId) return { result: 'already_mine', boxId: qr.box_id, qrId: qr.box_qr_code_id };
    if (qr.status === 'used' || qr.owner_user_id) return { result: 'already_owned', boxId: qr.box_id, qrId: qr.box_qr_code_id };

    await db.query(
      `UPDATE app.box_tb SET owner_user_id = $2, house_no = (SELECT house_no FROM app.user_tb WHERE user_id = $2),
         area = (SELECT area FROM app.user_tb WHERE user_id = $2),
         address_line = (SELECT address_line FROM app.user_tb WHERE user_id = $2), subdistrict = (SELECT subdistrict FROM app.user_tb WHERE user_id = $2),
         district = (SELECT district FROM app.user_tb WHERE user_id = $2), province = (SELECT province FROM app.user_tb WHERE user_id = $2),
         lat = (SELECT house_lat FROM app.user_tb WHERE user_id = $2), lng = (SELECT house_lng FROM app.user_tb WHERE user_id = $2),
         bound_date = now()
       WHERE box_id = $1`,
      [qr.box_id, userId],
    );
    await db.query(`UPDATE app.box_qr_code_tb SET status = 'used', last_scanned_date = now() WHERE box_qr_code_id = $1`, [qr.box_qr_code_id]);
    return { result: 'ok', boxId: qr.box_id, qrId: qr.box_qr_code_id };
  }

  private async summaries(userId: string, boxId?: string): Promise<BoxSummary[]> {
    const { rows } = await this.pool.query<{
      box_id: string;
      name: string | null;
      house_no: string | null;
      area: string | null;
      address_line: string | null;
      subdistrict: string | null;
      district: string | null;
      province: string | null;
      lat: string | null;
      lng: string | null;
      owner_user_id: string | null;
      service_active: boolean;
      last_poll_date: Date | null;
      last_seen_date: Date | null;
      config_override: Record<string, unknown>;
    }>(
      `SELECT box_id, name, house_no, area, address_line, subdistrict, district, province, lat, lng, owner_user_id, service_active, last_poll_date, last_seen_date, config_override
       FROM app.box_tb WHERE owner_user_id = $1 AND ($2::text IS NULL OR box_id = $2)
       ORDER BY bound_date, box_id`,
      [userId, boxId ?? null],
    );
    const status = await this.configs.statusOf(rows);
    return rows.map((r) => ({
      id: r.box_id,
      name: r.name ?? '',
      house_no: r.house_no ?? '',
      area: r.area ?? '',
      address: { line: r.address_line ?? '', subdistrict: r.subdistrict ?? '', district: r.district ?? '', province: r.province ?? '' },
      location: r.lat !== null && r.lng !== null ? { lat: Number(r.lat), lng: Number(r.lng) } : null,
      status: status.get(r.box_id)!,
    }));
  }
}

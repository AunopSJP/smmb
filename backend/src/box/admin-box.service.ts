import { ConflictException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import type { Env } from '../config/env.js';
import { PG_POOL } from '../db/db.module.js';
import { withTx, type Db } from '../db/tx.js';
import { pickOverride, type BoxConfig, type BoxConfigDefaults, type BoxStatus } from './box-config.js';
import { BoxConfigService } from './box-config.service.js';
import { deviceSecret, frontQrToken, newActivateToken, newPrintCode, showPrintCode } from './box-crypto.js';
import { BoxJobService, type JobDto } from './box-job.service.js';
import { BoxPreviewService } from './box-preview.service.js';
import { NotificationService } from '../push/notification.service.js';
import { BEEP_TTL_S, STANDBY_TTL_S, setupApName, WIFI_RESET_TTL_H, type BeepPattern } from './box-protocol.service.js';
import { JobHub } from './job-hub.js';
import type { TechnicianBoxRow } from './technician-box.service.js';

export type QrSlot = 1 | 2 | 'activate';
/** สิทธิ์ของช่างต่อตู้หมดเองหลังมอบหมายกี่วัน (smmb-design.md §21) */
export const TECHNICIAN_ASSIGN_DAYS = 7;
const UNUSED_ACTIVATION_STATUS = 'active';
const CONSUMED_ACTIVATION_STATUS = 'used';

/** api.md §9.4 `PrintableQr` (ยังไม่มี svg — หน้าเว็บสร้างรูป QR จาก url เอง) */
export interface PrintableQr {
  slot: QrSlot;
  url: string;
  print_code: string;
}

export interface ReissuedQr extends PrintableQr {
  id: string;
  version: number;
}

export interface RegisteredBox {
  box_id: string;
  /** รหัสลับประจำตู้ — เขียนลงบอร์ด · ห้ามเก็บไว้ที่อื่น */
  device_secret: string;
  qr: PrintableQr[];
}

export interface AdminBoxRow {
  id: string;
  house_no: string | null;
  name: string | null;
  bound: boolean;
  status: BoxStatus;
  last_seen_at: string | null;
  last_poll_at: string | null;
  fw: string | null;
  /** เวอร์ชันเฟิร์มแวร์ที่สั่งให้ตู้อัปเดต (ตู้ยังไม่ได้รัน) */
  fw_target: string | null;
  /** ตู้โหลดไฟล์ของ fw_target ไปแล้วแต่ยังรายงานเวอร์ชันอื่น (ชื่อที่ตั้งตอนอัปโหลดไม่ตรงกับเลขในไฟล์ หรือลงไม่สำเร็จ) */
  fw_stuck: boolean;
  /** คำสั่ง "ลืม Wi-Fi แล้วกลับโหมดตั้งค่า": pending = รอตู้รับ · expired = ไม่มีใครรับใน 24 ชม. · done = ตู้ทำแล้ว · null = ไม่เคย */
  wifi_reset: { status: 'pending' | 'expired' | 'done' | null; ap_name: string; requested_at: string | null; done_at: string | null };
  /** ทดสอบเสียง buzzer: pending = รอตู้รับ (หมดอายุใน 2 นาที) · expired = ตู้ไม่รับ (ออฟไลน์?) · done = ตู้ส่งเสียงแล้ว */
  buzzer: { status: 'pending' | 'expired' | 'done' | null; pattern: BeepPattern | null; requested_at: string | null; done_at: string | null };
  /** กลับสแตนบาย (ถือ long-poll รอสแกน QR): pending = รอตู้รับ · expired = ตู้ไม่รับใน 10 นาที · done = ตู้ตอบรับแล้ว · null = ไม่เคยสั่ง */
  standby: { status: 'pending' | 'expired' | 'done' | null; requested_at: string | null; done_at: string | null };
}

export type CameraDiagnosticState = 'started' | 'ready' | 'scan_result' | 'error';

export interface CameraDiagnostics {
  state: CameraDiagnosticState;
  at: string;
  job_id: string | null;
  width: number | null;
  height: number | null;
  attempt: number | null;
  frames: number | null;
  qr_shapes: number | null;
  read_ok: boolean | null;
  read_ms: number | null;
}

export interface AdminBoxDetail extends AdminBoxRow {
  can_delete: boolean;
  /** สถานที่ของแพ็กเกจจุดตรวจที่ตู้นี้ผูกอยู่ (D-07) */
  site_id: string | null;
  /** ช่างที่ได้รับมอบหมายและยังไม่หมดอายุ · ไม่มี = null */
  technician: { id: string; display_name: string; expires_at: string } | null;
  service_active: boolean;
  /** เหตุผลที่ปิดบริการ (ตอนเปิดอยู่ = null) */
  service_reason: string | null;
  service_changed_at: string | null;
  registered_at: string;
  /** override = ค่าที่ทับเฉพาะตู้นี้ (ว่าง = ใช้ค่ากลางทั้งหมด) */
  config: { config_ver: number; config: BoxConfig; box_config_ver: number | null; in_sync: boolean; override: Partial<BoxConfigDefaults> };
  qr: (PrintableQr & { id: string; version: number; status: string; health: string; issued_at: string })[];
  reports: { kind: 'boot' | 'report' | 'event'; at: string; body: Record<string, unknown> }[];
  camera_diagnostics: CameraDiagnostics | null;
  auth_failures: { reason: string; at: string }[];
}

interface BoxRow {
  box_id: string;
  house_no: string | null;
  name: string | null;
  owner_user_id: string | null;
  service_active: boolean;
  service_reason: string | null;
  service_changed_date: Date | null;
  tour_site_id: string | null;
  last_seen_date: Date | null;
  last_poll_date: Date | null;
  fw: string | null;
  fw_target: string | null;
  fw_target_fetched_date: Date | null;
  wifi_reset_requested_date: Date | null;
  wifi_reset_done_date: Date | null;
  beep_pattern: BeepPattern | null;
  beep_requested_date: Date | null;
  beep_done_date: Date | null;
  standby_requested_date: Date | null;
  standby_done_date: Date | null;
  config_override: Record<string, unknown>;
  config_ver_seen: number | null;
  created_date: Date;
}

/** ตู้โหลดไฟล์เฟิร์มแวร์แล้วต้องรายงานเวอร์ชันใหม่ภายในเวลานี้ ไม่งั้นถือว่าติด */
export const FW_INSTALL_GRACE_MS = 3 * 60_000;

const BOX_COLS = `box_id, house_no, name, owner_user_id, service_active, service_reason, service_changed_date, tour_site_id,
  last_seen_date, last_poll_date, fw, fw_target, fw_target_fetched_date, wifi_reset_requested_date, wifi_reset_done_date, beep_pattern, beep_requested_date, beep_done_date, standby_requested_date, standby_done_date, config_override, config_ver_seen, created_date`;

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const intField = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null;
const CAMERA_STATE_BY_TYPE: Record<string, CameraDiagnosticState> = {
  camera_test_started: 'started',
  camera_ready: 'ready',
  camera_scan_result: 'scan_result',
  camera_error: 'error',
};

function mapCameraDiagnostics(
  reports: { kind: 'boot' | 'report' | 'event'; created_date: Date; body: Record<string, unknown> }[],
): CameraDiagnostics | null {
  for (const report of reports) {
    if (report.kind !== 'event') continue;
    const type = report.body['type'];
    if (typeof type !== 'string' || !Object.hasOwn(CAMERA_STATE_BY_TYPE, type)) continue;

    const jobId = report.body['job_id'];
    const readOk = report.body['read_ok'];
    return {
      state: CAMERA_STATE_BY_TYPE[type],
      at: report.created_date.toISOString(),
      job_id: typeof jobId === 'string' && /^J-[0-9a-f]{6}$/.test(jobId) ? jobId : null,
      width: intField(report.body['width'], 1920),
      height: intField(report.body['height'], 1920),
      attempt: intField(report.body['attempt'], 5),
      frames: intField(report.body['frames'], 1000),
      qr_shapes: intField(report.body['qr_shapes'], 1000),
      read_ok: typeof readOk === 'boolean' ? readOk : null,
      read_ms: intField(report.body['read_ms'], 60_000),
    };
  }
  return null;
}

/** แอดมิน: ลงทะเบียนตู้ · ดูตู้ · งานทดสอบ (api.md §9.4) */
@Injectable()
export class AdminBoxService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly config: ConfigService<Env, true>,
    private readonly configs: BoxConfigService,
    private readonly jobs: BoxJobService,
    private readonly notifications: NotificationService,
    private readonly hub: JobHub,
    private readonly preview: BoxPreviewService,
  ) {}

  /**
   * ลงทะเบียนตู้ตอนผลิต: สร้างตู้ + QR หน้าตู้ 2 ใบ + QR เปิดใช้ตู้ 1 ใบ
   * คืนรหัสลับประจำตู้ (เขียนลงบอร์ด) — คำนวณจาก master key จึงไม่เก็บในฐานข้อมูล
   */
  async register(count: number, adminId: string): Promise<RegisteredBox[]> {
    const masterKey = this.config.get('BOX_MASTER_KEY', { infer: true });
    return withTx(this.pool, async (db) => {
      const out: RegisteredBox[] = [];
      for (let i = 0; i < count; i++) {
        const { rows } = await db.query<{ box_id: string }>(`INSERT INTO app.box_tb (registered_by) VALUES ($1) RETURNING box_id`, [adminId]);
        const boxId = rows[0].box_id;
        const qr: PrintableQr[] = [];
        for (const slot of [1, 2, 'activate'] as const) qr.push(await this.issueQr(db, boxId, slot));
        out.push({ box_id: boxId, device_secret: deviceSecret(masterKey, boxId), qr });
      }
      return out;
    });
  }

  async list(q: { q?: string; page: number; perPage: number }): Promise<{ data: AdminBoxRow[]; page: number; per_page: number; total: number }> {
    const like = q.q ? `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const where = `($1::text IS NULL OR box_id ILIKE $1 OR replace(box_id, '-', '') ILIKE $1 OR house_no ILIKE $1 OR name ILIKE $1)`;
    const [{ rows }, count] = await Promise.all([
      this.pool.query<BoxRow>(`SELECT ${BOX_COLS} FROM app.box_tb WHERE ${where} ORDER BY box_id DESC LIMIT $2 OFFSET $3`, [
        like,
        q.perPage,
        (q.page - 1) * q.perPage,
      ]),
      this.pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM app.box_tb WHERE ${where}`, [like]),
    ]);
    const status = await this.configs.statusOf(rows);
    return { data: rows.map((r) => this.row(r, status.get(r.box_id)!)), page: q.page, per_page: q.perPage, total: count.rows[0].n };
  }

  async detail(boxId: string): Promise<AdminBoxDetail> {
    const box = await this.load(this.pool, boxId);
    const [status, cfg, qr, reports, fails] = await Promise.all([
      this.configs.statusOf([box]),
      this.configs.forBox(boxId),
      this.pool.query<{ box_qr_code_id: string; slot: string; version: number; token: string; print_code: string; status: string; health: string; created_date: Date }>(
        `SELECT box_qr_code_id, slot, version, token, print_code, status, health, created_date
         FROM app.box_qr_code_tb WHERE box_id = $1 ORDER BY slot, version DESC`,
        [boxId],
      ),
      this.pool.query<{ kind: 'boot' | 'report' | 'event'; created_date: Date; body: Record<string, unknown> }>(
        `SELECT kind, created_date, body FROM app.box_report_tb WHERE box_id = $1 ORDER BY created_date DESC LIMIT 50`, // 2026-11-25: 20 → 50 (D04 log ละเอียด)
        [boxId],
      ),
      this.pool.query<{ reason: string; created_date: Date }>(
        `SELECT reason, created_date FROM app.box_auth_log_tb WHERE claimed_box_id = $1 ORDER BY created_date DESC LIMIT 10`,
        [boxId],
      ),
    ]);
    return {
      ...this.row(box, status.get(boxId)!),
      can_delete: await this.canDelete(this.pool, boxId),
      site_id: box.tour_site_id,
      technician: await this.technicianOf(boxId),
      service_active: box.service_active,
      service_reason: box.service_reason,
      service_changed_at: box.service_changed_date?.toISOString() ?? null,
      registered_at: box.created_date.toISOString(),
      config: { config_ver: cfg.ver, config: cfg.config, box_config_ver: box.config_ver_seen, in_sync: box.config_ver_seen === cfg.ver, override: pickOverride(box.config_override) },
      qr: qr.rows.map((r) => ({
        id: r.box_qr_code_id,
        slot: this.slot(r.slot),
        version: r.version,
        status: r.status,
        health: r.health,
        url: this.qrUrl(this.slot(r.slot), r.token),
        print_code: showPrintCode(r.print_code),
        issued_at: r.created_date.toISOString(),
      })),
      reports: reports.rows.map((r) => ({ kind: r.kind, at: r.created_date.toISOString(), body: r.body })),
      camera_diagnostics: mapCameraDiagnostics(reports.rows),
      auth_failures: fails.rows.map((r) => ({ reason: r.reason, at: r.created_date.toISOString() })),
    };
  }

  /**
   * เปิด/ปิดบริการตู้ — ปิดแล้วตรวจตู้ไม่ได้ (BOX_SERVICE_CLOSED) และไรเดอร์เห็นหน้าตู้ปิดบริการ · บันทึกใน data_access_log_tb
   * แจ้งเจ้าของบ้านเมื่อสถานะเปลี่ยนจริง (ตั้งซ้ำค่าเดิม = ไม่แจ้ง ไม่บันทึกซ้ำ)
   */
  async setService(boxId: string, active: boolean, reason: string | null, adminId: string): Promise<{ box_id: string; service_active: boolean }> {
    const changed = await withTx(this.pool, async (db) => {
      const box = await this.load(db, boxId);
      const note = active ? null : reason?.trim() || null;
      if (box.service_active === active && box.service_reason === note) return null;
      await db.query(`UPDATE app.box_tb SET service_active = $2, service_reason = $3, service_changed_date = now() WHERE box_id = $1`, [boxId, active, note]);
      await db.query(
        `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, $3)`,
        [adminId, boxId, [active ? 'service_opened' : 'service_closed']],
      );
      return { becameDifferent: box.service_active !== active, owner: box.owner_user_id, name: box.name, note };
    });
    if (changed?.becameDifferent && changed.owner) {
      await this.notifications
        .notify([changed.owner], {
          type: active ? 'box_service_opened' : 'box_service_closed',
          data: { box_id: boxId, box_name: changed.name, reason: changed.note ?? '' },
          link: '/home',
          tag: `service-${boxId}`,
        })
        .catch(() => undefined);
    }
    return { box_id: boxId, service_active: active };
  }

  /**
   * ยกเลิกการผูกตู้ (ขายบ้าน / ย้ายออก) — ตู้ไม่ถูกลบ ประวัติเก่ายังอยู่ · ตู้กลับเป็น "ยังไม่ผูก":
   * ล้างเจ้าของ/บ้านเลขที่/ย่าน/ชื่อ · ถอดออกจากทุกโซน · ออก QR เปิดใช้ตู้ใบใหม่ให้เจ้าของคนใหม่ (QR หน้าตู้ที่ติดอยู่ใช้ต่อได้)
   * มี SOS ค้างอยู่ → 409 ต้องปิดเคสก่อน · บันทึกใน data_access_log_tb · แจ้งเจ้าของเดิม
   * ล้างค่าที่แอดมินตั้งเฉพาะตู้ด้วย (ตู้ใหม่ = ใช้ค่ากลาง) · resetWifi = สั่งตู้ลืม Wi-Fi แล้วเปิดโหมดตั้งค่า (คำสั่ง wifi_reset เดียวกับที่เจ้าของบ้านกด)
   * ตู้ยังจำรหัสตู้/รหัสลับ จึงกลับมาคุยกับเซิร์ฟเวอร์ได้เมื่อตั้ง Wi-Fi ใหม่ ไม่ต้องต่อสาย
   */
  async unbind(
    boxId: string,
    reason: string,
    adminId: string,
    resetWifi = false,
    /** ตั้งค่า = เจ้าของยกเลิกเอง: ต้องเป็นตู้ของคนนี้ ไม่งั้น 404 · ไม่แจ้งเจ้าของ (เขาทำเอง) แต่แจ้งแอดมินแทน */
    byOwner?: string,
  ): Promise<{ box_id: string; qr: ReissuedQr; wifi_reset: boolean; ap_name: string }> {
    const out = await withTx(this.pool, async (db) => {
      const box = await this.load(db, boxId);
      if (byOwner !== undefined && box.owner_user_id !== byOwner) throw new NotFoundException();
      if (!box.owner_user_id) throw new ConflictException({ code: 'BOX_NOT_BOUND', message: 'this box has no owner' });
      const sos = await db.query(`SELECT 1 FROM app.sos_case_tb WHERE box_id = $1 AND status IN ('open','accepted')`, [boxId]);
      if (sos.rowCount) throw new ConflictException({ code: 'SOS_OPEN', message: 'close the open SOS of this box first' });
      await db.query(
        `UPDATE app.box_tb SET owner_user_id = NULL, name = NULL, house_no = NULL, area = NULL, bound_date = NULL,
           address_line = NULL, subdistrict = NULL, district = NULL, province = NULL, lat = NULL, lng = NULL,
           config_override = '{}'::jsonb, offline_notified_date = NULL,
           technician_user_id = NULL, technician_expire_date = NULL,
           wifi_reset_requested_date = CASE WHEN $2::boolean THEN now() ELSE NULL END,
           wifi_reset_requested_by = CASE WHEN $2::boolean THEN $3 ELSE NULL END
         WHERE box_id = $1`,
        [boxId, resetWifi, adminId],
      );
      await db.query(`DELETE FROM app.zone_box_tb WHERE box_id = $1`, [boxId]);
      // คำขอเข้าโซนที่ค้างเป็นของเจ้าของเดิม — เจ้าของใหม่ต้องไม่เห็น
      await db.query(
        `UPDATE app.zone_box_request_tb SET status = 'cancelled', decided_by = $2, decided_date = now() WHERE box_id = $1 AND status = 'pending'`,
        [boxId, adminId],
      );
      // งานช่างที่ยังเปิดอยู่เป็นของเจ้าของเดิม — ปิดอัตโนมัติ ไม่งั้นเจ้าของใหม่จะติด unique open request
      await db.query(
        `UPDATE app.technician_request_tb
         SET status = 'done',
             admin_note = CASE WHEN admin_note IS NULL OR admin_note = '' THEN 'ปิดอัตโนมัติเมื่อคืนตู้'
                               ELSE admin_note || ' · ปิดอัตโนมัติเมื่อคืนตู้' END
         WHERE box_id = $1 AND status IN ('open','scheduled')`,
        [boxId],
      );
      // QR เปิดใช้ตู้ใบเก่าถูกใช้ไปแล้ว — ใบที่ยังไม่ใช้ (ถ้ามี) ยกเลิกก่อนออกใบใหม่
      await db.query(`UPDATE app.box_qr_code_tb SET status = 'revoked', revoked_date = now() WHERE box_id = $1 AND slot = 'activate' AND status = 'active'`, [boxId]);
      const qr = await this.issueQr(db, boxId, 'activate');
      await db.query(
        `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, $3)`,
        [adminId, boxId, ['box_unbound', ...(byOwner !== undefined ? ['by_owner'] : []), ...(resetWifi ? ['wifi_reset_requested'] : []), `reason:${reason.slice(0, 200)}`]],
      );
      return { qr, owner: box.owner_user_id, name: box.name };
    });
    if (byOwner === undefined) {
      await this.notifications
        .notify([out.owner], { type: 'box_unbound', data: { box_id: boxId, box_name: out.name }, link: '/home', tag: `unbound-${boxId}` })
        .catch(() => undefined);
    } else {
      // เจ้าของปล่อยตู้เอง — แอดมินต้องรู้ (ช่างอาจต้องไปรีเซ็ต Wi-Fi/ออก QR ให้เจ้าของใหม่)
      const { rows } = await this.pool.query<{ user_id: string }>(
        `SELECT r.user_id FROM app.user_role_tb r JOIN app.user_tb u ON u.user_id = r.user_id
         WHERE r.role = 'admin' AND r.status = 'active' AND u.status = 'active' AND u.deleted_date IS NULL`,
      );
      await this.notifications
        .notify(rows.map((r) => r.user_id), {
          type: 'box_released',
          data: { box_id: boxId, box_name: out.name, wifi_reset: resetWifi },
          link: `/admin/boxes/detail?id=${encodeURIComponent(boxId)}`,
          tag: `released-${boxId}`,
        })
        .catch(() => undefined);
    }
    if (resetWifi) this.hub.wake(boxId);
    return { box_id: boxId, qr: out.qr, wifi_reset: resetWifi, ap_name: setupApName(boxId) };
  }

  /**
   * เจ้าของยกเลิกการผูกตู้เอง (ขายบ้าน/ย้ายออก/ลบบัญชี) — ใช้ตรรกะเดียวกับแอดมิน (ล้างข้อมูลบ้าน ถอดจากโซน ปิดงานช่างค้าง ออก QR เปิดใช้ใบใหม่)
   * ต่างกัน: ไม่คืน QR ใหม่ให้เจ้าของ (เป็นของเจ้าของคนใหม่/ช่าง) · `resetWifi` ค่าเริ่มต้น = ลืม Wi-Fi เพื่อไม่ให้เจ้าของใหม่ใช้ Wi-Fi บ้านเดิม
   */
  async releaseByOwner(ownerId: string, boxId: string, resetWifi: boolean): Promise<{ box_id: string; wifi_reset: boolean }> {
    const r = await this.unbind(boxId, 'เจ้าของยกเลิกการผูกเอง', ownerId, resetWifi, ownerId);
    return { box_id: r.box_id, wifi_reset: r.wifi_reset };
  }

  /** ทดสอบเสียง buzzer — ตู้ที่ออนไลน์รับทันที (ปลุก long-poll) · ไม่รับใน 2 นาที = หมดอายุ */
  async requestBeep(boxId: string, pattern: BeepPattern, adminId: string): Promise<{ pattern: BeepPattern; expires_in_s: number }> {
    const { rowCount } = await this.pool.query(
      `UPDATE app.box_tb SET beep_pattern = $2, beep_requested_date = now(), beep_requested_by = $3 WHERE box_id = $1`,
      [boxId, pattern, adminId],
    );
    if (!rowCount) throw new NotFoundException();
    this.hub.wake(boxId);
    return { pattern, expires_in_s: BEEP_TTL_S };
  }

  /** สั่งตู้ลืม Wi-Fi แล้วกลับโหมดตั้งค่า (ตู้ที่ยังไม่ผูก หรือผูกแล้วแต่ต้องแก้ Wi-Fi แทนเจ้าของ) — ตู้ต้องออนไลน์ถึงจะรับ · หมดอายุ 24 ชม. */
  async requestWifiReset(boxId: string, adminId: string): Promise<{ ap_name: string }> {
    const { rowCount } = await this.pool.query(
      `UPDATE app.box_tb SET wifi_reset_requested_date = now(), wifi_reset_requested_by = $2 WHERE box_id = $1`,
      [boxId, adminId],
    );
    if (!rowCount) throw new NotFoundException();
    await this.pool.query(`INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, '{wifi_reset_requested}')`, [adminId, boxId]);
    this.hub.wake(boxId);
    return { ap_name: setupApName(boxId) };
  }

  /** กลับสแตนบาย: ตู้รับตอน long-poll / boot / report แล้วถือ long-poll ตลอด (รอสแกน QR) · ไม่รับใน 10 นาที = หมดอายุ */
  async requestStandby(boxId: string, adminId: string): Promise<{ expires_in_s: number }> {
    const { rowCount } = await this.pool.query(
      `UPDATE app.box_tb SET standby_requested_date = now(), standby_requested_by = $2 WHERE box_id = $1`,
      [boxId, adminId],
    );
    if (!rowCount) throw new NotFoundException();
    await this.pool.query(`INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, '{standby_requested}')`, [adminId, boxId]);
    this.hub.wake(boxId);
    return { expires_in_s: STANDBY_TTL_S };
  }

  /** ยกเลิกคำสั่ง "ลืม Wi-Fi" ที่ตู้ยังไม่ได้รับ (กดผิด) — ตู้รับไปแล้วยกเลิกไม่ได้ */
  async cancelWifiReset(boxId: string, adminId: string): Promise<void> {
    const { rowCount } = await this.pool.query(
      `UPDATE app.box_tb SET wifi_reset_requested_date = NULL, wifi_reset_requested_by = NULL WHERE box_id = $1 AND wifi_reset_requested_date IS NOT NULL`,
      [boxId],
    );
    if (!rowCount) {
      await this.load(this.pool, boxId); // ไม่มีตู้ = 404
      return;
    }
    await this.pool.query(
      `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, '{wifi_reset_cancelled}')`,
      [adminId, boxId],
    );
  }

  async remove(boxId: string, adminId: string): Promise<{ box_id: string; deleted: true }> {
    return withTx(this.pool, async (db) => {
      await this.load(db, boxId);
      if (!(await this.canDelete(db, boxId, true))) {
        throw new ConflictException({
          code: 'BOX_NOT_DELETABLE',
          message: 'Only an unused, never-connected box with no activity can be deleted',
        });
      }
      await db.query(
        `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields)
         VALUES ($1, 'box', $2, '{box_deleted}')`,
        [adminId, boxId],
      );
      await db.query(`DELETE FROM app.box_qr_reissue_request_tb WHERE box_id = $1`, [boxId]);
      await db.query(`DELETE FROM app.box_nonce_tb WHERE box_id = $1`, [boxId]);
      await db.query(`DELETE FROM app.box_qr_code_tb WHERE box_id = $1`, [boxId]);
      await db.query(`DELETE FROM app.box_tb WHERE box_id = $1`, [boxId]);
      return { box_id: boxId, deleted: true };
    });
  }

  async reissueQr(boxId: string, slots: (1 | 2)[], requestId: string, adminId: string): Promise<{ box_id: string; qr: ReissuedQr[] }> {
    return withTx(this.pool, async (db) => {
      await this.load(db, boxId);
      await db.query(`SELECT box_id FROM app.box_tb WHERE box_id = $1 FOR UPDATE`, [boxId]);
      const normalizedSlots = [...new Set(slots)].sort((a, b) => a - b);
      const { rows: previous } = await db.query<{
        slots: string[];
        response: { box_id: string; qr: ReissuedQr[] };
      }>(
        `SELECT slots, response FROM app.box_qr_reissue_request_tb WHERE box_id = $1 AND request_id = $2`,
        [boxId, requestId],
      );
      if (previous[0]) {
        if (previous[0].slots.join(',') !== normalizedSlots.join(',')) {
          throw new ConflictException({ code: 'IDEMPOTENCY_KEY_REUSED', message: 'request_id was already used for different QR slots' });
        }
        return previous[0].response;
      }
      const qr: ReissuedQr[] = [];
      for (const slot of normalizedSlots) {
        await db.query(
          `UPDATE app.box_qr_code_tb SET status = 'revoked', revoked_date = now()
           WHERE box_id = $1 AND slot = $2 AND status = 'active'`,
          [boxId, String(slot)],
        );
        qr.push(await this.issueQr(db, boxId, slot));
      }
      const result = { box_id: boxId, qr };
      await db.query(
        `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields)
         VALUES ($1, 'box', $2, $3::text[])`,
        [adminId, boxId, normalizedSlots.map((slot) => `qr_reissue_${slot}`)],
      );
      await db.query(
        `INSERT INTO app.box_qr_reissue_request_tb (box_id, request_id, slots, response)
         VALUES ($1, $2, $3::text[], $4::jsonb)`,
        [boxId, requestId, normalizedSlots.map(String), JSON.stringify(result)],
      );
      return result;
    });
  }

  private async canDelete(db: Db, boxId: string, lock = false): Promise<boolean> {
    const lockClause = lock ? ' FOR UPDATE' : '';
    const { rows } = await db.query<{ can_delete: boolean }>(
      `SELECT (
         b.owner_user_id IS NULL
         AND b.last_seen_date IS NULL
         AND b.last_poll_date IS NULL
         AND EXISTS (SELECT 1 FROM app.box_qr_code_tb q WHERE q.box_id = b.box_id AND q.slot = 'activate' AND q.status = $2)
         AND NOT EXISTS (SELECT 1 FROM app.box_qr_code_tb q WHERE q.box_id = b.box_id AND q.slot = 'activate' AND q.status = $3)
         AND NOT EXISTS (SELECT 1 FROM app.zone_box_tb z WHERE z.box_id = b.box_id)
         AND NOT EXISTS (SELECT 1 FROM app.box_report_tb r WHERE r.box_id = b.box_id)
         AND NOT EXISTS (SELECT 1 FROM app.box_job_tb j WHERE j.box_id = b.box_id)
         AND NOT EXISTS (SELECT 1 FROM app.scan_log_tb s WHERE s.box_id = b.box_id)
         AND NOT EXISTS (SELECT 1 FROM app.inspection_tb i WHERE i.box_id = b.box_id)
         AND NOT EXISTS (SELECT 1 FROM app.delivery_tb d WHERE d.box_id = b.box_id)
         AND NOT EXISTS (SELECT 1 FROM app.sos_case_tb c WHERE c.box_id = b.box_id)
         AND NOT EXISTS (SELECT 1 FROM app.technician_request_tb t WHERE t.box_id = b.box_id)
         AND NOT EXISTS (
           SELECT 1 FROM app.qr_issue_case_tb c
           JOIN app.box_qr_code_tb q ON q.box_qr_code_id = c.box_qr_code_id
           WHERE q.box_id = b.box_id
         )
       ) AS can_delete
       FROM app.box_tb b WHERE b.box_id = $1${lockClause}`,
      [boxId, UNUSED_ACTIVATION_STATUS, CONSUMED_ACTIVATION_STATUS],
    );
    return rows[0]?.can_delete ?? false;
  }

  /** งานทดสอบ: ปลุกตู้ → ไฟ + กล้อง → อ่าน QR อะไรก็ได้ (ช่างทดสอบหลังติดตั้ง · วัดเวลา "ได้งาน → ready") */
  /**
   * รหัสลับประจำตู้อีกครั้ง (ไว้เขียนลงบอร์ดใหม่ / เปลี่ยนบอร์ด) — คิดจาก BOX_MASTER_KEY เสมอ ไม่ได้เก็บไว้
   * ทุกครั้งที่เปิดดูบันทึกลง data_access_log_tb (ใคร · ตู้ไหน · เมื่อไหร่)
   */
  async revealSecret(boxId: string, adminId: string): Promise<{ box_id: string; device_secret: string }> {
    return withTx(this.pool, async (db) => {
      await this.load(db, boxId);
      await db.query(
        `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, '{device_secret}')`,
        [adminId, boxId],
      );
      return { box_id: boxId, device_secret: deviceSecret(this.config.get('BOX_MASTER_KEY', { infer: true }), boxId) };
    });
  }

  /** สถานะโหมดดูภาพสดตอนตรวจจริง (หน้า D04) */
  async liveView(boxId: string): Promise<{ active: boolean; expires_at: string | null }> {
    await this.load(this.pool, boxId);
    const until = this.preview.liveExpiresAt(boxId);
    return { active: !!until, expires_at: until?.toISOString() ?? null };
  }

  /**
   * เปิด/ปิดโหมดดูภาพสดตอนเจ้าหน้าที่ตรวจจริง (✅ ผู้ใช้สั่ง 2026-11-19) — เปิดได้ครั้งละ 15 นาที ภาพอยู่ในหน่วยความจำ ไม่เก็บ
   * บันทึกทุกครั้งที่เปิด/ปิดใน data_access_log_tb (ใคร · ตู้ไหน · เมื่อไหร่)
   */
  async setLiveView(boxId: string, on: boolean, adminId: string): Promise<{ active: boolean; expires_at: string | null }> {
    await this.load(this.pool, boxId);
    await this.pool.query(`INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, $3)`, [
      adminId,
      boxId,
      [on ? 'live_view_on' : 'live_view_off'],
    ]);
    if (on) this.preview.enableLive(boxId);
    else this.preview.disableLive(boxId);
    return this.liveView(boxId);
  }

  async createTestJob(boxId: string, adminId: string): Promise<JobDto> {
    await this.load(this.pool, boxId);
    const id = await this.jobs.create(boxId, 'test', adminId);
    return this.jobs.view(boxId, id);
  }

  async testJob(boxId: string, jobId: string): Promise<JobDto> {
    return this.jobs.view(boxId, jobId);
  }

  /** มอบหมายตู้ให้ช่าง 1 คน (แทนคนเดิม) หมดเองใน 7 วัน · userId = null → ถอน · บันทึกใน data_access_log_tb */
  async assignTechnician(boxId: string, userId: string | null, adminId: string): Promise<{ technician: AdminBoxDetail['technician'] }> {
    await withTx(this.pool, async (db) => {
      await this.load(db, boxId);
      if (userId !== null) {
        const ok = await db.query(
          `SELECT 1 FROM app.user_tb u JOIN app.user_role_tb r ON r.user_id = u.user_id AND r.role = 'technician' AND r.status = 'active'
           WHERE u.user_id = $1 AND u.status = 'active' AND u.deleted_date IS NULL`,
          [userId],
        );
        if (!ok.rowCount) throw new AppError(HttpStatus.BAD_REQUEST, 'TECHNICIAN_INVALID', 'this account is not an active technician');
      }
      await db.query(
        `UPDATE app.box_tb SET technician_user_id = $2::text,
           technician_expire_date = CASE WHEN $2::text IS NULL THEN NULL ELSE now() + make_interval(days => $3) END
         WHERE box_id = $1`,
        [boxId, userId, TECHNICIAN_ASSIGN_DAYS],
      );
      await db.query(`INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, $3)`, [
        adminId,
        boxId,
        userId === null ? ['technician_removed'] : ['technician_assigned', `technician:${userId}`],
      ]);
    });
    return { technician: await this.technicianOf(boxId) };
  }

  /** ผูก/ถอดตู้กับสถานที่ของแพ็กเกจจุดตรวจ (D-07) — admin เท่านั้น */
  async assignSite(boxId: string, siteId: string | null, adminId: string): Promise<{ site_id: string | null }> {
    await withTx(this.pool, async (db) => {
      await this.load(db, boxId);
      if (siteId !== null) {
        const site = await db.query(`SELECT 1 FROM app.tour_site_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`, [siteId]);
        if (!site.rowCount) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'site not found');
      }
      await db.query(`UPDATE app.box_tb SET tour_site_id = $2 WHERE box_id = $1`, [boxId, siteId]);
      await db.query(`INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields) VALUES ($1, 'box', $2, $3)`, [
        adminId,
        boxId,
        siteId === null ? ['site_removed'] : ['site_assigned', `site:${siteId}`],
      ]);
    });
    return { site_id: siteId };
  }

  /** ตู้ที่ช่างคนนี้ได้รับมอบหมายและยังไม่หมดอายุ (กรองใน SQL) — คืนเฉพาะฟิลด์ที่ช่างเห็นได้ */
  async assignedTo(userId: string, boxId?: string): Promise<TechnicianBoxRow[]> {
    const { rows } = await this.pool.query<BoxRow & { technician_expire_date: Date }>(
      `SELECT ${BOX_COLS}, technician_expire_date FROM app.box_tb
       WHERE technician_user_id = $1 AND technician_expire_date > now() AND ($2::text IS NULL OR box_id = $2)
       ORDER BY box_id`,
      [userId, boxId ?? null],
    );
    if (!rows.length) return [];
    const status = await this.configs.statusOf(rows);
    return rows.map((r) => ({
      id: r.box_id,
      house_no: r.house_no,
      bound: r.owner_user_id !== null,
      status: status.get(r.box_id)!,
      last_seen_at: iso(r.last_seen_date),
      fw: r.fw ?? null,
      assigned_until: r.technician_expire_date.toISOString(),
    }));
  }

  // ── ภายใน ─────────────────────────────────────────────────────────────

  private async technicianOf(boxId: string): Promise<AdminBoxDetail['technician']> {
    const { rows } = await this.pool.query<{ user_id: string; display_name: string; technician_expire_date: Date }>(
      `SELECT u.user_id, u.display_name, b.technician_expire_date
       FROM app.box_tb b
       JOIN app.user_tb u ON u.user_id = b.technician_user_id AND u.status = 'active' AND u.deleted_date IS NULL
       JOIN app.user_role_tb r ON r.user_id = u.user_id AND r.role = 'technician' AND r.status = 'active'
       WHERE b.box_id = $1 AND b.technician_expire_date > now()`,
      [boxId],
    );
    const t = rows[0];
    return t ? { id: t.user_id, display_name: t.display_name, expires_at: t.technician_expire_date.toISOString() } : null;
  }

  private async load(db: Db, boxId: string): Promise<BoxRow> {
    const { rows } = await db.query<BoxRow>(`SELECT ${BOX_COLS} FROM app.box_tb WHERE box_id = $1`, [boxId]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  private row(r: BoxRow, status: BoxStatus): AdminBoxRow {
    return {
      id: r.box_id,
      house_no: r.house_no,
      name: r.name,
      bound: r.owner_user_id !== null,
      status,
      last_seen_at: iso(r.last_seen_date),
      last_poll_at: iso(r.last_poll_date),
      fw: r.fw,
      fw_target: r.fw_target,
      // ตู้ต้องใช้เวลาเขียนไฟล์ + รีบูต + รายงานเวอร์ชันใหม่ → เตือนเมื่อโหลดไปแล้วเกิน FW_INSTALL_GRACE_MS ยังไม่เปลี่ยน
      fw_stuck:
        r.fw_target !== null && r.fw_target_fetched_date !== null && r.fw !== r.fw_target && Date.now() - r.fw_target_fetched_date.getTime() > FW_INSTALL_GRACE_MS,
      wifi_reset: {
        status: r.wifi_reset_requested_date
          ? Date.now() - r.wifi_reset_requested_date.getTime() > WIFI_RESET_TTL_H * 3_600_000
            ? 'expired'
            : 'pending'
          : r.wifi_reset_done_date
            ? 'done'
            : null,
        ap_name: setupApName(r.box_id),
        requested_at: r.wifi_reset_requested_date?.toISOString() ?? null,
        done_at: r.wifi_reset_done_date?.toISOString() ?? null,
      },
      buzzer: {
        status: r.beep_requested_date
          ? Date.now() - r.beep_requested_date.getTime() > BEEP_TTL_S * 1000
            ? 'expired'
            : 'pending'
          : r.beep_done_date
            ? 'done'
            : null,
        pattern: r.beep_pattern,
        requested_at: r.beep_requested_date?.toISOString() ?? null,
        done_at: r.beep_done_date?.toISOString() ?? null,
      },
      standby: {
        status: r.standby_requested_date
          ? Date.now() - r.standby_requested_date.getTime() > STANDBY_TTL_S * 1000
            ? 'expired'
            : 'pending'
          : r.standby_done_date
            ? 'done'
            : null,
        requested_at: r.standby_requested_date?.toISOString() ?? null,
        done_at: r.standby_done_date?.toISOString() ?? null,
      },
    };
  }

  private slot(s: string): QrSlot {
    return s === 'activate' ? 'activate' : (Number(s) as 1 | 2);
  }

  private qrUrl(slot: QrSlot, token: string): string {
    return `${this.config.get('PUBLIC_BASE_URL', { infer: true })}/${slot === 'activate' ? 'a' : 'b'}/${token}`;
  }

  /** ออก QR รุ่นแรก · รหัสพิมพ์/token ชนกัน (แทบไม่เกิด) → สุ่มใหม่ */
  private async issueQr(db: Db, boxId: string, slot: QrSlot): Promise<ReissuedQr> {
    const qrKey = this.config.get('QR_SIGNING_KEY', { infer: true });
    for (let i = 0; i < 10; i++) {
      const { rows: versions } = await db.query<{ version: number }>(
        `SELECT coalesce(max(version), 0) + 1 AS version
         FROM app.box_qr_code_tb
         WHERE box_id = $1
           AND (($2 = 'activate' AND slot = 'activate') OR ($2 <> 'activate' AND slot IN ('1','2')))` ,
        [boxId, String(slot)],
      );
      const version = versions[0].version;
      const token = slot === 'activate' ? newActivateToken() : frontQrToken(qrKey, boxId, String(slot) as '1' | '2', version);
      const code = newPrintCode();
      const { rows } = await db.query<{ box_qr_code_id: string }>(
        `INSERT INTO app.box_qr_code_tb (box_id, slot, version, token, print_code)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING box_qr_code_id`,
        [boxId, String(slot), version, token, code],
      );
      if (rows[0]) return { id: rows[0].box_qr_code_id, slot, version, url: this.qrUrl(slot, token), print_code: showPrintCode(code) };
    }
    throw new Error(`could not issue a unique QR for ${boxId}`);
  }
}

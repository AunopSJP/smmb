import { PHOTO_KEEP_DAYS } from '../inspection/inspection-photo.service.js';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import pg from 'pg';
import { PG_POOL } from '../db/db.module.js';
import { minutesIntoWindow, SILENT_AFTER_MS, WINDOW_GRACE_MIN } from '../box/box-config.js';
import { BoxConfigService } from '../box/box-config.service.js';
import { PLAN_EXPIRING_DAYS } from '../auth/me.service.js';
import { DELETE_RECOVERY_DAYS } from '../auth/my-data.service.js';
import { withTx } from '../db/tx.js';
import { NotificationService } from '../push/notification.service.js';
import { TourRoundService } from '../tour/tour-round.service.js';
import { TourDigestService } from '../tour/tour-digest.service.js';
import { TourShiftService } from '../tour/tour-shift.service.js';
import { PlanService } from '../plan/plan.service.js';

const TICK_MS = 60_000;
/** ไม่มี long-poll เกินนี้ระหว่างเวลาตรวจ = ตู้หลุด (design §8) */
export const OFFLINE_AFTER_MS = 3 * 60_000;
/** QR หมดอายุ 12 เดือน — เตือนเมื่ออายุ ≥ 11 เดือน (design §8 ข้อ 6) */
const QR_EXPIRING_AFTER = '11 months';
/** ไม่มีใครสแกนใบหน้าตู้เกินนี้ ทั้งที่บ้านอยู่ในโซน → น่าสงสัย (design §8 ข้อ 4) */
const QR_UNSCANNED_AFTER = '2 days';
/** เคสสลับใบรอเจ้าของบ้าน: เตือนซ้ำทุกกี่วัน · รอครบกี่วันจึงแจ้งแอดมิน */
const QR_SWAP_REMIND_DAYS = 3;
const QR_SWAP_OVERDUE_DAYS = 7;
/** ตรวจสุขภาพ QR หลังจบเวลาตรวจ — 23:00 เวลาไทย */
const HEALTH_HOUR = 23;
/** เก็บ session ที่หมดอายุไว้กี่วันก่อนลบ */
const SESSION_KEEP = '30 days';
/** นโยบาย retention (ตรงกับข้อตกลง: log/แจ้งเตือน 1 ปี · ความปลอดภัย/รายงานตู้ 90 วัน) */
const LOG_KEEP = '365 days';
const SECURITY_LOG_KEEP = '90 days';
const REPORT_KEEP = '90 days';
const NOTIFICATION_KEEP = '365 days';
const DEVICE_KEEP = '365 days';
/** error ฝั่งผู้ใช้/5xx เก็บ 30 วันนับจากครั้งล่าสุด (D-30 · R1-A4) */
const CLIENT_ERROR_KEEP = '30 days';
/** พิกัดดิบของยาม (lat/lng/accuracy) เก็บ 90 วัน — ผล/เหตุผล/ระยะ/เวลาเก็บ 1 ปี (D-30 · R1-E13) */
const TOUR_COORD_KEEP_DAYS = 90;

const bangkokDay = (d: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(d);
const bangkokHour = (d: Date): number => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', hour12: false }).format(d));

/**
 * งานเบื้องหลัง (design §8) — รันตัวเดียวในโปรเซส (เหมือน JobHub · backend รันได้ตัวเดียว)
 * ทุกงานทำซ้ำได้ไม่เสียหาย (จำว่าแจ้งไปแล้วในคอลัมน์ `*_notified_date`) จึงปลอดภัยถ้ารีสตาร์ตกลางวัน
 * แจ้งเตือนล้มเหลวไม่ทำให้งานล้ม · งานหนึ่งล้มไม่ทำให้งานอื่นหยุด
 */
@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Scheduler');
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;
  private lastHourly = 0;
  private lastHealthDay = '';

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly configs: BoxConfigService,
    private readonly notifications: NotificationService,
    private readonly tourRounds: TourRoundService,
    private readonly shifts: TourShiftService,
    private readonly digest: TourDigestService,
    private readonly plans: PlanService,
  ) {}

  onModuleInit(): void {
    if (process.env.SCHEDULER === 'off') return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** ทุกนาที: ตู้หลุดระหว่างเวลาตรวจ · ทุกชั่วโมง: ตู้เงียบ + เคสสลับใบที่รอเจ้าของ + ล้างของหมดอายุ · วันละครั้งหลัง 23:00: สุขภาพ QR */
  async tick(now = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.safely('offline', () => this.watchOffline(now));
      await this.safely('tour-rounds', () => this.tourRounds.closeRounds(now));
      await this.safely('shift-close', () => this.shifts.autoClose(now));
      await this.safely('tour-digest', () => this.digest.run(now));
      if (now.getTime() - this.lastHourly >= 3600_000) {
        this.lastHourly = now.getTime();
        await this.safely('silent', () => this.watchSilent(now));
        await this.safely('cleanup', () => this.cleanup());
        await this.safely('anonymize', () => this.anonymizeDeleted());
        await this.safely('plans', () => this.watchPlans());
      await this.safely('plan-expiry', () => this.plans.revertExpired(now));
        await this.safely('addresses', () => this.watchAddresses());
        await this.safely('qr-swap', () => this.watchBackupSwaps(now));
      }
      if (bangkokHour(now) >= HEALTH_HOUR && this.lastHealthDay !== bangkokDay(now)) {
        this.lastHealthDay = bangkokDay(now);
        await this.safely('qr-health', () => this.checkQrHealth());
      }
    } finally {
      this.running = false;
    }
  }

  private async safely(name: string, fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      this.logger.error(`${name} failed: ${(err as Error).message}`);
    }
  }

  // ── ตู้หลุดระหว่างเวลาตรวจ ─────────────────────────────────────────────

  /**
   * ตู้ที่มีเจ้าของ เปิดบริการ อยู่ในเวลาตรวจเกิน 5 นาที แต่ไม่มี long-poll เกิน 3 นาที (หรือไม่เคย) → แจ้งเจ้าของบ้าน + แอดมิน ครั้งเดียวต่อช่วง
   * ออกนอกเวลาตรวจหรือตู้กลับมาถือ long-poll → ล้างเครื่องหมาย (รอบตรวจถัดไปแจ้งได้อีก)
   */
  async watchOffline(now = new Date()): Promise<number> {
    const { rows } = await this.pool.query<{
      box_id: string;
      name: string | null;
      owner_user_id: string;
      last_poll_date: Date | null;
      offline_notified_date: Date | null;
    }>(
      `SELECT box_id, name, owner_user_id, last_poll_date, offline_notified_date
       FROM app.box_tb WHERE owner_user_id IS NOT NULL AND service_active`,
    );
    if (!rows.length) return 0;
    const windows = await this.configs.windowsOf(rows.map((r) => r.box_id));
    const admins = await this.adminIds();
    // เงื่อนไขเดียวกับสถานะ "ตู้พัก" ที่แสดง
    const resting = await this.configs.restingBoxes(windows, now);
    let alerted = 0;
    for (const b of rows) {
      const into = minutesIntoWindow(windows.get(b.box_id) ?? [], now);
      const polling = b.last_poll_date !== null && now.getTime() - b.last_poll_date.getTime() <= OFFLINE_AFTER_MS;
      const down = into !== null && into >= WINDOW_GRACE_MIN && !polling;
      // ตู้พัก (ตรวจครบ หรือแจ้งว่าหลับหลังตรวจผ่าน) → ไม่ใช่ตู้หลุด · ไม่แจ้ง
      if (down && resting.has(b.box_id)) continue;
      if (!down) {
        if (b.offline_notified_date && (into === null || polling)) {
          await this.pool.query(`UPDATE app.box_tb SET offline_notified_date = NULL WHERE box_id = $1`, [b.box_id]);
        }
        continue;
      }
      if (b.offline_notified_date) continue;
      await this.pool.query(`UPDATE app.box_tb SET offline_notified_date = now() WHERE box_id = $1`, [b.box_id]);
      const data = { box_id: b.box_id, box_name: b.name };
      await this.notifications.notify([b.owner_user_id], { type: 'box_offline', data, link: `/home/history/offline?box=${encodeURIComponent(b.box_id)}`, tag: `offline-${b.box_id}` }).catch(this.warn);
      await this.notifications.notify(admins, { type: 'box_offline', data, link: `/admin/boxes/detail?id=${b.box_id}`, tag: `offline-${b.box_id}` }).catch(this.warn);
      alerted++;
    }
    return alerted;
  }

  // ── ตู้เงียบ ──────────────────────────────────────────────────────────

  /** ตู้ที่เคยติดต่อแล้วเงียบเกิน 26 ชม. → แจ้งแอดมินครั้งเดียว · กลับมาติดต่อ → ล้างเครื่องหมาย */
  async watchSilent(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - SILENT_AFTER_MS);
    await this.pool.query(`UPDATE app.box_tb SET silent_notified_date = NULL WHERE silent_notified_date IS NOT NULL AND last_seen_date > $1`, [cutoff]);
    const { rows } = await this.pool.query<{ box_id: string }>(
      `UPDATE app.box_tb SET silent_notified_date = now()
       WHERE service_active AND owner_user_id IS NOT NULL AND last_seen_date IS NOT NULL AND last_seen_date <= $1 AND silent_notified_date IS NULL
       RETURNING box_id`,
      [cutoff],
    );
    if (!rows.length) return 0;
    const admins = await this.adminIds();
    for (const r of rows) {
      await this.notifications.notify(admins, { type: 'box_silent_26h', data: { box_id: r.box_id }, link: `/admin/boxes/detail?id=${r.box_id}`, tag: `silent-${r.box_id}` }).catch(this.warn);
    }
    return rows.length;
  }

  // ── ที่อยู่บ้านไม่ครบ ───────────────────────────────────────────────────

  /**
   * บ้านเก่าที่ยังไม่มีที่อยู่ / ชื่อพื้นที่ไม่ตรงตารางกลาง / ไม่มีหมุด → แจ้งเจ้าของครั้งเดียวต่อตู้ให้ไปกรอกใหม่
   * (ถ้าแก้ครบแล้วทีหลังไม่แจ้งอีก · เพิ่มบ้านเข้าโซนไม่ได้จนกว่าจะครบ)
   */
  async watchAddresses(): Promise<number> {
    const { rows } = await this.pool.query<{ box_id: string; owner_user_id: string }>(
      `UPDATE app.box_tb b SET address_notified_date = now()
       WHERE b.owner_user_id IS NOT NULL AND b.address_notified_date IS NULL
         AND NOT (coalesce(b.address_line, '') <> '' AND b.lat IS NOT NULL AND app.place_standard(b.province, b.district, b.subdistrict))
       RETURNING b.box_id, b.owner_user_id`,
    );
    for (const r of rows) {
      await this.notifications.notify([r.owner_user_id], { type: 'address_incomplete', data: { box_id: r.box_id }, link: '/home/settings', tag: `address-${r.box_id}` }).catch(this.warn);
    }
    return rows.length;
  }

  // ── แพ็กเกจใกล้หมดอายุ ─────────────────────────────────────────────────

  /** แพ็กเกจที่จะหมดอายุใน 7 วัน → แจ้งเจ้าของบ้านครั้งเดียวต่อช่วงแพ็ก (SOS/ตรวจตู้ไม่ขึ้นกับแพ็ก — แจ้งไว้เฉยๆ) */
  async watchPlans(): Promise<number> {
    const { rows } = await this.pool.query<{ user_id: string; days: number }>(
      `UPDATE app.user_plan_tb SET expiring_notified_date = now()
       WHERE end_date IS NOT NULL AND end_date > now() AND end_date <= now() + make_interval(days => $1) AND expiring_notified_date IS NULL
       RETURNING user_id, greatest(1, ceil(extract(epoch FROM end_date - now()) / 86400))::int AS days`,
      [PLAN_EXPIRING_DAYS],
    );
    for (const r of rows) {
      await this.notifications.notify([r.user_id], { type: 'plan_expiring', data: { days: r.days }, link: '/home/settings', tag: 'plan-expiring' }).catch(this.warn);
    }
    return rows.length;
  }

  // ── สุขภาพ QR ─────────────────────────────────────────────────────────

  /**
   * ข้อที่ต้องคิดจากเวลา: อายุ ≥ 11 เดือน → expiring · บ้านอยู่ในโซนแต่ไม่มีใครสแกนใบหน้าตู้เกิน 2 วัน → suspicious
   * (ข้ออื่นติดธงทันทีตอนเกิดเหตุใน InspectionService / RiderService) แล้วแจ้งแอดมินรวมครั้งเดียวว่ามี QR ไม่ปกติกี่ใบ
   */
  async checkQrHealth(): Promise<number> {
    await this.pool.query(
      `UPDATE app.box_qr_code_tb
       SET health = 'expiring', health_reasons = array_append(health_reasons, 'age_11m')
       WHERE status = 'active' AND slot IN ('1','2') AND health = 'ok' AND created_date <= now() - $1::interval`,
      [QR_EXPIRING_AFTER],
    );
    await this.pool.query(
      `UPDATE app.box_qr_code_tb q
       SET health = 'suspicious', health_reasons = array_append(health_reasons, 'not_scanned_2d')
       WHERE q.status = 'active' AND q.slot = '1' AND q.health = 'ok'
         AND coalesce(q.last_scanned_date, q.created_date) <= now() - $1::interval
         AND EXISTS (SELECT 1 FROM app.zone_box_tb zb
                     JOIN app.zone_tb z ON z.zone_id = zb.zone_id AND z.deleted_date IS NULL
                     JOIN app.agency_tb a ON a.agency_id = z.agency_id AND a.status = 'approved'
                     WHERE zb.box_id = q.box_id)`,
      [QR_UNSCANNED_AFTER],
    );
    await this.pool.query(`UPDATE app.box_qr_code_tb SET health_notified_date = NULL WHERE health = 'ok' AND health_notified_date IS NOT NULL`);
    const { rows } = await this.pool.query<{ box_qr_code_id: string }>(
      `UPDATE app.box_qr_code_tb SET health_notified_date = now()
       WHERE status = 'active' AND slot IN ('1','2') AND health <> 'ok' AND health_notified_date IS NULL
       RETURNING box_qr_code_id`,
    );
    if (rows.length) {
      await this.notifications.notify(await this.adminIds(), { type: 'qr_health', data: { count: rows.length }, link: '/admin/qr', tag: 'qr-health' }).catch(this.warn);
    }
    return rows.length;
  }

  // ── เคสสลับใบ QR สำรองที่รอเจ้าของบ้าน ─────────────────────────────────

  /**
   * เคส `owner_notified`: เตือนเจ้าของบ้านทุก 3 วัน · รอครบ 7 วันแจ้งแอดมินครั้งเดียว (ไม่ส่งช่างเอง)
   * เคสพ้นขั้นรอเจ้าของ หรือใบหน้าตู้ของเคสถูกเปลี่ยนไปแล้ว → ไม่เตือน
   */
  async watchBackupSwaps(now = new Date()): Promise<{ reminded: number; overdue: number }> {
    const waiting = `c.box_qr_code_id = q.box_qr_code_id AND c.fix = 'swap' AND c.status = 'owner_notified' AND q.status = 'active'`;
    const { rows: due } = await this.pool.query<{ box_id: string; owner_user_id: string; house_no: string }>(
      `UPDATE app.qr_issue_case_tb c SET owner_reminded_date = $1
       FROM app.box_qr_code_tb q JOIN app.box_tb b ON b.box_id = q.box_id
       WHERE ${waiting} AND b.owner_user_id IS NOT NULL
         AND coalesce(c.owner_reminded_date, c.owner_notified_date, c.created_date) <= $1::timestamptz - make_interval(days => $2::int)
       RETURNING q.box_id, b.owner_user_id, coalesce(b.house_no, '') AS house_no`,
      [now, QR_SWAP_REMIND_DAYS],
    );
    for (const r of due) {
      const data = { box_id: r.box_id, house_no: r.house_no };
      await this.notifications.notify([r.owner_user_id], { type: 'swap_backup_qr', data, link: '/home', tag: `qr-swap-${r.box_id}` }).catch(this.warn);
    }

    const { rows: late } = await this.pool.query<{ box_id: string }>(
      `UPDATE app.qr_issue_case_tb c SET admin_overdue_notified_date = $1
       FROM app.box_qr_code_tb q
       WHERE ${waiting} AND c.admin_overdue_notified_date IS NULL
         AND coalesce(c.owner_notified_date, c.created_date) <= $1::timestamptz - make_interval(days => $2::int)
       RETURNING q.box_id`,
      [now, QR_SWAP_OVERDUE_DAYS],
    );
    if (late.length) {
      const admins = await this.adminIds();
      for (const r of late) {
        const data = { box_id: r.box_id, days: QR_SWAP_OVERDUE_DAYS };
        await this.notifications.notify(admins, { type: 'qr_swap_overdue', data, link: '/admin/qr', tag: `qr-swap-overdue-${r.box_id}` }).catch(this.warn);
      }
    }
    return { reminded: due.length, overdue: late.length };
  }

  // ── ล้างของหมดอายุ ─────────────────────────────────────────────────────

  /** session ที่หมดอายุ/ถูกเพิกถอนเกิน 30 วัน (nonce ของตู้ล้างเองใน BoxAuthGuard · ใบส่งของไรเดอร์เป็นลายเซ็น ไม่มีแถว) */
  async cleanup(): Promise<number> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // เปิดทางลบเฉพาะรอบ retention นี้ (trigger ยังกันการลบปกติจากแอป)
      await client.query(`SET LOCAL app.allow_log_purge = 'on'`);
      const run = async (sql: string, args: unknown[] = []): Promise<number> => {
        const r = await client.query(sql, args);
        return r.rowCount ?? 0;
      };
      let total = 0;
      total += await run(`DELETE FROM app.session_tb WHERE expire_date < now() - $1::interval OR revoked_date < now() - $1::interval`, [SESSION_KEEP]);
      // รูปยืนยันตัวเจ้าหน้าที่เก็บ 30 วัน
      total += await run(`DELETE FROM app.inspection_photo_tb WHERE created_date < now() - make_interval(days => $1)`, [PHOTO_KEEP_DAYS]);
      total += await run(`DELETE FROM app.scan_log_tb WHERE created_date < now() - $1::interval`, [LOG_KEEP]);
      // E13: พิกัดดิบยามเก็บ 90 วัน — ล้างเฉพาะ lat/lng/accuracy (trigger ยอมเฉพาะสามคอลัมน์นี้)
      await run(
        `UPDATE app.tour_scan_log_tb SET lat = NULL, lng = NULL, accuracy_m = NULL
         WHERE created_date < now() - make_interval(days => $1)
           AND (lat IS NOT NULL OR lng IS NOT NULL OR accuracy_m IS NOT NULL)`,
        [TOUR_COORD_KEEP_DAYS],
      );
      // แพ็กเกจจุดตรวจ — ลบ issue ก่อนเพราะ FK ไปที่ scan log
      total += await run(
        `DELETE FROM app.tour_issue_tb WHERE tour_scan_log_id IN (
           SELECT tour_scan_log_id FROM app.tour_scan_log_tb WHERE created_date < now() - $1::interval)`,
        [LOG_KEEP],
      );
      total += await run(`DELETE FROM app.tour_scan_log_tb WHERE created_date < now() - $1::interval`, [LOG_KEEP]);
      total += await run(`DELETE FROM app.tour_round_tb WHERE created_date < now() - $1::interval`, [LOG_KEEP]);
      await run(`DELETE FROM app.plan_payment_slip_tb WHERE created_date < now() - $1::interval`, [LOG_KEEP]);
      await run(`UPDATE app.tour_guard_invite_tb SET status = 'expired', decided_date = now()
                 WHERE status = 'pending' AND expires_date < now()`);
      total += await run(`DELETE FROM app.data_access_log_tb WHERE created_date < now() - $1::interval`, [LOG_KEEP]);
      total += await run(`DELETE FROM app.notification_tb WHERE created_date < now() - $1::interval`, [NOTIFICATION_KEEP]);
      total += await run(`DELETE FROM app.box_auth_log_tb WHERE created_date < now() - $1::interval`, [SECURITY_LOG_KEEP]);
      total += await run(`DELETE FROM app.box_report_tb WHERE created_date < now() - $1::interval`, [REPORT_KEEP]);
      total += await run(`DELETE FROM app.user_device_tb WHERE last_seen_date < now() - $1::interval`, [DEVICE_KEEP]);
      total += await run(`DELETE FROM app.client_error_tb WHERE last_date < now() - $1::interval`, [CLIENT_ERROR_KEEP]);
      await client.query('COMMIT');
      return total;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  // ── ลบบัญชีโดยผู้ใช้เอง (api.md §3.2) ───────────────────────────────────

  /**
   * บัญชีที่ผู้ใช้ขอลบและพักครบ DELETE_RECOVERY_DAYS วัน → ซ่อนตัวตนถาวร
   * แทนที่ชื่อ/เบอร์/รหัสผ่าน/ข้อมูลส่วนตัว · ลบแจ้งเตือน เครื่อง session push รูปยืนยันตัว (ใบหน้า) การอยู่โซน
   * แถว log (scan/data access/terms/SOS/การตรวจ) คงอยู่ตามกฎข้อ 6 แต่ชี้ไปยังตัวตนที่ซ่อนแล้ว
   * ทำซ้ำได้ไม่เสียหาย (ข้ามแถวที่ anonymized_date มีค่า) · ทีละไม่เกิน 100 บัญชีต่อรอบ
   */
  async anonymizeDeleted(): Promise<number> {
    const { rows } = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.user_tb
       WHERE deleted_date IS NOT NULL AND anonymized_date IS NULL
         AND deleted_date <= now() - make_interval(days => $1::int)
       ORDER BY deleted_date LIMIT 100`,
      [DELETE_RECOVERY_DAYS],
    );
    let done = 0;
    for (const { user_id: userId } of rows) {
      const ok = await withTx(this.pool, async (db) => {
        // แอดมินอาจกู้ระหว่างรอ → ตรวจซ้ำหลังล็อกแถว
        const locked = await db.query(
          `SELECT 1 FROM app.user_tb WHERE user_id = $1 AND deleted_date IS NOT NULL AND anonymized_date IS NULL FOR UPDATE`,
          [userId],
        );
        if (!locked.rowCount) return false;
        await db.query(`SET LOCAL app.allow_log_purge = 'on'`);
        await db.query(
          `UPDATE app.user_tb SET
             name = 'ผู้ใช้ที่ลบแล้ว', display_name = 'ผู้ใช้ที่ลบแล้ว', house_no = NULL, area = NULL,
             address_line = NULL, subdistrict = NULL, district = NULL, province = NULL, house_lat = NULL, house_lng = NULL,
             emergency_name = NULL, emergency_phone = NULL, prefs = '{}'::jsonb, profile = '{}'::jsonb,
             phone = '00' || lpad(nextval('app.anon_phone_seq')::text, 8, '0'),
             password_hash = '!deleted', must_change_password = false, status = 'disabled',
             token_version = token_version + 1, anonymized_date = now()
           WHERE user_id = $1`,
          [userId],
        );
        await db.query(`DELETE FROM app.notification_tb WHERE user_id = $1`, [userId]);
        await db.query(`DELETE FROM app.user_device_tb WHERE user_id = $1`, [userId]);
        await db.query(`DELETE FROM app.session_tb WHERE user_id = $1`, [userId]);
        await db.query(`DELETE FROM app.push_subscription_tb WHERE user_id = $1`, [userId]);
        await db.query(`DELETE FROM app.inspection_photo_tb WHERE user_id = $1`, [userId]);
        await db.query(`DELETE FROM app.zone_officer_tb WHERE user_id = $1`, [userId]);
        await db.query(`UPDATE app.user_role_tb SET status = 'disabled' WHERE user_id = $1`, [userId]);
        await db.query(
          `UPDATE app.agency_member_tb SET status = 'disabled', is_head = false, "position" = NULL, staff_no = NULL WHERE user_id = $1`,
          [userId],
        );
        return true;
      });
      if (ok) done++;
    }
    if (done) this.logger.log(`anonymized ${done} deleted account(s)`);
    return done;
  }

  private async adminIds(): Promise<string[]> {
    const { rows } = await this.pool.query<{ user_id: string }>(
      `SELECT r.user_id FROM app.user_role_tb r JOIN app.user_tb u ON u.user_id = r.user_id
       WHERE r.role = 'admin' AND r.status = 'active' AND u.status = 'active' AND u.deleted_date IS NULL`,
    );
    return rows.map((r) => r.user_id);
  }

  private readonly warn = (err: Error): void => this.logger.error(`notification failed: ${err.message}`);
}

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';
import { DAY_MS, localDayStart, roundsForDay } from './rounds.js';
import { GUARD_SITES_SQL, isAssigned } from './tour-scope.js';
import { routeScheduleOf, scheduleOf, type RouteRow, type SiteRow } from './tour.types.js';

export interface ShiftJson {
  id: string;
  site_id: string;
  site_name: string;
  started_at: string;
  start_source: 'manual' | 'scan';
}

interface OpenShiftRow {
  tour_shift_id: string;
  tour_site_id: string;
  site_name: string;
  started_date: Date;
  start_source: 'manual' | 'scan';
}

/**
 * การเข้าเวร/ออกเวรของยาม (D-40 · R1-E5)
 * - สแกนครั้งแรก = เริ่มเวรอัตโนมัติ · เข้าเวรได้ครั้งละ 1 สถานที่
 * - ลืมออก → ปิดเองหลังรอบสุดท้ายของวันที่เริ่มเวร
 * - ไม่มีตารางเวร/สาย/ขาด — ที่เหลือเป็นข้อเสนอหลังนำร่อง
 */
@Injectable()
export class TourShiftService {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async current(userId: string): Promise<{ shift: ShiftJson | null }> {
    const row = await this.openShift(userId);
    return { shift: row ? this.toJson(row) : null };
  }

  /** เข้าเวรด้วยมือ · ซ้ำ = คืนเวรเดิม (idempotent) */
  async start(userId: string, siteId?: string, now = new Date()): Promise<ShiftJson> {
    const existing = await this.openShift(userId);
    if (existing) return this.toJson(existing);
    const site = await this.resolveSite(userId, siteId);
    const { rows } = await this.pool.query<{ tour_shift_id: string }>(
      `INSERT INTO app.tour_shift_tb (guard_user_id, tour_site_id, started_date, start_source)
       VALUES ($1,$2,$3,'manual')
       ON CONFLICT (guard_user_id) WHERE ended_date IS NULL DO NOTHING
       RETURNING tour_shift_id`,
      [userId, site, now],
    );
    if (!rows[0]) {
      const again = await this.openShift(userId);
      if (again) return this.toJson(again);
    }
    const created = await this.openShift(userId);
    if (!created) throw new AppError(HttpStatus.CONFLICT, 'SHIFT_START_FAILED', 'could not start the shift');
    return this.toJson(created);
  }

  async end(userId: string, now = new Date()): Promise<{ ok: true; ended: boolean }> {
    const { rowCount } = await this.pool.query(
      `UPDATE app.tour_shift_tb
       SET ended_date = $2, ended_by = $1, end_source = 'manual'
       WHERE guard_user_id = $1 AND ended_date IS NULL`,
      [userId, now],
    );
    await this.endSharedSessions(userId);
    return { ok: true, ended: (rowCount ?? 0) > 0 };
  }

  /**
   * D-19: session บนเครื่องกลางต้องหมดเมื่อจบกะ
   * ตัดเฉพาะ session ที่ `shared_device = true` — มือถือส่วนตัวของยามยังใช้งานต่อได้
   */
  private async endSharedSessions(userId: string): Promise<void> {
    await this.pool.query(`DELETE FROM app.session_tb WHERE user_id = $1 AND shared_device`, [userId]);
  }

  /** เรียกหลังสแกนที่สถานที่ซึ่งยามได้รับมอบหมาย — ไม่มีเวรเปิดอยู่ → เริ่มให้เอง */
  async autoStartOnScan(userId: string, siteId: string, now = new Date()): Promise<void> {
    if (await this.openShift(userId)) return;
    if (!(await isAssigned(this.pool, userId, siteId))) return;
    await this.pool.query(
      `INSERT INTO app.tour_shift_tb (guard_user_id, tour_site_id, started_date, start_source)
       VALUES ($1,$2,$3,'scan')
       ON CONFLICT (guard_user_id) WHERE ended_date IS NULL DO NOTHING`,
      [userId, siteId, now],
    );
  }

  /** เรียกจาก scheduler: ปิดเวรที่ลืมออกหลังรอบสุดท้ายของวันที่เริ่มเวรแล้ว */
  async autoClose(now = new Date()): Promise<number> {
    const { rows } = await this.pool.query<{
      tour_shift_id: string;
      guard_user_id: string;
      tour_site_id: string;
      started_date: Date;
    }>(`SELECT tour_shift_id, guard_user_id, tour_site_id, started_date FROM app.tour_shift_tb WHERE ended_date IS NULL`);
    let closed = 0;
    const finishedGuards = new Set<string>();
    for (const shift of rows) {
      const { rows: siteRows } = await this.pool.query<SiteRow>(
        `SELECT * FROM app.tour_site_tb WHERE tour_site_id = $1`,
        [shift.tour_site_id],
      );
      const site = siteRows[0];
      if (!site) continue;
      const { rows: routes } = await this.pool.query<RouteRow>(
        `SELECT * FROM app.tour_route_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
        [shift.tour_site_id],
      );
      // สถานที่รุ่นก่อนมีเส้นทาง = ใช้ตารางรอบเดิมของสถานที่
      const schedules = routes.length ? routes.map(routeScheduleOf) : [scheduleOf(site)];
      const lastEnd = lastRoundEndOfDay(schedules, shift.started_date);
      // ยังไม่พ้นรอบสุดท้าย หรือเริ่มเวรหลังรอบสุดท้ายไปแล้ว = ไม่ปิดอัตโนมัติ (รอออกเวรเอง)
      if (!lastEnd) continue;
      if (shift.started_date.getTime() >= lastEnd.getTime()) continue;
      if (now.getTime() < lastEnd.getTime()) continue;
      const { rowCount } = await this.pool.query(
        `UPDATE app.tour_shift_tb SET ended_date = $2, end_source = 'auto'
         WHERE tour_shift_id = $1 AND ended_date IS NULL`,
        [shift.tour_shift_id, now],
      );
      closed += rowCount ?? 0;
      if ((rowCount ?? 0) > 0) finishedGuards.add(shift.guard_user_id);
    }
    // D-19: ปิดเวรอัตโนมัติแล้วก็ต้องตัด session เครื่องกลางด้วย
    for (const guardId of finishedGuards) await this.endSharedSessions(guardId);
    return closed;
  }

  /** ชื่อยามที่เข้าเวรคาบเกี่ยวกับช่วงรอบ (ใช้แสดงในบันทึกรอบ) */
  async namesOnShift(siteId: string, start: Date, end: Date): Promise<string[]> {
    const { rows } = await this.pool.query<{ display_name: string }>(
      `SELECT DISTINCT u.display_name
       FROM app.tour_shift_tb s
       JOIN app.user_tb u ON u.user_id = s.guard_user_id
       WHERE s.tour_site_id = $1
         AND s.started_date < $3
         AND (s.ended_date IS NULL OR s.ended_date > $2)
       ORDER BY u.display_name`,
      [siteId, start, end],
    );
    return rows.map((r) => r.display_name);
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async openShift(userId: string): Promise<OpenShiftRow | null> {
    const { rows } = await this.pool.query<OpenShiftRow>(
      `SELECT s.tour_shift_id, s.tour_site_id, site.name AS site_name, s.started_date, s.start_source
       FROM app.tour_shift_tb s
       JOIN app.tour_site_tb site ON site.tour_site_id = s.tour_site_id
       WHERE s.guard_user_id = $1 AND s.ended_date IS NULL
       LIMIT 1`,
      [userId],
    );
    return rows[0] ?? null;
  }

  private async resolveSite(userId: string, siteId?: string): Promise<string> {
    if (siteId) {
      if (!(await isAssigned(this.pool, userId, siteId))) {
        throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'site not found');
      }
      return siteId;
    }
    const { rows } = await this.pool.query<{ tour_site_id: string }>(GUARD_SITES_SQL, [userId]);
    if (!rows.length) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'no site assigned');
    if (rows.length > 1) throw new AppError(HttpStatus.CONFLICT, 'SHIFT_SITE_REQUIRED', 'choose a site to start the shift');
    return rows[0].tour_site_id;
  }

  private toJson(r: OpenShiftRow): ShiftJson {
    return {
      id: r.tour_shift_id,
      site_id: r.tour_site_id,
      site_name: r.site_name,
      started_at: r.started_date.toISOString(),
      start_source: r.start_source,
    };
  }
}

/**
 * รอบสุดท้ายของ "วันที่เริ่มเวร" (เวลาไทย) รวมรอบที่ข้ามเที่ยงคืน
 * คืน null เมื่อวันนั้นไม่มีรอบเลย
 */
export function lastRoundEndOfDay(schedules: ReturnType<typeof routeScheduleOf>[], startedAt: Date): Date | null {
  const dayStart = localDayStart(startedAt);
  let last = 0;
  for (const schedule of schedules) {
    for (const w of roundsForDay(schedule, dayStart)) last = Math.max(last, w.end.getTime());
    // รอบของเมื่อวานที่ลากเข้ามาถึงวันนี้ (เช่น 20:00–06:00)
    for (const w of roundsForDay(schedule, dayStart - DAY_MS)) last = Math.max(last, w.end.getTime());
  }
  return last ? new Date(last) : null;
}

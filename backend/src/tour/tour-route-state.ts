import type pg from 'pg';
import {
  currentRound,
  localDayStart,
  nextRound,
  roundsForDay,
  type RoundSchedule,
  type RoundWindow,
} from './rounds.js';
import { routeScheduleOf, scheduleOf, type RouteJson, type RouteRow, type SiteRow } from './tour.types.js';

/**
 * สถานะรอบของสถานที่ที่ "มีหลายเส้นทาง" (D-17 · D-17a · E2/E2-b)
 * - หน้าจอยาม/เจ้าของต้องเห็นรอบจากเส้นทางใดก็ได้ที่กำลังเดินอยู่ ไม่ใช่แค่เส้นทางหลัก
 * - เส้นทางเดียว → ผลเหมือนเดิมเป๊ะ (ใช้ regression กันพัง)
 */

export interface SiteRoute {
  id: string;
  name: string;
  is_default: boolean;
  schedule: RoundSchedule;
  checkpointIds: string[];
  /** วันที่แก้ตารางรอบล่าสุด — รอบที่เริ่มก่อนเวลานี้ไม่มีจริง */
  scheduleChanged: Date;
  /** เส้นทางรุ่นเก่าที่ยังไม่มีแถวในฐานข้อมูล (ใช้ตารางรอบของสถานที่) */
  legacy?: boolean;
}

export interface ActiveRoute {
  id: string;
  legacy: boolean;
  checkpointIds: string[];
  window: RoundWindow;
}

export interface RoutesState {
  /** รอบที่กำลังเดินอยู่ — ถ้าหลายเส้นทางพร้อมกัน เลือกอันที่จบเร็วสุด (ให้ยามรู้กำหนดส่ง) */
  current: RoundWindow | null;
  /** รอบถัดไปที่ยังไม่เริ่ม — เลือกอันที่เริ่มเร็วสุด */
  next: RoundWindow | null;
  /** ทุกเส้นทางที่กำลังอยู่ในรอบตอนนี้ */
  active: ActiveRoute[];
}

/** เส้นทางของสถานที่ (พร้อมชุดจุด) · สถานที่รุ่นเก่าที่ไม่มีเส้นทางใช้ตารางรอบเดิม */
export async function siteRoutes(pool: pg.Pool, site: SiteRow): Promise<SiteRoute[]> {
  const { rows } = await pool.query<RouteRow & { checkpoint_ids: string[] | null }>(
    `SELECT r.*, array_remove(array_agg(rc.tour_checkpoint_id), NULL::uuid) AS checkpoint_ids
     FROM app.tour_route_tb r
     LEFT JOIN app.tour_route_checkpoint_tb rc ON rc.tour_route_id = r.tour_route_id
     WHERE r.tour_site_id = $1 AND r.deleted_date IS NULL
     GROUP BY r.tour_route_id
     ORDER BY r.is_default DESC, r.created_date`,
    [site.tour_site_id],
  );
  if (rows.length) {
    return rows.map((r) => ({
      id: r.tour_route_id,
      name: r.name,
      is_default: r.is_default,
      schedule: routeScheduleOf(r),
      checkpointIds: r.checkpoint_ids ?? [],
      scheduleChanged: r.schedule_changed_date,
    }));
  }
  // สถานที่รุ่นเก่า (ก่อน migration 0060) — ใช้ตารางรอบเดิมของสถานที่
  const { rows: cps } = await pool.query<{ tour_checkpoint_id: string }>(
    `SELECT tour_checkpoint_id FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
    [site.tour_site_id],
  );
  return [
    {
      id: 'legacy',
      name: 'ทุกจุด',
      is_default: true,
      schedule: scheduleOf(site),
      checkpointIds: cps.map((c) => c.tour_checkpoint_id),
      scheduleChanged: site.schedule_changed_date,
      legacy: true,
    },
  ];
}

export function routeJsonOf(r: SiteRoute): RouteJson {
  return {
    id: r.id,
    name: r.name,
    is_default: r.is_default,
    schedule: { days: r.schedule.days, every_h: r.schedule.every_min / 60, from: r.schedule.from, to: r.schedule.to },
    checkpoint_count: r.checkpointIds.length,
    checkpoint_ids: r.checkpointIds,
  };
}

/** รอบปัจจุบัน/ถัดไปของทั้งสถานที่ = union ของทุกเส้นทาง (D-17) */
export function routesState(routes: SiteRoute[], now: Date): RoutesState {
  const active: ActiveRoute[] = [];
  for (const r of routes) {
    const window = currentRound(r.schedule, now);
    if (window) active.push({ id: r.id, legacy: r.legacy === true, checkpointIds: r.checkpointIds, window });
  }
  const current = active.length
    ? active.reduce((a, b) => (b.window.end.getTime() < a.window.end.getTime() ? b : a)).window
    : null;
  let next: RoundWindow | null = null;
  for (const r of routes) {
    const w = nextRound(r.schedule, now);
    if (w && (!next || w.start.getTime() < next.start.getTime())) next = w;
  }
  return { current, next, active };
}

/** จุดที่สแกนผ่านแล้วภายในรอบที่กำลังเดินอยู่ (นับรวมทุกเส้นทางที่อยู่ในรอบ) */
export async function activePassedSet(pool: pg.Pool, siteId: string, active: ActiveRoute[]): Promise<Set<string>> {
  const passed = new Set<string>();
  if (!active.length) return passed;
  const min = new Date(Math.min(...active.map((a) => a.window.start.getTime())));
  const max = new Date(Math.max(...active.map((a) => a.window.end.getTime())));
  const { rows } = await pool.query<{ tour_checkpoint_id: string; created_date: Date }>(
    `SELECT tour_checkpoint_id, created_date FROM app.tour_scan_log_tb
     WHERE tour_site_id = $1 AND result IN ('pass', 'pass_no_gps')
       AND created_date >= $2 AND created_date < $3`,
    [siteId, min, max],
  );
  for (const row of rows) {
    const hit = active.some(
      (a) =>
        a.checkpointIds.includes(row.tour_checkpoint_id) &&
        row.created_date >= a.window.start &&
        row.created_date < a.window.end,
    );
    if (hit) passed.add(row.tour_checkpoint_id);
  }
  return passed;
}

/** ความคืบหน้ารวมของรอบที่กำลังเดินอยู่ — total = จุดทั้งหมดที่ต้องสแกนในเส้นทางที่อยู่ในรอบ */
export async function activeProgress(
  pool: pg.Pool,
  siteId: string,
  active: ActiveRoute[],
): Promise<{ done: number; total: number }> {
  if (!active.length) return { done: 0, total: 0 };
  const total = new Set<string>();
  for (const a of active) for (const id of a.checkpointIds) total.add(id);
  const passed = await activePassedSet(pool, siteId, active);
  let done = 0;
  for (const id of passed) if (total.has(id)) done++;
  return { done, total: total.size };
}

/**
 * พรีวิว "วันนี้ต้องสแกนรวมกี่ครั้ง" ก่อนบันทึก (D-17a)
 * - นับเฉพาะรอบของวันนี้ที่ยังไม่จบ
 * - สแกน 1 ครั้งนับให้ทุกเส้นทางที่ใช้หน้าต่างรอบเดียวกัน
 * - ไม่แตะฐานข้อมูล
 */
export function previewToday(routes: SiteRoute[], now: Date): { rounds_today: number; scans_today: number } {
  const todayStart = localDayStart(now);
  const byWindow = new Map<string, Set<string>>();
  for (const r of routes) {
    for (const w of roundsForDay(r.schedule, todayStart)) {
      if (w.end.getTime() <= now.getTime()) continue;
      if (w.start.getTime() < r.scheduleChanged.getTime()) continue;
      const key = `${w.start.getTime()}-${w.end.getTime()}`;
      const set = byWindow.get(key) ?? new Set<string>();
      for (const id of r.checkpointIds) set.add(id);
      byWindow.set(key, set);
    }
  }
  let scans = 0;
  for (const set of byWindow.values()) scans += set.size;
  return { rounds_today: byWindow.size, scans_today: scans };
}

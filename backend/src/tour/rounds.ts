// รอบตรวจของแพ็กเกจจุดตรวจ — ฟังก์ชันล้วน ไม่มี dependency (เวลาไทย UTC+7 ไม่มี DST)
// สเปก: docs/PATROL_IMPLEMENTATION_SPEC.md §4.1

export interface RoundSchedule {
  /** 0 = อาทิตย์ … 6 = เสาร์ */
  days: number[];
  every_min: number;
  /** 'HH:mm' */
  from: string;
  /** 'HH:mm' หรือ '24:00' */
  to: string;
}

export interface RoundWindow {
  start: Date;
  end: Date;
}

export const TZ_MS = 7 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** เที่ยงคืนเวลาไทยของวันที่ `now` อยู่ (เป็น ms UTC) */
export function localDayStart(now: Date): number {
  return Math.floor((now.getTime() + TZ_MS) / DAY_MS) * DAY_MS - TZ_MS;
}

/** รอบทั้งหมดของวันหนึ่ง — `dayStartMs` = เที่ยงคืนเวลาไทย (ms UTC) */
export function roundsForDay(schedule: RoundSchedule, dayStartMs: number): RoundWindow[] {
  const weekday = new Date(dayStartMs + TZ_MS).getUTCDay();
  if (!schedule.days.includes(weekday)) return [];

  let from = toMin(schedule.from);
  let to = toMin(schedule.to);
  if (to <= from) to += 1440; // ข้ามเที่ยงคืน · from == to = 24 ชม. นับจาก from

  const out: RoundWindow[] = [];
  for (let t = from; t < to; t += schedule.every_min) {
    const endMin = Math.min(t + schedule.every_min, to);
    out.push({
      start: new Date(dayStartMs + t * 60_000),
      end: new Date(dayStartMs + endMin * 60_000),
    });
  }
  return out;
}

/** รอบในช่วง [now - daysBack, now + daysAhead] เรียงตามเวลาเริ่ม */
export function roundsAround(schedule: RoundSchedule, now: Date, daysBack: number, daysAhead: number): RoundWindow[] {
  const today = localDayStart(now);
  const out: RoundWindow[] = [];
  for (let d = -daysBack; d <= daysAhead; d++) {
    out.push(...roundsForDay(schedule, today + d * DAY_MS));
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** รอบที่กำลังเดินอยู่ (start <= now < end) · ถ้าซ้อนกันเอารอบที่เริ่มทีหลัง */
export function currentRound(schedule: RoundSchedule, now: Date): RoundWindow | null {
  const t = now.getTime();
  const active = roundsAround(schedule, now, 1, 0).filter((r) => r.start.getTime() <= t && t < r.end.getTime());
  return active.at(-1) ?? null;
}

/** รอบถัดไปที่ยังไม่เริ่ม (มองไปข้างหน้า 7 วัน) */
export function nextRound(schedule: RoundSchedule, now: Date): RoundWindow | null {
  const t = now.getTime();
  return roundsAround(schedule, now, 0, 7).find((r) => r.start.getTime() > t) ?? null;
}

export interface RouteScheduleEntry {
  id: string;
  schedule: RoundSchedule;
  checkpointIds: string[];
}

/** รอบปัจจุบันของทุกเส้นทางที่บรรจุจุดนี้ — D-17: สแกนครั้งเดียวนับให้ทุกเส้นทาง */
export function currentRoundsForCheckpoint(
  routes: RouteScheduleEntry[],
  checkpointId: string,
  now: Date,
): { id: string; round: RoundWindow }[] {
  const out: { id: string; round: RoundWindow }[] = [];
  for (const r of routes) {
    if (!r.checkpointIds.includes(checkpointId)) continue;
    const window = currentRound(r.schedule, now);
    if (window) out.push({ id: r.id, round: window });
  }
  return out;
}

/** รอบที่จบแล้วภายใน lookback (ใช้ปิดรอบ/หาจุดพลาด) */
export function endedRounds(schedule: RoundSchedule, now: Date, lookbackMs: number): RoundWindow[] {
  const t = now.getTime();
  const since = t - lookbackMs;
  return roundsAround(schedule, now, 2, 0).filter((r) => r.end.getTime() <= t && r.end.getTime() > since);
}

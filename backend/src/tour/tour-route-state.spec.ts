import { describe, expect, it } from 'vitest';
import { previewToday, routesState, type SiteRoute } from './tour-route-state.js';
import { localDayStart, type RoundSchedule } from './rounds.js';

/**
 * E2/E2-b: คิดรอบและพรีวิวรวมทุกเส้นทาง (D-17 · D-17a)
 * เวลาเทสต์ยึดเขตเวลาไทย (UTC+7) — 2026-12-14 09:00 ไทย = 02:00Z (วันจันทร์)
 */
const NOW = new Date('2026-12-14T02:00:00.000Z');
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const sched = (over: Partial<RoundSchedule> = {}): RoundSchedule => ({
  days: ALL_DAYS,
  every_min: 120,
  from: '00:00',
  to: '24:00',
  ...over,
});

const route = (id: string, checkpointIds: string[], over: Partial<SiteRoute> = {}): SiteRoute => ({
  id,
  name: id,
  is_default: id === 'def',
  schedule: sched(),
  checkpointIds,
  scheduleChanged: new Date('2026-01-01T00:00:00.000Z'),
  ...over,
});

describe('previewToday (D-17a)', () => {
  it('เส้นทางเดียว: นับเฉพาะรอบที่ยังไม่จบ × จุดในเส้นทาง', () => {
    // 09:00 → รอบที่เหลือของวันนี้ทุก 2 ชม. = 08–10 (รอบปัจจุบัน) + 10:00 … 22:00 = 8 รอบ
    const out = previewToday([route('def', ['a', 'b', 'c'])], NOW);
    expect(out).toEqual({ rounds_today: 8, scans_today: 24 });
  });

  it('สองเส้นทางใช้รอบเวลาเดียวกัน → สแกนครั้งเดียวนับให้ทั้งคู่ (ไม่นับซ้ำ)', () => {
    const out = previewToday([route('def', ['a', 'b']), route('night', ['a'])], NOW);
    expect(out).toEqual({ rounds_today: 8, scans_today: 16 });
  });

  it('เส้นทางต่างรอบเวลา → นับแยกตามหน้าต่างรอบ และรวมหน้าต่างที่ตรงกัน', () => {
    const out = previewToday(
      [route('def', ['a'], { schedule: sched({ every_min: 60 }) }), route('late', ['a'], { schedule: sched({ from: '09:00' }) })],
      NOW,
    );
    // 09:00–24:00 ทุก 1 ชม. = 15 รอบ (9-10 … 23-24) · 09:00–24:00 ทุก 2 ชม. = 8 รอบ (9-11 … 23-24)
    // หน้าต่าง 23:00–24:00 ตรงกันจึงนับครั้งเดียว → 15 + 8 - 1 = 22
    expect(out).toEqual({ rounds_today: 22, scans_today: 22 });
  });

  it('รอบที่จบแล้วของวันนี้ไม่ถูกนับ และรอบก่อนแก้ตารางไม่ถูกนับ', () => {
    const changed = new Date('2026-12-14T01:00:00.000Z'); // 08:00 ไทย
    const out = previewToday([route('def', ['a'], { scheduleChanged: changed })], NOW);
    // เริ่มนับตั้งแต่รอบ 08:00–10:00 (รอบที่ยังไม่จบ) = 8 รอบ
    expect(out).toEqual({ rounds_today: 8, scans_today: 8 });
  });

  it('วันนี้ไม่มีรอบของเส้นทางนั้น = 0', () => {
    const today = new Date(localDayStart(NOW) + 7 * 3600_000).getUTCDay();
    const out = previewToday([route('def', ['a'], { schedule: sched({ days: [(today + 1) % 7] }) })], NOW);
    expect(out).toEqual({ rounds_today: 0, scans_today: 0 });
  });
});

describe('routesState (E2-b)', () => {
  it('เส้นทางเดียว: รอบปัจจุบัน/ถัดไปเหมือนเดิม', () => {
    const st = routesState([route('def', ['a'])], NOW);
    expect(st.active).toHaveLength(1);
    expect(st.current?.start.toISOString()).toBe('2026-12-14T01:00:00.000Z'); // 08:00 ไทย
    expect(st.current?.end.toISOString()).toBe('2026-12-14T03:00:00.000Z'); // 10:00 ไทย
    expect(st.next?.start.toISOString()).toBe('2026-12-14T03:00:00.000Z');
  });

  it('หลายเส้นทางที่กำลังเดินอยู่: current = อันที่จบเร็วสุด · next = อันที่เริ่มเร็วสุด', () => {
    const st = routesState(
      [
        route('slow', ['a'], { schedule: sched({ every_min: 240 }) }), // 08:00–12:00
        route('fast', ['b'], { schedule: sched({ every_min: 60, from: '08:00' }) }), // 09:00–10:00? ไม่ใช่: 08:00-09:00 จบแล้ว → 09:00-10:00
        route('tomorrow', ['c'], { schedule: sched({ days: [new Date(localDayStart(NOW) + 7 * 3600_000).getUTCDay()].map((d) => (d + 1) % 7) }) }),
      ],
      NOW,
    );
    expect(st.active.map((a) => a.id).sort()).toEqual(['fast', 'slow']);
    expect(st.current?.end.toISOString()).toBe('2026-12-14T03:00:00.000Z'); // fast จบ 10:00 ก่อน slow 12:00
    expect(st.next?.start.getTime()).toBeGreaterThan(NOW.getTime());
  });

  it('ไม่มีเส้นทางไหนอยู่ในรอบ: current = null แต่ยังมี next', () => {
    const today = new Date(localDayStart(NOW) + 7 * 3600_000).getUTCDay();
    const st = routesState([route('def', ['a'], { schedule: sched({ days: [(today + 3) % 7] }) })], NOW);
    expect(st.current).toBeNull();
    expect(st.active).toHaveLength(0);
    expect(st.next).not.toBeNull();
  });
});

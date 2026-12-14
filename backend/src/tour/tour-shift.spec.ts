import { lastRoundEndOfDay } from './tour-shift.service.js';
import type { RoundSchedule } from './rounds.js';

// เวลาไทย = Date.UTC(...) - 7 ชม.
const thai = (y: number, m: number, d: number, h = 0, min = 0) => new Date(Date.UTC(y, m - 1, d, h, min) - 7 * 60 * 60 * 1000);
const base: RoundSchedule = { days: [0, 1, 2, 3, 4, 5, 6], every_min: 120, from: '00:00', to: '24:00' };
const iso = (d: Date | null) => (d ? new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 16) : null);

describe('lastRoundEndOfDay — ใช้ปิดเวรอัตโนมัติ (D-40)', () => {
  it('รอบ 00:00–01:00 ทุก 30 นาที → รอบสุดท้ายจบ 01:00 ของวันเริ่มเวร', () => {
    const s: RoundSchedule = { ...base, every_min: 30, from: '00:00', to: '01:00' };
    const end = lastRoundEndOfDay([s], thai(2026, 12, 9, 0, 10));
    expect(iso(end)).toBe('2026-12-09T01:00');
  });

  it('รอบข้ามคืน 20:00–06:00 → ปิดเวรเช้าวันถัดไป', () => {
    const s: RoundSchedule = { ...base, every_min: 120, from: '20:00', to: '06:00' };
    const end = lastRoundEndOfDay([s], thai(2026, 12, 9, 21, 0));
    expect(iso(end)).toBe('2026-12-10T06:00');
  });

  it('รอบ 24 ชม. → จบเที่ยงคืนถัดไป', () => {
    const end = lastRoundEndOfDay([base], thai(2026, 12, 9, 10, 0));
    expect(iso(end)).toBe('2026-12-10T00:00');
  });

  it('วันนั้นไม่มีรอบ → null (ไม่ปิดอัตโนมัติ)', () => {
    const s: RoundSchedule = { ...base, days: [3] }; // พุธ
    const end = lastRoundEndOfDay([s], thai(2026, 12, 8, 10, 0)); // อังคาร
    expect(end).toBeNull();
  });

  it('หลายเส้นทาง → ใช้รอบที่จบช้าที่สุด', () => {
    const day: RoundSchedule = { ...base, every_min: 60, from: '09:00', to: '17:00' };
    const night: RoundSchedule = { ...base, every_min: 120, from: '17:00', to: '23:00' };
    const end = lastRoundEndOfDay([day, night], thai(2026, 12, 9, 10, 0));
    expect(iso(end)).toBe('2026-12-09T23:00');
  });
});

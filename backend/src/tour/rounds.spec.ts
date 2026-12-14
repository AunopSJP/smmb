import { currentRound, currentRoundsForCheckpoint, endedRounds, nextRound, roundsForDay, type RoundSchedule } from './rounds.js';

// เวลาไทย = Date.UTC(...) - 7 ชม. (สเปก §12.1)
const thai = (y: number, m: number, d: number, h = 0, min = 0) => new Date(Date.UTC(y, m - 1, d, h, min) - 7 * 60 * 60 * 1000);
const hhmm = (d: Date | null) =>
  d ? new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(11, 16) : null;

const base: RoundSchedule = { days: [0, 1, 2, 3, 4, 5, 6], every_min: 120, from: '00:00', to: '24:00' };

describe('rounds — เวลาไทยและรอบตรวจ', () => {
  it('ค่าเริ่มต้น: พุธ 03:10 อยู่ในรอบ 02:00–04:00', () => {
    const now = thai(2026, 12, 9, 3, 10);
    const r = currentRound(base, now)!;
    expect(hhmm(r.start)).toBe('02:00');
    expect(hhmm(r.end)).toBe('04:00');
  });

  it('ขอบท้ายพอดี: 04:00:00 = รอบใหม่ 04:00–06:00 (end ไม่รวม)', () => {
    const r = currentRound(base, thai(2026, 12, 9, 4, 0))!;
    expect(hhmm(r.start)).toBe('04:00');
  });

  it('ข้ามเที่ยงคืน: 20:00–06:00 · พฤหัส 01:30 อยู่ในรอบ 00:00–02:00 ของวันพุธ', () => {
    const s: RoundSchedule = { ...base, from: '20:00', to: '06:00' };
    const r = currentRound(s, thai(2026, 12, 10, 1, 30))!;
    expect(hhmm(r.start)).toBe('00:00');
    expect(hhmm(r.end)).toBe('02:00');
    expect(roundsForDay(s, thai(2026, 12, 9).getTime())).toHaveLength(5);
  });

  it('ข้ามเที่ยงคืน + กรองวัน: days=[3] พุธ · พฤหัส 01:30 ยังเป็นรอบของพุธ', () => {
    const s: RoundSchedule = { ...base, days: [3], from: '20:00', to: '06:00' };
    expect(hhmm(currentRound(s, thai(2026, 12, 10, 1, 30))!.start)).toBe('00:00');
  });

  it('ข้ามเที่ยงคืน + กรองวัน: days=[4] พฤหัส · พฤหัส 01:30 ไม่มีรอบ', () => {
    const s: RoundSchedule = { ...base, days: [4], from: '20:00', to: '06:00' };
    expect(currentRound(s, thai(2026, 12, 10, 1, 30))).toBeNull();
  });

  it('ไม่ลงตัว: ทุก 3 ชม. 08:00–17:00 · 16:30 อยู่ในรอบ 14:00–17:00 (3 รอบ/วัน)', () => {
    const s: RoundSchedule = { ...base, every_min: 180, from: '08:00', to: '17:00' };
    const r = currentRound(s, thai(2026, 12, 9, 16, 30))!;
    expect(hhmm(r.start)).toBe('14:00');
    expect(hhmm(r.end)).toBe('17:00');
    expect(roundsForDay(s, thai(2026, 12, 9).getTime())).toHaveLength(3);
  });

  it('ไม่ลงตัว: ทุก 4 ชม. 08:00–18:00 · 17:00 อยู่ในรอบ 16:00–18:00 (ตัดที่ to)', () => {
    const s: RoundSchedule = { ...base, every_min: 240, from: '08:00', to: '18:00' };
    const r = currentRound(s, thai(2026, 12, 9, 17, 0))!;
    expect(hhmm(r.start)).toBe('16:00');
    expect(hhmm(r.end)).toBe('18:00');
  });

  it('from = to: 08:00–08:00 ทุก 6 ชม. · 07:30 อยู่ในรอบเมื่อวาน 02:00–08:00', () => {
    const s: RoundSchedule = { ...base, every_min: 360, from: '08:00', to: '08:00' };
    const r = currentRound(s, thai(2026, 12, 9, 7, 30))!;
    expect(hhmm(r.start)).toBe('02:00');
    expect(hhmm(r.end)).toBe('08:00');
  });

  it('นอกช่วง: 18:00 ไม่มีรอบ · รอบถัดไปพรุ่งนี้ 09:00', () => {
    const s: RoundSchedule = { ...base, every_min: 60, from: '09:00', to: '17:00' };
    const now = thai(2026, 12, 9, 18, 0);
    expect(currentRound(s, now)).toBeNull();
    expect(hhmm(nextRound(s, now)!.start)).toBe('09:00');
  });

  it('วันเดียวต่อสัปดาห์: days=[1] · อังคาร 10:00 ไม่มีรอบ · รอบถัดไปจันทร์หน้า 00:00', () => {
    const s: RoundSchedule = { ...base, days: [1] };
    const now = thai(2026, 12, 8, 10, 0);
    expect(currentRound(s, now)).toBeNull();
    const n = nextRound(s, now)!;
    expect(n.start.getTime()).toBe(thai(2026, 12, 14, 0, 0).getTime());
  });

  it('endedRounds: lookback 24 ชม. ที่ 10:05 ได้ 12 รอบ ล่าสุดจบ 10:00', () => {
    const list = endedRounds(base, thai(2026, 12, 9, 10, 5), 24 * 60 * 60 * 1000);
    expect(list).toHaveLength(12);
    expect(hhmm(list.at(-1)!.end)).toBe('10:00');
  });

  it('ทุก 0.5 ชม.: 00:40 อยู่ในรอบ 00:30–01:00', () => {
    const s: RoundSchedule = { ...base, every_min: 30, from: '00:00', to: '01:00' };
    const r = currentRound(s, thai(2026, 12, 9, 0, 40))!;
    expect(hhmm(r.start)).toBe('00:30');
    expect(hhmm(r.end)).toBe('01:00');
  });

  it('หลายเส้นทาง: จุดที่อยู่ 2 เส้นทางที่กำลังเดินอยู่ ได้ 2 รอบ · จุดที่ไม่อยู่ในเส้นทางไม่ได้รอบ', () => {
    const now = thai(2026, 12, 9, 3, 10);
    const routes = [
      { id: 'r1', schedule: { ...base, every_min: 120 }, checkpointIds: ['cp1', 'cp2'] },
      { id: 'r2', schedule: { ...base, every_min: 60 }, checkpointIds: ['cp1'] },
    ];
    const hit = currentRoundsForCheckpoint(routes, 'cp1', now);
    expect(hit.map((h) => h.id).sort()).toEqual(['r1', 'r2']);
    expect(hit.find((h) => h.id === 'r1')!.round.start.getTime()).toBe(thai(2026, 12, 9, 2, 0).getTime());
    expect(hit.find((h) => h.id === 'r2')!.round.start.getTime()).toBe(thai(2026, 12, 9, 3, 0).getTime());

    const other = currentRoundsForCheckpoint(routes, 'cp9', now);
    expect(other).toEqual([]);
  });

  it('หลายเส้นทาง: เส้นทางที่อยู่นอกช่วงเวลาตัวเองไม่ให้รอบ แม้จุดจะอยู่หลายเส้นทาง', () => {
    const now = thai(2026, 12, 9, 18, 0);
    const routes = [
      { id: 'day', schedule: { ...base, every_min: 60, from: '09:00', to: '17:00' }, checkpointIds: ['cp1'] },
      { id: 'night', schedule: { ...base, every_min: 120, from: '17:00', to: '23:00' }, checkpointIds: ['cp1'] },
    ];
    const hit = currentRoundsForCheckpoint(routes, 'cp1', now);
    expect(hit.map((h) => h.id)).toEqual(['night']);
  });
});

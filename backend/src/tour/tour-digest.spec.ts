import { inQuietHours } from './tour-digest.service.js';

describe('inQuietHours — ช่วงเงียบของการแจ้งเตือน (D-21)', () => {
  it('22:00–06:00 ข้ามเที่ยงคืน', () => {
    expect(inQuietHours('23:30', '22:00', '06:00')).toBe(true);
    expect(inQuietHours('05:59', '22:00', '06:00')).toBe(true);
    expect(inQuietHours('06:00', '22:00', '06:00')).toBe(false);
    expect(inQuietHours('21:59', '22:00', '06:00')).toBe(false);
    expect(inQuietHours('12:00', '22:00', '06:00')).toBe(false);
    expect(inQuietHours('22:00', '22:00', '06:00')).toBe(true);
  });

  it('ช่วงกลางวัน 09:00–17:00', () => {
    expect(inQuietHours('10:00', '09:00', '17:00')).toBe(true);
    expect(inQuietHours('17:00', '09:00', '17:00')).toBe(false);
    expect(inQuietHours('08:59', '09:00', '17:00')).toBe(false);
  });

  it('from = to = ไม่มีช่วงเงียบ', () => {
    expect(inQuietHours('12:00', '00:00', '00:00')).toBe(false);
  });
});

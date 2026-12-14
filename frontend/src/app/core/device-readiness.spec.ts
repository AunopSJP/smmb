import { batteryTipKeys, deviceVendor, gpsVerdict, isInstalled } from './device-readiness';

describe('device readiness helpers (W-11)', () => {
  it('แยกยี่ห้อจาก User-Agent', () => {
    expect(deviceVendor('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe('iphone');
    expect(deviceVendor('Mozilla/5.0 (Linux; Android 14; SM-S911B)')).toBe('samsung');
    expect(deviceVendor('Mozilla/5.0 (Linux; Android 13; Redmi Note 12)')).toBe('xiaomi');
    expect(deviceVendor('Mozilla/5.0 (Linux; Android 13; CPH2451) OPPO')).toBe('oppo');
    expect(deviceVendor('Mozilla/5.0 (Linux; Android 13; vivo 1906)')).toBe('vivo');
    expect(deviceVendor('Mozilla/5.0 (Linux; Android 12; Pixel 7)')).toBe('android');
    expect(deviceVendor('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('other');
  });

  it('คำแนะนำประหยัดแบตมีของ iPhone และค่าย Android หลัก', () => {
    expect(batteryTipKeys('iphone').length).toBeGreaterThan(0);
    expect(batteryTipKeys('samsung')[0]).toContain('samsung');
    expect(batteryTipKeys('xiaomi')[0]).toContain('xiaomi');
    expect(batteryTipKeys('other')).toEqual([]);
  });

  it('ตรวจว่าติดตั้งเป็นแอปแล้วหรือยัง', () => {
    expect(isInstalled({ standaloneMql: true })).toBe(true);
    expect(isInstalled({ standaloneMql: false, iosStandalone: true })).toBe(true);
    expect(isInstalled({ standaloneMql: false })).toBe(false);
  });

  it('ตัดสินความแม่น GPS ตามเกณฑ์ 25/100 ม.', () => {
    expect(gpsVerdict(12)).toBe('good');
    expect(gpsVerdict(25)).toBe('good');
    expect(gpsVerdict(40)).toBe('ok');
    expect(gpsVerdict(101)).toBe('weak');
    expect(gpsVerdict(null)).toBe('unknown');
  });
});

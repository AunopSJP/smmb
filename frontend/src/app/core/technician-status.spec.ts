import { daysUntil, expiryDays, techBoxState, techExpiryText } from './technician-status';

describe('techBoxState', () => {
  it('shows waiting-to-install until the box is bound', () => {
    const s = techBoxState({ bound: false, status: 'unbound', last_seen_at: null });
    expect(s.done).toBe(false);
    expect(s.sub.th).toBe('รอติดตั้ง');
  });

  it('marks every bound box done and describes the live status', () => {
    expect(techBoxState({ bound: true, status: 'online', last_seen_at: null })).toMatchObject({ done: true, sub: { th: 'ติดตั้งแล้ว · ออนไลน์' } });
    expect(techBoxState({ bound: true, status: 'offline', last_seen_at: null }).sub.th).toBe('ติดตั้งแล้ว · ไม่ออนไลน์');
    expect(techBoxState({ bound: true, status: 'sleeping', last_seen_at: null }).sub.th).toBe('ติดตั้งแล้ว · พัก');
    expect(techBoxState({ bound: true, status: 'service_closed', last_seen_at: null }).sub.th).toBe('ติดตั้งแล้ว · ปิดบริการ');
  });
});

describe('technician expiry', () => {
  const now = Date.parse('2026-12-15T10:00:00Z');

  it('rounds days up and never goes negative', () => {
    expect(daysUntil('2026-12-20T10:00:00Z', now)).toBe(5);
    expect(daysUntil('2026-12-20T09:59:00Z', now)).toBe(5);
    expect(daysUntil('2026-12-14T10:00:00Z', now)).toBe(0);
  });

  it('uses the soonest expiry among assigned boxes', () => {
    expect(expiryDays([], now)).toBeNull();
    expect(expiryDays([{ assigned_until: '2026-12-20T10:00:00Z' }, { assigned_until: '2026-12-17T10:00:00Z' }], now)).toBe(2);
  });

  it('formats the notice in Thai and English', () => {
    expect(techExpiryText(5)).toEqual({ th: 'สิทธิ์ช่างหมดอายุใน 5 วัน', en: 'Your installer access expires in 5 days' });
    expect(techExpiryText(1).en).toBe('Your installer access expires in 1 day');
    expect(techExpiryText(0).th).toBe('สิทธิ์ช่างหมดอายุแล้ว');
  });
});

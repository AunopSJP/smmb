import { describe, expect, it } from 'vitest';
import { mergeRepeats, type Notification } from './notification-list';

const note = (id: string, over: Partial<Notification> = {}): Notification => ({
  id,
  type: 'officer_new_device',
  created_at: '2026-11-30T03:00:00Z',
  read_at: null,
  title: 'new device',
  body: 'Chrome',
  link: '/agency/members',
  ...over,
});

describe('mergeRepeats', () => {
  it('รวมเรื่องที่ข้อความเหมือนกัน เก็บรายการล่าสุด และจำ id ที่ยังไม่อ่าน', () => {
    const rows = mergeRepeats([note('a', { read_at: '2026-11-30T03:01:00Z' }), note('b'), note('c', { body: 'Android' })]);
    expect(rows.map((r) => [r.n.id, r.count, r.unread])).toEqual([
      ['a', 2, ['b']],
      ['c', 1, ['c']],
    ]);
  });

  it('ไม่รวม SOS', () => {
    expect(mergeRepeats([note('a', { type: 'sos_new' }), note('b', { type: 'sos_new' })])).toHaveLength(2);
  });
});

import { houseHead, houseRest, noneReadyNow, notReadyLabel, orderHouses, type OfficerHouse } from './officer-summary';

const h = (box_id: string, status: OfficerHouse['status'], checked_at: string | null = null): OfficerHouse => ({
  box_id,
  house_no: box_id,
  box_name: '',
  status,
  checked_at,
});

describe('notReadyLabel', () => {
  it('names each reason the server reports', () => {
    expect(notReadyLabel('offline')?.th).toBe('ตู้ไม่ออนไลน์');
    expect(notReadyLabel('sleeping')?.th).toBe('ตู้พัก');
    expect(notReadyLabel('service_closed')?.th).toBe('ปิดบริการ');
    expect(notReadyLabel('unbound')?.th).toBe('ปิดบริการ');
  });

  it('gives no reason for a box that can be inspected, or when status is unknown', () => {
    expect(notReadyLabel('online')).toBeNull();
    expect(notReadyLabel(undefined)).toBeNull();
  });
});

describe('noneReadyNow', () => {
  it('confirms there is nothing to scan when every remaining box reports it cannot be inspected', () => {
    expect(noneReadyNow([h('a', 'offline'), h('b', 'sleeping')], true)).toBe(true);
  });

  it('does not claim that when a box is online', () => {
    expect(noneReadyNow([h('a', 'offline'), h('b', 'online')], true)).toBe(false);
  });

  it('does not claim that when nothing is left to check', () => {
    expect(noneReadyNow([h('a', 'offline', '2026-12-01T02:00:00.000Z')], true)).toBe(false);
    expect(noneReadyNow([], true)).toBe(false);
  });

  it('does not claim that outside patrol hours (the screen says so another way)', () => {
    expect(noneReadyNow([h('a', 'offline')], false)).toBe(false);
  });
});

describe('orderHouses', () => {
  it('puts scannable boxes first, then blocked ones, then checked ones newest first', () => {
    const list = [
      h('checked-old', 'online', '2026-12-01T01:00:00.000Z'),
      h('blocked', 'offline'),
      h('ready', 'online'),
      h('checked-new', 'online', '2026-12-01T03:00:00.000Z'),
      h('resting', 'sleeping'),
    ];
    expect(orderHouses(list).map((x) => x.box_id)).toEqual(['ready', 'blocked', 'resting', 'checked-new', 'checked-old']);
  });
});

describe('houseHead / houseRest', () => {
  it('splits a long house address so the house number is read first', () => {
    expect(houseHead('110/55 หมู่บ้านพฤกษาวิลล์ 33')).toBe('110/55');
    expect(houseRest('110/55 หมู่บ้านพฤกษาวิลล์ 33')).toBe('หมู่บ้านพฤกษาวิลล์ 33');
  });

  it('keeps a single token and handles empty values', () => {
    expect(houseHead('12')).toBe('12');
    expect(houseRest('12')).toBe('');
    expect(houseHead(null)).toBe('—');
    expect(houseRest(undefined)).toBe('');
  });
});

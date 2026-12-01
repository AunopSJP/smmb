import { describe, expect, it } from 'vitest';
import { pickNextHouse } from './next-house.js';

type H = { box_id: string; checked_at: string | null; status: 'online' | 'offline' | 'sleeping' | 'service_closed' | 'unbound' };
const house = (box_id: string, status: H['status'], checked_at: string | null = null): H => ({ box_id, status, checked_at });

describe('pickNextHouse', () => {
  it('picks the first unchecked online box in list order', () => {
    const next = pickNextHouse([house('a', 'offline'), house('b', 'online'), house('c', 'online')], true);
    expect(next?.box_id).toBe('b');
  });

  it('skips boxes already checked today', () => {
    const next = pickNextHouse([house('a', 'online', '2026-12-01T02:00:00.000Z'), house('b', 'online')], true);
    expect(next?.box_id).toBe('b');
  });

  it('returns null when the only unchecked boxes cannot be inspected now', () => {
    expect(pickNextHouse([house('a', 'offline'), house('b', 'sleeping'), house('c', 'service_closed')], true)).toBeNull();
  });

  it('returns null outside patrol hours even when a box is online', () => {
    expect(pickNextHouse([house('a', 'online')], false)).toBeNull();
  });

  it('returns null when every box is checked', () => {
    expect(pickNextHouse([house('a', 'online', '2026-12-01T02:00:00.000Z')], true)).toBeNull();
  });

  it('returns null for a zone with no houses', () => {
    expect(pickNextHouse([], true)).toBeNull();
  });
});

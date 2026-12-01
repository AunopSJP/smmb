import { afterReturn, elapsedLabel, phaseLabel, RETURN_HINT, returnedNote, sosActions, sosPhase, LatestCardRequest } from './officer-sos-state';

describe('LatestCardRequest', () => {
  it('applies slow responses while newer polls keep starting, including a status change', async () => {
    const gate = new LatestCardRequest();
    let first!: (v: string) => void;
    let second!: (v: string) => void;
    let third!: (v: string) => void;
    const a = gate.run(() => new Promise<string>((resolve) => { first = resolve; }));
    const b = gate.run(() => new Promise<string>((resolve) => { second = resolve; }));
    first('open');
    expect(await a).toBe('open');
    const c = gate.run(() => new Promise<string>((resolve) => { third = resolve; }));
    second('accepted');
    expect(await b).toBe('accepted');
    third('accepted');
    expect(await c).toBe('accepted');
  });

  it('discards an older open response after a newer accepted response', async () => {
    const gate = new LatestCardRequest();
    let release!: (v: string) => void;
    const old = gate.run(() => new Promise<string>((resolve) => { release = resolve; }));
    const latest = gate.run(async () => 'accepted');
    expect(await latest).toBe('accepted');
    release('open');
    expect(await old).toBeNull();
  });

  it('invalidates a pending open response when accept returns 409', async () => {
    const gate = new LatestCardRequest();
    let release!: (v: string) => void;
    const old = gate.run(() => new Promise<string>((resolve) => { release = resolve; }));
    gate.invalidate();
    release('open');
    expect(await old).toBeNull();
    expect(await gate.run(async () => 'accepted')).toBe('accepted');
  });
});

const card = (status: 'open' | 'accepted' | 'closed' | 'cancelled', mine = false) => ({ status, mine });

describe('sosPhase', () => {
  it('treats an open case as waiting for a first taker', () => {
    expect(sosPhase(card('open'))).toBe('waiting');
  });

  it('separates the case I hold from one another officer holds', () => {
    expect(sosPhase(card('accepted', true))).toBe('mine');
    expect(sosPhase(card('accepted', false))).toBe('taken');
  });

  it('keeps the closed and cancelled states apart', () => {
    expect(sosPhase(card('closed'))).toBe('closed');
    expect(sosPhase(card('cancelled'))).toBe('cancelled');
  });

  it('shows loading until the server has answered', () => {
    expect(sosPhase(null)).toBe('loading');
  });

  it('shows "taken" right after a 409, before the refreshed card arrives', () => {
    expect(sosPhase(card('open'), true)).toBe('taken');
    expect(sosPhase(null, true)).toBe('taken');
  });

  it('does not let the 409 fallback hide a case that already ended', () => {
    expect(sosPhase(card('closed'), true)).toBe('closed');
    expect(sosPhase(card('cancelled'), true)).toBe('cancelled');
  });
});

describe('sosActions', () => {
  it('offers accept only while nobody has taken the case', () => {
    expect(sosActions('waiting')).toEqual({ accept: true, close: false, giveBack: false });
  });

  it('offers close and return only to the officer holding the case', () => {
    expect(sosActions('mine')).toEqual({ accept: false, close: true, giveBack: true });
  });

  it('offers nothing on a case taken by someone else or already ended', () => {
    for (const phase of ['taken', 'closed', 'cancelled', 'loading'] as const) {
      expect(sosActions(phase)).toEqual({ accept: false, close: false, giveBack: false });
    }
  });
});

describe('phaseLabel', () => {
  it('names every state the officer can see', () => {
    expect(phaseLabel('waiting').th).toBe('รอคนรับ');
    expect(phaseLabel('mine').th).toBe('คุณรับเรื่องแล้ว');
    expect(phaseLabel('taken').th).toBe('มีคนรับแล้ว');
    expect(phaseLabel('closed').th).toBe('ปิดเหตุแล้ว');
    expect(phaseLabel('cancelled').th).toBe('ยกเลิกแล้ว');
  });

  it('has an English label for every state', () => {
    for (const phase of ['loading', 'waiting', 'mine', 'taken', 'closed', 'cancelled'] as const) {
      expect(phaseLabel(phase).en.length).toBeGreaterThan(0);
    }
  });
});

describe('afterReturn', () => {
  it('goes back to the list when the server confirms the case is waiting again', () => {
    expect(afterReturn({ status: 'open' })).toBe('list');
  });

  it('opens the case screen when the server says it is no longer waiting', () => {
    expect(afterReturn({ status: 'accepted' })).toBe('case');
    expect(afterReturn({ status: 'closed' })).toBe('case');
    expect(afterReturn({ status: 'cancelled' })).toBe('case');
    expect(afterReturn(null)).toBe('case');
  });
});

describe('returnedNote', () => {
  it('says nothing for a case that was never returned', () => {
    expect(returnedNote({ returned_at: null, returned_by_me: false })).toBeNull();
  });

  it('tells the officer who returned it that it is waiting for someone else', () => {
    expect(returnedNote({ returned_at: '2026-12-01T02:00:00.000Z', returned_by_me: true })?.th).toContain('คุณคืนเรื่องนี้แล้ว');
  });

  it('tells other officers the case came back to the queue', () => {
    expect(returnedNote({ returned_at: '2026-12-01T02:00:00.000Z', returned_by_me: false })?.th).toContain('ถูกคืนมา');
  });
});

describe('RETURN_HINT', () => {
  it('states that returning does not close the case', () => {
    expect(RETURN_HINT.th).toContain('ไม่ใช่การปิดเหตุ');
    expect(RETURN_HINT.en).toContain('does not close it');
  });
});

describe('elapsedLabel', () => {
  it('does not show a growing second count on an old case', () => {
    expect(elapsedLabel(12).th).toBe('เมื่อสักครู่');
    expect(elapsedLabel(90).th).toBe('1 นาทีที่แล้ว');
    expect(elapsedLabel(3 * 60 * 60).th).toBe('3 ชั่วโมงที่แล้ว');
  });

  it('has an English label for each range', () => {
    expect(elapsedLabel(5).en).toBe('Just now');
    expect(elapsedLabel(120).en).toBe('2 min ago');
    expect(elapsedLabel(7200).en).toBe('2 h ago');
  });
});

import type { Tr } from '../../core/i18n';
import type { SosCard } from '../../core/owner-api';

/** Apply responses in request order, ignoring those superseded by a result or state change. */
export class LatestCardRequest {
  private issued = 0;
  private applied = 0;

  invalidate(): void {
    this.applied = ++this.issued;
  }

  async run<T>(request: () => Promise<T>): Promise<T | null> {
    const version = ++this.issued;
    const result = await request();
    if (version <= this.applied) return null;
    this.applied = version;
    return result;
  }
}

// O09/O10 — กติกาการอ่านสถานะ SOS ที่แยกไว้ให้เทสต์ได้ (แบบเดียวกับ officer-summary)
// สถานะมาจากการ์ดที่เซิร์ฟเวอร์ยืนยันเท่านั้น — ไม่เดาจากปุ่มที่ผู้ใช้กด

/** สถานะที่หน้าจอใช้ — `waiting` = ยังไม่มีคนรับ · `mine` = เรารับแล้ว · `taken` = คนอื่นรับ */
export type SosPhase = 'loading' | 'waiting' | 'mine' | 'taken' | 'closed' | 'cancelled';

/**
 * อ่านสถานะเป็นการ์ดของหน้า
 * `takenByOther` = เซิร์ฟเวอร์ตอบ 409 `SOS_ALREADY_TAKEN` — การ์ดที่ถืออยู่อาจยังเป็น `open`
 * จึงต้องถือว่ามีคนรับแล้วจนกว่าการ์ดใหม่จะบอกเป็นอย่างอื่น
 */
export function sosPhase(card: Pick<SosCard, 'status' | 'mine'> | null, takenByOther = false): SosPhase {
  if (takenByOther && (!card || card.status === 'open')) return 'taken';
  if (!card) return 'loading';
  switch (card.status) {
    case 'open':
      return 'waiting';
    case 'accepted':
      return card.mine ? 'mine' : 'taken';
    case 'closed':
      return 'closed';
    case 'cancelled':
      return 'cancelled';
  }
}

/** ปุ่มที่ทำได้ในสถานะนั้น — รับเรื่องมีเฉพาะตอนยังไม่มีคนรับ · คืน/ปิดมีเฉพาะคนที่ถือเรื่อง */
export interface SosActions {
  accept: boolean;
  close: boolean;
  giveBack: boolean;
}

export function sosActions(phase: SosPhase): SosActions {
  return { accept: phase === 'waiting', close: phase === 'mine', giveBack: phase === 'mine' };
}

/** ป้ายสถานะบนสุดของหน้าเหตุ */
export function phaseLabel(phase: SosPhase): Tr {
  switch (phase) {
    case 'waiting':
      return { th: 'รอคนรับ', en: 'Waiting for an officer' };
    case 'mine':
      return { th: 'คุณรับเรื่องแล้ว', en: 'You accepted' };
    case 'taken':
      return { th: 'มีคนรับแล้ว', en: 'Accepted' };
    case 'closed':
      return { th: 'ปิดเหตุแล้ว', en: 'Closed' };
    case 'cancelled':
      return { th: 'ยกเลิกแล้ว', en: 'Cancelled' };
    case 'loading':
      return { th: 'กำลังโหลด…', en: 'Loading…' };
  }
}

/** คำอธิบายใต้ปุ่มคืนเรื่อง — ต้องบอกชัดว่าไม่ใช่การปิดเหตุ */
export const RETURN_HINT: Tr = {
  th: 'คืนเรื่อง = เหตุจะกลับไปรอให้เจ้าหน้าที่คนอื่นรับ ไม่ใช่การปิดเหตุ',
  en: 'Returning sends the case back to waiting for another officer — it does not close it.',
};

/** หลังคืนเรื่อง ใช้สถานะที่เซิร์ฟเวอร์ตอบ: ยังรอคนรับ → กลับรายการ · สถานะอื่น → หน้าเหตุ */
export function afterReturn(card: Pick<SosCard, 'status'> | null): 'list' | 'case' {
  return card?.status === 'open' ? 'list' : 'case';
}

/** ข้อความตอนเรื่องกลับมารอคนรับเพราะมีการคืน (null = ไม่เคยถูกคืน) */
export function returnedNote(card: Pick<SosCard, 'returned_at' | 'returned_by_me'>): Tr | null {
  if (!card.returned_at) return null;
  return card.returned_by_me
    ? { th: 'คุณคืนเรื่องนี้แล้ว · รอเจ้าหน้าที่คนอื่นรับ', en: 'You returned this case · waiting for someone else' }
    : { th: 'เรื่องนี้ถูกคืนมา · รอเจ้าหน้าที่คนอื่นรับ', en: 'This case was returned · waiting for someone else' };
}

/** เวลาที่ผ่านไปแบบอ่านง่าย (เดิมแสดงเป็นวินาทีตลอด แม้เหตุจะผ่านไปหลายนาที) */
export function elapsedLabel(sec: number): Tr {
  if (sec < 60) return { th: 'เมื่อสักครู่', en: 'Just now' };
  const min = Math.floor(sec / 60);
  if (min < 60) return { th: `${min} นาทีที่แล้ว`, en: `${min} min ago` };
  const hr = Math.floor(min / 60);
  return { th: `${hr} ชั่วโมงที่แล้ว`, en: `${hr} h ago` };
}

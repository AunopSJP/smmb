import type { Tr } from './i18n';
import type { BoxStatus } from './owner-api';

/** สถานะแถวตู้ของช่าง (T03) — คิดจากฟิลด์ที่ /technician/boxes ส่งมาเท่านั้น */
export interface TechBoxStateInput {
  bound: boolean;
  status: BoxStatus;
  last_seen_at: string | null;
}

export interface TechBoxState {
  sub: Tr;
  /** ติดตั้ง/ผูกแล้ว = แสดงชิป "เสร็จ" (ยังกดเข้าไปตั้งค่าต่อได้) */
  done: boolean;
}

export function techBoxState(b: TechBoxStateInput): TechBoxState {
  if (!b.bound) return { sub: { th: 'รอติดตั้ง', en: 'Waiting to install' }, done: false };
  switch (b.status) {
    case 'online':
      return { sub: { th: 'ติดตั้งแล้ว · ออนไลน์', en: 'Installed · online' }, done: true };
    case 'sleeping':
      return { sub: { th: 'ติดตั้งแล้ว · พัก', en: 'Installed · resting' }, done: true };
    case 'service_closed':
      return { sub: { th: 'ติดตั้งแล้ว · ปิดบริการ', en: 'Installed · service closed' }, done: true };
    case 'offline':
      return { sub: { th: 'ติดตั้งแล้ว · ไม่ออนไลน์', en: 'Installed · offline' }, done: true };
    default:
      return { sub: { th: 'ติดตั้งแล้ว', en: 'Installed' }, done: true };
  }
}

/** จำนวนวันเต็มที่เหลือถึงเวลา iso (ปัดขึ้น · ไม่ต่ำกว่า 0) */
export function daysUntil(iso: string, now = Date.now()): number {
  const end = Date.parse(iso);
  if (!Number.isFinite(end)) return 0;
  return Math.max(0, Math.ceil((end - now) / 86_400_000));
}

/** วันหมดสิทธิ์ที่ใกล้ที่สุดของตู้ที่ได้รับมอบหมาย (null = ไม่มีตู้) */
export function expiryDays(boxes: ReadonlyArray<{ assigned_until: string }>, now = Date.now()): number | null {
  if (!boxes.length) return null;
  return Math.min(...boxes.map((b) => daysUntil(b.assigned_until, now)));
}

export function techExpiryText(days: number): Tr {
  if (days <= 0) return { th: 'สิทธิ์ช่างหมดอายุแล้ว', en: 'Your installer access has expired' };
  return {
    th: `สิทธิ์ช่างหมดอายุใน ${days} วัน`,
    en: `Your installer access expires in ${days} ${days === 1 ? 'day' : 'days'}`,
  };
}

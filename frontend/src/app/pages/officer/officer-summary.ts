import type { OfficerSummary } from '../../core/inspection-api';
import { type Tr } from '../../core/i18n';

// O01 หน้าหลักเจ้าหน้าที่ — กติกาการอ่านข้อมูลสรุปที่แยกไว้ให้เทสต์ได้ (แบบเดียวกับ admin-box-shared)

export type OfficerHouse = OfficerSummary['houses'][number];

/**
 * ป้ายบอกเหตุผลที่ตู้ตรวจไม่ได้ตอนนี้ (null = ตรวจได้)
 * เซิร์ฟเวอร์รุ่นเก่าที่ยังไม่ส่ง status มา = ไม่รู้ → ไม่เดาเหตุผล
 */
export function notReadyLabel(status: OfficerHouse['status'] | undefined): Tr | null {
  if (status === 'offline') return { th: 'ตู้ไม่ออนไลน์', en: 'Offline' };
  if (status === 'sleeping') return { th: 'ตู้พัก', en: 'Box resting' };
  if (status === 'service_closed' || status === 'unbound') return { th: 'ปิดบริการ', en: 'Closed' };
  return null;
}

/**
 * ยืนยันได้ไหมว่า "ตอนนี้ไม่มีตู้ให้สแกน" — จริงเมื่ออยู่ในเวลาตรวจ ยังมีตู้ค้างอยู่
 * และทุกตู้ที่ค้างมีสถานะที่บอกได้ชัดว่าไม่พร้อม (ไม่ใช่ `online`)
 * ถ้ามีตู้ `online` ค้างอยู่ = ห้ามสรุปแบบนี้ (ปล่อยให้ปุ่มสแกนทั่วไปทำงาน)
 */
export function noneReadyNow(houses: readonly OfficerHouse[], inWindow: boolean): boolean {
  if (!inWindow) return false;
  const unchecked = houses.filter((h) => !h.checked_at);
  return unchecked.length > 0 && unchecked.every((h) => h.status !== 'online');
}

/** ยังไม่ตรวจและตรวจได้ขึ้นก่อน → ยังไม่ตรวจแต่ตรวจไม่ได้ → ตรวจแล้ว (ใหม่ → เก่า) */
export function orderHouses(houses: readonly OfficerHouse[]): OfficerHouse[] {
  return [...houses].sort((a, b) => {
    if (!a.checked_at && b.checked_at) return -1;
    if (a.checked_at && !b.checked_at) return 1;
    if (!a.checked_at && !b.checked_at) {
      return Number(notReadyLabel(a.status) !== null) - Number(notReadyLabel(b.status) !== null);
    }
    return (b.checked_at ?? '').localeCompare(a.checked_at ?? '');
  });
}

/** เลขที่บ้าน = คำแรกของค่า ("110/55 หมู่บ้าน…" → "110/55") */
export function houseHead(houseNo: string | null | undefined): string {
  const text = (houseNo ?? '').trim();
  if (!text) return '—';
  return text.split(/\s+/)[0];
}

/** ส่วนที่เหลือของที่อยู่ (ชื่อหมู่บ้าน/รายละเอียด) — ขึ้นบรรทัดรอง */
export function houseRest(houseNo: string | null | undefined): string {
  const text = (houseNo ?? '').trim();
  const at = text.search(/\s/);
  return at < 0 ? '' : text.slice(at).trim();
}

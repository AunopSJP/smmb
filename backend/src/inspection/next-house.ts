/**
 * ตู้ถัดไปที่แนะนำให้เจ้าหน้าที่ไปตรวจ (O01)
 *
 * แนะนำเฉพาะตู้ที่ **ยืนยันได้ว่าตรวจได้ตอนนี้** = ยังไม่ตรวจวันนี้ + สถานะ `online` (ถือ long-poll อยู่
 * และเปิดบริการ) + อยู่ในเวลาตรวจ · ตู้พัก/ไม่ออนไลน์/ปิดบริการ แม้ยังไม่ตรวจก็ไม่แนะนำ
 * (ผู้ใช้ยืนยัน 2026-12-01 · `docs/FLOW_AND_GAPS.md` · ข้อตกลง O01)
 * ถ้าไม่มีตู้ที่เข้าเงื่อนไข คืน null เพื่อให้หน้าจอไม่ชี้ผิดตู้ — แต่ปุ่มสแกนทั่วไปยังใช้ได้ตามเดิม
 */
export function pickNextHouse<T extends { checked_at: string | null; status: string }>(
  houses: readonly T[],
  inWindow: boolean,
): T | null {
  if (!inWindow) return null;
  return houses.find((h) => !h.checked_at && h.status === 'online') ?? null;
}

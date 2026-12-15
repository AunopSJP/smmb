/**
 * ตัวย่อ 2 ตัวสำหรับ avatar วงกลม — ใช้ชื่อท้ายสุด (ข้ามยศ เช่น "ส.ต.ต. ธนา" → "ธน")
 * ใช้ตัวอักษรไม่เกิน 2 ตัวแรกของชื่อ · ชื่อว่าง = '?'
 */
export function initialsOf(name: string | null | undefined): string {
  const text = (name ?? '').trim();
  if (!text) return '?';
  const last = text.split(/\s+/).pop() ?? text;
  return Array.from(last).slice(0, 2).join('') || '?';
}

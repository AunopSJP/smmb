/** ตัวช่วยหน้าตรวจความพร้อมเครื่อง (W-11 · R1-E12) — ตรวจจับยี่ห้อ/โหมดติดตั้งแบบไม่มี side effect (เทสต์ได้) */

export type DeviceVendor = 'iphone' | 'samsung' | 'xiaomi' | 'oppo' | 'vivo' | 'android' | 'other';

/** เดายี่ห้อจาก User-Agent (ใช้เลือกคำแนะนำประหยัดแบตของแต่ละค่าย) */
export function deviceVendor(ua: string): DeviceVendor {
  const s = ua.toLowerCase();
  if (/iphone|ipad|ipod/.test(s)) return 'iphone';
  if (/samsung|sm-[a-z0-9]/.test(s)) return 'samsung';
  if (/xiaomi|redmi|poco|mi\s|mi-[a-z0-9]/.test(s)) return 'xiaomi';
  if (/oppo|realme/.test(s)) return 'oppo';
  if (/vivo/.test(s)) return 'vivo';
  if (/android/.test(s)) return 'android';
  return 'other';
}

/** คีย์คำแนะนำประหยัดแบต (หน้าเว็บแปลเป็นไทย/อังกฤษ) */
export function batteryTipKeys(vendor: DeviceVendor): string[] {
  switch (vendor) {
    case 'iphone':
      return ['ios-background', 'ios-lowpower', 'ios-notifications'];
    case 'samsung':
      return ['samsung-sleep', 'samsung-battery', 'samsung-notifications'];
    case 'xiaomi':
      return ['xiaomi-autostart', 'xiaomi-battery', 'xiaomi-notifications'];
    case 'oppo':
      return ['oppo-autostart', 'oppo-battery', 'oppo-notifications'];
    case 'vivo':
      return ['vivo-autostart', 'vivo-battery', 'vivo-notifications'];
    case 'android':
      return ['android-battery', 'android-notifications'];
    default:
      return [];
  }
}

/** เปิดจากไอคอนที่ติดตั้งไว้ (standalone) หรือยังเปิดในเบราว์เซอร์ */
export function isInstalled(input: { standaloneMql: boolean; iosStandalone?: boolean }): boolean {
  return input.standaloneMql || input.iosStandalone === true;
}

/** เกณฑ์ความแม่น GPS ที่ยอมรับได้ (เมตร) — ตรงกับ D-18/D-29 */
export function gpsVerdict(accuracy: number | null): 'good' | 'ok' | 'weak' | 'unknown' {
  if (accuracy === null || !Number.isFinite(accuracy)) return 'unknown';
  if (accuracy <= 25) return 'good';
  if (accuracy <= 100) return 'ok';
  return 'weak';
}

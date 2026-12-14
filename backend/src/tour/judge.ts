// ตัดสินผลการสแกนจุดตรวจ — ฟังก์ชันล้วน (เซิร์ฟเวอร์เท่านั้น)
// ลำดับตาม docs/PATROL_IMPLEMENTATION_SPEC.md §4.2 / §6

export type ScanResult = 'pass' | 'pass_no_gps' | 'fail' | 'retry';

export type ScanReason =
  | 'BAD_QR'
  | 'NOT_YOUR_SITE'
  | 'OLD_QR'
  | 'OUTSIDE_ROUND'
  | 'NO_LOCATION'
  | 'GPS_WEAK'
  | 'OUT_OF_SITE'
  | 'OUT_OF_POINT'
  | 'REPEAT';

export interface JudgeQr {
  status: 'active' | 'revoked' | 'unbound';
  checkpointDeleted: boolean;
}

export interface JudgeSite {
  lat: number;
  lng: number;
  radius_m: number;
}

export interface JudgeCheckpoint {
  lat: number;
  lng: number;
  /** null = ไม่เช็กรัศมีจุด (เช็กแค่ขอบเขตสถานที่) */
  radius_m: number | null;
  /** จุดในอาคาร: GPS อ่อน — ไม่ต้องใช้ GPS แม่น · ไม่มีพิกัด = ผ่านแบบไม่มีพิกัดยืนยัน (D-18) */
  is_indoor?: boolean;
}

export interface JudgeInput {
  /** null = อ่าน QR ไม่ได้/ไม่ใช่รูปแบบของระบบ */
  qr: JudgeQr | null;
  assigned: boolean;
  inRound: boolean;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  site: JudgeSite;
  checkpoint: JudgeCheckpoint;
  passedThisRound: boolean;
}

export interface JudgeOutput {
  result: ScanResult;
  reason: ScanReason | null;
  distance_site_m: number | null;
  distance_point_m: number | null;
}

/** ระยะทางพื้นผิวโลก (เมตร) */
export function distanceM(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * ลำดับ: QR → ได้รับมอบหมาย → QR ยังใช้ได้ → ในรอบ → พิกัด/จุดในอาคาร → GPS แม่นพอ (retry) → ในขอบเขต → ในรัศมีจุด → ผ่าน
 * - QR ที่ถูกลบ/ยกเลิก แต่ยามไม่ได้ถูกมอบหมาย → NOT_YOUR_SITE (ไม่บอกข้อมูลสถานที่)
 * - จุดในอาคาร (D-18): ไม่มีพิกัด = `pass_no_gps` · มีพิกัดหยาบ = เช็กรัศมีสถานที่ ไม่เช็ก accuracy/รัศมีจุด
 * - เพดานความแม่น = max(ระยะที่มีผล, 25 ม.) โดยระยะที่มีผล = min(รัศมีจุด (ถ้าเปิด), รัศมีสถานที่)
 */
export function judgeScan(input: JudgeInput): JudgeOutput {
  const noDistance = { distance_site_m: null, distance_point_m: null };
  if (!input.qr) return { result: 'fail', reason: 'BAD_QR', ...noDistance };
  // QR เปล่ายังไม่ผูกจุด = BAD_QR (D-22)
  if (input.qr.status === 'unbound') return { result: 'fail', reason: 'BAD_QR', ...noDistance };
  if (!input.assigned) return { result: 'fail', reason: 'NOT_YOUR_SITE', ...noDistance };
  if (input.qr.checkpointDeleted || input.qr.status === 'revoked') {
    return { result: 'fail', reason: 'OLD_QR', ...noDistance };
  }
  if (!input.inRound) return { result: 'fail', reason: 'OUTSIDE_ROUND', ...noDistance };

  const indoor = input.checkpoint.is_indoor === true;
  if (input.lat === null || input.lng === null) {
    if (indoor) {
      return input.passedThisRound
        ? { result: 'pass_no_gps', reason: 'REPEAT', ...noDistance }
        : { result: 'pass_no_gps', reason: null, ...noDistance };
    }
    return { result: 'fail', reason: 'NO_LOCATION', ...noDistance };
  }

  const siteDistance = Math.round(distanceM(input.lat, input.lng, input.site.lat, input.site.lng));
  const pointDistance = Math.round(distanceM(input.lat, input.lng, input.checkpoint.lat, input.checkpoint.lng));
  const distances = { distance_site_m: siteDistance, distance_point_m: pointDistance };

  if (!indoor) {
    const effectiveRadius =
      input.checkpoint.radius_m === null
        ? input.site.radius_m
        : Math.min(input.checkpoint.radius_m, input.site.radius_m);
    const accuracyCeiling = Math.max(effectiveRadius, 25);
    if (input.accuracy === null || !Number.isFinite(input.accuracy) || input.accuracy > accuracyCeiling) {
      return { result: 'retry', reason: 'GPS_WEAK', ...distances };
    }
  }

  if (siteDistance > input.site.radius_m) {
    return { result: 'fail', reason: 'OUT_OF_SITE', ...distances };
  }
  // จุดในอาคารไม่เช็กรัศมีจุด (GPS ข้างในไม่แม่น) — ยังเช็กรัศมีสถานที่ด้านบน
  if (!indoor && input.checkpoint.radius_m !== null && pointDistance > input.checkpoint.radius_m) {
    return { result: 'fail', reason: 'OUT_OF_POINT', ...distances };
  }
  if (input.passedThisRound) {
    return { result: 'pass', reason: 'REPEAT', ...distances };
  }
  return { result: 'pass', reason: null, ...distances };
}

/** ความเร็วเดินเร็วสุดที่ถือว่าเป็นไปได้ (ม./วิ) — เกินกว่านี้ = ธง "ผิดปกติ" (D-18) */
export const SUSPICIOUS_SPEED_MPS = 3;

/**
 * ธง "ผิดปกติ" เมื่อเวลาเคลื่อนที่ระหว่างสองการสแกนสั้นเกินระยะห่างของจุด
 * ใช้พิกัดของจุด (ไม่เก็บพิกัดยามเพิ่ม) · จุดใกล้กันกว่า 20 ม. ไม่ถือว่าผิดปกติ
 */
export function isAnomalousTravel(
  prevAt: Date,
  now: Date,
  distanceMeters: number,
  maxMps = SUSPICIOUS_SPEED_MPS,
): boolean {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 20) return false;
  const seconds = (now.getTime() - prevAt.getTime()) / 1000;
  if (seconds <= 0) return true;
  return distanceMeters / seconds > maxMps;
}

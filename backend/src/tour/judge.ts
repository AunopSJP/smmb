// ตัดสินผลการสแกนจุดตรวจ — ฟังก์ชันล้วน (เซิร์ฟเวอร์เท่านั้น)
// ลำดับตาม docs/PATROL_IMPLEMENTATION_SPEC.md §4.2 / §6

export type ScanResult = 'pass' | 'fail' | 'retry';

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
  status: 'active' | 'revoked';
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
 * ลำดับ: QR → ได้รับมอบหมาย → QR ยังใช้ได้ → ในรอบ → มีพิกัด → GPS แม่นพอ (retry) → ในขอบเขต → ในรัศมีจุด → ผ่าน
 * - QR ที่ถูกลบ/ยกเลิก แต่ยามไม่ได้ถูกมอบหมาย → NOT_YOUR_SITE (ไม่บอกข้อมูลสถานที่)
 * - เพดานความแม่น = max(ระยะที่มีผล, 25 ม.) โดยระยะที่มีผล = min(รัศมีจุด (ถ้าเปิด), รัศมีสถานที่)
 */
export function judgeScan(input: JudgeInput): JudgeOutput {
  const noDistance = { distance_site_m: null, distance_point_m: null };
  if (!input.qr) return { result: 'fail', reason: 'BAD_QR', ...noDistance };
  if (!input.assigned) return { result: 'fail', reason: 'NOT_YOUR_SITE', ...noDistance };
  if (input.qr.checkpointDeleted || input.qr.status === 'revoked') {
    return { result: 'fail', reason: 'OLD_QR', ...noDistance };
  }
  if (!input.inRound) return { result: 'fail', reason: 'OUTSIDE_ROUND', ...noDistance };

  if (input.lat === null || input.lng === null) {
    return { result: 'fail', reason: 'NO_LOCATION', ...noDistance };
  }

  const siteDistance = Math.round(distanceM(input.lat, input.lng, input.site.lat, input.site.lng));
  const pointDistance = Math.round(distanceM(input.lat, input.lng, input.checkpoint.lat, input.checkpoint.lng));
  const distances = { distance_site_m: siteDistance, distance_point_m: pointDistance };

  const effectiveRadius =
    input.checkpoint.radius_m === null
      ? input.site.radius_m
      : Math.min(input.checkpoint.radius_m, input.site.radius_m);
  const accuracyCeiling = Math.max(effectiveRadius, 25);
  if (input.accuracy === null || !Number.isFinite(input.accuracy) || input.accuracy > accuracyCeiling) {
    return { result: 'retry', reason: 'GPS_WEAK', ...distances };
  }

  if (siteDistance > input.site.radius_m) {
    return { result: 'fail', reason: 'OUT_OF_SITE', ...distances };
  }
  if (input.checkpoint.radius_m !== null && pointDistance > input.checkpoint.radius_m) {
    return { result: 'fail', reason: 'OUT_OF_POINT', ...distances };
  }
  if (input.passedThisRound) {
    return { result: 'pass', reason: 'REPEAT', ...distances };
  }
  return { result: 'pass', reason: null, ...distances };
}

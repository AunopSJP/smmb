import { isAnomalousTravel, judgeScan, type JudgeInput } from './judge.js';

const base: JudgeInput = {
  qr: { status: 'active', checkpointDeleted: false },
  assigned: true,
  inRound: true,
  lat: 13.7565,
  lng: 100.5018,
  accuracy: 8,
  site: { lat: 13.7563, lng: 100.5018, radius_m: 150 },
  checkpoint: { lat: 13.7565, lng: 100.5018, radius_m: 30 },
  passedThisRound: false,
};

const judge = (patch: Partial<JudgeInput>) => judgeScan({ ...base, ...patch });

describe('judge — ตัดสินผลการสแกน', () => {
  it('ไม่เจอ QR → BAD_QR', () => {
    expect(judge({ qr: null })).toMatchObject({ result: 'fail', reason: 'BAD_QR' });
  });

  it('ไม่ได้รับมอบหมาย + QR revoked → NOT_YOUR_SITE (ไม่ใช่ OLD_QR)', () => {
    expect(judge({ assigned: false, qr: { status: 'revoked', checkpointDeleted: false } })).toMatchObject({
      result: 'fail',
      reason: 'NOT_YOUR_SITE',
    });
  });

  it('QR เก่า → OLD_QR', () => {
    expect(judge({ qr: { status: 'revoked', checkpointDeleted: false } })).toMatchObject({ result: 'fail', reason: 'OLD_QR' });
  });

  it('จุดถูกลบ → OLD_QR', () => {
    expect(judge({ qr: { status: 'active', checkpointDeleted: true } })).toMatchObject({ result: 'fail', reason: 'OLD_QR' });
  });

  it('นอกรอบ → OUTSIDE_ROUND', () => {
    expect(judge({ inRound: false })).toMatchObject({ result: 'fail', reason: 'OUTSIDE_ROUND' });
  });

  it('ไม่มีพิกัด → NO_LOCATION', () => {
    expect(judge({ lat: null })).toMatchObject({ result: 'fail', reason: 'NO_LOCATION' });
  });

  it('ไม่มี accuracy → retry GPS_WEAK', () => {
    expect(judge({ accuracy: null })).toMatchObject({ result: 'retry', reason: 'GPS_WEAK' });
  });

  it('GPS ไม่แม่น: accuracy 31 ที่รัศมีจุด 30 → retry', () => {
    expect(judge({ accuracy: 31 })).toMatchObject({ result: 'retry', reason: 'GPS_WEAK' });
  });

  it('GPS พอดีเพดาน: accuracy 30 → ผ่าน', () => {
    expect(judge({ accuracy: 30 })).toMatchObject({ result: 'pass', reason: null });
  });

  it('จุดปิดรัศมี GPS 100 → ผ่าน (เพดาน = รัศมีสถานที่ 150)', () => {
    const out = judge({ checkpoint: { ...base.checkpoint, radius_m: null }, accuracy: 100 });
    expect(out).toMatchObject({ result: 'pass' });
  });

  it('รัศมีจุดใหญ่กว่าสถานที่: จุด 500 สถานที่ 150 accuracy 200 → retry (เพดาน 150)', () => {
    expect(judge({ checkpoint: { ...base.checkpoint, radius_m: 500 }, accuracy: 200 })).toMatchObject({
      result: 'retry',
      reason: 'GPS_WEAK',
    });
  });

  it('นอกสถานที่: ห่างศูนย์กลาง 200 ม. → OUT_OF_SITE (~200)', () => {
    const out = judge({ lat: 13.7581, accuracy: 10 });
    expect(out.result).toBe('fail');
    expect(out.reason).toBe('OUT_OF_SITE');
    expect(out.distance_site_m).toBeGreaterThan(180);
    expect(out.distance_site_m).toBeLessThan(220);
  });

  it('นอกรัศมีจุด: อยู่ศูนย์กลางสถานที่ ห่างจุด ~22 ม. รัศมี 10 → OUT_OF_POINT', () => {
    const out = judge({
      lat: 13.7563,
      lng: 100.5018,
      accuracy: 10,
      checkpoint: { ...base.checkpoint, radius_m: 10 },
    });
    expect(out).toMatchObject({ result: 'fail', reason: 'OUT_OF_POINT' });
  });

  it('จุดปิดรัศมีแต่ไกลจุด 100 ม. ยังอยู่ในสถานที่ → ผ่าน', () => {
    const out = judge({ lat: 13.7574, accuracy: 10, checkpoint: { ...base.checkpoint, radius_m: null } });
    expect(out).toMatchObject({ result: 'pass' });
  });

  it('ผ่าน: อยู่ที่จุด accuracy 8', () => {
    expect(judge({})).toMatchObject({ result: 'pass', reason: null });
  });

  it('ซ้ำในรอบ → ผ่านแต่ reason REPEAT', () => {
    expect(judge({ passedThisRound: true })).toMatchObject({ result: 'pass', reason: 'REPEAT' });
  });

  it('ไม่ได้รับมอบหมาย + ไม่มีพิกัด → NOT_YOUR_SITE (ลำดับก่อน)', () => {
    expect(judge({ assigned: false, lat: null })).toMatchObject({ result: 'fail', reason: 'NOT_YOUR_SITE' });
  });

  describe('จุดในอาคาร (D-18)', () => {
    const indoor = { ...base.checkpoint, is_indoor: true };

    it('ไม่มีพิกัด → ผ่านแบบไม่มีพิกัดยืนยัน (pass_no_gps)', () => {
      expect(judge({ checkpoint: indoor, lat: null, lng: null })).toMatchObject({
        result: 'pass_no_gps',
        reason: null,
        distance_site_m: null,
      });
    });

    it('ไม่มีพิกัด + ซ้ำในรอบ → pass_no_gps พร้อม REPEAT', () => {
      expect(judge({ checkpoint: indoor, lat: null, lng: null, passedThisRound: true })).toMatchObject({
        result: 'pass_no_gps',
        reason: 'REPEAT',
      });
    });

    it('มีพิกัดหยาบนอกจุดแต่อยู่ในสถานที่ → ผ่าน (ไม่เช็กรัศมีจุด/accuracy)', () => {
      const out = judge({
        checkpoint: { ...indoor, radius_m: 10 },
        lat: 13.7574,
        accuracy: 200,
      });
      expect(out).toMatchObject({ result: 'pass', reason: null });
      expect(out.distance_point_m).toBeGreaterThan(50);
    });

    it('มีพิกัดแต่อยู่นอกสถานที่ → OUT_OF_SITE (ยังเช็กรัศมีสถานที่)', () => {
      expect(judge({ checkpoint: indoor, lat: 13.7581, accuracy: 200 })).toMatchObject({
        result: 'fail',
        reason: 'OUT_OF_SITE',
      });
    });

    it('จุดปกติยังต้องมีพิกัด (ไม่ใช่จุดในอาคาร)', () => {
      expect(judge({ lat: null })).toMatchObject({ result: 'fail', reason: 'NO_LOCATION' });
    });
  });

  describe('ธงผิดปกติ (D-18)', () => {
    const t = new Date('2026-12-11T10:00:00Z');
    const at = (seconds: number) => new Date(t.getTime() + seconds * 1000);

    it('เดิน 100 ม. ใน 60 วิ (1.7 ม./วิ) → ไม่ผิดปกติ', () => {
      expect(isAnomalousTravel(t, at(60), 100)).toBe(false);
    });

    it('100 ม. ใน 10 วิ (10 ม./วิ) → ผิดปกติ', () => {
      expect(isAnomalousTravel(t, at(10), 100)).toBe(true);
    });

    it('จุดใกล้กันกว่า 20 ม. ไม่ถือว่าผิดปกติ แม้เวลาสั้น', () => {
      expect(isAnomalousTravel(t, at(1), 15)).toBe(false);
    });

    it('เวลาย้อนกลับ/เท่ากันกับระยะไกล → ผิดปกติ', () => {
      expect(isAnomalousTravel(t, t, 50)).toBe(true);
    });
  });
});

-- จุดในอาคาร + ธงผิดปกติของการสแกนจุดตรวจ (D-18 · R1-E3) — 2026-12-11
-- จุดในอาคาร: ไม่ต้องใช้ GPS แม่น · ไม่มีพิกัด = ผ่านแบบ "ไม่มีพิกัดยืนยัน" (pass_no_gps)
-- ยังเช็กรัศมีสถานที่ด้วยพิกัดหยาบถ้ามี · ไม่เก็บพิกัดยามเพิ่ม

ALTER TABLE app.tour_checkpoint_tb ADD COLUMN is_indoor boolean NOT NULL DEFAULT false;

-- log เป็น append-only → เพิ่มคอลัมน์ได้ ไม่แตะแถวเดิม
ALTER TABLE app.tour_scan_log_tb ADD COLUMN anomaly_flag boolean NOT NULL DEFAULT false;

-- ขยายค่าผลสแกน: pass_no_gps = ผ่านแต่ไม่มีพิกัดยืนยัน
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'app.tour_scan_log_tb'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%result%'
  LOOP
    EXECUTE format('ALTER TABLE app.tour_scan_log_tb DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE app.tour_scan_log_tb ADD CONSTRAINT tour_scan_log_tb_result_check
  CHECK (result IN ('pass', 'pass_no_gps', 'fail', 'retry'));

-- index สำหรับนับ "ผ่าน" ต้องรวมแบบไม่มีพิกัด
DROP INDEX IF EXISTS app.ix_tour_scan_cp_pass;
CREATE INDEX ix_tour_scan_cp_pass ON app.tour_scan_log_tb (tour_checkpoint_id, created_date)
  WHERE result IN ('pass', 'pass_no_gps');

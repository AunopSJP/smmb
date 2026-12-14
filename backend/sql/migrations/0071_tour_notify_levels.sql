-- ระดับการแจ้งเตือนจุดตรวจ + สรุปเช้า (D-21 · D-39 · R1-E7/E8) — 2026-12-11
-- ต่อจากตาราง tour_site_notify_tb (R1-E6) · เพิ่มช่วงเงียบ/เวลาสรุป/ตัวนับรอบที่ไม่มีการสแกนเลย

ALTER TABLE app.tour_site_notify_tb
  ADD COLUMN quiet_from text NOT NULL DEFAULT '22:00' CHECK (quiet_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD COLUMN quiet_to   text NOT NULL DEFAULT '06:00' CHECK (quiet_to ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD COLUMN digest_time text NOT NULL DEFAULT '07:00' CHECK (digest_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  ADD COLUMN digest_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN digest_last_date date;

-- จำนวนการสแกน (ทุกผล) ในรอบ — ใช้ตัดสิน "ทั้งรอบไม่มีการสแกนเลย" + นับรอบติดกัน
ALTER TABLE app.tour_round_tb ADD COLUMN scan_count int NOT NULL DEFAULT 0;

-- ข้อความถึงเจ้าของจากไรเดอร์ (R02) — 2026-12-15
-- เพิ่มคอลัมน์ message ใน delivery_tb (ไม่บังคับ · สูงสุด 200 ตัวอักษร · ไม่เก็บข้อมูลตัวตนไรเดอร์)

ALTER TABLE app.delivery_tb
  ADD COLUMN message text CHECK (message IS NULL OR char_length(message) <= 200);

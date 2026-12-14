-- แจ้งว่าเข้าระบบไม่ได้ (D-35 · R1-E11) — 2026-12-11
-- ต่อยอดคิวคำขอของยาม: เพิ่มชนิด login_help (แจ้งจากหน้า login ตอนกลางคืน) + เหตุผล + สถานที่ที่กำลังจะเข้า
-- แอดมินรับเรื่อง 08:00–20:00 · นอกเวลาใช้ปุ่มนี้ได้โดยไม่ต้องล็อกอิน (rate limit)

ALTER TABLE app.tour_reset_request_tb
  ADD COLUMN kind text NOT NULL DEFAULT 'reset' CHECK (kind IN ('reset', 'login_help')),
  ADD COLUMN reason text CHECK (reason IS NULL OR char_length(reason) <= 200),
  ADD COLUMN tour_site_id uuid REFERENCES app.tour_site_tb (tour_site_id);

CREATE INDEX ix_tour_reset_kind ON app.tour_reset_request_tb (kind, status, created_date DESC);

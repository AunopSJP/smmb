-- ตู้ผูกกับสถานที่ของแพ็กเกจจุดตรวจ (D-07 · D-43) — 2026-12-14
-- 1 ตู้อยู่ได้ 1 สถานที่ · ลบสถานที่ = ตู้ยังอยู่แต่หลุดความเชื่อมโยง

ALTER TABLE app.box_tb
  ADD COLUMN tour_site_id uuid REFERENCES app.tour_site_tb (tour_site_id) ON DELETE SET NULL;

CREATE INDEX ix_box_tour_site ON app.box_tb (tour_site_id) WHERE tour_site_id IS NOT NULL;

-- เครื่องกลางของจุดตรวจ (D-19 · R1-E4) — 2026-12-11
-- เจ้าของเปิดต่อสถานที่ · เครื่องที่ผูกแล้วล็อกอินแบบ "แตะชื่อยาม + รหัส" ได้
-- session ของเครื่องกลาง = 12 ชม. ไม่ต่ออายุแบบ 30 วัน (หมดเมื่อจบกะ = E5 / ไม่ใช้งาน 12 ชม.)

ALTER TABLE app.tour_site_tb ADD COLUMN shared_device boolean NOT NULL DEFAULT false;

-- session ที่สร้างจากเครื่องกลาง (ใช้เลือก TTL 12 ชม. ตอนตรวจ/ต่ออายุ)
ALTER TABLE app.session_tb ADD COLUMN shared_device boolean NOT NULL DEFAULT false;

-- เครื่องที่ผูกกับสถานที่ · เก็บเฉพาะ hash ของ X-Device-Id (แบบ user_device_tb)
CREATE TABLE app.tour_shared_device_tb (
  tour_shared_device_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_site_id          uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  device_hash           text NOT NULL UNIQUE,
  device_label          text CHECK (device_label IS NULL OR char_length(device_label) <= 80),
  created_date          timestamptz NOT NULL DEFAULT now(),
  updated_date          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tour_shared_device_site ON app.tour_shared_device_tb (tour_site_id);

CREATE TRIGGER trg_tour_shared_device_updated_date BEFORE UPDATE ON app.tour_shared_device_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

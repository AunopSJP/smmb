-- การเข้าเวร/ออกเวรของยามจุดตรวจ (D-40 · R1-E5) — 2026-12-11
-- สแกนครั้งแรก = เริ่มเวรอัตโนมัติ · ลืมออก = ปิดเองหลังรอบสุดท้ายของวัน
-- ไม่มีตารางเวร/สาย/ขาด/ลงโทษ — ที่เหลือเป็นข้อเสนอหลังนำร่อง

CREATE TABLE app.tour_shift_tb (
  tour_shift_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  guard_user_id   text NOT NULL REFERENCES app.user_tb (user_id),
  tour_site_id    uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  started_date    timestamptz NOT NULL DEFAULT now(),
  ended_date      timestamptz,
  ended_by        text REFERENCES app.user_tb (user_id),
  start_source    text NOT NULL DEFAULT 'manual' CHECK (start_source IN ('manual', 'scan')),
  end_source      text CHECK (end_source IN ('manual', 'auto')),
  created_date    timestamptz NOT NULL DEFAULT now(),
  updated_date    timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_date IS NULL OR ended_date >= started_date),
  CHECK ((ended_date IS NULL) = (end_source IS NULL))
);

-- ยามหนึ่งคนเข้าเวรได้ครั้งละ 1 สถานที่
CREATE UNIQUE INDEX uq_tour_shift_open ON app.tour_shift_tb (guard_user_id) WHERE ended_date IS NULL;
CREATE INDEX ix_tour_shift_site ON app.tour_shift_tb (tour_site_id, started_date DESC);

CREATE TRIGGER trg_tour_shift_updated_date BEFORE UPDATE ON app.tour_shift_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

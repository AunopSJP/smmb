-- โต้แย้งจุดพลาด + บันทึกการเปิดสรุปเช้า (D-41 · R1-E14a) — 2026-12-14
-- กติกา (grill 2026-12-14): เจ้าของ/ผู้ดูแลยื่นได้ภายใน 7 วัน · เจ้าของสถานที่ตัดสิน
-- คำโต้แย้งไม่ลบ/ไม่แก้ผลรอบเดิม · ใช้แยกนับ metric 3 ของการนำร่องเท่านั้น

CREATE TABLE app.tour_round_dispute_tb (
  tour_round_dispute_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_round_id          bigint NOT NULL REFERENCES app.tour_round_tb (tour_round_id),
  tour_site_id           uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  disputed_by            text NOT NULL REFERENCES app.user_tb (user_id),
  reason                 text NOT NULL CHECK (char_length(reason) BETWEEN 5 AND 1000),
  status                 text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'rejected')),
  resolved_by            text REFERENCES app.user_tb (user_id),
  resolved_date          timestamptz,
  resolution_note        text CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 1000),
  created_date           timestamptz NOT NULL DEFAULT now(),
  updated_date           timestamptz NOT NULL DEFAULT now(),
  -- หนึ่งคนยื่นได้ครั้งเดียวต่อรอบ (ไม่ให้กดซ้ำเพื่อเปลี่ยนคำให้ตัวเอง)
  UNIQUE (tour_round_id, disputed_by)
);
CREATE INDEX ix_tour_dispute_site ON app.tour_round_dispute_tb (tour_site_id, status, created_date DESC);
CREATE INDEX ix_tour_dispute_round ON app.tour_round_dispute_tb (tour_round_id);

CREATE TRIGGER trg_tour_dispute_updated_date BEFORE UPDATE ON app.tour_round_dispute_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

-- บันทึกว่าเจ้าของ/ผู้ดูแล "เปิดสรุปวันนั้นไหม" (เก็บแค่เปิด/ไม่เปิด · วันละครั้งต่อคน)
CREATE TABLE app.tour_digest_open_tb (
  user_id      text NOT NULL REFERENCES app.user_tb (user_id),
  digest_date  date NOT NULL,
  created_date timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, digest_date)
);
CREATE INDEX ix_tour_digest_open_date ON app.tour_digest_open_tb (digest_date);

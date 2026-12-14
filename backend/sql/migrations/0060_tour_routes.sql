-- เส้นทางตรวจของแพ็กเกจจุดตรวจ (D-17 · D-17a · R1-E1) — 2026-12-11
-- 1 สถานที่มีหลายเส้นทาง · เส้นทาง = ชื่อ + ชุดจุด + ตารางรอบของตัวเอง (≤ 4 ช่วง/วัน ใช้ร่วมกับเพดานเดิม)
-- สแกน 1 ครั้งนับให้ทุกเส้นทางที่บรรจุจุดนั้นและกำลังอยู่ในรอบ · ไม่บังคับลำดับ
-- คอลัมน์ตารางรอบเดิมใน tour_site_tb ยังอยู่ (เลิกใช้เป็นแหล่งจริง แต่คงไว้เป็นค่า legacy)

CREATE TABLE app.tour_route_tb (
  tour_route_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_site_id    uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  round_days      smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}'
                  CHECK (cardinality(round_days) BETWEEN 1 AND 7 AND round_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  round_every_min int NOT NULL DEFAULT 120 CHECK (round_every_min BETWEEN 30 AND 720 AND round_every_min % 30 = 0),
  round_from      text NOT NULL DEFAULT '00:00' CHECK (round_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  round_to        text NOT NULL DEFAULT '24:00' CHECK (round_to ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'),
  schedule_changed_date timestamptz NOT NULL DEFAULT now(),
  is_default      boolean NOT NULL DEFAULT false,
  created_date    timestamptz NOT NULL DEFAULT now(),
  updated_date    timestamptz NOT NULL DEFAULT now(),
  deleted_date    timestamptz
);
CREATE INDEX ix_tour_route_site ON app.tour_route_tb (tour_site_id) WHERE deleted_date IS NULL;
-- เส้นทางหลัก ("ทุกจุด") มีได้ 1 ต่อสถานที่
CREATE UNIQUE INDEX uq_tour_route_default ON app.tour_route_tb (tour_site_id)
  WHERE is_default AND deleted_date IS NULL;

CREATE TABLE app.tour_route_checkpoint_tb (
  tour_route_id      uuid NOT NULL REFERENCES app.tour_route_tb (tour_route_id),
  tour_checkpoint_id uuid NOT NULL REFERENCES app.tour_checkpoint_tb (tour_checkpoint_id),
  created_date       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tour_route_id, tour_checkpoint_id)
);
CREATE INDEX ix_tour_route_cp_point ON app.tour_route_checkpoint_tb (tour_checkpoint_id);

-- รอบที่จบแล้วผูกกับเส้นทาง (เดิมผูกกับสถานที่)
ALTER TABLE app.tour_round_tb ADD COLUMN tour_route_id uuid REFERENCES app.tour_route_tb (tour_route_id);

-- ย้ายข้อจำกัดเดิม (site, start) → (route, start) เพื่อให้หลายเส้นทางมีรอบเวลาเดียวกันได้
ALTER TABLE app.tour_round_tb DROP CONSTRAINT IF EXISTS tour_round_tb_tour_site_id_round_start_date_key;
CREATE UNIQUE INDEX uq_tour_round_route_start ON app.tour_round_tb (tour_route_id, round_start_date)
  WHERE tour_route_id IS NOT NULL;

-- ข้อมูลเดิม: ทุกสถานที่ได้เส้นทาง "ทุกจุด" ที่ใช้ตารางรอบเดิม + บรรจุจุดที่ยังใช้งานทั้งหมด
INSERT INTO app.tour_route_tb
  (tour_site_id, name, round_days, round_every_min, round_from, round_to, schedule_changed_date, is_default)
SELECT tour_site_id, 'ทุกจุด', round_days, round_every_min, round_from, round_to, schedule_changed_date, true
FROM app.tour_site_tb;

INSERT INTO app.tour_route_checkpoint_tb (tour_route_id, tour_checkpoint_id)
SELECT r.tour_route_id, c.tour_checkpoint_id
FROM app.tour_route_tb r
JOIN app.tour_checkpoint_tb c ON c.tour_site_id = r.tour_site_id AND c.deleted_date IS NULL
WHERE r.is_default;

-- แถวรอบเดิมทั้งหมดเป็นของเส้นทาง "ทุกจุด" (ตาราง log เป็น append-only → ปิด trigger เฉพาะใน migration)
ALTER TABLE app.tour_round_tb DISABLE TRIGGER trg_tour_round_append_only;
UPDATE app.tour_round_tb t
SET tour_route_id = r.tour_route_id
FROM app.tour_route_tb r
WHERE r.tour_site_id = t.tour_site_id AND r.is_default AND t.tour_route_id IS NULL;
ALTER TABLE app.tour_round_tb ENABLE TRIGGER trg_tour_round_append_only;

CREATE TRIGGER trg_tour_route_updated_date BEFORE UPDATE ON app.tour_route_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

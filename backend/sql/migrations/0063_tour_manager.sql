-- ผู้ดูแลสถานที่ของจุดตรวจ (D-34 · R1-E6) — 2026-12-11
-- เจ้าของเชิญด้วยลิงก์ (7 วัน ใช้ครั้งเดียว) · ผู้ดูแลดูได้อย่างเดียว (ภาพรวม/แผนที่/บันทึก)
-- ห้ามแก้จุด/QR/ชวนยาม/แพ็ก · ความเป็นส่วนตัวเท่าเจ้าของ (ไม่เห็นพิกัดดิบของยาม)
-- + ตั้งค่าการแจ้งเตือนต่อสถานที่ (โครงข้อมูลสำหรับ R1-E7)

ALTER TABLE app.user_role_tb DROP CONSTRAINT user_role_tb_role_check;
ALTER TABLE app.user_role_tb ADD CONSTRAINT user_role_tb_role_check
  CHECK (role IN ('admin', 'owner', 'officer', 'technician', 'site_owner', 'guard', 'tour_manager'));

-- ผู้ดูแลที่ได้รับอนุมัติแล้ว (ความสัมพันธ์ระยะยาว · ลบแถวได้เพราะไม่ใช่ log)
CREATE TABLE app.tour_site_manager_tb (
  tour_site_manager_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_site_id         uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  manager_user_id      text NOT NULL REFERENCES app.user_tb (user_id),
  owner_user_id        text NOT NULL REFERENCES app.user_tb (user_id),
  status               text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
  decided_date         timestamptz,
  removed_by           text REFERENCES app.user_tb (user_id),
  created_date         timestamptz NOT NULL DEFAULT now(),
  updated_date         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tour_site_id, manager_user_id)
);
CREATE INDEX ix_tour_manager_user ON app.tour_site_manager_tb (manager_user_id) WHERE status = 'active';
CREATE INDEX ix_tour_manager_site ON app.tour_site_manager_tb (tour_site_id) WHERE status = 'active';

-- ลิงก์คำชวนผู้ดูแล · เก็บเฉพาะ hash · 7 วัน · ใช้ครั้งเดียว
CREATE TABLE app.tour_manager_invite_tb (
  tour_manager_invite_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id          text NOT NULL REFERENCES app.user_tb (user_id),
  tour_site_id           uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  phone                  text NOT NULL CHECK (phone ~ '^0[0-9]{9}$'),
  invite_name            text NOT NULL CHECK (char_length(invite_name) BETWEEN 1 AND 80),
  token_hash             text NOT NULL UNIQUE,
  status                 text NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'cancelled')),
  expires_date           timestamptz NOT NULL,
  manager_user_id        text REFERENCES app.user_tb (user_id),
  decided_date           timestamptz,
  created_date           timestamptz NOT NULL DEFAULT now(),
  updated_date           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tour_manager_invite_site ON app.tour_manager_invite_tb (tour_site_id, status);
CREATE INDEX ix_tour_manager_invite_phone ON app.tour_manager_invite_tb (phone, status);

-- ตั้งค่าการแจ้งเตือนต่อสถานที่ (โครงข้อมูล · พฤติกรรมเต็มอยู่ R1-E7)
CREATE TABLE app.tour_site_notify_tb (
  tour_site_id                          uuid PRIMARY KEY REFERENCES app.tour_site_tb (tour_site_id),
  urgent_to_manager                     boolean NOT NULL DEFAULT true,
  owner_daily_digest                    boolean NOT NULL DEFAULT true,
  owner_urgent_after_consecutive_missed int NOT NULL DEFAULT 2 CHECK (owner_urgent_after_consecutive_missed BETWEEN 1 AND 10),
  updated_date                          timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_tour_manager_updated_date BEFORE UPDATE ON app.tour_site_manager_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_manager_invite_updated_date BEFORE UPDATE ON app.tour_manager_invite_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

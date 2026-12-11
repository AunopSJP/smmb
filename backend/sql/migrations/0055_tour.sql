-- แพ็กเกจจุดตรวจ (guard tour) รอบ 1 · docs/PATROL_IMPLEMENTATION_SPEC.md (อัปเดต 2026-12-11)
-- คำนำหน้า tour_ (ไม่ใช้ patrol_ เพราะชนกับเวลาตรวจของระบบตู้)

ALTER TABLE app.user_role_tb DROP CONSTRAINT user_role_tb_role_check;
ALTER TABLE app.user_role_tb ADD CONSTRAINT user_role_tb_role_check
  CHECK (role IN ('admin','owner','officer','technician','site_owner','guard'));

-- สถานที่ · ขอบเขต = วงกลม · รอบตรวจแบบช่วง 1 ชุด
CREATE TABLE app.tour_site_tb (
  tour_site_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id   text NOT NULL REFERENCES app.user_tb (user_id),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  center_lat      double precision NOT NULL CHECK (center_lat BETWEEN -90 AND 90),
  center_lng      double precision NOT NULL CHECK (center_lng BETWEEN -180 AND 180),
  radius_m        int NOT NULL DEFAULT 150 CHECK (radius_m BETWEEN 20 AND 5000),
  round_days      smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}'
                  CHECK (cardinality(round_days) BETWEEN 1 AND 7 AND round_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  round_every_min int NOT NULL DEFAULT 120 CHECK (round_every_min BETWEEN 30 AND 720 AND round_every_min % 30 = 0),
  round_from      text NOT NULL DEFAULT '00:00' CHECK (round_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  round_to        text NOT NULL DEFAULT '24:00' CHECK (round_to ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'),
  schedule_changed_date timestamptz NOT NULL DEFAULT now(),
  created_date    timestamptz NOT NULL DEFAULT now(),
  updated_date    timestamptz NOT NULL DEFAULT now(),
  deleted_date    timestamptz
);
CREATE INDEX ix_tour_site_owner ON app.tour_site_tb (owner_user_id) WHERE deleted_date IS NULL;

-- จุดตรวจ · radius_m NULL = ไม่เช็กรัศมีจุด (เช็กแค่ขอบเขตสถานที่)
CREATE TABLE app.tour_checkpoint_tb (
  tour_checkpoint_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_site_id       uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  name               text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  note               text CHECK (note IS NULL OR char_length(note) <= 200),
  lat                double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng                double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  radius_m           int CHECK (radius_m IS NULL OR radius_m BETWEEN 5 AND 500),
  created_date       timestamptz NOT NULL DEFAULT now(),
  updated_date       timestamptz NOT NULL DEFAULT now(),
  deleted_date       timestamptz
);
CREATE INDEX ix_tour_checkpoint_site ON app.tour_checkpoint_tb (tour_site_id) WHERE deleted_date IS NULL;

-- QR ของจุดตรวจ · token สุ่ม + รหัสใต้ QR · ออกใหม่ = ใบเก่า revoked
CREATE TABLE app.tour_qr_code_tb (
  tour_qr_code_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_checkpoint_id uuid NOT NULL REFERENCES app.tour_checkpoint_tb (tour_checkpoint_id),
  token              text NOT NULL UNIQUE CHECK (token ~ '^[A-Z0-9]{16}$'),
  print_code         text NOT NULL UNIQUE CHECK (print_code ~ '^[A-Z0-9]{6}$'),
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  revoked_date       timestamptz,
  created_date       timestamptz NOT NULL DEFAULT now(),
  updated_date       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_tour_qr_active ON app.tour_qr_code_tb (tour_checkpoint_id) WHERE status = 'active';

-- ยามในสังกัดเจ้าของ (ความสัมพันธ์ระยะยาว ไม่ใช่คำชวน) · pending = รอยามตอบรับลิงก์
CREATE TABLE app.tour_guard_tb (
  tour_guard_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id   text NOT NULL REFERENCES app.user_tb (user_id),
  guard_user_id   text NOT NULL REFERENCES app.user_tb (user_id),
  status          text NOT NULL CHECK (status IN ('pending','active','declined','cancelled','ended')),
  decided_date    timestamptz,
  ended_by        text REFERENCES app.user_tb (user_id),
  created_date    timestamptz NOT NULL DEFAULT now(),
  updated_date    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_tour_guard_open ON app.tour_guard_tb (owner_user_id, guard_user_id)
  WHERE status IN ('pending','active');
CREATE INDEX ix_tour_guard_guard ON app.tour_guard_tb (guard_user_id) WHERE status IN ('pending','active');

-- ลิงก์คำชวนยาม (2026-12-11) · เก็บเฉพาะ hash · 7 วัน · ใช้ครั้งเดียว
CREATE TABLE app.tour_guard_invite_tb (
  tour_guard_invite_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id        text NOT NULL REFERENCES app.user_tb (user_id),
  phone                text NOT NULL CHECK (phone ~ '^0[0-9]{9}$'),
  invite_name          text NOT NULL CHECK (char_length(invite_name) BETWEEN 1 AND 80),
  token_hash           text NOT NULL UNIQUE,
  status               text NOT NULL DEFAULT 'pending'
                       CHECK (status IN ('pending','accepted','declined','expired','cancelled')),
  expires_date         timestamptz NOT NULL,
  guard_user_id        text REFERENCES app.user_tb (user_id),
  decided_date         timestamptz,
  created_date         timestamptz NOT NULL DEFAULT now(),
  updated_date         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tour_invite_owner ON app.tour_guard_invite_tb (owner_user_id, status);
CREATE INDEX ix_tour_invite_phone ON app.tour_guard_invite_tb (phone, status);

-- ยามที่ได้รับมอบหมายสถานที่ (ลบแถวได้ เพราะไม่ใช่ log)
CREATE TABLE app.tour_site_guard_tb (
  tour_site_id  uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  guard_user_id text NOT NULL REFERENCES app.user_tb (user_id),
  created_date  timestamptz NOT NULL DEFAULT now(),
  updated_date  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tour_site_id, guard_user_id)
);
CREATE INDEX ix_tour_site_guard_guard ON app.tour_site_guard_tb (guard_user_id);

-- บันทึกทุกการสแกน/พิมพ์รหัส แม้ไม่ผ่าน · append-only · พิกัดดิบห้ามส่งให้เจ้าของสถานที่
CREATE TABLE app.tour_scan_log_tb (
  tour_scan_log_id   bigserial PRIMARY KEY,
  user_id            text NOT NULL REFERENCES app.user_tb (user_id),
  tour_site_id       uuid REFERENCES app.tour_site_tb (tour_site_id),
  tour_checkpoint_id uuid REFERENCES app.tour_checkpoint_tb (tour_checkpoint_id),
  tour_qr_code_id    uuid REFERENCES app.tour_qr_code_tb (tour_qr_code_id),
  method             text NOT NULL CHECK (method IN ('qr','code')),
  raw                text CHECK (raw IS NULL OR char_length(raw) <= 200),
  lat                double precision,
  lng                double precision,
  accuracy_m         real,
  distance_site_m    int,
  distance_point_m   int,
  result             text NOT NULL CHECK (result IN ('pass','fail','retry')),
  reason             text,
  round_start_date   timestamptz,
  ip                 inet,
  created_date       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tour_scan_site ON app.tour_scan_log_tb (tour_site_id, created_date DESC);
CREATE INDEX ix_tour_scan_cp_pass ON app.tour_scan_log_tb (tour_checkpoint_id, created_date) WHERE result = 'pass';
CREATE INDEX ix_tour_scan_user ON app.tour_scan_log_tb (user_id, created_date DESC);
CREATE TRIGGER trg_tour_scan_log_append_only BEFORE UPDATE OR DELETE ON app.tour_scan_log_tb
  FOR EACH ROW EXECUTE FUNCTION app.reject_log_change();

-- ปัญหาที่ยามแจ้ง (หลังสแกนผ่าน · 1 ครั้งต่อการสแกน · ข้อความอย่างเดียว)
CREATE TABLE app.tour_issue_tb (
  tour_issue_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_scan_log_id   bigint NOT NULL UNIQUE REFERENCES app.tour_scan_log_tb (tour_scan_log_id),
  tour_site_id       uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  tour_checkpoint_id uuid NOT NULL REFERENCES app.tour_checkpoint_tb (tour_checkpoint_id),
  user_id            text NOT NULL REFERENCES app.user_tb (user_id),
  note               text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
  status             text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolved_by        text REFERENCES app.user_tb (user_id),
  resolved_date      timestamptz,
  created_date       timestamptz NOT NULL DEFAULT now(),
  updated_date       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tour_issue_site ON app.tour_issue_tb (tour_site_id, status, created_date DESC);

-- ผลของรอบที่จบแล้ว (scheduler เขียน 1 แถวต่อรอบ) · append-only
CREATE TABLE app.tour_round_tb (
  tour_round_id          bigserial PRIMARY KEY,
  tour_site_id           uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  round_start_date       timestamptz NOT NULL,
  round_end_date         timestamptz NOT NULL,
  total                  int NOT NULL,
  done                   int NOT NULL,
  missed_checkpoint_ids  uuid[] NOT NULL DEFAULT '{}',
  created_date           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tour_site_id, round_start_date)
);
CREATE TRIGGER trg_tour_round_append_only BEFORE UPDATE OR DELETE ON app.tour_round_tb
  FOR EACH ROW EXECUTE FUNCTION app.reject_log_change();

-- คำขอเปิดใช้แพ็กเกจ / ขอเพิ่มบทบาท (สมัครเอง 2026-12-11) · รอแอดมินอนุมัติ
CREATE TABLE app.tour_owner_request_tb (
  tour_owner_request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text NOT NULL REFERENCES app.user_tb (user_id),
  site_name             text CHECK (site_name IS NULL OR char_length(site_name) BETWEEN 1 AND 80),
  status                text NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','approved','rejected','cancelled')),
  reason                text CHECK (reason IS NULL OR char_length(reason) <= 300),
  decided_by            text REFERENCES app.user_tb (user_id),
  decided_date          timestamptz,
  created_date          timestamptz NOT NULL DEFAULT now(),
  updated_date          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_tour_owner_request_pending ON app.tour_owner_request_tb (user_id) WHERE status = 'pending';
CREATE INDEX ix_tour_owner_request_status ON app.tour_owner_request_tb (status, created_date);

-- คำขอลืมรหัสของยาม (แอดมินรีเซ็ตเท่านั้น 2026-12-11)
CREATE TABLE app.tour_reset_request_tb (
  tour_reset_request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text NOT NULL REFERENCES app.user_tb (user_id),
  status                text NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','resolved','cancelled')),
  resolved_by           text REFERENCES app.user_tb (user_id),
  resolved_date         timestamptz,
  created_date          timestamptz NOT NULL DEFAULT now(),
  updated_date          timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_tour_reset_request_pending ON app.tour_reset_request_tb (user_id) WHERE status = 'pending';
CREATE INDEX ix_tour_reset_request_status ON app.tour_reset_request_tb (status, created_date);

-- updated_date (trigger ใน 0001 ผูกเฉพาะตารางที่มีตอนนั้น → ตารางใหม่ต้องผูกเอง)
CREATE TRIGGER trg_tour_site_updated_date BEFORE UPDATE ON app.tour_site_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_checkpoint_updated_date BEFORE UPDATE ON app.tour_checkpoint_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_qr_code_updated_date BEFORE UPDATE ON app.tour_qr_code_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_guard_updated_date BEFORE UPDATE ON app.tour_guard_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_guard_invite_updated_date BEFORE UPDATE ON app.tour_guard_invite_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_site_guard_updated_date BEFORE UPDATE ON app.tour_site_guard_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_issue_updated_date BEFORE UPDATE ON app.tour_issue_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_owner_request_updated_date BEFORE UPDATE ON app.tour_owner_request_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_reset_request_updated_date BEFORE UPDATE ON app.tour_reset_request_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

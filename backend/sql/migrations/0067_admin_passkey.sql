-- ป้องกันบัญชีแอดมิน: passkey (WebAuthn) + รหัสกู้คืน (D-36 · R1-A6) — 2026-12-11
-- - แอดมินต้องมี passkey ≥ 1 เครื่อง · ล็อกอิน = รหัสผ่าน + passkey
-- - รหัสตั้งต้น/กู้คืนเป็นรหัสใช้ครั้งเดียว เก็บแค่ hash (แสดงครั้งเดียวตอน admin:create / ตั้งใหม่)
-- - session แอดมิน 12 ชม. ไม่ต่ออายุ (ไม่ sliding)

CREATE TABLE app.admin_passkey_tb (
  admin_passkey_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          text NOT NULL REFERENCES app.user_tb (user_id) ON DELETE CASCADE,
  credential_id    text NOT NULL UNIQUE,              -- base64url จาก WebAuthn
  public_key       bytea NOT NULL,
  counter          bigint NOT NULL DEFAULT 0,
  transports       text[] NOT NULL DEFAULT '{}',
  device_name      text CHECK (device_name IS NULL OR length(device_name) <= 100),
  device_type      text,                              -- singleDevice | multiDevice (จาก WebAuthn)
  backed_up        boolean NOT NULL DEFAULT false,
  created_date     timestamptz NOT NULL DEFAULT now(),
  last_used_date   timestamptz,
  revoked_date     timestamptz
);
CREATE INDEX ix_admin_passkey_user ON app.admin_passkey_tb (user_id) WHERE revoked_date IS NULL;

CREATE TABLE app.admin_recovery_code_tb (
  admin_recovery_code_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      text NOT NULL REFERENCES app.user_tb (user_id) ON DELETE CASCADE,
  kind         text NOT NULL DEFAULT 'recovery' CHECK (kind IN ('setup', 'recovery')),
  code_hash    text NOT NULL UNIQUE,                  -- sha256 ของรหัสที่ตัดขีดแล้ว
  expires_date timestamptz,                           -- setup = 24 ชม. · recovery = ไม่หมดอายุจนใช้
  used_date    timestamptz,
  created_date timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_admin_recovery_user ON app.admin_recovery_code_tb (user_id) WHERE used_date IS NULL;

-- session แอดมิน: 12 ชม. ไม่ต่ออายุ · เก็บเวลายืนยัน passkey ล่าสุด (บังคับยืนยันซ้ำ 5 นาทีก่อนงานอ่อนไหว)
ALTER TABLE app.session_tb
  ADD COLUMN admin_session boolean NOT NULL DEFAULT false,
  ADD COLUMN passkey_verified_date timestamptz;

-- ใบ session ของแอดมินที่ค้างจากก่อนอัปเกรด → บังคับล็อกอินใหม่ผ่าน passkey
UPDATE app.session_tb SET revoked_date = now()
WHERE revoked_date IS NULL
  AND user_id IN (SELECT user_id FROM app.user_role_tb WHERE role = 'admin' AND status = 'active');

COMMENT ON TABLE app.admin_passkey_tb IS 'WebAuthn credential ของแอดมิน (1 คนหลายเครื่องได้)';
COMMENT ON TABLE app.admin_recovery_code_tb IS 'รหัสตั้ง passkey ครั้งแรก / รหัสกู้คืน — ใช้ครั้งเดียว เก็บ hash';

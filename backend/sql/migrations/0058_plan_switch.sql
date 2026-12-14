-- เจ้าของบ้านเปลี่ยนแพ็กเกจเอง (✅ 2026-12-11)
-- - แพ็กที่แอดมินเปิด self-serve เท่านั้น · ฟรีเปลี่ยนทันที · แพ็กเสียเงิน = โอน+สลิป+แอดมินตรวจ (subscription รายเดือน/ปี)
-- - ยังไม่มี payment gateway · สลิปเก็บใน Postgres แบบ private

ALTER TABLE app.plan_tb
  ADD COLUMN is_self_serve boolean NOT NULL DEFAULT false,
  ADD COLUMN price_amount int NOT NULL DEFAULT 0 CHECK (price_amount >= 0),
  ADD COLUMN billing_period text CHECK (billing_period IN ('month','year')),
  ADD CONSTRAINT plan_billing_pair CHECK (
    (price_amount = 0 AND billing_period IS NULL)
    OR (price_amount > 0 AND billing_period IS NOT NULL)
  );

-- แพ็กฟรีให้เจ้าของเลือกเองได้เป็นค่าเริ่มต้น
UPDATE app.plan_tb SET is_self_serve = true WHERE plan_code = 'free';

-- คำขอเปลี่ยน/ต่อแพ็ก (เก็บ snapshot ราคา ณ ตอนขอ)
CREATE TABLE app.plan_change_request_tb (
  plan_change_request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                text NOT NULL REFERENCES app.user_tb (user_id),
  from_plan_code         text REFERENCES app.plan_tb (plan_code),
  to_plan_code           text NOT NULL REFERENCES app.plan_tb (plan_code),
  price_amount           int NOT NULL CHECK (price_amount >= 0),
  billing_period         text NOT NULL CHECK (billing_period IN ('month','year')),
  status                 text NOT NULL DEFAULT 'pending_payment'
                         CHECK (status IN ('pending_payment','pending_review','approved','rejected','cancelled')),
  reason                 text CHECK (reason IS NULL OR char_length(reason) <= 300),
  decided_by             text REFERENCES app.user_tb (user_id),
  decided_date           timestamptz,
  created_date           timestamptz NOT NULL DEFAULT now(),
  updated_date           timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_plan_request_open ON app.plan_change_request_tb (user_id)
  WHERE status IN ('pending_payment','pending_review');
CREATE INDEX ix_plan_request_status ON app.plan_change_request_tb (status, created_date);

-- สลิปโอนเงิน — private 1 ใบต่อคำขอ · เก็บไบต์จริงใน Postgres (แบบรูป Snapface)
CREATE TABLE app.plan_payment_slip_tb (
  plan_payment_slip_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_change_request_id uuid NOT NULL UNIQUE REFERENCES app.plan_change_request_tb (plan_change_request_id),
  mime                   text NOT NULL CHECK (mime IN ('image/jpeg','image/png','image/webp')),
  size                   int NOT NULL CHECK (size BETWEEN 1 AND 2000000),
  image                  bytea NOT NULL,
  uploaded_by            text NOT NULL REFERENCES app.user_tb (user_id),
  created_date           timestamptz NOT NULL DEFAULT now(),
  updated_date           timestamptz NOT NULL DEFAULT now()
);

-- กันการกลับเป็นแพ็กฟรีซ้ำหลังหมดอายุ
ALTER TABLE app.user_plan_tb ADD COLUMN reverted_date timestamptz;

-- ข้อมูลบัญชีรับโอน (JSON: bank, account_no, account_name, promptpay, note) — แอดมินตั้งที่ D14
ALTER TABLE app.setting_tb DROP CONSTRAINT setting_tb_setting_key_check;
ALTER TABLE app.setting_tb ADD CONSTRAINT setting_tb_setting_key_check
  CHECK (setting_key IN ('support_contact', 'firmware_auto', 'payment_info'));

CREATE TRIGGER trg_plan_request_updated_date BEFORE UPDATE ON app.plan_change_request_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_plan_slip_updated_date BEFORE UPDATE ON app.plan_payment_slip_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

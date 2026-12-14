-- โหมดเดินติดตั้งจุดตรวจ (D-22 · R1-E10) — 2026-12-11
-- QR เปล่า (unbound) พิมพ์ล่วงหน้า → ติดที่จุดจริง → ผู้ติดตั้งสแกน+เก็บพิกัดเฉลี่ยแล้วผูกกับจุด
-- ยามสแกน QR เปล่า = BAD_QR (ยังไม่ผูก) · สิทธิ์ผู้ติดตั้งชั่วคราวหมดอายุเอง

-- QR ต้องรู้สถานที่ แม้ยังไม่ผูกจุด
ALTER TABLE app.tour_qr_code_tb ADD COLUMN tour_site_id uuid REFERENCES app.tour_site_tb (tour_site_id);
UPDATE app.tour_qr_code_tb q
SET tour_site_id = c.tour_site_id
FROM app.tour_checkpoint_tb c
WHERE q.tour_checkpoint_id = c.tour_checkpoint_id;
ALTER TABLE app.tour_qr_code_tb ALTER COLUMN tour_checkpoint_id DROP NOT NULL;
ALTER TABLE app.tour_qr_code_tb
  ADD CONSTRAINT tour_qr_site_required CHECK (tour_checkpoint_id IS NULL OR tour_site_id IS NOT NULL);

-- สถานะ QR เพิ่ม 'unbound' (ยังไม่ผูกจุด)
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'app.tour_qr_code_tb'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE app.tour_qr_code_tb DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE app.tour_qr_code_tb ADD CONSTRAINT tour_qr_code_tb_status_check
  CHECK (status IN ('active', 'revoked', 'unbound'));

CREATE INDEX ix_tour_qr_site_status ON app.tour_qr_code_tb (tour_site_id, status);

-- ความแม่น GPS ตอนติดตั้ง (แสดงในหน้าสรุป)
ALTER TABLE app.tour_checkpoint_tb ADD COLUMN install_accuracy_m int CHECK (install_accuracy_m IS NULL OR install_accuracy_m BETWEEN 0 AND 1000);

-- สิทธิ์ผู้ติดตั้งชั่วคราว (เจ้าของมอบให้หัวหน้ายาม/ทีม) · หมดอายุเอง
CREATE TABLE app.tour_installer_grant_tb (
  tour_installer_grant_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id           text NOT NULL REFERENCES app.user_tb (user_id),
  tour_site_id            uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  installer_user_id       text NOT NULL REFERENCES app.user_tb (user_id),
  expires_date            timestamptz NOT NULL,
  revoked_date            timestamptz,
  created_date            timestamptz NOT NULL DEFAULT now(),
  updated_date            timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_date > created_date)
);
CREATE UNIQUE INDEX uq_tour_installer_open ON app.tour_installer_grant_tb (tour_site_id, installer_user_id)
  WHERE revoked_date IS NULL;
CREATE INDEX ix_tour_installer_user ON app.tour_installer_grant_tb (installer_user_id) WHERE revoked_date IS NULL;

CREATE TRIGGER trg_tour_installer_updated_date BEFORE UPDATE ON app.tour_installer_grant_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

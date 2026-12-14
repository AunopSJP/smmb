-- คำขอติดตั้งตู้ใหม่ (D-16) — 2026-12-14
-- ลูกค้ากด "ขอติดตั้งตู้" → คิวแอดมิน → โทรปิดการขาย → ช่างติดตั้ง/ผูกตู้
-- target เป็นได้ทั้งบ้าน (box_id) หรือสถานที่ (tour_site_id) หรือไม่ระบุ (ลูกค้าใหม่)

CREATE TABLE app.box_install_request_tb (
  box_install_request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id text NOT NULL REFERENCES app.user_tb (user_id),
  box_id text REFERENCES app.box_tb (box_id) ON DELETE SET NULL,
  tour_site_id uuid REFERENCES app.tour_site_tb (tour_site_id) ON DELETE SET NULL,
  quantity int NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 20),
  phone text NOT NULL CHECK (phone ~ '^0[0-9]{9}$'),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  status text NOT NULL DEFAULT 'pending'
         CHECK (status IN ('pending','contacted','scheduled','done','cancelled')),
  admin_note text CHECK (admin_note IS NULL OR char_length(admin_note) <= 1000),
  technician_user_id text REFERENCES app.user_tb (user_id),
  created_date timestamptz NOT NULL DEFAULT now(),
  updated_date timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_install_request_status ON app.box_install_request_tb (status, created_date DESC);
CREATE INDEX ix_install_request_user ON app.box_install_request_tb (requester_user_id, created_date DESC);
CREATE TRIGGER trg_install_request_updated_date BEFORE UPDATE ON app.box_install_request_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

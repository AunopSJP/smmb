-- เก็บ error ที่ผู้ใช้เจอ (เบราว์เซอร์) + 5xx ของเซิร์ฟเวอร์ ไว้ที่เดียว (D-30 · R1-A4) — 2026-12-11
-- รวม error ซ้ำด้วย fingerprint เดียวกัน (นับ count) · เก็บ 30 วันโดย scheduler
-- ไม่เก็บ query string / เบอร์โทรใน path — service ตัดก่อนเขียน (กฎข้อมูลส่วนบุคคล)

CREATE TABLE app.client_error_tb (
  client_error_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('error', 'rejection', 'server')),
  source       text NOT NULL DEFAULT 'client' CHECK (source IN ('client', 'server')),
  fingerprint  text NOT NULL UNIQUE,                 -- hash ของ kind|source|status|code|ข้อความ|path|เวอร์ชัน
  message      text NOT NULL CHECK (length(message) <= 1000),
  stack        text CHECK (length(stack) <= 8000),
  path         text CHECK (length(path) <= 300),
  method       text CHECK (length(method) <= 10),
  status       int CHECK (status IS NULL OR status BETWEEN 400 AND 599),
  code         text CHECK (length(code) <= 60),
  app_version  text CHECK (length(app_version) <= 40),
  user_agent   text CHECK (length(user_agent) <= 300),
  user_id      text REFERENCES app.user_tb (user_id) ON DELETE SET NULL,
  count        int NOT NULL DEFAULT 1,
  first_date   timestamptz NOT NULL DEFAULT now(),
  last_date    timestamptz NOT NULL DEFAULT now(),
  created_date timestamptz NOT NULL DEFAULT now(),
  updated_date timestamptz NOT NULL DEFAULT now()
);

-- retention 30 วันใช้ last_date · D11 เรียงตามเหตุการณ์ล่าสุด
CREATE INDEX ix_client_error_last_date ON app.client_error_tb (last_date DESC);

CREATE TRIGGER trg_client_error_updated_date BEFORE UPDATE ON app.client_error_tb
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();

COMMENT ON TABLE app.client_error_tb IS 'error ฝั่งผู้ใช้/5xx — แถวเดียวต่อ fingerprint, count เพิ่มเมื่อซ้ำ';

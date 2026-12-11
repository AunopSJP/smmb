-- ข้อตกลงแยก scope (2026-12-11) · แพ็กเกจจุดตรวจมีฉบับของตัวเอง ไม่กระทบผู้ใช้กลุ่มอื่น
ALTER TABLE app.terms_tb
  ADD COLUMN scope text NOT NULL DEFAULT 'global'
  CHECK (scope IN ('global','tour'));

CREATE INDEX ix_terms_scope ON app.terms_tb (scope, published_date DESC);

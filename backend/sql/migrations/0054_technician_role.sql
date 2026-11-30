-- บทบาทช่างติดตั้ง + มอบหมายตู้ (smmb-design.md §21 · ✅ 2026-11-30)
ALTER TABLE app.user_role_tb DROP CONSTRAINT user_role_tb_role_check;
ALTER TABLE app.user_role_tb ADD CONSTRAINT user_role_tb_role_check CHECK (role IN ('admin','owner','officer','technician'));

-- ตู้ละ 1 ช่าง · สิทธิ์หมดเองเมื่อถึง technician_expire_date
ALTER TABLE app.box_tb
  ADD COLUMN technician_user_id text REFERENCES app.user_tb (user_id),
  ADD COLUMN technician_expire_date timestamptz,
  ADD CONSTRAINT box_technician_pair CHECK ((technician_user_id IS NULL) = (technician_expire_date IS NULL));
CREATE INDEX ix_box_technician ON app.box_tb (technician_user_id) WHERE technician_user_id IS NOT NULL;

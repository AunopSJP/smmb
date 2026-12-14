-- แพ็กเกจต่อผลิตภัณฑ์ (D-05 · D-14 · D-20 · R1-F1) — 2026-12-11
-- 1 บัญชี = 1 แพ็กต่อ 1 ผลิตภัณฑ์ (`box` / `tour`) ถือพร้อมกันได้
-- แพ็กผูกกับบัญชีคนจ่าย (owner / site_owner) · คนทำงานไม่มีแพ็ก

-- 1) ผลิตภัณฑ์ของแพ็ก ---------------------------------------------------------
ALTER TABLE app.plan_tb ADD COLUMN product text NOT NULL DEFAULT 'box'
  CHECK (product IN ('box', 'tour'));

-- 2) แพ็กที่บัญชีถืออยู่ ต้องรู้ผลิตภัณฑ์ (denormalize เพื่อทำ exclusion ต่อผลิตภัณฑ์)
ALTER TABLE app.user_plan_tb ADD COLUMN product text NOT NULL DEFAULT 'box'
  CHECK (product IN ('box', 'tour'));
UPDATE app.user_plan_tb up SET product = p.product FROM app.plan_tb p WHERE p.plan_code = up.plan_code;

-- ช่วงเวลาห้ามทับ = ต่อ (user, product) ไม่ใช่ต่อ user อย่างเดียว
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'app.user_plan_tb'::regclass AND contype = 'x'
  LOOP
    EXECUTE format('ALTER TABLE app.user_plan_tb DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE app.user_plan_tb ADD CONSTRAINT user_plan_tb_user_product_period_excl
  EXCLUDE USING gist (user_id WITH =, product WITH =, tstzrange(start_date, end_date) WITH &&);

-- 3) แพ็ก default ได้ผลิตภัณฑ์ละ 1 -------------------------------------------------
DROP INDEX IF EXISTS app.uq_plan_default;
CREATE UNIQUE INDEX uq_plan_default ON app.plan_tb (product) WHERE is_default;

-- 4) คำขอเปลี่ยนแพ็กค้างได้ผลิตภัณฑ์ละ 1 คำขอ ------------------------------------------
ALTER TABLE app.plan_change_request_tb ADD COLUMN product text NOT NULL DEFAULT 'box'
  CHECK (product IN ('box', 'tour'));
UPDATE app.plan_change_request_tb r SET product = p.product FROM app.plan_tb p WHERE p.plan_code = r.to_plan_code;
DROP INDEX IF EXISTS app.uq_plan_request_open;
CREATE UNIQUE INDEX uq_plan_request_open ON app.plan_change_request_tb (user_id, product)
  WHERE status IN ('pending_payment', 'pending_review');

-- 5) seed แพ็กจุดตรวจ (ตัวเลขชั่วคราวตาม D-14 · แอดมินแก้ได้ที่ D14) ----------------------
-- หมายเหตุ: ค่า 0 ใน features = ไม่จำกัด (guards/routes) · enforcement อยู่ที่ R1-F2
INSERT INTO app.plan_tb
  (plan_code, name_th, name_en, product, features, price_note, is_default, is_active, is_self_serve, sort_order)
VALUES
  ('tour_free', 'จุดตรวจ เริ่มต้น', 'Patrol Basic', 'tour',
   '{"sites":1,"checkpoints":30,"guards":5,"routes":1,"history_days":30,"daily_digest":true,"owner_viewer":false}',
   'ฟรี', true, true, true, 10),
  ('tour_pro', 'จุดตรวจ มืออาชีพ', 'Patrol Pro', 'tour',
   '{"sites":10,"checkpoints":200,"guards":0,"routes":0,"history_days":365,"daily_digest":true,"owner_viewer":true,"trend_days":90,"guard_report":true,"pdf":true}',
   NULL, false, false, false, 11),
  -- แพ็กตู้ระดับมืออาชีพ (D-14) — ยังไม่เปิดใช้จนกว่าจะมีรายงานสรุปรายเดือน (R3-4)
  ('box_pro', 'มืออาชีพ', 'Professional', 'box',
   '{"history_days":365,"family_members":0,"summary_monthly":true,"pdf":true,"owner_viewer":true}',
   NULL, false, false, false, 2)
ON CONFLICT (plan_code) DO NOTHING;

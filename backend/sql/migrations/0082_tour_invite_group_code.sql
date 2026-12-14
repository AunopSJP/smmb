-- แนบรหัสกลุ่มหน่วยงานในลิงก์คำชวนยาม (D-11) — 2026-12-14
-- ยามสมัครผ่านลิงก์เดิม แต่ถูกเพิ่มเป็นสมาชิกหน่วยงานสถานะ pending ให้หัวหน้าอนุมัติต่อ

ALTER TABLE app.tour_guard_invite_tb
  ADD COLUMN group_code text CHECK (group_code IS NULL OR group_code ~ '^[A-Z0-9]{4,32}$');

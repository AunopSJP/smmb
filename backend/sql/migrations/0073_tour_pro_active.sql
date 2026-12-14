-- เปิดแพ็กจุดตรวจ Pro ให้แอดมินมอบได้ที่ D09 (D-14 · R1-F3) — 2026-12-11
-- ยังไม่เปิด self-serve (เจ้าของเลือกเองไม่ได้จนกว่าจะตั้งราคา/เปิดที่ D14)

UPDATE app.plan_tb SET is_active = true WHERE plan_code = 'tour_pro' AND product = 'tour';

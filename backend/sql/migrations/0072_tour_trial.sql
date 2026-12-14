-- ช่วงลองใช้ต่อสถานที่ (D-33 · R1-E9) — 2026-12-11
-- ระหว่างช่วงลองใช้: งดส่งด่วน/สรุปเช้าถึง "เจ้าของ" (ทีมแอดมินดูผลแทน) · เปิดจริงด้วยมือหรือหมดเองตามเวลา

ALTER TABLE app.tour_site_tb ADD COLUMN trial_until timestamptz;
CREATE INDEX ix_tour_site_trial ON app.tour_site_tb (trial_until) WHERE trial_until IS NOT NULL;

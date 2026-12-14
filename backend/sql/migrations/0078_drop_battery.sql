-- ตัดสถานะแบตเตอรี่ของตู้ทั้งระบบ (D-12 · D-13 · R2-2) — 2026-12-14
-- ตู้ไม่มีวงจรวัดแบต · เฟิร์มแวร์อาจยังส่ง battery_pct/charging มา → server อ่านแล้วทิ้ง
-- คงค่าตัวอย่าง HMAC ในโปรโตคอล/เทสต์ไว้ตามที่ตกลง (ไม่ใช่ข้อมูลจริง)

ALTER TABLE app.box_tb
  DROP COLUMN IF EXISTS battery_pct,
  DROP COLUMN IF EXISTS battery_date,
  DROP COLUMN IF EXISTS charging;

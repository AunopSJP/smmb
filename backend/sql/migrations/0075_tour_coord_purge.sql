-- E13: ล้างพิกัดดิบของยามหลัง 90 วัน — คงผล/เหตุผล/ระยะ/เวลาไว้ 1 ปี (D-30) · 2026-12-14
-- trigger เดิมห้าม UPDATE ทุกกรณี → ผ่อนเฉพาะตารางนี้: อนุญาต UPDATE ที่แก้แค่ lat/lng/accuracy_m
-- และเฉพาะเมื่อ scheduler ตั้ง app.allow_log_purge = 'on' ใน transaction ของรอบ retention

CREATE OR REPLACE FUNCTION app.tour_scan_log_purge_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('app.allow_log_purge', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    -- UPDATE: ต้องไม่แตะคอลัมน์อื่นเลย (เทียบ JSON หลังตัดสามคอลัมน์พิกัด)
    IF NEW.lat IS NULL AND NEW.lng IS NULL AND NEW.accuracy_m IS NULL
       AND (to_jsonb(NEW) - 'lat' - 'lng' - 'accuracy_m') = (to_jsonb(OLD) - 'lat' - 'lng' - 'accuracy_m') THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'log tables are append-only' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_tour_scan_log_append_only ON app.tour_scan_log_tb;
CREATE TRIGGER trg_tour_scan_log_append_only
  BEFORE UPDATE OR DELETE ON app.tour_scan_log_tb
  FOR EACH ROW EXECUTE FUNCTION app.tour_scan_log_purge_guard();

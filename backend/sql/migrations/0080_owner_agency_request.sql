-- เจ้าของบ้านส่งคำขอให้หน่วยงานดูแล (D-09) — 2026-12-14
-- ต่อยอดตารางเดิม: แถวที่หัวหน้าเพิ่มบ้านจะมี zone_id + agency_id
-- แถวที่เจ้าของเลือกหน่วยงานเองจะมี zone_id = NULL จนกว่าหัวหน้าจะเลือกโซนและรับเข้า

ALTER TABLE app.zone_box_request_tb
  ADD COLUMN agency_id uuid REFERENCES app.agency_tb (agency_id);

UPDATE app.zone_box_request_tb r
SET agency_id = z.agency_id
FROM app.zone_tb z
WHERE z.zone_id = r.zone_id;

ALTER TABLE app.zone_box_request_tb
  ALTER COLUMN agency_id SET NOT NULL,
  ALTER COLUMN zone_id DROP NOT NULL;

-- คำขอที่เจ้าของส่งเอง: 1 คำขอค้างต่อ (ตู้, หน่วยงาน)
CREATE UNIQUE INDEX ux_zone_box_request_owner_pending
  ON app.zone_box_request_tb (box_id, agency_id)
  WHERE status = 'pending' AND zone_id IS NULL;
CREATE INDEX ix_zone_box_request_agency_pending
  ON app.zone_box_request_tb (agency_id)
  WHERE status = 'pending' AND zone_id IS NULL;

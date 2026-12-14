-- ข้อตกลงการใช้งานฉบับ 2026-12-14-tour (tour) — สร้างจาก docs/terms-2026-12-14-tour.md ด้วย docs/scripts/gen-terms.mjs (ห้ามแก้ไฟล์นี้)
-- scope tour = บังคับเฉพาะผู้ใช้แพ็กเกจจุดตรวจ (ไม่กระทบผู้ใช้กลุ่มอื่น)
INSERT INTO app.terms_tb (terms_version, body_md, published_date, scope)
VALUES ('2026-12-14-tour', $terms$# ข้อตกลงการใช้แพ็กเกจจุดตรวจ (Guard Tour)
<!-- en -->
# Guard Tour Package Terms

## ขอบเขตของแพ็กเกจ
- แพ็กเกจจุดตรวจเป็นบริการแยกจากระบบตู้ Smart Mailbox ใช้สำหรับให้ยามเดินตรวจจุดที่ติด QR ไว้ตามรอบที่เจ้าของสถานที่กำหนด
- เจ้าของสถานที่ต้องเป็นผู้ตั้งค่าเขตพื้นที่ จุดตรวจ และรอบตรวจด้วยตนเอง ระบบไม่รับประกันว่าการเดินตรวจครบทุกจุดจะเกิดขึ้นจริง
- ห้ามใช้แพ็กเกจนี้แทนระบบรักษาความปลอดภัยฉุกเฉิน หรือแทนการแจ้งเหตุต่อเจ้าหน้าที่บ้านเมือง

## การเก็บตำแหน่งของยาม
- แอปจะขอพิกัด GPS ของยามเฉพาะตอนที่ยามกดสแกนหรือพิมพ์รหัสจุดตรวจเท่านั้น ระบบไม่ติดตามตำแหน่งตลอดเวลาและไม่เก็บพิกัดไว้ในเครื่อง
- พิกัดที่ส่งมาจะถูกใช้ตัดสินผลการสแกน (อยู่ในพื้นที่หรือไม่ อยู่ใกล้จุดตรวจหรือไม่) และบันทึกไว้ในบันทึกการสแกนเพื่อเป็นหลักฐาน
- พิกัดดิบของยาม (ละติจูด ลองจิจูด และค่าความแม่นยำ) จะถูกล้างออกหลังครบ 90 วัน โดยผลการสแกน เหตุผล ระยะห่าง และเวลายังคงเก็บไว้ได้ถึง 365 วัน
- เจ้าของสถานที่จะเห็นผลการสแกน เหตุผล และระยะห่าง แต่จะไม่เห็นพิกัดดิบของยาม
- หากไม่ต้องการให้ส่งพิกัด ยามจะไม่สามารถสแกนได้

## สิ่งที่เจ้าของสถานที่เห็น
- เจ้าของสถานที่เห็นชื่อและหมายเลขโทรศัพท์ของยามที่ยังสังกัดอยู่ เพื่อใช้ติดต่อประสานงานเท่านั้น
- เจ้าของสถานที่เห็นประวัติการสแกน ผลการสแกน และปัญหาที่แจ้งในสถานที่ของตน
- ยามเห็นชื่อเจ้าของสถานที่และชื่อสถานที่ที่ได้รับมอบหมาย แต่ไม่เห็นหมายเลขโทรศัพท์ของเจ้าของ

## หน้าที่ของผู้ใช้
- เจ้าของสถานที่ต้องแจ้งให้ยามทราบล่วงหน้าว่ามีการเก็บพิกัดตอนสแกน และต้องใช้ข้อมูลเท่าที่จำเป็นต่อการทำงาน
- ยามต้องสแกนด้วยตนเอง ณ จุดตรวจจริง และต้องไม่ส่งต่อบัญชีหรือรหัสผ่านให้ผู้อื่น
- ห้ามแก้ไขตำแหน่งอุปกรณ์ (fake GPS) หรือใช้ภาพถ่าย QR แทนการไปถึงจุดตรวจ

## การแจ้งปัญหา
- ยามสามารถแจ้งปัญหาเป็นข้อความหลังสแกนผ่านภายใน 30 นาที โดยไม่แนบรูปภาพ
- เจ้าของสถานที่รับผิดชอบในการติดตามและปิดปัญหา

## การโต้แย้งจุดพลาด
- เจ้าของสถานที่หรือผู้ดูแลสถานที่สามารถโต้แย้งจุดที่ระบบบันทึกว่าพลาดได้ภายใน 7 วันหลังรอบนั้นจบ พร้อมระบุเหตุผล
- เจ้าของสถานที่เป็นผู้ตัดสินคำโต้แย้ง การรับคำโต้แย้งจะแสดงป้าย "ยืนยันว่าเดินจริง" แต่ไม่ลบหรือแก้ผลการตรวจเดิม และยังนับเป็นจุดพลาดในการคำนวณความครบของรอบ
- คำโต้แย้งและผลการตัดสินถูกเก็บไว้เป็นหลักฐาน

## ข้อมูลที่เก็บและระยะเวลา
- ระบบเก็บบันทึกการสแกน เหตุผล และระยะห่างไว้เพื่อการตรวจสอบย้อนหลัง
- พิกัดดิบของยามถูกล้างหลัง 90 วัน ส่วนบันทึกการสแกนและผลรอบตรวจจะถูกลบอัตโนมัติเมื่อครบ 365 วัน
- บันทึกการเปิดสรุปเช้า (เปิดหรือไม่เปิด) และบันทึกการแจ้งว่าเข้าระบบไม่ได้ เก็บไม่เกิน 365 วัน
- ข้อมูลข้อผิดพลาดของแอปที่ส่งถึงเซิร์ฟเวอร์ (รหัสหน้า รุ่นแอป เบราว์เซอร์ ข้อความข้อผิดพลาด) เก็บ 30 วัน และไม่เก็บข้อมูลที่กรอกในฟอร์ม หมายเลขโทรศัพท์ หรือพิกัด
- ข้อมูลบัญชีสามารถขอดูหรือขอลบได้ตามช่องทางที่ระบบให้ไว้

## ข้อจำกัดที่ทราบ
- GPS ในอาคารอาจคลาดเคลื่อนได้หลายสิบเมตร เจ้าของสถานที่ควรปิดการตรวจรัศมีของจุดในอาคาร
- แอปปลอมแปลงตำแหน่งบนโทรศัพท์สามารถหลบการตรวจพิกัดได้ ระบบจึงเป็นเพียงหลักฐานประกอบ ไม่ใช่หลักฐานทางกฎหมายโดยสมบูรณ์

## การติดต่อ
- หากมีคำถามเกี่ยวกับข้อมูลส่วนบุคคลหรือต้องการใช้สิทธิ์เกี่ยวกับข้อมูล กรุณาติดต่อผู้ดูแลระบบผ่านช่องทางที่ระบุไว้ในแอป

## Scope of the package
- The Guard Tour package is a separate service from the Smart Mailbox system. It lets guards walk to QR checkpoints on rounds scheduled by the site owner.
- The site owner is responsible for setting the site area, checkpoints, and round schedules. The system does not guarantee that every checkpoint is actually visited.
- This package is not an emergency security service and is not a substitute for contacting the police or emergency services.

## Guard location data
- The app requests the guard's GPS location only when the guard taps scan or enters a checkpoint code. It does not track location continuously and does not store location on the device.
- The location is used to decide the scan result (inside the site, close enough to the checkpoint) and is recorded in the scan log as evidence.
- Raw guard coordinates (latitude, longitude, and accuracy) are erased after 90 days. The scan result, reason, distance, and timestamp may be kept for up to 365 days.
- The site owner sees scan results, reasons, and distances, but never the guard's raw coordinates.
- A guard who does not allow location cannot scan.

## What the site owner sees
- The site owner sees the names and phone numbers of guards who are still affiliated, for coordination only.
- The site owner sees scan history, results, and issues reported at their site.
- Guards see the site owner's name and the site name they are assigned to, but not the owner's phone number.

## User responsibilities
- The site owner must tell guards in advance that location is collected during scans and must use the data only as needed for the work.
- Guards must scan in person at the actual checkpoint and must not share accounts or passwords.
- Faking the device location or using a photo of a QR code instead of visiting the checkpoint is prohibited.

## Reporting issues
- A guard can report an issue as text within 30 minutes after a successful scan. Photos are not attached.
- The site owner is responsible for following up and closing issues.

## Disputing missed checkpoints
- The site owner or a site manager may dispute checkpoints recorded as missed within 7 days after the round ends, with a written reason.
- The site owner decides the dispute. Accepting a dispute shows a "walked confirmed" label but does not delete or change the original result, and the point still counts as missed in round coverage.
- Disputes and decisions are retained as evidence.

## Data retention
- The system keeps scan logs, reasons, and distances for retrospective review.
- Raw guard coordinates are erased after 90 days. Scan logs and round results are deleted automatically after 365 days.
- Morning-digest open records (opened or not) and sign-in-help reports are kept for no more than 365 days.
- App error reports sent to the server (page code, app version, browser, error message) are kept for 30 days and do not include form contents, phone numbers, or location.
- Account data can be reviewed or deleted through the channels provided by the system.

## Known limitations
- Indoor GPS can be off by tens of metres. Site owners should disable radius checks for indoor checkpoints.
- Location-spoofing apps can evade coordinate checks. The system is supporting evidence, not conclusive legal proof.

## Contact
- For questions about personal data or to exercise data rights, contact the administrator through the channel shown in the app.$terms$, '2026-12-14T00:00:00+07:00', 'tour')
ON CONFLICT (terms_version) DO NOTHING;

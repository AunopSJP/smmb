# สเปกลงมือ: แพ็กเกจจุดตรวจ (Guard Tour) รอบ 1

> เขียน 2026-12-10 จากการซักถามผู้ใช้ · **ไฟล์นี้คือสเปกเดียวที่ต้องทำตาม** · เขียนให้โมเดลที่ไม่เคยเห็นบทสนทนาทำตามได้ทีละขั้น
> ตอบผู้ใช้เป็นภาษาไทย · เรียกผู้ใช้ว่า "ท่านผู้เจริญ" · คอมเมนต์ในโค้ดเป็นภาษาไทย

## ⚠️ อัปเดต 2026-12-11 (ถือเป็นส่วนหนึ่งของสเปก · ถ้าขัดกับหัวข้อ 0.2 ด้านล่าง ให้ถือหัวข้อนี้)

ผู้ใช้คุยและตัดสินใหม่ครบแล้ว — รายละเอียดเต็มอยู่ในหัวข้อ 0.2 ใหม่นี้:

| # | เรื่อง | ตัดสินใหม่ (แทนของเดิม) |
|---|---|---|
| 1 | เปิดบัญชี site_owner | **สมัครเอง** `POST /api/v1/tour/owner-signup` + **แอดมินอนุมัติที่ D18** · ไม่ใช่แอดมินสร้างอย่างเดียว (คง `POST /admin/site-owners` เป็นทางสำรอง) · เบอร์ซ้ำ = ขอเพิ่มบทบาทหลังล็อกอิน |
| 2 | เพิ่มยาม | **ลิงก์คำชวน** `/g/<token>` · เก็บเฉพาะ hash · อายุ 7 วัน · ใช้ครั้งเดียว · เจ้าของไม่เห็นรหัสยาม · ยามตั้งรหัสเองตอนรับ · ตัด `created_account`/รหัสชั่วคราวของยาม |
| 3 | ยามลืมรหัส | **แอดมินรีเซ็ตเท่านั้น** · หน้า login มี "ลืมรหัสผ่าน" → `POST /tour/reset-request` (public + rate limit) → คิว D18 → โทรยืนยัน → ออก temp password |
| 4 | ข้อตกลง | **scope `tour` แยกจาก global** · 1 ฉบับ 2 หมวด (เจ้าของ/ยาม) · site_owner ยอมรับตอนสมัคร · guard ยอมรับตอนกดรับคำชวน · ฉบับใหม่บล็อกเฉพาะ `/site` `/guard` + API tour (บทบาทอื่นไม่กระทบ) |
| 5 | ออฟไลน์ | **บังคับมีเน็ต** ไม่มีคิวซิงก์ (ยืนยันกฎข้อ 5) |
| 6 | ขอบเขต MVP | เพิ่ม **เพดาน 200 จุด/สถานที่** (`CHECKPOINT_LIMIT`) + **การ์ด "วันนี้" บน P01** · ที่เหลือตัดตามเดิม |
| 7 | จุดนอกขอบเขต | ปัก/ย้ายจุดนอกวง = 400 `CHECKPOINT_OUTSIDE_SITE` · ย่อขอบเขตจนมีจุดหลุด = 409 `POINTS_OUTSIDE_SITE` ต้องยืนยัน (`confirm=true`) |
| 8 | ความเป็นส่วนตัว | site_owner เห็นชื่อ+เบอร์ยาม active ในสังกัด · guard เห็นชื่อเจ้าของ/สถานที่ไม่เห็นเบอร์เจ้าของ · เจ้าของไม่เห็นพิกัดดิบ |
| 9 | แจ้งเตือน | **7 type**: `tour_missed` `tour_issue` `tour_guard_invite` `tour_invite_answered` `tour_owner_request` `tour_owner_result` `tour_reset_request` · site_owner ปิดได้เฉพาะ missed/issue |
| 10 | หน้าจอ/URL | `/p/<token>` QR · `/g/<token>` คำชวน · `/join/site` สมัคร · `/in/site` `/in/guard` · เพิ่ม A17 (สมัคร), P00 (รออนุมัติ), D18 (คิวแอดมิน) · รวม 19 หน้า |
| 11 | ลำดับงาน | **11 เฟส** (ดูหัวข้อ 11 ใหม่ท้ายไฟล์) · terms มาก่อน UI · branch `feat/tour` |
| 12 | เกณฑ์เสร็จ | เทคนิคครบ + **ทดสอบมือถือจริง 1 สถานที่** (กล้อง · GPS กลางแจ้ง/ในอาคาร · iPhone · พิมพ์ QR 1 รอบ) |
| 13 | เอกสารเก่า | ไฟล์ทั้งหมด commit แล้ว (cf8560a) — ไม่ต้องย้ายไฟล์ · `tools/patrol-demo/` commit แล้วแต่ห้ามคัดลอกหน้าตา |
| 14 | เส้นทางตรวจ (D-17 · R1-E1 ✅ 2026-12-11) | 1 สถานที่มีหลายเส้นทาง · เส้นทาง = ชื่อ + ชุดจุด + ตารางรอบของตัวเอง · สแกน 1 ครั้งนับให้ทุกเส้นทางที่บรรจุจุดนั้นและกำลังอยู่ในรอบ · ไม่บังคับลำดับ · สถานที่ใหม่ได้เส้นทาง "ทุกจุด" อัตโนมัติ · จุดใหม่เข้าเส้นทางหลักเอง · ปิดรอบต่อเส้นทาง (`tour_round_tb.tour_route_id`) · เพดานจำนวนเส้นทางบังคับที่ R1-F2 · migration `0060_tour_routes.sql` |
| 15 | จุดในอาคาร + ธงผิดปกติ (D-18 · R1-E3 ✅ 2026-12-11) | `is_indoor` ต่อจุด · ไม่เช็ก accuracy/รัศมีจุด · ไม่มีพิกัด = `pass_no_gps` (นับเป็นผ่าน) · มีพิกัดหยาบยังเช็กรัศมีสถานที่ · `anomaly_flag` เมื่อเวลา/ระยะระหว่างจุดเร็วเกิน 3 ม./วิ (ใช้พิกัดจุด ไม่เก็บพิกัดยาม) · migration `0061_tour_indoor.sql` · ก่อนติดตั้งจริงต้องวัดความแม่น GPS ในอาคารด้วยมือถือยามจริง |
| 16 | เครื่องกลาง (D-19 · R1-E4 ✅ 2026-12-11) | เจ้าของเปิดต่อสถานที่ · ผูกเครื่องด้วย `X-Device-Id` (เก็บ hash) · หน้า login แสดงเฉพาะชื่อยามที่ได้รับมอบหมาย (ไม่ส่งเบอร์) · แตะชื่อ + รหัส · session 12 ชม. ไม่ต่ออายุแบบ 30 วัน · G01 มี "เปลี่ยนผู้ใช้" · ไม่มี PIN · migration `0062_tour_shared_device.sql` |
| 17 | เข้าเวร/ออกเวร (D-40 · R1-E5 ✅ 2026-12-11) | สแกนครั้งแรกเริ่มเวรอัตโนมัติ · เข้า/ออกเวรด้วยมือที่ G01 · 1 คนเปิดเวรครั้งละ 1 สถานที่ · ลืมออก → scheduler ปิดหลังรอบสุดท้ายของวันเริ่มเวร (รอบข้ามคืนถึงเช้า) · บันทึกรอบแสดง `guards_on_shift` / "ไม่มียามเข้าเวร" · ไม่มีตารางเวร/สาย/ขาด · migration `0070_tour_shift.sql` |
| 18 | ผู้ดูแลสถานที่ (D-34 · R1-E6 ✅ 2026-12-11) | บทบาท `tour_manager` · เจ้าของเชิญด้วยลิงก์ `/mi/<token>` 7 วันใช้ครั้งเดียว (สมัครใหม่หรือบัญชีเดิมกดรับ) · 1 คน/สถานที่ทุกแพ็ก · ดูภาพรวม/แผนที่/บันทึกได้อย่างเดียว (ขอบเขตใน SQL · ไม่มีพิกัดดิบของยาม) · ตั้งค่าต่อสถานที่: ส่งด่วนถึงผู้ดูแล / สรุปเช้าถึงเจ้าของ / แจ้งเจ้าของเมื่อพลาดติดกัน N รอบ · migration `0063_tour_manager.sql` |
| 19 | ระดับแจ้งเตือน (D-21 · R1-E7 ✅ 2026-12-11) | ⚪ ในแอปทุกรอบ (ไม่ push) · 🔴 ด่วนเฉพาะรอบที่ **ไม่มีการสแกนเลย** หรือยามแจ้งปัญหา (ข้ามช่วงเงียบ) · ผู้ดูแลได้ด่วนถ้าเปิด · เจ้าของได้ด่วนเมื่อไม่มีการสแกนติดกันตามเกณฑ์ (ค่าเริ่ม 2 รอบ) · เลิก push `tour_missed` ทีละรอบ · ตั้งช่วงเงียบ/เวลา/เปิดสรุปต่อสถานที่ · migration `0071_tour_notify_levels.sql` |
| 20 | สรุปเช้า (D-39 · R1-E8 ✅ 2026-12-11) | push `tour_digest` 1 ครั้ง/วัน/ผู้รับ ตาม `digest_time` (ค่าเริ่ม 07:00) → หน้าสรุป P10/M03 · % ต่อสถานที่ · รอบครบ/พลาด · จุดพลาด/ปัญหา/สแกนผิดปกติ · ยามที่สแกน · งดวันไม่มีรอบ · งด push ในช่วงเงียบแต่เก็บในแอป · ยังไม่เทียบเฉลี่ย 7 วัน |
| 26 | พิกัดดิบยาม 90 วัน (D-30 · R1-E13 ✅ 2026-12-14) | scheduler ล้างเฉพาะ `lat/lng/accuracy_m` ของ `tour_scan_log_tb` เมื่อเกิน 90 วัน · ผล/เหตุผล/ระยะ/เวลา 1 ปี · trigger ยัง append-only (ยอมเฉพาะ UPDATE สามคอลัมน์นี้ภายใต้ `allow_log_purge`) · migration `0075_tour_coord_purge.sql` |
| 21 | ช่วงลองใช้ (D-33 · R1-E9 ✅ 2026-12-11) | `tour_site_tb.trial_until` · ระหว่างช่วงลองใช้: งดด่วนรอบไม่มีการสแกนและสรุปเช้าถึงเจ้าของ → แอดมินรับแทน · ผู้ดูแลยังได้ · เปิดใช้งานจริงด้วยมือ (`days=0`) หรือหมดเองตามเวลา · P04 มีปุ่มเริ่ม/จบ · migration `0072_tour_trial.sql` |
| 22 | โหมดเดินติดตั้ง (D-22 · R1-E10 ✅ 2026-12-11) | QR เปล่า `status=unbound` (จุด nullable · มี `tour_site_id`) พิมพ์ล่วงหน้า · ยามสแกนก่อนผูก = `BAD_QR` · `POST /tour/install/bind` รับพิกัดเฉลี่ยจาก samples (≈10 วิ) → สร้างจุด + ผูก QR + เข้าเส้นทางหลัก · จุดในอาคารติดธงได้ · สิทธิ์ผู้ติดตั้งชั่วคราว (`tour_installer_grant_tb`) หมดอายุเอง ≤14 วัน · หน้าสรุปติดตั้ง · migration `0064_tour_install.sql` |
| 23 | แจ้งว่าเข้าระบบไม่ได้ (D-35 · R1-E11 ✅ 2026-12-11) | ปุ่มที่หน้าเข้าสู่ระบบ (ไม่ต้องล็อกอิน · rate limit 5/10 นาที) · `tour_reset_request_tb.kind=login_help` + reason + สถานที่ · คิวแอดมิน (D18) + แจ้งผู้ดูแลสถานที่ · แอดมินรับเรื่อง 08:00–20:00 (ข้อความบนหน้า) · หมายเหตุจำนวนแจ้งในสรุปเช้า (`login_help`) · รอบที่พลาดยังนับพลาด (ไม่มีซิงก์ออฟไลน์) · migration `0065_tour_login_help.sql` |
| 24 | ตรวจความพร้อมเครื่อง (D-29 · W-11 · R1-E12 ✅ 2026-12-11) | หน้า `/settings/device-check`: การแจ้งเตือน (ใช้ `app-push-status`) · ตรวจกล้อง · ตรวจ GPS + เกณฑ์ ≤25 ม. · ตรวจว่าติดตั้งเป็นแอป · คำแนะนำประหยัดแบตตามยี่ห้อ (iPhone/Samsung/Xiaomi/OPPO/vivo/Android) · ใช้ตอนรับคำชวน/ติดตั้ง/อบรม · ทดสอบเบราว์เซอร์ 375px ด้วย Playwright |
| 25 | เพดานแพ็กที่ server (D-05/D-06/D-14 · R1-F2 ✅ 2026-12-11) | `plan_tb.features` บังคับ: จำนวนสถานที่/จุด/เส้นทาง/ยาม · `history_days` จำกัดเฉพาะการดูบันทึก · 0 = ไม่จำกัด · สร้างเกิน = 409 `PLAN_LIMIT_*` + `{limit,current}` · `GET /tour/my/plan` คืนเพดาน + ฟีเจอร์ที่ล็อก 🔒 · helper `PLAN_FEATURE_REQUIRED` พร้อมใช้กับฟีเจอร์ Pro ระลอก 3 · การสแกน/ปิดรอบ/แจ้งเตือนไม่ขึ้นกับแพ็ก |
| 26 | แอดมินตั้ง Pro ที่ D09 (D-14 · R1-F3 ✅ 2026-12-11) | D09 แยกแท็บแพ็กตู้/แพ็กจุดตรวจ · ตั้ง/เปลี่ยน/ถอน Pro (กลับฟรี) ได้ · `tour_pro` เปิดให้แอดมินมอบ (ยังไม่ self-serve) · ทุกการเปลี่ยนบันทึก `admin_audit_log_tb` action `user.plan.set` · admin user detail มี `tour_plan` · migration `0073_tour_pro_active.sql` |

**ชื่อตารางที่เพิ่มจากเดิม:** `tour_owner_request_tb` (คำขอเปิดใช้/เพิ่มบทบาท) · `tour_guard_invite_tb` (ลิงก์คำชวน) · `tour_reset_request_tb` (คำขอลืมรหัส) · `terms_tb.scope`
**route ที่เพิ่ม:** `/api/v1/tour/owner-signup` · `/api/v1/tour/reset-request` · `/api/v1/tour/invites/:token` (public info) · `/api/v1/tour/invites/:token/accept|decline` · `/api/v1/me/tour/owner-request` · `/api/v1/admin/tour/owner-requests` · `/api/v1/admin/tour/reset-requests`

### คำสั่งเริ่มงาน (คัดลอกไปวางให้โมเดลได้เลย)

```text
อ่าน docs/PATROL_IMPLEMENTATION_SPEC.md หัวข้อ 0 ทั้งหมดก่อน แล้วทำ "เฟส <N>" ในหัวข้อ 11 เท่านั้น
- ทำเฉพาะไฟล์ของเฟสนั้น ห้ามทำเฟสถัดไปล่วงหน้า
- จบเฟสแล้วรันคำสั่งในช่อง "ต้องผ่านก่อนไปต่อ" ของเฟสนั้นทุกคำสั่ง
- ถ้าคำสั่งไหนไม่ผ่าน ให้แก้จนผ่าน · แก้ไม่ได้ ให้หยุดแล้วรายงานพร้อม output จริง ห้ามข้ามไปเฟสถัดไป
- ถ้าสเปกไม่ชัดหรือขัดกับโค้ดจริง ให้หยุดแล้วถาม ห้ามเดา
- จบแล้วรายงาน: ไฟล์ที่แก้ · ผลคำสั่งตรวจ · สิ่งที่ยังไม่ได้ทำ
```

---

## 0. อ่านก่อนเริ่ม (บังคับ)

### 0.1 ลำดับความสำคัญของเอกสาร

1. **ไฟล์นี้** — ถ้าขัดกับไฟล์อื่น ให้ถือไฟล์นี้
2. `CLAUDE.md` — กฎที่ห้ามละเมิด (กฎข้อ 1–12) ยังใช้ทุกข้อ
3. `GLOSSARY.md` หัวข้อ "แพ็กเกจจุดตรวจ" — คำศัพท์บนหน้าจอ
4. `docs/adr/0002-patrol-location-check.md` — เหตุผลเรื่องเช็กตำแหน่ง

**ห้ามใช้เป็นแหล่งอ้างอิง:**
- `docs/PATROL_PACKAGE_HANDOFF.md` หัวข้อ 1–11 (ยังพูดถึงอาคาร ชั้น ผังภาพ รูป และชื่อ `patrol_*` ที่ถูกเปลี่ยนแล้ว) ใช้ได้แค่หัวข้อ 0
- หน้าตา CSS ฟอนต์ ไอคอน และโครงหน้าจอของต้นแบบ `tools/patrol-demo/` **ห้ามคัดลอก** · โค้ดต้นแบบดูได้เพื่อเข้าใจพฤติกรรมเท่านั้น และ algorithm ที่ต้องใช้คัดมาไว้ในไฟล์นี้หมดแล้ว

### 0.2 ที่ตัดสินแล้ว (ห้ามเปลี่ยน ห้ามถามซ้ำ)

| # | เรื่อง | ตัดสิน |
|---|---|---|
| 1 | บทบาท | เพิ่ม 2 บทบาทใน `user_role_tb`: **`site_owner`** (เจ้าของสถานที่) และ **`guard`** (ยาม) · แยกจากระบบตู้ทั้งหมด |
| 2 | เปิดบัญชีเจ้าของสถานที่ | แอดมินเป็นผู้สร้าง แบบเดียวกับ `createTechnician` ใน `backend/src/admin/admin-users.service.ts` |
| 3 | เพิ่มยาม | **สองทาง** — เบอร์ที่ยังไม่มีบัญชี: เจ้าของสร้างบัญชีให้ทันที (รหัสชั่วคราว + `must_change_password`) · เบอร์ที่มีบัญชีแล้ว: ส่ง **คำชวนเป็นยาม** ให้เจ้าตัวกดรับหรือปฏิเสธเอง |
| 4 | ยามหลายเจ้าของ | ยาม 1 คนสังกัดเจ้าของสถานที่ได้หลายคน |
| 5 | รีเซ็ตรหัสยาม | เจ้าของสถานที่รีเซ็ตได้**เฉพาะ**เมื่อบัญชีนั้นมีบทบาท `guard` บทบาทเดียว **และ** สังกัดเจ้าของคนนี้คนเดียว (active) · นอกนั้นตอบ 403 `RESET_NEEDS_ADMIN` |
| 6 | แพ็กเกจ | **ไม่ผูก** `plan_tb` / `user_plan_tb` · มีบทบาท `site_owner` = ใช้ได้ |
| 7 | ผัง | **แผนที่จริงอย่างเดียว** (Leaflet + tile proxy เดิม) · ไม่มีผังภาพ ไม่มีอัปโหลดภาพ ไม่มีอาคาร/ชั้น ไม่มีภาพดาวเทียม |
| 8 | เช็กตำแหน่ง | ขอบเขตสถานที่ (วงกลม) บังคับทุกสถานที่ · รัศมีจุดตรวจตั้งได้ทีละจุด หรือปิด (`null`) |
| 9 | แจ้งปัญหา | ข้อความอย่างเดียว **ไม่มีรูป** |
| 10 | รอบตรวจ | **แบบช่วงอย่างเดียว**: วัน + ทุกกี่ชั่วโมง + เวลาเริ่ม–จบ · 1 ชุดต่อสถานที่ · ไม่มีโหมดระบุเวลาทีละรอบ |
| 11 | QR | เป็น**ลิงก์** `PUBLIC_BASE_URL/p/<token>` + **รหัส 6 ตัว**พิมพ์ใต้ QR |
| 12 | ความยินยอม | ออกข้อตกลงฉบับใหม่ทั้งระบบ (ข้อความอยู่หัวข้อ 9) · **เจ้าของสถานที่ไม่เห็นพิกัดดิบของยาม** เห็นแค่ผล เหตุผล ระยะห่าง |
| 13 | แจ้งเตือน | ผ่าน `NotificationService.notify()` เดิม · ไม่บังคับเปิด push (`PUSH_REQUIRED` ไม่ใช้กับบทบาทใหม่) |
| 14 | ภาษา | ไทย + อังกฤษ ทุกข้อความ (กฎข้อ 11) |

**ไม่ทำในรอบนี้** (ห้ามเขียน แม้ต้นแบบมี): อาคาร · ชั้น · ผังภาพ · ประเภทจุดตรวจ · รอบแยกตามประเภท · หมุดรวมกลุ่มแบบวงแหวน · สรุปรายวัน · CSV · ธง `FAST` · รูปตอนแจ้งปัญหา · ภาพดาวเทียม · บริษัท รปภ./หัวหน้ายาม

### 0.3 ชื่อในโค้ด: ใช้คำนำหน้า `tour` — ห้ามใช้ `patrol`

คำว่า `patrol` มีความหมายเดิมในระบบตู้อยู่แล้ว (เวลาตรวจของเจ้าหน้าที่) ถ้าใช้ซ้ำจะค้นแล้วแก้ผิดที่ จึงใช้ **`tour`** (มาจาก guard tour) กับทุกอย่างของแพ็กเกจนี้

| ของ | ชื่อ |
|---|---|
| โฟลเดอร์ backend | `backend/src/tour/` |
| ตาราง | `app.tour_*_tb` |
| route | `/api/v1/tour/*` และ `/api/v1/me/tour-invites*` |
| type แจ้งเตือน | `tour_missed` · `tour_issue` · `tour_guard_invite` · `tour_invite_answered` |
| ไฟล์ frontend | `core/tour-api.ts` · `pages/site-owner/*` · `pages/guard/*` · `shared/tour-map.ts` |

**ห้ามแตะสิ่งเหล่านี้** (เป็นของระบบตู้ แม้ชื่อมีคำว่า patrol): env `PATROL_HOURS_LIMIT` · error code `PATROL_HOURS_LIMIT` · `exceedsPatrolLimit()` / `patrolComplete()` ใน `box/box-config.ts` · ข้อความแจ้งเตือน `inspected` ("Patrol check") · `core/house-nav.ts` (อ่านเป็นตัวอย่างได้ ห้ามแก้)

คำบนหน้าจอใช้ตาม GLOSSARY: สถานที่ · จุดตรวจ · ยาม · เจ้าของสถานที่ · รอบตรวจ · พลาด · แจ้งปัญหา · ปิดปัญหา · ขอบเขตสถานที่ · รัศมีจุดตรวจ · คำชวนเป็นยาม (อังกฤษ: site · checkpoint · guard · site owner · round · missed · report a problem · resolve · site boundary · checkpoint radius · guard invite)

### 0.4 branch

- แยก branch **`feat/patrol` จาก `main`** (แนะนำ worktree ใหม่) เพราะ branch `refactor/firmware-camera` มีงานเฟิร์มแวร์ที่ยังไม่ commit
- ไฟล์ที่ยังไม่ commit และต้องย้ายตามไปด้วย: `GLOSSARY.md` (ส่วนแพ็กเกจจุดตรวจ) · `docs/adr/0002-patrol-location-check.md` · `docs/PATROL_PACKAGE_HANDOFF.md` · ไฟล์นี้ · ห้ามย้ายไฟล์ใน `firmware/` และ `docs/HARDWARE_FIRMWARE_GUIDE.md`
- `tools/patrol-demo/` ไม่ต้อง commit (มี `ACCOUNTS.local.md` ซึ่งห้ามขึ้น repo public)

### 0.5 วิธีทำงาน

- ทำตามเฟสในหัวข้อ 11 ทีละเฟส **ต้องผ่านคำสั่งตรวจของเฟสนั้นก่อน**จึงไปเฟสถัดไป
- ที่ไหนเขียนว่า "ทำตามแบบใน `<ไฟล์>`" = เปิดไฟล์นั้นแล้วเลียนแบบรูปแบบเดิม **ห้ามเดา signature เอง**
- ตัวอย่างการเพิ่มบทบาทแบบครบวง: `git show b2b9250` (เพิ่มบทบาท `technician`) — ดูว่าแตะไฟล์ไหนบ้าง แล้วทำแบบเดียวกัน
- ห้ามแก้ migration ที่มีอยู่แล้ว · ห้าม `SELECT *` ในโค้ดที่ตอบ API · ทุก endpoint ตอบผ่าน mapper ที่ระบุฟิลด์ (กฎข้อ 12)
- DTO ต้องเป็น **class** ที่มี decorator ของ `class-validator` (ValidationPipe กลางต้องใช้ metadata · ถ้าใช้ type alias จะไม่ตรวจ และ vitest จับไม่ได้)

---

## 1. ภาพรวมการทำงาน

**เจ้าของสถานที่** (มือถือ + คอม) สร้างสถานที่ → วงขอบเขตบนแผนที่ → ปักจุดตรวจ → ตั้งรอบตรวจ → เพิ่มยาม → มอบหมายยามให้สถานที่ → พิมพ์ QR ไปติด → ดูสถานะรอบปัจจุบัน · รอบที่พลาด · ปัญหา · บันทึกการสแกน

**ยาม** (มือถือ) เปิดแอป → กดปุ่มสแกนใหญ่ (หรือใช้กล้องมือถือสแกน QR ซึ่งเปิดลิงก์เข้าแอป) → แอปขอพิกัด → เซิร์ฟเวอร์ตัดสิน → เห็นผลและ "สถานที่นี้เหลือกี่จุด" → สแกนจุดต่อไป หรือแจ้งปัญหา

**รอบตรวจ**: ทุกจุดต้องถูกสแกนผ่านอย่างน้อย 1 ครั้งในแต่ละรอบ · จบรอบแล้วจุดที่ยังไม่มีใครสแกน = **พลาด** → แจ้งเจ้าของ

---

## 2. ฐานข้อมูล

### 2.1 migration `backend/sql/migrations/0055_tour.sql`

เลขล่าสุดตอนเขียนคือ `0054` (เลข `0050` ว่างไว้ **ห้ามเติม**) · ถ้าตอนทำมีเลขใหม่กว่า ให้ใช้เลขถัดไปแล้วแก้เลขในไฟล์นี้ทุกที่

```sql
-- แพ็กเกจจุดตรวจ (guard tour) รอบ 1 · docs/PATROL_IMPLEMENTATION_SPEC.md
-- คำนำหน้า tour_ (ไม่ใช้ patrol_ เพราะชนกับเวลาตรวจของระบบตู้)

ALTER TABLE app.user_role_tb DROP CONSTRAINT user_role_tb_role_check;
ALTER TABLE app.user_role_tb ADD CONSTRAINT user_role_tb_role_check
  CHECK (role IN ('admin','owner','officer','technician','site_owner','guard'));

-- สถานที่ · ขอบเขต = วงกลม · รอบตรวจแบบช่วง 1 ชุด
CREATE TABLE app.tour_site_tb (
  tour_site_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id   text NOT NULL REFERENCES app.user_tb (user_id),
  name            text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  center_lat      double precision NOT NULL CHECK (center_lat BETWEEN -90 AND 90),
  center_lng      double precision NOT NULL CHECK (center_lng BETWEEN -180 AND 180),
  radius_m        int NOT NULL DEFAULT 150 CHECK (radius_m BETWEEN 20 AND 5000),
  round_days      smallint[] NOT NULL DEFAULT '{0,1,2,3,4,5,6}'
                  CHECK (cardinality(round_days) BETWEEN 1 AND 7 AND round_days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  round_every_min int NOT NULL DEFAULT 120 CHECK (round_every_min BETWEEN 30 AND 720 AND round_every_min % 30 = 0),
  round_from      text NOT NULL DEFAULT '00:00' CHECK (round_from ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  round_to        text NOT NULL DEFAULT '24:00' CHECK (round_to ~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'),
  schedule_changed_date timestamptz NOT NULL DEFAULT now(),   -- ตั้งใหม่ทุกครั้งที่รอบตรวจเปลี่ยน · ปิดรอบเฉพาะรอบที่เริ่มหลังเวลานี้
  created_date    timestamptz NOT NULL DEFAULT now(),
  updated_date    timestamptz NOT NULL DEFAULT now(),
  deleted_date    timestamptz
);
CREATE INDEX ix_tour_site_owner ON app.tour_site_tb (owner_user_id) WHERE deleted_date IS NULL;

-- จุดตรวจ · radius_m NULL = ไม่เช็กรัศมีจุด (เช็กแค่ขอบเขตสถานที่)
CREATE TABLE app.tour_checkpoint_tb (
  tour_checkpoint_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_site_id       uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  name               text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  note               text CHECK (note IS NULL OR char_length(note) <= 200),
  lat                double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng                double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  radius_m           int CHECK (radius_m IS NULL OR radius_m BETWEEN 5 AND 500),
  created_date       timestamptz NOT NULL DEFAULT now(),
  updated_date       timestamptz NOT NULL DEFAULT now(),
  deleted_date       timestamptz
);
CREATE INDEX ix_tour_checkpoint_site ON app.tour_checkpoint_tb (tour_site_id) WHERE deleted_date IS NULL;

-- QR ของจุดตรวจ · แบบเดียวกับ box_qr_code_tb: token สุ่ม + รหัสใต้ QR · ออกใหม่ = ใบเก่า revoked
CREATE TABLE app.tour_qr_code_tb (
  tour_qr_code_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_checkpoint_id uuid NOT NULL REFERENCES app.tour_checkpoint_tb (tour_checkpoint_id),
  token              text NOT NULL UNIQUE CHECK (token ~ '^[A-Z0-9]{16}$'),
  print_code         text NOT NULL UNIQUE CHECK (print_code ~ '^[A-Z0-9]{6}$'),  -- เก็บไม่มีขีด
  status             text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  revoked_date       timestamptz,
  created_date       timestamptz NOT NULL DEFAULT now(),
  updated_date       timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_tour_qr_active ON app.tour_qr_code_tb (tour_checkpoint_id) WHERE status = 'active';

-- ยามในสังกัดเจ้าของ (รวมคำชวน) · pending = คำชวนที่รอตอบ
-- created_account = เจ้าของคนนี้เป็นคนสร้างบัญชีให้ (ไว้แสดงผล ไม่ใช่ตัวตัดสินสิทธิ์รีเซ็ต)
CREATE TABLE app.tour_guard_tb (
  tour_guard_id   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id   text NOT NULL REFERENCES app.user_tb (user_id),
  guard_user_id   text NOT NULL REFERENCES app.user_tb (user_id),
  status          text NOT NULL CHECK (status IN ('pending','active','declined','cancelled','ended')),
  created_account boolean NOT NULL DEFAULT false,
  invite_name     text CHECK (invite_name IS NULL OR char_length(invite_name) BETWEEN 1 AND 80),  -- ชื่อที่เจ้าของพิมพ์ตอนชวน
  decided_date    timestamptz,
  ended_by        text REFERENCES app.user_tb (user_id),
  created_date    timestamptz NOT NULL DEFAULT now(),
  updated_date    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_tour_guard_open ON app.tour_guard_tb (owner_user_id, guard_user_id)
  WHERE status IN ('pending','active');
CREATE INDEX ix_tour_guard_guard ON app.tour_guard_tb (guard_user_id) WHERE status IN ('pending','active');

-- ยามที่ได้รับมอบหมายสถานที่ (ลบแถวได้ เพราะไม่ใช่ log)
CREATE TABLE app.tour_site_guard_tb (
  tour_site_id  uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  guard_user_id text NOT NULL REFERENCES app.user_tb (user_id),
  created_date  timestamptz NOT NULL DEFAULT now(),
  updated_date  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tour_site_id, guard_user_id)
);
CREATE INDEX ix_tour_site_guard_guard ON app.tour_site_guard_tb (guard_user_id);

-- บันทึกทุกการสแกน/พิมพ์รหัส แม้ไม่ผ่าน (กฎข้อ 6) · append-only · พิกัดดิบห้ามส่งให้เจ้าของสถานที่
CREATE TABLE app.tour_scan_log_tb (
  tour_scan_log_id   bigserial PRIMARY KEY,
  user_id            text NOT NULL REFERENCES app.user_tb (user_id),
  tour_site_id       uuid REFERENCES app.tour_site_tb (tour_site_id),          -- NULL = QR ไม่ใช่ของระบบ
  tour_checkpoint_id uuid REFERENCES app.tour_checkpoint_tb (tour_checkpoint_id),
  tour_qr_code_id    uuid REFERENCES app.tour_qr_code_tb (tour_qr_code_id),
  method             text NOT NULL CHECK (method IN ('qr','code')),
  raw                text CHECK (raw IS NULL OR char_length(raw) <= 200),     -- ข้อความที่สแกน/พิมพ์ (ตัดที่ 200)
  lat                double precision,
  lng                double precision,
  accuracy_m         real,
  distance_site_m    int,
  distance_point_m   int,
  result             text NOT NULL CHECK (result IN ('pass','fail','retry')),
  reason             text,                                                      -- หัวข้อ 4.2
  round_start_date   timestamptz,                                               -- รอบที่สแกน (ถ้าอยู่ในรอบ)
  ip                 inet,
  created_date       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tour_scan_site ON app.tour_scan_log_tb (tour_site_id, created_date DESC);
CREATE INDEX ix_tour_scan_cp_pass ON app.tour_scan_log_tb (tour_checkpoint_id, created_date) WHERE result = 'pass';
CREATE INDEX ix_tour_scan_user ON app.tour_scan_log_tb (user_id, created_date DESC);
CREATE TRIGGER trg_tour_scan_log_append_only BEFORE UPDATE OR DELETE ON app.tour_scan_log_tb
  FOR EACH ROW EXECUTE FUNCTION app.reject_log_change();

-- ปัญหาที่ยามแจ้ง (หลังสแกนผ่าน · 1 ครั้งต่อการสแกน · ข้อความอย่างเดียว)
CREATE TABLE app.tour_issue_tb (
  tour_issue_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tour_scan_log_id   bigint NOT NULL UNIQUE REFERENCES app.tour_scan_log_tb (tour_scan_log_id),
  tour_site_id       uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  tour_checkpoint_id uuid NOT NULL REFERENCES app.tour_checkpoint_tb (tour_checkpoint_id),
  user_id            text NOT NULL REFERENCES app.user_tb (user_id),
  note               text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 500),
  status             text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  resolved_by        text REFERENCES app.user_tb (user_id),
  resolved_date      timestamptz,
  created_date       timestamptz NOT NULL DEFAULT now(),
  updated_date       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_tour_issue_site ON app.tour_issue_tb (tour_site_id, status, created_date DESC);

-- ผลของรอบที่จบแล้ว (scheduler เขียน 1 แถวต่อรอบ) · ประวัติ "พลาด" อ่านจากที่นี่เท่านั้น · append-only
CREATE TABLE app.tour_round_tb (
  tour_round_id          bigserial PRIMARY KEY,
  tour_site_id           uuid NOT NULL REFERENCES app.tour_site_tb (tour_site_id),
  round_start_date       timestamptz NOT NULL,
  round_end_date         timestamptz NOT NULL,
  total                  int NOT NULL,
  done                   int NOT NULL,
  missed_checkpoint_ids  uuid[] NOT NULL DEFAULT '{}',
  created_date           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tour_site_id, round_start_date)
);
CREATE TRIGGER trg_tour_round_append_only BEFORE UPDATE OR DELETE ON app.tour_round_tb
  FOR EACH ROW EXECUTE FUNCTION app.reject_log_change();

-- updated_date (trigger ใน 0001 ผูกเฉพาะตารางที่มีตอนนั้น → ตารางใหม่ต้องผูกเอง)
CREATE TRIGGER trg_tour_site_updated_date BEFORE UPDATE ON app.tour_site_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_checkpoint_updated_date BEFORE UPDATE ON app.tour_checkpoint_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_qr_code_updated_date BEFORE UPDATE ON app.tour_qr_code_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_guard_updated_date BEFORE UPDATE ON app.tour_guard_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_site_guard_updated_date BEFORE UPDATE ON app.tour_site_guard_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
CREATE TRIGGER trg_tour_issue_updated_date BEFORE UPDATE ON app.tour_issue_tb FOR EACH ROW EXECUTE FUNCTION app.set_updated_date();
```

ตรวจ: `npm --prefix backend run dev:mock` ต้องรัน migration ผ่าน (PGlite) · ถ้า PGlite ไม่รองรับไวยากรณ์ไหน ให้แก้ SQL ให้ทำงานได้ทั้ง Postgres 17 และ PGlite **ห้ามตัด CHECK ทิ้ง**

### 2.2 การลบ

- ลบสถานที่ / จุดตรวจ = ตั้ง `deleted_date = now()` (ห้าม `DELETE` เพราะ log อ้างถึง) และตั้ง QR ของจุดนั้นทั้งหมดเป็น `revoked`
- ลบสถานที่ → ลบแถว `tour_site_guard_tb` ของสถานที่นั้นด้วย (`DELETE` ได้)
- ทุก query ที่ตอบ API ต้องกรอง `deleted_date IS NULL` ยกเว้นตอนแสดงชื่อในประวัติ (log/รอบ/ปัญหาเก่า ยังแสดงชื่อจุดที่ลบแล้วได้)

### 2.3 เก็บนานเท่าไร

ใน `SchedulerService.cleanup()` (`backend/src/scheduler/scheduler.service.ts`) เพิ่ม 2 บรรทัดต่อจาก `scan_log_tb` ใช้ `LOG_KEEP` (365 วัน) เหมือน log อื่น:

```ts
total += await run(`DELETE FROM app.tour_issue_tb WHERE tour_scan_log_id IN (SELECT tour_scan_log_id FROM app.tour_scan_log_tb WHERE created_date < now() - $1::interval)`, [LOG_KEEP]);
total += await run(`DELETE FROM app.tour_scan_log_tb WHERE created_date < now() - $1::interval`, [LOG_KEEP]);
total += await run(`DELETE FROM app.tour_round_tb WHERE created_date < now() - $1::interval`, [LOG_KEEP]);
```

(ลบ issue ก่อน เพราะมี FK ไปที่ scan log)

---

## 3. บทบาทและสิทธิ์

### 3.1 เพิ่มบทบาท — รายการไฟล์ที่ต้องแตะ (เทียบกับ `git show b2b9250`)

**backend**
| ไฟล์ | ทำอะไร |
|---|---|
| `src/auth/account.service.ts` | `type Role` เพิ่ม `'site_owner' \| 'guard'` |
| `src/auth/auth.decorators.ts` | `type RequiredRole` เพิ่ม `'site_owner' \| 'guard'` |
| `src/auth/access.service.ts` | type ของ `levels` และ type ของแถวที่อ่านจาก `user_role_tb` เพิ่มสองบทบาท |
| `src/auth/me.service.ts` | ให้ `Me.roles` ส่งสองบทบาทใหม่ได้ (ดูว่าที่นี่กรองบทบาทแบบไหน แล้วทำแบบเดียวกับ `technician`) |
| `src/auth/roles.guard.ts` | **ไม่ต้องแก้** — `needsPush` บังคับ push เฉพาะ officer/head อยู่แล้ว |
| `src/admin/admin.controller.ts` | `@IsIn([...])` ทั้งสองที่ (ประมาณบรรทัด 41 และ 79) เพิ่ม `'site_owner'`, `'guard'` |
| `src/admin/admin-users.service.ts` | เพิ่ม `createSiteOwner()` (หัวข้อ 3.3) · `deleteRole()` เพิ่มการเก็บกวาด (หัวข้อ 3.4) |
| `src/db/create-testers-cli.ts` | ถ้ามีรายการบทบาท ให้เพิ่ม `site_owner`, `guard` |
| `scripts/dev-mock.mjs` | ใน `seed()` เพิ่มบัญชี `0845678901` "เจ้าของโกดัง (จำลอง)" บทบาท `site_owner` และ `0856789012` "ยามสมหมาย (จำลอง)" บทบาท `guard` + สถานที่ตัวอย่าง 1 แห่ง จุดตรวจ 4 จุด และแถว `tour_guard_tb` (active) กับ `tour_site_guard_tb` · แก้บรรทัด `console.log` ที่บอกบัญชีจำลองด้วย (seed ทำงานเฉพาะ DB ใหม่ — ใช้ `npm run mock:clean` ก่อน) |

**frontend**
| ไฟล์ | ทำอะไร |
|---|---|
| `src/app/core/mock/demo-session.ts` | `DemoRole` เพิ่ม `'site_owner' \| 'guard'` |
| `src/app/core/session.ts` | `ROLE_HOME` เพิ่ม `site_owner: '/site'`, `guard: '/guard'` · คอมเมนต์ของ `roleEntry` เพิ่ม `/in/site_owner` `/in/guard` |
| `src/app/screens/registry.ts` | `Area` เพิ่ม `'site_owner' \| 'guard'` · `AREA_PREFIX` = `site` / `guard` · `AREA_LABEL` = เจ้าของสถานที่/Site owner · ยาม/Guard · `TABS` (หัวข้อ 7.1) · หน้าจอ (หัวข้อ 7) |
| `src/app/app.routes.ts` | `GUARD` เพิ่ม `site_owner: requireRole('site_owner')`, `guard: requireRole('guard')` · array ของ area ที่ map ด้วย `areaRoute` เพิ่มสองตัว · `SIGNED_IN_ONLY` เพิ่ม `'G06'` · route `p/:token` (หัวข้อ 7.4) · ลงทะเบียนหน้าใน `BUILT` |
| `src/app/core/admin-api.ts` | type ของ `roles[].role` เพิ่มสองบทบาท · เพิ่ม `createSiteOwner()` |
| `src/app/pages/admin/admin-people.ts` | ตัวกรองบทบาทเพิ่ม `site_owner`, `guard` (ชื่อ: เจ้าของสถานที่ / ยาม) |
| `src/app/pages/auth/auth-start.ts`, `auth-account.ts` | ดูใน `git show b2b9250` ว่าเพิ่มอะไรให้ technician แล้วทำแบบเดียวกัน |
| `src/app/pages/notif-settings.ts` | `role` (บรรทัด ~138) เพิ่มผลลัพธ์ `'site_owner' \| 'guard'` · ลำดับเช็ก: admin → head → officer → **owner (ถ้ามี) → site_owner → guard** → ค่าเริ่มต้น owner · `roleLabel` เพิ่ม เจ้าของสถานที่/Site owner · ยาม/Guard · `back` (บรรทัด ~163) site_owner → `P08` · guard → `G07` · `mutable` เพิ่ม site_owner = `['tour_missed','tour_issue']` · guard = `[]` · ใส่ 2 รายการใน `all` (ข้อความหัวข้อ 6) |
| `src/app/pages/my-data.ts` | `role` (บรรทัด ~213) · `roleLabel` · `back` (บรรทัด ~234) แก้แบบเดียวกับ notif-settings |
| `src/app/pages/owner/owner-display.ts` | `backUrl` (บรรทัด ~193) ในกรณี `shared`: ก่อน `return screenUrl('H13')` เพิ่ม: มี `owner` → H13 · มี `site_owner` → P08 · มี `guard` → G07 |

`homeRedirect` ไม่ต้องแก้ (ใช้ `me.roles[0]` อยู่แล้ว) · บัญชีหลายบทบาทสลับด้วยปุ่มสลับบทบาทเดิมของ `AreaShell` — ตรวจว่าปุ่มนั้นแสดงบทบาทใหม่ ถ้าไม่ ให้เพิ่มตามแบบ technician

### 3.2 ขอบเขตข้อมูล (กรองใน SQL เสมอ · นอกขอบเขต = 404)

| บทบาท | เห็น/ทำได้ |
|---|---|
| `site_owner` | สถานที่ที่ `owner_user_id = ตัวเอง AND deleted_date IS NULL` และทุกอย่างใต้สถานที่นั้น · ยามที่มีแถว `tour_guard_tb` กับตัวเอง |
| `guard` | สถานที่ที่มีแถว `tour_site_guard_tb` ของตัวเอง **และ** มี `tour_guard_tb` (owner = เจ้าของสถานที่นั้น, guard = ตัวเอง, status = `active`) **และ** สถานที่ไม่ถูกลบ · การสแกนและปัญหาของตัวเองเท่านั้น |
| ทุกคนที่ล็อกอิน | คำชวนที่ส่งถึงตัวเอง (`guard_user_id = ตัวเอง AND status = 'pending'`) |

**เงื่อนไข "ยามได้รับมอบหมาย" ใช้ SQL เดียวกันทุกที่** — เขียนเป็นฟังก์ชันเดียวใน `tour/tour-scope.ts`:

```sql
EXISTS (
  SELECT 1 FROM app.tour_site_guard_tb sg
  JOIN app.tour_site_tb s ON s.tour_site_id = sg.tour_site_id AND s.deleted_date IS NULL
  JOIN app.tour_guard_tb g ON g.owner_user_id = s.owner_user_id AND g.guard_user_id = sg.guard_user_id AND g.status = 'active'
  WHERE sg.tour_site_id = $site AND sg.guard_user_id = $user
)
```

และต้องเช็กด้วยว่า `user_role_tb` ของยามมี `role = 'guard' AND status = 'active'` (ทำผ่าน `@RequireRole('guard')` อยู่แล้ว)

### 3.3 แอดมินสร้างเจ้าของสถานที่

- `POST /api/v1/admin/site-owners` body `{ name, phone }` → ตอบ `{ id, existing_account, temp_password }` เหมือน `POST /api/v1/admin/technicians` ทุกอย่าง
- ทำโดย **ย้ายเนื้อ `createTechnician()` ไปเป็นฟังก์ชันกลาง** `createStaffAccount(adminId, dto, role: 'technician' | 'site_owner')` แล้วให้ทั้งสองเรียกใช้ · audit log ใช้ action `user.role.grant` และ `{ role }` ตามบทบาท
- หน้าแอดมิน: ทำ `pages/admin/admin-site-owner-create.ts` แบบเดียวกับ `pages/admin/admin-technician-create.ts` แล้ววาง `<app-admin-site-owner-create (created)="search()" />` ต่อจาก `<app-admin-technician-create … />` ใน `pages/admin/admin-people.ts` (บรรทัด ~486) และเพิ่มใน `imports` (บรรทัด ~457)

### 3.4 ถอนบทบาท (แอดมิน `deleteRole`)

ใน `deleteRole()` ทำแบบเดียวกับที่ทำกับ `technician` (ใน transaction เดียว):
- ถอน `site_owner` → ทุกสถานที่ของคนนั้น `deleted_date = now()` · QR ของทุกจุดในสถานที่เหล่านั้น `revoked` · ลบ `tour_site_guard_tb` ของสถานที่เหล่านั้น · `tour_guard_tb` ที่ owner = คนนั้นและ status `pending` → `cancelled`, `active` → `ended` (`ended_by` = แอดมิน)
- ถอน `guard` → `tour_guard_tb` ที่ guard = คนนั้น: `pending` → `cancelled`, `active` → `ended` · ลบ `tour_site_guard_tb` ของคนนั้น

### 3.5 ลบบัญชีตัวเอง (`my-data`)

- `backend/src/auth/my-data.service.ts`: `DeleteBlocker` เพิ่ม `'TOUR_SITES'` · เพิ่มเงื่อนไข: มีบทบาท `site_owner` และยังมีสถานที่ที่ไม่ถูกลบ → blocker นี้
- ยามลบบัญชีได้เลย · ใน `deleteAccount()` (`my-data.service.ts` บรรทัด ~244 ภายใน `withTx`) เพิ่ม: `tour_guard_tb` ของคนนั้น pending → `cancelled`, active → `ended` และลบ `tour_site_guard_tb` ของคนนั้น · `restore()` ไม่ต้องคืนความสังกัด (เจ้าของชวนใหม่ได้)
- ส่งออกข้อมูลของตัวเอง: ใน `exportData()` (`my-data.service.ts` บรรทัด ~106) เพิ่ม key `tour` = `{ scans: [...การสแกนของตัวเอง รวม lat/lng/accuracy_m — เป็นข้อมูลของเจ้าตัว], issues: [...ปัญหาที่ตัวเองแจ้ง], sites: [...ชื่อ+วันที่สร้างของสถานที่ที่ตัวเองเป็นเจ้าของ] }` ตามรูปแบบ query ของ key อื่นในฟังก์ชันนั้น · สูงสุดอย่างละ 5000 แถวใหม่สุด
- frontend: ค้นคำว่า `BOX_BOUND` ใน `frontend/src` แล้วเพิ่มข้อความของ `TOUR_SITES` ทุกที่ที่เจอ (ไทย: "ยังมีสถานที่ในแพ็กเกจจุดตรวจ ลบสถานที่ทั้งหมดก่อน" · อังกฤษ: "You still have guard-tour sites. Delete them first.")

---

## 4. กฎทางธุรกิจ (ส่วนที่ต้องแม่นที่สุด)

### 4.1 รอบตรวจ — `backend/src/tour/rounds.ts` (ฟังก์ชันล้วน ไม่มี dependency)

เวลาไทย UTC+7 ไม่มี DST · schedule = `{ days: number[] /* 0=อาทิตย์ … 6=เสาร์ */, every_min: number, from: 'HH:mm', to: 'HH:mm' | '24:00' }`

```text
TZ = 7 ชั่วโมง (ms) · DAY = 24 ชั่วโมง (ms)
toMin('HH:mm') = HH*60 + mm          // '24:00' = 1440

roundsForDay(schedule, dayStartUtc):   // dayStartUtc = เที่ยงคืนเวลาไทยของวันนั้น (เป็น ms UTC)
  weekday = วันในสัปดาห์ของ (dayStartUtc + TZ) แบบ UTC
  if weekday ไม่อยู่ใน schedule.days: return []
  from = toMin(schedule.from)
  to   = toMin(schedule.to)
  if to <= from: to += 1440             // ข้ามเที่ยงคืน · from == to หมายถึง 24 ชม. นับจาก from
  out = []
  t = from
  while t < to:
    out.push({ start: dayStartUtc + t นาที, end: dayStartUtc + min(t + every_min, to) นาที })
    t += every_min
  return out                            // รอบที่ข้ามเที่ยงคืนเป็นของ "วันที่รอบเริ่ม"

localDayStart(now) = floor((now + TZ) / DAY) * DAY - TZ

roundsAround(schedule, now, daysBack, daysAhead):
  today = localDayStart(now)
  รวม roundsForDay(schedule, today + d*DAY) สำหรับ d = -daysBack … +daysAhead
  เรียงตาม start

currentRound(schedule, now) = รอบที่ start <= now < end (ถ้าหลายรอบ เอา start มากสุด) จาก roundsAround(schedule, now, 1, 0) · ไม่มี = null
nextRound(schedule, now)    = รอบแรกที่ start > now จาก roundsAround(schedule, now, 0, 7) · ไม่มี = null
                              (ต้นแบบมองแค่พรุ่งนี้ ทำให้ตารางที่เลือกบางวันได้ null — ห้ามลอก)
endedRounds(schedule, now, lookbackMs) = รอบที่ end <= now และ end > now - lookbackMs จาก roundsAround(schedule, now, 2, 0)
```

ใน DB เก็บ `round_every_min` (30–720 ลงตัว 30) · API ส่ง/รับเป็น `every_h` (0.5–12 ทีละ 0.5) → แปลง `every_min = every_h * 60`

### 4.2 ตัดสินผลการสแกน — `backend/src/tour/judge.ts` (ฟังก์ชันล้วน) + `tour-scan.service.ts`

**ข้อมูลเข้า** `POST /api/v1/tour/scan` body (มีได้อย่างใดอย่างหนึ่งระหว่าง `qr_text` กับ `code`):

| ฟิลด์ | ชนิด | หมายเหตุ |
|---|---|---|
| `qr_text` | string ≤ 500 | ข้อความทั้งหมดที่สแกนได้ หรือ `'/p/' + token` เมื่อเปิดจากลิงก์ |
| `code` | string ≤ 20 | รหัสใต้ QR ที่พิมพ์ (มีขีดหรือช่องว่างได้) |
| `lat`, `lng` | number \| null | จาก `navigator.geolocation` ตอนกด |
| `accuracy` | number \| null | เมตร |

**ดึง token**: `qr_text.trim()` แล้วจับด้วย `/(?:^|\/)p\/([A-Z0-9]{16})\/?(?:[?#].*)?$/` (ไม่เช็กโดเมน เพราะ token สุ่ม 16 ตัวเดาไม่ได้) · `code` → ตัวใหญ่ ตัดทุกตัวที่ไม่ใช่ `A-Z0-9` แล้วต้องยาว 6 ตัว

**การพิมพ์รหัส**: ใช้ `CodeAttempts` (`backend/src/rate-limit/code-attempts.ts`) แบบเดียวกับที่ `box/owner-box.service.ts` ใช้ · ล็อกอยู่ → 429 `CODE_ATTEMPTS_EXCEEDED` (ไม่บันทึก log เพราะยังไม่ได้ตัดสิน) · รหัสไม่เจอ = นับ 1 strike · เจอ = ล้างตัวนับ

**ลำดับตัดสิน** — หยุดที่ข้อแรกที่ไม่ผ่าน · **บันทึก `tour_scan_log_tb` 1 แถวทุกครั้ง** (ยกเว้น 429 ข้างบน):

| ข้อ | เช็ก | ไม่ผ่าน → `result` / `reason` | ข้อมูลที่ตอบกลับได้ |
|---|---|---|---|
| 1 | ดึง token/code ได้ และเจอแถวใน `tour_qr_code_tb` (status ใดก็ได้) | `fail` / `BAD_QR` | ไม่มีชื่อใด ๆ |
| 2 | ยามได้รับมอบหมายสถานที่ของจุดนั้น (SQL หัวข้อ 3.2) | `fail` / `NOT_YOUR_SITE` | **ไม่มีชื่อสถานที่/จุด** (กันคนนอกรู้ว่า QR เป็นของจริง) |
| 3 | QR `status = 'active'` และจุดตรวจ `deleted_date IS NULL` | `fail` / `OLD_QR` | ชื่อจุด + ชื่อสถานที่ |
| 4 | `currentRound(schedule, now)` ไม่เป็น null | `fail` / `OUTSIDE_ROUND` | ชื่อ + `next_round_start` |
| 5 | `lat` และ `lng` เป็นตัวเลข | `fail` / `NO_LOCATION` | ชื่อ |
| 6 | `accuracy` เป็นตัวเลข และ `accuracy <= max(tightest, 25)` เมื่อ `tightest = (radius_m ของจุด ไม่ใช่ null) ? min(radius_m ของจุด, radius_m ของสถานที่) : radius_m ของสถานที่` | **`retry`** / `GPS_WEAK` | ชื่อ + `accuracy_m` |
| 7 | `distance_site = haversine(ที่ยามอยู่, จุดกลางสถานที่) <= radius_m ของสถานที่` | `fail` / `OUT_OF_SITE` | ชื่อ + `distance_site_m` + `site_radius_m` |
| 8 | ถ้าจุดมี `radius_m` (ไม่ null): `distance_point = haversine(ที่ยามอยู่, จุด) <= radius_m ของจุด` | `fail` / `OUT_OF_POINT` | ชื่อ + `distance_point_m` + `point_radius_m` |
| 9 | ผ่าน · ถ้าจุดนี้มีการสแกน `pass` อยู่แล้วในช่วง `[round.start, now)` → reason `REPEAT` ไม่งั้น `null` | `pass` / `null` หรือ `REPEAT` | ชื่อ + `progress` |

- `haversine` (เมตร, R = 6371000) แล้ว `Math.round` · `tightest` ต้องเอาค่าที่**เข้มกว่า** (min) เสมอ — จุดตั้งได้ถึง 500 ม. แต่สถานที่อาจแค่ 150 ม.
- เก็บใน log ให้ครบเท่าที่รู้ ณ ข้อที่หยุด: `tour_site_id`, `tour_checkpoint_id`, `tour_qr_code_id` (ตั้งแต่ข้อ 1 ผ่าน) · `round_start_date` (ตั้งแต่ข้อ 4 ผ่าน) · `lat/lng/accuracy_m` (ค่าที่ส่งมา แม้ไม่ผ่าน) · ระยะที่คำนวณแล้ว · `raw` = `qr_text` หรือ `code` ตัดเหลือ 200 ตัว · `ip`
- `progress` = ของรอบปัจจุบันของสถานที่นั้น **หลัง**บันทึกการสแกนนี้: `{ total, done, todo }` (นับเฉพาะจุดที่ยังไม่ลบ · `done` = จุดที่มี pass ใน `[round.start, now]`)
- HTTP ตอบ **200 เสมอ** สำหรับผลตัดสินทุกแบบ (ผลอยู่ใน `result`) · 400 เมื่อ body ผิดรูป · 429 ตามข้างบน
- ฟังก์ชัน `judge()` รับข้อมูลที่ดึงมาแล้วเป็น object ธรรมดา (assigned, qrStatus, checkpointDeleted, round, site, checkpoint, lat/lng/accuracy, passedThisRound) แล้วคืน `{ result, reason, distance_site_m?, distance_point_m? }` · ไม่แตะ DB → เทสต์ได้ด้วย unit test

**คำตอบ** (mapper ระบุฟิลด์ · ฟิลด์ที่ไม่มีความหมาย ณ ข้อที่หยุด ให้เป็น `null`):

```json
{
  "scan_id": "123",
  "result": "pass",
  "reason": null,
  "at": "2026-12-10T03:00:00.000Z",
  "site": { "id": "uuid", "name": "คลังสินค้าบางนา" },
  "checkpoint": { "id": "uuid", "name": "ประตูหลัง" },
  "progress": { "total": 12, "done": 5, "todo": 7 },
  "round_end": "2026-12-10T04:00:00.000Z",
  "next_round_start": null,
  "accuracy_m": 8,
  "distance_site_m": 40,
  "site_radius_m": 150,
  "distance_point_m": 6,
  "point_radius_m": 30,
  "can_report": true
}
```

`scan_id` เป็น string (bigserial) · `can_report` = `result === 'pass'` · ยามเห็นระยะของตัวเองได้ (ไม่ใช่พิกัดดิบ) · **ห้ามมี `lat`, `lng` ในคำตอบใดของ API นี้ ยกเว้นพิกัดของจุดตรวจ/สถานที่**

### 4.3 สถานะจุดในรอบปัจจุบัน (คำนวณสด)

ต่อจุด: `off` (สถานที่ไม่อยู่ในรอบตอนนี้) · `done` (มี pass ใน `[round.start, now]`) · `todo` · เพิ่ม `last_pass_at` และ `last_pass_by` (ชื่อยาม — **ฝั่งเจ้าของเท่านั้น**) · `open_issues` (จำนวนปัญหาที่ยังไม่ปิดของจุดนั้น — ฝั่งเจ้าของ)

### 4.4 ปิดรอบ + แจ้งจุดพลาด (scheduler)

เพิ่มใน `SchedulerService.tick()` ให้ทำ**ทุกนาที** (ต่อจาก `watchOffline`): `await this.safely('tour-rounds', () => this.tourRounds.closeRounds(now))` โดยเขียนตรรกะจริงใน `backend/src/tour/tour-round.service.ts` แล้ว inject เข้า `SchedulerService` (import `TourModule` ใน `scheduler.module.ts` · `TourModule` ต้อง export service นี้)

```text
closeRounds(now):
  สำหรับแต่ละสถานที่ที่ deleted_date IS NULL:
    stored = SELECT round_start_date FROM tour_round_tb WHERE tour_site_id = สถานที่ AND round_start_date > now - 48 ชม.   // ดึงครั้งเดียวต่อสถานที่
    สำหรับแต่ละ r ใน endedRounds(schedule ของสถานที่, now, 24 ชม.):
      ข้าม r ถ้า r.start < schedule_changed_date ของสถานที่      // กันแถวซ้อนหลังแก้รอบตรวจ และแถวย้อนหลังตอนเพิ่งสร้างสถานที่
      ข้าม r ถ้า r.start อยู่ใน stored                           // ไม่ต้องนับซ้ำทุกนาที
      counted = จุดของสถานที่ที่ created_date <= r.start AND (deleted_date IS NULL OR deleted_date >= r.end)
      passed  = จุดใน counted ที่มี tour_scan_log_tb result='pass' และ created_date ใน [r.start, r.end)
      missed  = counted - passed
      INSERT INTO tour_round_tb (site, r.start, r.end, total=|counted|, done=|passed|, missed_checkpoint_ids=missed)
        ON CONFLICT (tour_site_id, round_start_date) DO NOTHING RETURNING tour_round_id
      ถ้า insert สำเร็จ (ได้แถวกลับ) และ |missed| > 0 และ r.end > now - 10 นาที:
        notify([owner], { type: 'tour_missed', data: { site_name, round_start, round_end, missed_count, missed_names (สูงสุด 5 ชื่อ) },
                          link: '/site/s/<site_id>/log?tab=rounds', tag: 'tour-missed-<site_id>' })
```

- เงื่อนไข `r.end > now - 10 นาที` กันไม่ให้ deploy ครั้งแรกหรือ server กลับมาหลังดับ แล้วยิงแจ้งเตือนย้อนหลังรวด (แถวยังถูกบันทึก แค่ไม่แจ้ง)
- `counted` ว่าง (สถานที่ยังไม่มีจุด) → ยัง insert แถว (total 0) แต่ไม่แจ้ง
- สถานที่ที่เพิ่งสร้าง: รอบที่เริ่มก่อนจุดถูกสร้างจะไม่นับจุดนั้น (กันบั๊กในต้นแบบที่สร้างสถานที่แล้วขึ้นพลาดทันที)
- เจ้าของแก้รอบตรวจแล้ว ประวัติเก่าไม่เปลี่ยน เพราะอ่านจาก `tour_round_tb` · `PATCH /tour/sites/:id` ที่ส่ง `schedule` มาและค่าต่างจากเดิม → ตั้ง `schedule_changed_date = now()` (รอบที่กำลังเดินอยู่ตอนแก้จะไม่ถูกบันทึก — ยอมรับได้)
- notify **หลัง** insert สำเร็จ (นอก transaction ก็ได้ · push ล้มไม่ทำให้งานหลักล้ม)
- `SCHEDULER=off` ปิดงานนี้ไปด้วยโดยอัตโนมัติ

### 4.5 แจ้งปัญหา

- `POST /api/v1/tour/scans/:scan_id/issue` body `{ note }` (`guard`)
- เงื่อนไข: scan เป็นของตัวเอง และ `result = 'pass'` → ไม่ใช่ = 404 · `now - scan.created_date > 30 นาที` → 400 `ISSUE_REPORT_EXPIRED` · มี issue ของ scan นี้แล้ว → 409 `ISSUE_ALREADY_REPORTED` · `note` trim แล้วยาว 1–500
- แจ้ง `tour_issue` ถึงเจ้าของสถานที่: `data: { site_name, checkpoint_name, guard_name, note (ตัด 120 ตัว) }` · `link: '/site/s/<site_id>/log?tab=issues'`
- ปิดปัญหา `POST /api/v1/tour/issues/:id/resolve` (`site_owner`) → `status='resolved'`, `resolved_by`, `resolved_date` · ปิดแล้วเรียกซ้ำ = 200 ตอบค่าเดิม

### 4.6 เพิ่มยาม / คำชวน

`POST /api/v1/tour/guards` body `{ name, phone }` (`site_owner`) · normalize เบอร์ด้วยฟังก์ชันเดิมใน `backend/src/auth/phone.ts`

```text
ใน transaction:
  หา user_tb ด้วยเบอร์ (deleted_date IS NULL) FOR UPDATE
  ไม่เจอ:
    สร้าง user_tb (phone, name, display_name=name, password_hash=hash(temp), must_change_password=true)   // temp = newTempPassword()
    grantRole(db, id, 'guard', { grantedBy: owner, status: 'active' })
    INSERT tour_guard_tb (owner, id, status='active', created_account=true, decided_date=now())
    ตอบ 201 { kind: 'created', guard: Guard, temp_password: temp }
  เจอ:
    ถ้าเป็นแอดมิน → 403 ADMIN_ROLE_EXCLUSIVE (ใช้ adminExclusive() เดิม)
    ถ้ามีแถว tour_guard_tb (owner, คนนั้น) status pending/active อยู่แล้ว → 409 GUARD_ALREADY_ADDED
    INSERT tour_guard_tb (owner, คนนั้น, status='pending', invite_name = name ที่เจ้าของพิมพ์)
    ตอบ 201 { kind: 'invited', invite: { id, name: invite_name, phone, created_at } }
    // ห้ามส่งชื่อจริงจาก user_tb ของคนที่ยังไม่รับคำชวน (เจ้าของยังไม่มีสิทธิ์รู้ว่าเบอร์นี้คือใคร)
    หลัง commit: notify([คนนั้น], { type: 'tour_guard_invite', data: { owner_name }, link: '/guard/invites' })
```

- **ไม่ให้บทบาท `guard` จนกว่าจะกดรับ**
- รับคำชวน `POST /api/v1/me/tour-invites/:id/accept` (ทุกคนที่ล็อกอิน · ต้องเป็นคำชวนของตัวเองและ `pending` ไม่งั้น 404 / 409 `INVITE_NOT_PENDING`) → `status='active'`, `decided_date` · `grantRole(db, me, 'guard', { grantedBy: owner, status: 'active' })` (มีอยู่แล้วก็ไม่เป็นไร · ต้องส่ง `status` เพื่อเปิดบทบาทที่เคยถูกปิด) · แจ้งเจ้าของ `tour_invite_answered` `{ guard_name, accepted: true }`
- ปฏิเสธ `POST /api/v1/me/tour-invites/:id/decline` → `status='declined'` · แจ้ง `tour_invite_answered` `{ guard_name, accepted: false }`
- ดูคำชวน `GET /api/v1/me/tour-invites` → `[{ id, owner_name, created_at }]` (ไม่ส่งเบอร์เจ้าของ)
- เจ้าของยกเลิกคำชวน `DELETE /api/v1/tour/invites/:id` → `status='cancelled'` (ไม่ใช่ pending → 409 `INVITE_NOT_PENDING`)
- เจ้าของนำยามออก `DELETE /api/v1/tour/guards/:user_id` → แถว active → `ended`, `ended_by` = เจ้าของ · ลบ `tour_site_guard_tb` ของยามคนนั้นในทุกสถานที่ของเจ้าของคนนี้ · **บทบาท `guard` คงไว้** (อาจสังกัดเจ้าของคนอื่น)
- ยามออกเอง `POST /api/v1/tour/my/owners/:owner_user_id/leave` (`guard`) → ทำเหมือนข้อบน `ended_by` = ยาม
- รีเซ็ตรหัส `POST /api/v1/tour/guards/:user_id/reset-password` (`site_owner`):

```sql
-- อนุญาตเมื่อได้แถวกลับ (ยามคนนี้ active กับเจ้าของคนนี้ · มีแค่บทบาท guard · ไม่สังกัดเจ้าของอื่นแบบ active)
SELECT 1 FROM app.tour_guard_tb g
WHERE g.owner_user_id = $owner AND g.guard_user_id = $guard AND g.status = 'active'
  AND NOT EXISTS (SELECT 1 FROM app.user_role_tb r WHERE r.user_id = $guard AND r.role <> 'guard')
  AND NOT EXISTS (SELECT 1 FROM app.tour_guard_tb o WHERE o.guard_user_id = $guard AND o.status = 'active' AND o.owner_user_id <> $owner)
```
  - ไม่ใช่ยามของเจ้าของคนนี้ (ไม่มีแถว active) → 404 · มีแถว active แต่เงื่อนไขอื่นไม่ผ่าน → 403 `RESET_NEEDS_ADMIN` · ผ่าน → `AccountService.resetPassword(db, guard)` → `{ temp_password }` · audit log `tour.guard.reset_password`

---

## 5. API — `/api/v1/tour` (อัปเดต `docs/api.md` ด้วยข้อความหัวข้อ 10)

ทุก route ต้องล็อกอิน (ค่าเริ่มต้นของระบบ) · id ใน path ตรวจด้วย class param ที่มี `@IsUUID()` แบบ `ZoneIdParam` ใน `backend/src/agency/zone.controller.ts` (รูปแบบผิดได้ 400 ตามระบบเดิม · uuid ถูกแต่อยู่นอกขอบเขต = 404) · `:scan_id` ใช้ `@Matches(/^[0-9]{1,18}$/)` · ทุกคำตอบผ่าน mapper

### 5.1 ชนิดข้อมูลใน JSON

```ts
type Schedule = { days: number[]; every_h: number; from: string; to: string };
type Boundary = { lat: number; lng: number; radius_m: number };

type SiteSummary = {               // รายการของเจ้าของ
  id: string; name: string;
  checkpoints: number;             // จำนวนจุดที่ยังไม่ลบ
  round: { start: string; end: string; done: number; todo: number } | null;   // null = ไม่อยู่ในรอบ
  next_round_start: string | null;
  missed_24h: number;              // ผลรวม missed จาก tour_round_tb ที่ round_end ใน 24 ชม.ล่าสุด
  open_issues: number;
  guards: number;                  // ยามที่ได้รับมอบหมาย (active)
};

type SiteDetail = SiteSummary & {
  boundary: Boundary; schedule: Schedule;
  checkpoint_list: OwnerCheckpoint[];
  guard_ids: string[];             // user id ของยามที่ได้รับมอบหมาย
};

type OwnerCheckpoint = {
  id: string; name: string; note: string | null; lat: number; lng: number; radius_m: number | null;
  status: 'todo' | 'done' | 'off'; last_pass_at: string | null; last_pass_by: string | null; open_issues: number;
};

type Guard = {                     // ยามของเจ้าของ
  id: string;
  name: string;                    // active = display_name จาก user_tb · pending = invite_name (ห้ามใช้ชื่อจาก user_tb)
  phone: string;
  status: 'active' | 'pending';    // pending = คำชวนที่รอตอบ (มี invite_id)
  invite_id: string | null;
  created_account: boolean;
  can_reset: boolean;              // เงื่อนไขเดียวกับหัวข้อ 4.6 (คำนวณใน SQL)
  site_ids: string[];
};

type OwnerScan = {                 // บันทึกการสแกนฝั่งเจ้าของ — ห้ามมี lat/lng/accuracy
  id: string; at: string; guard_name: string; checkpoint_name: string | null;
  method: 'qr' | 'code'; result: 'pass' | 'fail' | 'retry'; reason: string | null;
  distance_site_m: number | null; distance_point_m: number | null;
};

type Round = { start: string; end: string; total: number; done: number; missed: { id: string; name: string }[] };

type Issue = {
  id: string; created_at: string; checkpoint: { id: string; name: string }; guard_name: string;
  note: string; status: 'open' | 'resolved'; resolved_at: string | null;
};

type GuardSite = {                 // การ์ดของยาม
  id: string; name: string; owner_name: string;
  total: number; done: number; todo: number;
  round_end: string | null; next_round_start: string | null;
};

type GuardCheckpoint = { id: string; name: string; note: string | null; lat: number; lng: number; status: 'todo' | 'done' | 'off' };
```

ยามเห็นพิกัดของ**จุดตรวจ**ได้ (ต้องใช้กับปุ่มนำทาง) แต่ไม่เห็นชื่อยามคนอื่น

### 5.2 ฝั่งเจ้าของสถานที่ (`@RequireRole('site_owner')`)

| method + path | body / query | ตอบ |
|---|---|---|
| `GET /tour/sites` | — | `SiteSummary[]` |
| `POST /tour/sites` | `{ name, boundary: Boundary, schedule?: Schedule }` | 201 `SiteDetail` |
| `GET /tour/sites/:id` | — | `SiteDetail` |
| `PATCH /tour/sites/:id` | `{ name?, boundary?, schedule? }` | `SiteDetail` |
| `DELETE /tour/sites/:id` | — | 204 (หัวข้อ 2.2) |
| `POST /tour/sites/:id/checkpoints` | `{ name, note?, lat, lng, radius_m: number \| null }` | 201 `OwnerCheckpoint` (สร้าง QR ใบแรกใน transaction เดียวกัน) |
| `PATCH /tour/checkpoints/:id` | `{ name?, note?, lat?, lng?, radius_m? }` | `OwnerCheckpoint` |
| `DELETE /tour/checkpoints/:id` | — | 204 |
| `POST /tour/checkpoints/:id/reissue` | — | `{ url, print_code }` (ใบเก่า revoked) |
| `POST /tour/sites/:id/reissue-all` | — | `{ count }` |
| `GET /tour/sites/:id/qr-sheet` | — | `[{ checkpoint_id, name, url, print_code }]` (`print_code` แสดงแบบ `XXX-XXX`) |
| `PUT /tour/sites/:id/guards` | `{ user_ids: string[] }` | `{ guard_ids }` · ทุก id ต้องเป็นยาม active ของเจ้าของคนนี้ ไม่งั้น 400 `GUARD_NOT_ACTIVE` |
| `GET /tour/sites/:id/scans` | `?from&to&page&per_page` | หน้าละ `OwnerScan` (รูปแบบแบ่งหน้าตาม api.md §0) |
| `GET /tour/sites/:id/rounds` | `?from&to` (`YYYY-MM-DD` เวลาไทย ค่าเริ่มต้น 7 วัน) | `Round[]` เรียงใหม่ก่อน · `missed[].name` ใช้ชื่อจุดแม้จุดถูกลบแล้ว |
| `GET /tour/sites/:id/issues` | `?status=open\|resolved\|all` (ค่าเริ่มต้น `open`) | `Issue[]` |
| `POST /tour/issues/:id/resolve` | — | `Issue` |
| `GET /tour/guards` | — | `Guard[]` |
| `POST /tour/guards` | `{ name, phone }` | หัวข้อ 4.6 |
| `DELETE /tour/guards/:user_id` | — | 204 |
| `POST /tour/guards/:user_id/reset-password` | — | `{ temp_password }` |
| `DELETE /tour/invites/:id` | — | 204 |

ค่าเริ่มต้นตอนสร้าง: `schedule` = `{ days:[0..6], every_h: 2, from: '00:00', to: '24:00' }`

**`radius_m` ของจุดตรวจ — แยก "ไม่ส่ง" กับ "ส่ง null" ให้ถูก** (ใช้ `=== undefined` เท่านั้น **ห้ามใช้ `??`** เพราะจะแปลง null เป็น 30):

| คำขอ | ไม่มี key `radius_m` (`undefined`) | `radius_m: null` | `radius_m: 5–500` |
|---|---|---|---|
| `POST …/checkpoints` | บันทึก 30 | บันทึก NULL (ปิดรัศมี) | บันทึกค่านั้น |
| `PATCH /tour/checkpoints/:id` | ไม่เปลี่ยน | บันทึก NULL | บันทึกค่านั้น |

DTO ต้องใช้ `@ValidateIf((o) => o.radius_m !== null)` คู่กับ `@IsInt() @Min(5) @Max(500)` และ `@IsOptional()` สำหรับ PATCH

**กฎตรวจ input (ต้องตรวจใน DTO ให้ได้ 400 ก่อนถึง CHECK ของ DB ซึ่งจะกลายเป็น 500):**

| ฟิลด์ | กฎ |
|---|---|
| `name` (สถานที่/จุด/ยาม) | string · trim แล้วยาว 1–80 |
| `note` (จุด) | string ≤ 200 หรือ null |
| `note` (ปัญหา) | string · trim แล้วยาว 1–500 |
| `lat` / `lng` (ทุกที่) | number จำกัด (finite) · lat −90..90 · lng −180..180 |
| `boundary.radius_m` | int 20–5000 |
| `schedule.days` | array ไม่ว่าง · สมาชิกเป็น int 0–6 · ห้ามซ้ำ (ซ้ำ → 400 ไม่ใช่ตัดทิ้งเอง) · ≤ 7 ตัว |
| `schedule.every_h` | number 0.5–12 และ `every_h * 2` เป็นจำนวนเต็ม |
| `schedule.from` | `^([01][0-9]\|2[0-3]):[0-5][0-9]$` (ห้าม `24:00`) |
| `schedule.to` | `^(([01][0-9]\|2[0-3]):[0-5][0-9]\|24:00)$` |
| `phone` | ผ่าน `normalizePhone()` ของ `backend/src/auth/phone.ts` ไม่ได้ → 400 |
| `user_ids` | array ≤ 200 ของ string รูปแบบ `U-` + เลข |
| `qr_text` / `code` | มีได้อย่างเดียว · ไม่มีทั้งคู่หรือมีทั้งคู่ → 400 |
| `accuracy` | number ≥ 0 หรือ null · เกิน 100000 → ถือเป็น null |

**`url` ของ QR** = `${PUBLIC_BASE_URL ตัด / ท้าย}/p/${token}` · token = `randomCode(16)` · print_code = `randomCode(6)` (`backend/src/common/codes.ts` ตัวอักษรไม่มี 0/O/1/I/L) · ชนกัน (`isPgError(err, PG_UNIQUE_VIOLATION)`) → สุ่มใหม่ สูงสุด 5 ครั้ง

### 5.3 ฝั่งยาม (`@RequireRole('guard')`)

| method + path | body | ตอบ |
|---|---|---|
| `GET /tour/my/sites` | — | `GuardSite[]` (เฉพาะที่ได้รับมอบหมายตามหัวข้อ 3.2) |
| `GET /tour/my/sites/:id` | — | `{ site: GuardSite, checkpoints: GuardCheckpoint[] }` |
| `POST /tour/scan` | หัวข้อ 4.2 | หัวข้อ 4.2 · rate limit `@RateLimit({ limit: 30, windowSec: 60 })` |
| `POST /tour/scans/:scan_id/issue` | `{ note }` | 201 `{ id }` |
| `POST /tour/my/owners/:owner_user_id/leave` | — | 204 |

### 5.4 คำชวน (ทุกคนที่ล็อกอิน) — `/api/v1/me/tour-invites`

| method + path | ตอบ |
|---|---|
| `GET /me/tour-invites` | `[{ id, owner_name, created_at }]` |
| `POST /me/tour-invites/:id/accept` | 204 |
| `POST /me/tour-invites/:id/decline` | 204 |

### 5.5 error code ใหม่ (เพิ่มใน api.md §15)

| status | code | เมื่อ | หน้าจอ |
|---|---|---|---|
| 409 | `GUARD_ALREADY_ADDED` | เบอร์นี้เป็นยามหรือมีคำชวนค้างกับเจ้าของคนนี้แล้ว | P07 |
| 400 | `GUARD_NOT_ACTIVE` | มอบหมายสถานที่ให้คนที่ไม่ใช่ยาม active ของตัวเอง | P04 |
| 409 | `INVITE_NOT_PENDING` | รับ/ปฏิเสธ/ยกเลิกคำชวนที่ไม่ได้รออยู่ | G06 / P07 |
| 400 | `ISSUE_REPORT_EXPIRED` | แจ้งปัญหาหลังสแกนเกิน 30 นาที | G05 |
| 409 | `ISSUE_ALREADY_REPORTED` | แจ้งปัญหาของการสแกนนี้ไปแล้ว | G05 |
| — | `TOUR_SITES` | ตัวบล็อกการลบบัญชี (ใน `blockers[]` ไม่ใช่ HTTP error) | `/settings/my-data` |

ใช้ code เดิม: `RESET_NEEDS_ADMIN` · `ADMIN_ROLE_EXCLUSIVE` · `CODE_ATTEMPTS_EXCEEDED` · 404 ไม่มี code

ผลสแกน (`reason`) ไม่ใช่ HTTP error แต่ต้องอยู่ใน api.md: `BAD_QR` · `NOT_YOUR_SITE` · `OLD_QR` · `OUTSIDE_ROUND` · `NO_LOCATION` · `GPS_WEAK` · `OUT_OF_SITE` · `OUT_OF_POINT` · `REPEAT`

---

## 6. แจ้งเตือน — `backend/src/push/messages.ts`

เพิ่ม 4 ชื่อใน `NOTIFICATION_TYPES` และ `MESSAGES` · `MUTABLE_NOTIFICATION_TYPES` เพิ่ม **`tour_missed` และ `tour_issue` เท่านั้น** (`tour_guard_invite`, `tour_invite_answered` ปิดไม่ได้) · ใช้ตัวช่วย `s()` และ `hhmm()` ที่มีในไฟล์

| type | ไทย title / body | อังกฤษ title / body |
|---|---|---|
| `tour_missed` | `⚠️ มีจุดตรวจที่พลาด` / `${site_name} รอบ ${hhmm(round_start)}–${hhmm(round_end)} พลาด ${missed_count} จุด: ${missed_names}` | `⚠️ Checkpoints missed` / `${site_name} round ${hhmm(round_start)}–${hhmm(round_end)}: ${missed_count} missed: ${missed_names}` |
| `tour_issue` | `📝 ยามแจ้งปัญหา` / `${site_name} · ${checkpoint_name} · ${guard_name}: ${note}` | `📝 Guard reported a problem` / `${site_name} · ${checkpoint_name} · ${guard_name}: ${note}` |
| `tour_guard_invite` | `🛡️ คำชวนเป็นยาม` / `${owner_name} ชวนคุณเป็นยาม · แตะเพื่อรับหรือปฏิเสธ` | `🛡️ Guard invite` / `${owner_name} invited you to be a guard · tap to accept or decline` |
| `tour_invite_answered` | `ยามตอบคำชวนแล้ว` / `${guard_name} ${accepted ? 'รับคำชวนแล้ว' : 'ปฏิเสธคำชวน'}` | `Guard answered your invite` / `${guard_name} ${accepted ? 'accepted' : 'declined'}` |

`missed_names` = ชื่อจุดสูงสุด 5 ชื่อคั่นด้วย `, ` และต่อท้าย ` …` ถ้ามีมากกว่า 5 · ส่งเป็น string ใน `data` แล้ว (ห้ามส่ง array เข้า `s()`)

`notif-settings.ts` รายการที่ต้องเพิ่มใน `all`:
- `tour_missed`: ไทย "จุดตรวจที่พลาด" / "เมื่อจบรอบแล้วยังมีจุดที่ไม่มีใครสแกน" · อังกฤษ "Missed checkpoints" / "When a round ends with unscanned checkpoints"
- `tour_issue`: ไทย "ยามแจ้งปัญหา" / "เมื่อยามพบสิ่งผิดปกติที่จุดตรวจ" · อังกฤษ "Guard problem reports" / "When a guard reports something wrong at a checkpoint"

---

## 7. Frontend

### 7.0 กติกาหน้าตา (บังคับทุกหน้า)

- Angular standalone + signals แบบหน้าที่มีอยู่ · สไตล์ใช้ Tailwind v4 ตาม `docs/TAILWIND_MIGRATION.md` (ไม่เปิด Preflight · เพิ่ม `@source` ของไฟล์ใหม่ทีละไฟล์ตามที่เอกสารนั้นบอก · Leaflet ใช้ CSS เดิม)
- ใช้คอมโพเนนต์ที่มี: `page-header` · `tab-bar` (ผ่าน `TABS`) · `.card` `.list` `.row` `.btn` `.chip` `.stat` · `.menu-row` / `.menu-row.priority` (เด่นไม่เกิน 2 แถวต่อหน้า) · `shared/result-view.ts` (หน้าผลทุกแบบ) · `shared/state-view.ts` (ว่าง/โหลด/ผิดพลาด) · `shared/icon.ts` (ไอคอนใหม่เพิ่มที่นี่) · `shared/confirm-dialog.ts`
- ข้อความทุกตัวผ่าน `i18n.t({ th, en })` · วันเวลาใช้ `core/time.ts` (`fmtTime` `fmtWhen` `fmtDate` 24 ชม.)
- สี: เขียว = ตรวจแล้ว/ผ่าน · ส้ม = ยังไม่ตรวจ/ต้องดู · แดง = พลาด/ไม่ผ่าน · แดงแบรนด์ใช้กับปุ่ม/ลิงก์เท่านั้น · ใช้โทเคนใน `styles.scss` ห้ามฮาร์ดโค้ดสี ขนาดตัวอักษร (`--fs-*`) ความโค้ง (`--radius-*`)
- รองรับ `data-mode` easy/default (`.easy-hide` ซ่อนรายละเอียดรอง) · `data-theme` มืด · `data-text-size`
- ตรวจ responsive ที่ 390 / 768 / 1024 / 1440 ไม่มี horizontal overflow (แผนที่ Leaflet เป็น scroller ได้)
- **ห้าม** gradient, emoji บนปุ่ม, glow, ตัวอักษรตัวใหญ่ห่าง ๆ หรือหน้าตาแบบ "AI slop" · ห้ามใช้ Sarabun / Lucide / CSS ของต้นแบบ

### 7.1 หน้าจอ (ลงทะเบียนใน `screens/registry.ts` ด้วย helper `s(...)`)

path ในตารางเป็น path ใต้ prefix ของ area (`site` / `guard`) เช่น P03 = `/site/s/<id>` · G04 = `/guard/site/<id>`

แท็บล่าง `TABS`:
- `site_owner`: `P01` สถานที่ (icon `pin`) · `P07` ยาม (`user`) · `P08` ตั้งค่า (`settings`)
- `guard`: `G01` หน้าหลัก (`home`) · `G07` ตั้งค่า (`settings`)

| รหัส | area | path | ชื่อ th / en | สิ่งที่มี |
|---|---|---|---|---|
| P01 | site_owner | `''` | สถานที่ / Sites | รายการ `SiteSummary` เป็นการ์ด: ชื่อ · แถบความคืบหน้ารอบนี้ `done/total` · "เหลือ HH:mm" หรือ "รอบหน้า HH:mm" · ป้ายแดง "พลาด N" (24 ชม.) · ป้ายส้ม "ปัญหา N" · ปุ่ม "เพิ่มสถานที่" · ว่าง → state-view พร้อมปุ่มเพิ่ม · ปุ่มกระดิ่งไป P09 |
| P02 | site_owner | `new` (noTabs) | เพิ่มสถานที่ / New site | ชื่อ · `app-map-pin` editable สำหรับจุดกลาง (มีปุ่มใช้ตำแหน่งปัจจุบันอยู่แล้ว) · ช่องรัศมีขอบเขต (เมตร 20–5000 ค่าเริ่มต้น 150) · ไม่ต้องวาดวงกลมในหน้านี้ ใช้ข้อความใต้แผนที่ "ยามต้องอยู่ภายใน N ม. จากหมุดนี้จึงสแกนได้" (วงกลมแสดงใน P03) · บันทึก → P03 |
| P03 | site_owner | `s/:id` (noTabs) | ภาพรวมสถานที่ / Site overview | แถบรอบปัจจุบัน (ตรวจแล้ว x/y · เหลือเวลา) · `app-tour-map` แสดงทุกจุดตามสี + วงขอบเขต · ตัวกรอง ทั้งหมด/ยังไม่ตรวจ/ตรวจแล้ว · รายการจุด (ชื่อ · สถานะ · ตรวจล่าสุด HH:mm โดยใคร · ป้ายปัญหา) · เมนู: แก้ไข (P04) · พิมพ์ QR (P05) · บันทึก (P06) |
| P04 | site_owner | `s/:id/edit` (noTabs) | แก้ไขสถานที่ / Edit site | แท็บในหน้า 4 แท็บ: **ข้อมูล** (ชื่อ + ขอบเขต + ปุ่มลบสถานที่ ยืนยันด้วย confirm-dialog) · **จุดตรวจ** (รายการ + เพิ่ม/แก้ด้วยฟอร์มที่มี `app-map-pin` editable 1 หมุด + ชื่อ + หมายเหตุ + สวิตช์ "เช็กรัศมีจุด" + ช่องเมตร 5–500 · ลบ · ออก QR ใหม่) · **รอบตรวจ** (ปุ่มวัน 7 ปุ่ม · ทุกกี่ชั่วโมง select 0.5–12 · เริ่ม/จบใช้ `shared/time-select.ts` · ข้อความสรุปเช่น "ทุกวัน ทุก 2 ชม. 20:00–06:00 = 5 รอบ/วัน" คำนวณด้วยสูตรหัวข้อ 4.1 ฝั่งเว็บ) · **ยาม** (เช็กบ็อกซ์ยาม active ของตัวเอง → `PUT …/guards`) |
| P05 | site_owner | `s/:id/qr` (noTabs) | พิมพ์ QR / Print QR | ใบ A4 จุดละ 1 ช่อง: `app-qr-image` จาก `url` · ชื่อจุด · ชื่อสถานที่ · รหัส `XXX-XXX` ตัวใหญ่ใต้ QR · ปุ่มพิมพ์ (`window.print()`) · ใช้ pt/mm ในส่วนพิมพ์ (ทำตามแบบ `pages/admin/admin-box-print-sheet.ts`) · ปุ่ม "ยกเลิก QR ทั้งหมดแล้วออกใหม่" (confirm) |
| P06 | site_owner | `s/:id/log` (noTabs) | บันทึก / Logs | แท็บในหน้า (query `tab`): **ปัญหา** (open/resolved · ปุ่มปิดปัญหา) · **รอบ** (`Round[]` เน้นรอบที่พลาด แสดงชื่อจุดที่พลาด) · **การสแกน** (`OwnerScan[]` แบ่งหน้า · ผลแปลงเป็นข้อความตามตาราง 7.3 · ระยะแสดง "ห่างจุด 42 ม.") |
| P07 | site_owner | `guards` | ยาม / Guards | รายการ `Guard` (ชื่อ · เบอร์ · ป้าย "รอตอบรับ" · สถานที่ที่ได้รับ) · ปุ่ม "เพิ่มยาม" → ฟอร์มชื่อ+เบอร์ (`core/phone-input.ts`) · ผล `created` → แสดงรหัสชั่วคราวครั้งเดียวพร้อมปุ่มคัดลอก และบอกให้ยามเปลี่ยนรหัสตอนเข้าครั้งแรก · ผล `invited` → บอกว่า "เบอร์นี้มีบัญชีอยู่แล้ว ส่งคำชวนแล้ว" พร้อมลิงก์เต็มของหน้า G06 ให้คัดลอกส่งยาม (สร้าง URL เต็มด้วยวิธีเดียวกับที่แอปสร้างลิงก์เต็มอยู่แล้ว เพราะเว็บอาจอยู่ใต้ path ย่อย — ห้ามฮาร์ดโค้ดโดเมน) · ต่อแถว: รีเซ็ตรหัส (ซ่อนเมื่อ `can_reset=false` แล้วแสดง "ติดต่อผู้ดูแลระบบเพื่อรีเซ็ต") · นำออก (confirm) · ยกเลิกคำชวน |
| P08 | site_owner | `settings` | ตั้งค่า / Settings | `.menu-row`: เปลี่ยนรหัสผ่าน (A14) · การแสดงผล (`/settings/display`) · การแจ้งเตือน (`/settings/notifications`) · ข้อมูลของฉัน (`/settings/my-data`) · ออกจากระบบ — ทำตามแบบหน้าตั้งค่าของ technician หรือ officer (`O13`) |
| P09 | site_owner | `notifications` (noTabs) | แจ้งเตือน / Notifications | `shared/notification-list.ts` แบบเดียวกับ O14 |
| G01 | guard | `''` | หน้าหลักยาม / Guard home | ปุ่มใหญ่เต็มความกว้างคอลัมน์ "แตะเพื่อสแกน QR" → G02 · การ์ด `GuardSite`: ตัวเลขใหญ่ "เหลือ X จุด" · "ตรวจแล้ว Y/Z" · "รอบนี้ถึง HH:mm" หรือ "รอบหน้า HH:mm" · แถบความคืบหน้า · แตะ → G04 · โหมดง่าย: เหลือแค่ปุ่มสแกน + ตัวเลข "เหลือ X จุด" · ไม่มีสถานที่ → state-view "ยังไม่ได้รับมอบหมายสถานที่ ติดต่อเจ้าของสถานที่" · ถ้า `GET /me/tour-invites` มีรายการ → แถบเดียว "มีคำชวนเป็นยาม" ลิงก์ไป G06 |
| G02 | guard | `scan` (noTabs) | สแกนจุดตรวจ / Scan checkpoint | `app-qr-scanner` · ปุ่ม "พิมพ์รหัสแทน" → ช่องรหัสที่ใช้ `cleanCode`/`formatCode` จาก `core/rider-rules.ts` + `app-code-keypad` ในโหมดง่าย · ตอนได้ค่า: ขอพิกัด (หัวข้อ 7.5) แล้ว `POST /tour/scan` · ถ้ามี query `qr` (มาจากลิงก์) → ข้ามกล้อง ขอพิกัดแล้วส่งทันทีด้วย `qr_text = '/p/' + qr` · เก็บผลใน service แล้วไป G03 |
| G03 | guard | `result` (noTabs) | ผลการสแกน / Scan result | `app-result-view` · หัวข้อ/สีตามตาราง 7.3 · บรรทัด "สถานที่ · จุด" · ผ่าน → ตัวเลขใหญ่ "สถานที่นี้เหลือ N จุด" "ตรวจแล้ว M จุด" · ปุ่ม: "สแกนจุดต่อไป" (G02) · "พบปัญหาที่จุดนี้" (G05 · เฉพาะ `can_report`) · "กลับหน้าหลัก" · `GPS_WEAK` → ปุ่มหลัก "ลองอีกครั้ง" (ขอพิกัดใหม่แล้วส่งค่าเดิมซ้ำ) · เปิดตรงโดยไม่มีผลใน service → กลับ G01 |
| G04 | guard | `site/:id` (noTabs) | จุดตรวจของสถานที่ / Site checkpoints | ตัวเลขใหญ่ เหลือ/ตรวจแล้ว · ปุ่มสลับ "ยังไม่ตรวจ / ตรวจแล้ว" · รายการจุดเรียงใกล้สุดก่อนถ้าได้พิกัด (ขอครั้งเดียวตอนเปิดหน้า ถ้าผู้ใช้เคยอนุญาตแล้ว · ไม่ได้ → เรียงตามชื่อ) แสดง "ห่าง ~120 ม." · ปุ่ม "นำทาง" ต่อแถว = ลิงก์ `directionsUrl()` จาก `shared/map-pin.ts` (เปิดแท็บใหม่ ไม่ใช้ API key) · ปุ่ม "ดูแผนผัง" กดแล้วจึงแสดง `app-tour-map` |
| G05 | guard | `issue/:scanId` (noTabs) | แจ้งปัญหา / Report a problem | ชื่อจุด · textarea 1–500 พร้อมตัวนับ · ส่ง → result-view "ส่งเรื่องให้เจ้าของสถานที่แล้ว" · error `ISSUE_REPORT_EXPIRED` → "เลยเวลาแจ้งปัญหาแล้ว (30 นาที) สแกนจุดนี้ใหม่ก่อน" · `ISSUE_ALREADY_REPORTED` → "แจ้งปัญหาของการสแกนนี้ไปแล้ว" |
| G06 | guard | `invites` (noTabs · **SIGNED_IN_ONLY**) | คำชวนเป็นยาม / Guard invites | รายการ `{ owner_name, created_at }` · ปุ่ม รับ / ปฏิเสธ · รับแล้ว → `await session.refresh()` (`core/session.ts` เมธอด `refresh()`) ให้ `Me.roles` มี `guard` แล้วไป G01 · ว่าง → "ไม่มีคำชวน" |
| G07 | guard | `settings` | ตั้งค่า / Settings | เหมือน P08 (ไม่มีกระดิ่ง) · รายการ "สถานที่ที่สังกัด" พร้อมปุ่ม "ออกจากการเป็นยามของ …" (confirm) |

หน้าแอดมินเพิ่ม: ปุ่มสร้างเจ้าของสถานที่ (หัวข้อ 3.3) ไม่ต้องมีรหัสหน้าใหม่ถ้าหน้าสร้างช่างก็ไม่มี

### 7.2 `core/tour-api.ts`

ทำตามแบบ `core/technician-api.ts` (ใช้ `HttpClient` + `firstValueFrom` + path `/api/v1/...`) · ประกาศ type ตามหัวข้อ 5.1 · มีเมธอดครบทุก route หัวข้อ 5 · เก็บผลสแกนล่าสุดไว้ใน signal ของ service (`lastScan`) ให้ G03 อ่าน

### 7.3 ข้อความผลสแกน (G03 และคอลัมน์ผลใน P06)

| reason | ชนิด result-view | ไทย หัวข้อ · คำอธิบาย | อังกฤษ |
|---|---|---|---|
| `null` (pass) | สำเร็จ (เขียว) | ตรวจจุดนี้แล้ว · บันทึกเรียบร้อย | Checkpoint done · Saved |
| `REPEAT` | สำเร็จ | ตรวจจุดนี้ซ้ำในรอบเดิม · บันทึกแล้ว ไม่นับเพิ่ม | Already checked this round · Saved, not counted again |
| `BAD_QR` | ไม่ผ่าน (แดง) | ไม่ใช่ QR จุดตรวจ · ลองสแกนใหม่ หรือพิมพ์รหัสใต้ QR | Not a checkpoint QR · Scan again or type the code |
| `NOT_YOUR_SITE` | ไม่ผ่าน | QR นี้ใช้ไม่ได้กับบัญชีของคุณ · ใช้ได้เฉพาะยามของสถานที่นี้ | This QR isn't for your account · Only this site's guards can use it |
| `OLD_QR` | ไม่ผ่าน | QR นี้ถูกยกเลิกแล้ว · แจ้งเจ้าของสถานที่ให้พิมพ์ใบใหม่ | This QR was replaced · Ask the site owner for a new one |
| `OUTSIDE_ROUND` | ต้องดู (ส้ม) | ยังไม่อยู่ในรอบตรวจ · รอบหน้าเริ่ม HH:mm | Not in a round now · Next round starts HH:mm |
| `NO_LOCATION` | ไม่ผ่าน | ไม่ได้รับตำแหน่ง · เปิดตำแหน่ง (GPS) ของเบราว์เซอร์แล้วลองใหม่ | No location · Turn on location for the browser and try again |
| `GPS_WEAK` | ต้องดู | สัญญาณ GPS ยังไม่แม่น (±N ม.) · ออกไปที่โล่งแล้วกดลองอีกครั้ง | GPS not accurate yet (±N m) · Move to open sky and try again |
| `OUT_OF_SITE` | ไม่ผ่าน | อยู่นอกพื้นที่สถานที่ · ห่างจากพื้นที่ N ม. | Outside the site · N m from the site area |
| `OUT_OF_POINT` | ไม่ผ่าน | อยู่ไกลจากจุดตรวจ · ห่าง N ม. (ต้องไม่เกิน R ม.) | Too far from the checkpoint · N m away (must be within R m) |

`OUT_OF_SITE` ใช้ `distance_site_m - site_radius_m` เป็น N

### 7.4 ลิงก์ใน QR: route `p/:token`

ใน `app.routes.ts` ต่อจาก `a/:token`:

```ts
// ลิงก์ใน QR จุดตรวจ (PUBLIC_BASE_URL/p/<16 ตัว>) → หน้าสแกนของยาม G02 แล้วส่งตัดสินทันที
{ path: 'p/:token', redirectTo: ({ params }) => `/guard/scan?qr=${encodeURIComponent(params['token'])}` },
```

ผลที่ต้องได้ (guard ของ G02 จัดการเองอยู่แล้ว):
- ยังไม่ล็อกอิน → A04 แล้วกลับมาที่ `/guard/scan?qr=…` (`requireRole` ส่ง `?next=state.url` ซึ่งรวม query อยู่แล้ว · ไม่ต้องแก้)
- ล็อกอินแล้วไม่มีบทบาท `guard` → `requireRole` ตอบแบบเดิม (404/หน้า not-found) **ไม่ส่งข้อความไปเซิร์ฟเวอร์** · ไม่มีชื่อสถานที่รั่ว
- เป็นยาม → G02 ขอพิกัดแล้วส่งทันที

### 7.5 การขอพิกัด

- ขอเฉพาะตอนกดสแกน/ส่งรหัส (และ G04 ตอนเปิดหน้า เพื่อเรียงระยะ) · **ห้าม `watchPosition`** · ไม่เก็บพิกัดใน localStorage
- `navigator.geolocation.getCurrentPosition(ok, fail, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 })`
- ได้ → ส่ง `lat`, `lng`, `accuracy` · ไม่ได้ (ปฏิเสธ/timeout) → ยังส่งไปเซิร์ฟเวอร์โดย `lat/lng/accuracy = null` (เพื่อให้มี log `NO_LOCATION`)
- ระหว่างรอ แสดง "กำลังหาตำแหน่ง…"

### 7.6 `shared/tour-map.ts` (ใหม่)

ทำตามโครง `shared/houses-map.ts` (lazy import Leaflet · `addBaseTiles()` จาก `shared/map-tiles.ts` · ResizeObserver · fit bounds ครั้งแรก) แต่:
- input `points: { id, label, lat, lng, status: 'todo'|'done'|'off'|'missed' }[]` · `boundary: { lat, lng, radius_m } | null` (วาด `L.circle`) · `height`
- หมุดสีตามสถานะด้วยโทเคน CSS (อ่านค่าจาก `getComputedStyle`) · มีป้ายชื่อเมื่อซูมใกล้ · ต้องอ่านออกในธีมมืด
- output `pick` (id) เมื่อแตะหมุด · อ่านอย่างเดียว ไม่ลากหมุด (การแก้ตำแหน่งใช้ `app-map-pin` ในฟอร์ม P04)

---

## 8. เอกสารที่ต้องแก้ (เฟสแรก ก่อนเขียนโค้ด)

### 8.1 `CLAUDE.md`

1. ตาราง "ห้ามทำ" แถว "เก็บตำแหน่ง GPS ตอนสแกน · สถานะ…" → แยกเป็นสองแถว:
   - `เก็บตำแหน่ง GPS ตอนสแกน` | ✅ **เฉพาะแพ็กเกจจุดตรวจ** (ผู้ใช้เลือก 2026-12-10 · ADR 0002) | ระบบตู้ยังห้ามเหมือนเดิม · แพ็กเกจจุดตรวจเก็บเฉพาะตอนกดสแกน ไม่ติดตามตลอด · เจ้าของสถานที่ไม่เห็นพิกัดดิบ
   - `สถานะ "มาแล้ว แต่ตู้มีปัญหา"` | 💡 ข้อเสนอ | ห้ามเขียน
2. ตาราง "บทบาทและขอบเขต" เพิ่ม 2 แถว: `site_owner` (เจ้าของสถานที่ · แพ็กเกจจุดตรวจ · สถานที่ของตัวเอง · แอดมินสร้างบัญชี) · `guard` (ยาม · สถานที่ที่ได้รับมอบหมาย · เจ้าของสถานที่สร้างบัญชีหรือชวน)
3. เพิ่มหัวข้อสั้น "แพ็กเกจจุดตรวจ (✅ <วันที่ทำ>)" ชี้ไปที่ไฟล์นี้ + บอกว่าโค้ดใช้คำนำหน้า `tour`
4. หัวบรรทัด `> อ่านคู่กับ` ไม่ต้องแก้

### 8.2 อื่น ๆ

- `docs/smmb-design.md`: เพิ่มหัวข้อใหม่ท้ายไฟล์ "แพ็กเกจจุดตรวจ" สรุปตารางหัวข้อ 0.2 + ตารางในหัวข้อ 2 (ชื่อตาราง + หน้าที่ บรรทัดละตาราง)
- `docs/HANDOFF.md`: เพิ่ม 1 บรรทัดในส่วนสถานะล่าสุด ชี้มาที่ไฟล์นี้
- `GLOSSARY.md`: เปลี่ยนหัวข้อ "แพ็กเกจจุดตรวจ (ร่าง · กำลังซักถาม 2026-12-10)" เป็น "แพ็กเกจจุดตรวจ (✅ 2026-12-10)" — เนื้อหาคำศัพท์ไม่ต้องแก้
- `docs/PATROL_PACKAGE_HANDOFF.md` หัวข้อ 0: เปลี่ยนชื่อเป็น `tour_*` แล้ว (ไม่ต้องแก้)

---

## 9. ข้อตกลงฉบับใหม่

1. คัดลอก `docs/terms-2026-11-17.md` เป็น `docs/terms-<YYYY-MM-DD วันที่ทำจริง>.md`
2. ส่วนไทย: ต่อหมวดใหม่ไว้**ท้ายส่วนไทย** (ก่อนบรรทัด `<!-- en -->`) เป็น `## 10.` · **ห้ามเปลี่ยนเลขหมวดเดิม**
3. ส่วนอังกฤษ: ต่อท้ายไฟล์เป็น `## 10.` เช่นกัน
4. ในหมวด 4 (สิ่งที่ระบบบันทึก) ทั้งสองภาษา เพิ่มข้อ: ไทย `- การสแกนจุดตรวจของยาม รวมตำแหน่งตอนกดสแกน (เฉพาะแพ็กเกจจุดตรวจ)` · อังกฤษ `- Guards' checkpoint scans, including the location at the moment of scanning (guard-tour package only)`
5. รัน `node docs/scripts/gen-terms.mjs <YYYY-MM-DD> 0056` (เลข migration ถัดจาก `0055_tour.sql`) → ได้ migration + ค่าคงที่ของหน้า A13 · ทุกบัญชีต้องกดยอมรับใหม่ (ปกติของระบบ)

ข้อความหมวดใหม่ (ไทย):

```markdown
## 10. แพ็กเกจจุดตรวจ (สำหรับเจ้าของสถานที่และยาม)
- เจ้าของสถานที่ได้รับบัญชีจากผู้ดูแลระบบ · ยามได้บัญชีจากเจ้าของสถานที่ หรือรับคำชวนด้วยบัญชีที่มีอยู่แล้ว
- เจ้าของสถานที่รีเซ็ตรหัสผ่านให้ยามได้เฉพาะบัญชีที่ใช้เป็นยามอย่างเดียวและสังกัดเจ้าของคนนั้นคนเดียว · นอกนั้นผู้ดูแลระบบเป็นผู้รีเซ็ต
- ตอนยามกดสแกนจุดตรวจ แอปส่งตำแหน่งของมือถือในขณะนั้นครั้งเดียวเพื่อยืนยันว่าอยู่ที่จุดจริง · ระบบไม่ติดตามตำแหน่งตลอดเวลา และไม่ขอตำแหน่งตอนไม่ได้กดสแกน
- ตำแหน่งเก็บไว้ในบันทึกการสแกน ซึ่งแก้ไขหรือลบไม่ได้ และเก็บตามระยะเวลาเดียวกับบันทึกอื่น
- เจ้าของสถานที่เห็นผลการสแกน เหตุผลที่ไม่ผ่าน และระยะห่างจากจุดตรวจ · ไม่เห็นพิกัดตำแหน่งของยาม
- เจ้าของสถานที่เห็นชื่อและเบอร์โทรของยามในสังกัดตัวเอง เพื่อใช้ติดต่อเรื่องงาน
- ยามต้องสแกนด้วยตัวเองที่จุดจริง ห้ามให้คนอื่นสแกนแทน ห้ามใช้แอปปลอมตำแหน่ง และห้ามถ่ายรูป QR ไปสแกนที่อื่น
- ยามออกจากการเป็นยามของเจ้าของสถานที่ได้เองในหน้าตั้งค่า
```

ข้อความหมวดใหม่ (อังกฤษ):

```markdown
## 10. Guard-tour package (site owners and guards)
- Site owners get their account from the system administrator · guards get an account from a site owner, or accept an invite with an existing account
- A site owner can reset a guard's password only if the account is used as a guard only and belongs to that one owner · otherwise the administrator resets it
- When a guard taps scan, the app sends the phone's location at that moment, once, to confirm they are at the checkpoint · the system never tracks location continuously and never asks for it outside a scan
- The location is kept in the scan record, which cannot be edited or deleted, for the same period as other records
- Site owners see scan results, the reason a scan failed, and the distance from the checkpoint · they do not see guards' coordinates
- Site owners see the names and phone numbers of their own guards, for work contact
- Guards must scan in person at the real checkpoint · no scanning for someone else, no location-spoofing apps, no scanning photos of QR codes elsewhere
- Guards can leave a site owner in Settings
```

---

## 10. `docs/api.md`

ไฟล์นี้มีอักขระที่ทำให้ `grep` มองว่าเป็นไบนารี → **แก้ด้วยการต่อท้าย/แทรกข้อความเท่านั้น** ห้ามเขียนทับทั้งไฟล์ · หลังแก้ เปิดดูว่ายังอ่านได้และส่วนอื่นไม่หาย (`git diff --stat docs/api.md` ต้องเป็นการเพิ่มบรรทัดเป็นหลัก)

- เพิ่มหัวข้อใหม่ **`## 16. แพ็กเกจจุดตรวจ — /api/v1/tour · site_owner, guard`** ไว้**ก่อน**หัวข้อ `## 🔜 ยังไม่ทำ / ยังไม่ตัดสิน` · เนื้อหา = หัวข้อ 4.2 (ลำดับตัดสิน + คำตอบ) · 4.5 · 4.6 · 5.1–5.4 ของไฟล์นี้ (คัดลอกตาราง)
- หัวข้อ `## 15. รายการ code ของ error` เพิ่มแถวตามหัวข้อ 5.5
- หัวข้อ `## 14. แจ้งเตือน` เพิ่ม 4 type พร้อม payload ตามหัวข้อ 6
- หัวข้อ `### บทบาทและขอบเขต` (ใน §0) เพิ่มบรรทัด: `- ✅ (<วันที่>) แพ็กเกจจุดตรวจ: site_owner (เจ้าของสถานที่) · guard (ยาม) — §16`
- หัวข้อ `### ข้อมูลส่วนบุคคล — ใครเห็นอะไร` เพิ่ม: เจ้าของสถานที่เห็นชื่อ+เบอร์ยามในสังกัด · ไม่เห็นพิกัดสแกน · ยามไม่เห็นข้อมูลยามคนอื่น

---

## 11. ลำดับงาน + เกณฑ์ผ่านแต่ละเฟส

แต่ละเฟส commit แยก (ข้อความ commit ภาษาไทย ขึ้นต้น `feat(tour):` / `docs(tour):` / `test(tour):`)

| เฟส | งาน | ไฟล์หลัก | ต้องผ่านก่อนไปต่อ |
|---|---|---|---|
| 1 | เอกสาร | หัวข้อ 8 | อ่านทวนว่า CLAUDE.md ไม่มีบรรทัดที่ยังห้าม GPS ของแพ็กเกจนี้ |
| 2 | migration + บทบาท backend | `0055_tour.sql` · หัวข้อ 3.1 (backend) | `npm --prefix backend run build` · `npm --prefix backend run lint` · `npm --prefix backend run mock:clean` แล้ว `npm --prefix backend run dev:mock` ขึ้นได้และ login บัญชีจำลองใหม่ได้ |
| 3 | rounds + judge (ฟังก์ชันล้วน) + unit test | `tour/rounds.ts` `tour/rounds.spec.ts` `tour/judge.ts` `tour/judge.spec.ts` | `npm --prefix backend test` ผ่านทุกเคสในหัวข้อ 12.1–12.2 |
| 4 | TourModule: สถานที่ · จุด · QR · ยาม · คำชวน · สแกน · ปัญหา · รายงาน | `tour/*.controller.ts` `tour/*.service.ts` `tour/tour.mappers.ts` `tour/tour-scope.ts` · ลงทะเบียนใน `app.module.ts` | build + lint + unit · e2e หัวข้อ 12.3 (`npm --prefix backend run test:e2e` ต้องมี Postgres ตาม `docs/CODEX_E2E_GUIDE.md`) |
| 5 | scheduler ปิดรอบ + cleanup + my-data + admin | หัวข้อ 2.3 · 3.3–3.5 · 4.4 | unit/e2e ของ scheduler (เลียนแบบ `test/scheduler.e2e-spec.ts`) |
| 6 | แจ้งเตือน | `push/messages.ts` | `backend/src/push/push.spec.ts` (describe `messages`) ผ่าน — ทุก type ต้องมีไทย+อังกฤษ |
| 7 | ข้อตกลงฉบับใหม่ | หัวข้อ 9 · ไฟล์ที่สคริปต์สร้าง (migration + `frontend/src/app/core/terms.ts`) | migration 0056 apply ได้ใน dev:mock · หน้า A13 แสดงหมวด 10 · `npm --prefix backend test` และ `npm --prefix frontend test` ผ่าน (ถ้ามีเทสต์ที่อ้างเลขฉบับข้อตกลง ให้แก้ตาม) |
| 8 | frontend บทบาท + ยาม (G01–G07 + `p/:token` + tour-map) | หัวข้อ 3.1 (frontend) · 7 | `npm --prefix frontend run lint` · `npm --prefix frontend test` · ทดสอบในเบราว์เซอร์ตามหัวข้อ 12.4 |
| 9 | frontend เจ้าของ (P01–P09) + หน้าแอดมิน | หัวข้อ 7 | เหมือนเฟส 8 + ตรวจ 390/768/1024/1440 |
| 10 | api.md + สรุป | หัวข้อ 10 | `node scripts/project-guardian.mjs --full` ไม่มีข้อผิดพลาดใหม่ |

---

## 12. เทสต์ที่ต้องมี

### 12.1 `tour/rounds.spec.ts` (เวลาไทย · ใช้ `Date.UTC(...) - 7h` สร้างเวลา)

| เคส | schedule | now (เวลาไทย) | คาดหวัง |
|---|---|---|---|
| ค่าเริ่มต้น | ทุกวัน 2 ชม. 00:00–24:00 | พุธ 03:10 | current = 02:00–04:00 |
| ขอบท้ายพอดี | เหมือนบน | พุธ 04:00:00 | current = 04:00–06:00 (end ไม่รวม) |
| ข้ามเที่ยงคืน | ทุกวัน 2 ชม. 20:00–06:00 | พฤหัส 01:30 | current = พฤหัส 00:00–02:00 (เป็นรอบที่ `roundsForDay` ของ**วันพุธ**สร้าง) · รอบต่อวัน = 5 |
| ข้ามเที่ยงคืน + วันถูกกรอง | days = [3] (พุธ) 20:00–06:00 | พฤหัส 01:30 | current = พฤหัส 00:00–02:00 (เพราะเริ่มจากวันพุธ) |
| ข้ามเที่ยงคืน + วันถูกกรอง 2 | days = [4] (พฤหัส) 20:00–06:00 | พฤหัส 01:30 | current = null |
| ไม่ลงตัว | ทุกวัน 3 ชม. 08:00–17:00 | 16:30 | current = 14:00–17:00 · รอบต่อวัน = 3 |
| ไม่ลงตัว 2 | ทุกวัน 4 ชม. 08:00–18:00 | 17:00 | current = 16:00–18:00 (ตัดที่ to) |
| from = to | ทุกวัน 6 ชม. 08:00–08:00 | 07:30 | current = วันนี้ 02:00–08:00 (รอบสุดท้ายที่ `roundsForDay` ของเมื่อวานสร้าง · 24 ชม. นับจาก 08:00 เมื่อวาน) |
| นอกช่วง | ทุกวัน 1 ชม. 09:00–17:00 | 18:00 | current = null · next = พรุ่งนี้ 09:00 |
| วันเดียวต่อสัปดาห์ | days = [1] ค่าอื่นเริ่มต้น | อังคาร 10:00 | current = null · next = จันทร์หน้า 00:00 (ต้องมองไปข้างหน้า 7 วัน) |
| endedRounds | ค่าเริ่มต้น · lookback 24 ชม. | 10:05 | 12 รอบ · รอบล่าสุด end = 10:00 |
| every_h ครึ่ง | ทุกวัน 0.5 ชม. 00:00–01:00 | 00:40 | current = 00:30–01:00 |

### 12.2 `tour/judge.spec.ts`

ฐาน: สถานที่ศูนย์กลาง (13.7563, 100.5018) รัศมี 150 ม. · จุดตรวจที่ (13.7565, 100.5018) (~22 ม. ทางเหนือ) `radius_m = 30` · อยู่ในรอบ · ได้รับมอบหมาย · QR active

| เคส | เปลี่ยนจากฐาน | คาดหวัง |
|---|---|---|
| ไม่เจอ QR | qr = null | `fail` `BAD_QR` |
| ไม่ได้รับมอบหมาย + QR revoked | assigned = false, qrStatus = revoked | `fail` `NOT_YOUR_SITE` (ไม่ใช่ OLD_QR) |
| QR เก่า | qrStatus = revoked | `fail` `OLD_QR` |
| จุดถูกลบ | checkpointDeleted = true | `fail` `OLD_QR` |
| นอกรอบ | round = null | `fail` `OUTSIDE_ROUND` |
| ไม่มีพิกัด | lat = null | `fail` `NO_LOCATION` |
| ไม่มี accuracy | accuracy = null | `retry` `GPS_WEAK` |
| GPS ไม่แม่น | accuracy = 31 (จุด 30 → เพดาน max(30,25)=30) | `retry` `GPS_WEAK` |
| GPS พอดีเพดาน | accuracy = 30 | ผ่านข้อนี้ |
| จุดปิดรัศมี GPS 100 | radius_m = null, accuracy = 100 | ผ่านข้อนี้ (เพดาน = 150) |
| รัศมีจุดใหญ่กว่าสถานที่ | radius_m ของจุด = 500, สถานที่ 150, accuracy = 200 | `retry` `GPS_WEAK` (เพดาน = min(500,150) = 150) |
| นอกสถานที่ | ยามอยู่ห่างศูนย์กลาง 200 ม. accuracy 10 | `fail` `OUT_OF_SITE` distance_site_m ≈ 200 |
| นอกจุด | ยามอยู่ที่ศูนย์กลางสถานที่ (ห่างจุด ~22 ม.) radius_m = 10 accuracy 10 | `fail` `OUT_OF_POINT` |
| จุดปิดรัศมีแต่ไกลจุด | radius_m = null ยามห่างจุด 100 ม. แต่อยู่ในสถานที่ | `pass` |
| ผ่าน | ยามอยู่ที่จุด accuracy 8 | `pass` reason `null` |
| ซ้ำในรอบ | passedThisRound = true | `pass` `REPEAT` |
| ไม่ได้รับมอบหมาย + ไม่มีพิกัด | assigned = false, lat = null | `NOT_YOUR_SITE` (ลำดับก่อน) |

### 12.3 `backend/test/tour.e2e-spec.ts` (เลียนแบบ `test/technician-box.e2e-spec.ts`)

ต้องครอบคลุม:
1. แอดมินสร้าง site_owner (เบอร์ใหม่) → ได้ temp_password → login + เปลี่ยนรหัส + ยอมรับข้อตกลง
2. เจ้าของสร้างสถานที่ + 2 จุด + ตั้งรอบทั้งวัน → `GET /tour/sites` เห็น · บัญชีเจ้าของอีกคน `GET /tour/sites/:id` = 404
3. เพิ่มยามเบอร์ใหม่ → `kind: created` · เพิ่มเบอร์ที่เป็น owner อยู่แล้ว → `kind: invited` · เพิ่มซ้ำ → 409 `GUARD_ALREADY_ADDED` · เพิ่มเบอร์แอดมิน → 403 `ADMIN_ROLE_EXCLUSIVE`
4. คนที่ถูกชวน: ก่อนรับ เรียก `GET /tour/my/sites` = 404 · รับ → มีบทบาท guard · `GET /tour/my/sites` = [] จนกว่าจะถูกมอบหมาย
5. รีเซ็ตรหัส: ยามที่สร้างเอง → ได้ temp · ยามที่เป็น owner ด้วย → 403 `RESET_NEEDS_ADMIN` · ยามที่สร้างเองแต่ไปรับคำชวนของเจ้าของคนที่สองแล้ว → 403 `RESET_NEEDS_ADMIN`
6. มอบหมาย → สแกนด้วย `qr_text` เต็ม URL → `pass` + progress ถูก · สแกนซ้ำ → `REPEAT` · สแกนด้วย `code` (มีขีด) → ผ่าน · ยามที่ไม่ได้มอบหมายสแกน QR เดียวกัน → `NOT_YOUR_SITE` และ**คำตอบไม่มีชื่อสถานที่/จุด**
7. ออก QR ใหม่ → สแกนใบเก่า → `OLD_QR` · ทุกการสแกนข้างบนมีแถวใน `tour_scan_log_tb` (นับจำนวน) · `UPDATE`/`DELETE` ตารางนี้ด้วย SQL ตรง → error (append-only)
8. แจ้งปัญหา → เจ้าของได้แจ้งเตือน `tour_issue` (ดูจาก `GET /me/notifications`) · แจ้งซ้ำ → 409 · ปิดปัญหา → resolved
9. **ไม่มีพิกัดรั่ว**: เรียกทุก GET ของเจ้าของ (`sites`, `sites/:id`, `scans`, `rounds`, `issues`, `guards`) แล้วตรวจแบบ recursive ว่าไม่มี key `lat`/`lng`/`accuracy`/`accuracy_m` **นอก** object ที่เป็นจุดตรวจหรือขอบเขต (เช็กเฉพาะ `OwnerScan` และ `Issue` และ `Guard` ว่าไม่มี key เหล่านี้เลย) · และไม่มี `password_hash` / `token_hash` / `token_version` / `token` ของ QR (ยกเว้น `url` ใน qr-sheet) ในคำตอบใดเลย — ต่อยอดจากเทสต์เดิมที่ตรวจ `password_hash`
10. scheduler: ตั้งรอบสั้นหรือเรียก `closeRounds(now)` ด้วยเวลาที่กำหนด → มีแถว `tour_round_tb` · เรียกซ้ำไม่เพิ่มแถว · แจ้ง `tour_missed` ครั้งเดียว · **แก้รอบตรวจแล้วเรียก `closeRounds` → ไม่มีแถวใหม่ที่ `round_start_date` ก่อนเวลาที่แก้** · สถานที่ที่เพิ่งสร้าง → ไม่มีแถวย้อนหลัง (ในเทสต์ตั้ง `schedule_changed_date` ย้อนหลังด้วย SQL ตรงเพื่อจำลองสถานที่เก่า)
11. ถอนบทบาท site_owner (แอดมิน) → สถานที่หาย · ยามสแกน → `NOT_YOUR_SITE`
12. ลบบัญชี site_owner ที่ยังมีสถานที่ → blockers มี `TOUR_SITES`

### 12.4 ทดสอบในเบราว์เซอร์ (preview `frontend` + `npm --prefix backend run dev:mock`)

- login ยามจำลอง → G01 เห็นการ์ด · G02 ใช้ "คัดลอก/วางข้อความ QR" ไม่ได้เพราะไม่มีกล้อง → ทดสอบด้วยการเปิด `/p/<token>` ตรง (เอา token จาก P05 ของบัญชีเจ้าของ) และด้วยการพิมพ์รหัส · จำลองพิกัดด้วยเครื่องมือของเบราว์เซอร์
- เปิด `/p/<token>` ตอนยังไม่ล็อกอิน → ไป A04 → login ยาม → กลับมาสแกนต่อ
- login เจ้าของจำลอง → P01–P09 ครบ · เพิ่มจุดบนแผนที่ · พิมพ์ QR · เห็นผลสแกนของยามใน P06 แบบไม่มีพิกัด
- ตรวจ 390/768/1024/1440 ทั้งสองบทบาท · ธีมมืด · โหมดง่าย

---

## 13. ข้อจำกัดที่รู้แล้ว (ไม่ต้องแก้ในรอบนี้)

- แอปปลอม GPS บน Android หลบการเช็กตำแหน่งได้ (ADR 0002)
- GPS ในตัวอาคารคลาด 20–100 ม. → เจ้าของควรปิดรัศมีของจุดในอาคาร
- ยังไม่ทดสอบกล้อง/GPS จริงบน iPhone Safari และจุดหลักร้อยต่อสถานที่
- `closeRounds` วนทุกสถานที่ทุกนาที — พอสำหรับช่วงทดลอง ถ้าสถานที่หลักพันค่อยปรับ
- ผล `kind: invited` บอกเจ้าของสถานที่ว่าเบอร์นั้นมีบัญชีในระบบ (ยอมรับได้ เพราะเจ้าของสถานที่เป็นบัญชีที่แอดมินเปิดให้เท่านั้น)

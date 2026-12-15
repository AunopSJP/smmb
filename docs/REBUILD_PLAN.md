# แผนรีระบบ SMMB ก่อนขึ้นใช้งานจริง — พร้อมท์สำหรับลงมือ

> เขียน 2026-12-11 จากการสัมภาษณ์ grill (ข้อ 1–43) · ข้อตกลงต้นฉบับ: [`REBUILD_DECISIONS.md`](REBUILD_DECISIONS.md) (D-01…D-41)
> ไฟล์นี้คือ **พร้อมท์** — ส่งทั้งไฟล์ (หรือเฉพาะหัวข้องาน) ให้ agent แล้วสั่ง "ทำงาน `<รหัสงาน>`"
> ถ้าไฟล์นี้ขัดกับ `REBUILD_DECISIONS.md` ให้ยึด DECISIONS · ถ้าขัดกับ `CLAUDE.md` ให้ถามผู้ใช้ (อย่าเดา)

---

## 0. พร้อมท์หลัก (อ่านก่อนทำทุกงาน)

```
คุณคือผู้พัฒนาโปรเจ็กต์ SMMB (Smart Mailbox) · ตอบผู้ใช้เป็นภาษาไทย เรียกผู้ใช้ว่า "ท่านผู้เจริญ" · คอมเมนต์โค้ดเป็นภาษาไทย
งานนี้คือ "รีระบบก่อนขึ้นใช้งานจริง" ตาม docs/REBUILD_PLAN.md + docs/REBUILD_DECISIONS.md

ก่อนเริ่มงานใด ๆ:
1. อ่าน CLAUDE.md (กฎ 12 ข้อ + ตาราง "ห้ามทำ") และ docs/REBUILD_DECISIONS.md ข้อที่งานนั้นอ้าง
2. อ่านเฉพาะหัวข้อของงานใน docs/REBUILD_PLAN.md (§4–§6) — รหัสงาน, ไฟล์ที่แตะ, เกณฑ์เสร็จ
3. เช็ก git status: ห้ามแก้ไฟล์ที่ session อื่นกำลังแก้อยู่ (ดู §1.3)
4. ถ้างานนั้นมี "ต้องรอ" (§7) ที่ยังไม่ได้คำตอบ → หยุดแล้วถามผู้ใช้

ระหว่างทำ:
- การใช้งานเดิมต้องคงเดิม (D-24) — เปลี่ยนหน้าตา ไม่เปลี่ยนขั้นตอน เว้นแต่ข้อตกลงสั่งให้เพิ่ม
- งาน UI: ล็อกพฤติกรรมด้วยเทสต์ก่อน แล้วค่อยเปลี่ยนหน้าตา (D-37 · §3.2)
- migration ใหม่เสมอ ห้ามแก้ไฟล์ที่ apply แล้ว · เลขถัดไปไล่จากไฟล์ล่าสุดใน backend/sql/migrations/
- endpoint ใหม่/เปลี่ยน → อัปเดต docs/api.md รอบเดียวกัน · การตัดสินใจใหม่ → smmb-design.md + HANDOFF.md
- ข้อความผู้ใช้เห็น + แจ้งเตือน ต้องมีไทย/อังกฤษ (push/messages.ts · i18n.t)

ก่อนส่งงาน:
- backend unit + e2e (Postgres) ผ่าน · frontend unit + e2e:web ผ่าน · node scripts/project-guardian.mjs --full ผ่าน
- อัปเดตสถานะงานใน §4–§6 ของไฟล์นี้ (⬜→✅ + วันที่ + หลักฐานสั้น ๆ) และ W-xx ใน docs/FLOW_AND_GAPS.md ถ้าเกี่ยว
- ห้าม commit/push/deploy เองถ้าผู้ใช้ไม่สั่ง · deploy ทำด้วยมือเท่านั้น: staging ก่อน แล้ว prod (D-31)
```

---

## 1. แหล่งอ้างอิง — ใช้อะไร อิงอะไร ไฟล์ไหน

### 1.1 เอกสาร

| ไฟล์ | ใช้ทำอะไร |
|---|---|
| `CLAUDE.md` | กฎที่ห้ามละเมิด 12 ข้อ · ตั้งชื่อ DB · บทบาท · ตาราง "ห้ามทำ" · คำสั่งรัน |
| `docs/REBUILD_DECISIONS.md` | **ข้อตกลงทั้งหมดของรอบนี้** (D-01…D-41) + หมวด "ค้างถาม" |
| `docs/prototypes/ui-direction-v1-all.html` | **แบบอ้างอิงหน้าตาทุกหน้า (ผู้ใช้อนุมัติ D-26)** · 158 หน้าจอ · เปิดในเบราว์เซอร์ สลับหมวด/ธีมได้ |
| `docs/prototypes/kit/` | ต้นฉบับต้นแบบ: `base.css` + `extra.css` (โทเคน/ชิ้นส่วนมือถือ) · `admin.css` (Marlow) · `sprite.html` (ไอคอน Lucide) · `screens/*.html` (หน้าจอรายบทบาท) · `build.mjs` (รวมไฟล์) · `app.js` |
| `docs/UI_DIRECTION_RESEARCH.md` | เหตุผลของแต่ละแกนหน้าตา (สี · มุม · ตัวอักษร · แท็บลอย · กระจก) |
| `docs/ui-marlow.md` + `docs/UI-ADMIN-MARLOW.md` + `docs/TECH-STACK.md` | มาตรฐานแอดมิน `/admin/*` (Marlow · DaisyUI prefix `d-` · CDK · ng-icons) |
| `docs/api.md` | สัญญา endpoint ทุกตัว · §16 = tour · §15 = รหัส error |
| `docs/smmb-design.md` | state machine · SOS · งานเบื้องหลัง · §21 ช่าง |
| `docs/PATROL_IMPLEMENTATION_SPEC.md` | สเปกแพ็กเกจจุดตรวจ (หัวข้อ "อัปเดต 2026-12-11") · §4.4 `tour_missed` (ต้องแก้ตาม D-21) |
| `docs/FLOW_AND_GAPS.md` | งานค้าง W-01…W-18 + DoD · อัปเดตสถานะเมื่อปิดงาน |
| `docs/DEPLOY_UBUNTU.md` + `deploy/` + `scripts/deploy.sh` | ติดตั้ง/ deploy · §11 backup ตัวอย่าง |
| `docs/privacy-policy-draft.md` | ร่างนโยบาย (มีช่องว่างผู้ควบคุมข้อมูล) → ใช้ต่อใน D-30 |
| `docs/terms-*.md` + `docs/scripts/gen-terms.mjs` | ข้อตกลง · สร้าง migration + หน้า A13 ฉบับใหม่ |
| `docs/CODEX_E2E_GUIDE.md` + `deploy/docker-compose.e2e.yml` | รัน e2e backend บน Postgres จริง |
| `docs/PROJECT_GUARDIAN.md` | ตรวจสุขภาพโปรเจ็กต์ก่อนส่งงาน |
| `GLOSSARY.md` + `docs/adr/` | คำศัพท์โดเมน (เช่น "ตู้พัก") · ADR 0002 = GPS เฉพาะตอนสแกน tour |
| `docs/SMMB_โปรโตคอลตู้-เซิร์ฟเวอร์.md` | โปรโตคอลตู้ · §1.1 สูตรลายเซ็น · §2.5 รูปแบบเสียง buzzer |

### 1.2 โค้ดที่แตะบ่อย

| ส่วน | ไฟล์ |
|---|---|
| หน้าจอ/route | `frontend/src/app/screens/registry.ts` (รหัสหน้า = แหล่งเดียว) · `frontend/src/app/app.routes.ts` (`BUILT`) |
| โทเคน/สไตล์กลาง | `frontend/src/styles.css` · `frontend/src/tailwind.css` (generate จาก `frontend/visual/gen-theme.mjs`) |
| โครงแอป | `frontend/src/app/layout/area-shell.ts` (บทบาททั่วไป) · `admin-shell.ts` + `admin-nav.ts` (แอดมิน) · `shared/tab-bar.ts` · `shared/page-header.ts` · `shared/result-view.ts` · `shared/icon.ts` |
| tour เว็บ | `pages/tour/tour-owner.ts` (P00–P03) · `pages/tour/tour-owner-edit.ts` (P04–P09) · `pages/tour/invite-landing.ts` (`/g/:token`) · `pages/guard/guard.ts` (G01–G07) · `pages/admin/admin-tour.ts` (D18) · `pages/auth/join-site.ts` (A17) · `shared/tour-map.ts` · `core/tour-api.ts` |
| tour backend | `backend/src/tour/` — `rounds.ts` (ตารางรอบ) · `judge.ts` (ตัดสินสแกน) · `tour-scan.service.ts` · `tour-round.service.ts` (ปิดรอบ/`tour_missed`) · `tour-guard.service.ts` (คำชวน/ยาม) · `tour.service.ts` · `tour-scope.ts` · `tour-terms.guard.ts` |
| tour ตาราง | `0055_tour.sql`: `tour_site_tb` (ตารางรอบอยู่ในแถวสถานที่: `round_days/every_min/from/to`) · `tour_checkpoint_tb` · `tour_qr_code_tb` · `tour_guard_tb` · `tour_guard_invite_tb` · `tour_site_guard_tb` · `tour_scan_log_tb` · `tour_issue_tb` · `tour_round_tb` · `tour_owner_request_tb` · `tour_reset_request_tb` |
| แพ็กเกจ/สลิป | `backend/src/plan/` · `0058_plan_switch.sql` (`plan_change_request_tb`, `plan_payment_slip_tb`) · เว็บ `pages/owner/owner-plan.ts` · `pages/admin/admin-plan-payments.ts` · `core/plan-api.ts` |
| แจ้งเตือน | `backend/src/push/notification.service.ts` (`notify()` ทางเดียว) · `push/messages.ts` (ข้อความ + `MUTABLE_NOTIFICATION_TYPES`) |
| งานเบื้องหลัง/ระยะเก็บ | `backend/src/scheduler/scheduler.service.ts` (ลบตาม retention · ต้อง `SET LOCAL app.allow_log_purge='on'`) |
| session/สิทธิ์ | `backend/src/auth/session.service.ts` (TTL จาก `SESSION_TTL_DAYS`) · `backend/src/config/env.ts` · `frontend/src/app/core/session.ts` |
| อัปเดตแอป | `frontend/src/app/core/app-update.ts` (มีแล้ว ทำงานดี — ไม่ต้องแก้) |
| health | `backend/src/health/health.controller.ts` · `.github/workflows/health-monitor.yml` |
| เทสต์ | `frontend/e2e/*.spec.ts` + `frontend/playwright.config.ts` (`npm --prefix frontend run e2e:web`) · `backend/test/*.e2e-spec.ts` (`npm --prefix backend run test:e2e`) · `frontend/visual/*` (สคริปต์ตรวจภาพเดิม) |

### 1.3 เจ้าของไฟล์ / ห้ามชน

- **แอดมิน `/admin/*`** — มีงาน Marlow ค้างอยู่บน branch `ui/admin-marlow` (`admin-shell.ts`, `admin-nav.ts`, `pages/admin/*`, `styles.css` ส่วน `.admin-layout`) · งานแอดมินในแผนนี้ต้องต่อยอดจาก branch นั้น ไม่เขียนทับ
- **ระบบสลิป** — commit แล้ว (`d66a1e2`) · แก้ต่อได้ แต่ทำผ่าน migration ใหม่ (`0059`) ห้ามแก้ `0058`
- **เฟิร์มแวร์** (`firmware/`) — ไม่แตะในแผนนี้ (D-13)

### 1.4 คำสั่ง

```powershell
npm --prefix backend run dev:mock          # backend + PGlite + ข้อมูลจำลอง (รหัส demo1234)
npm --prefix frontend start                # เว็บ http://localhost:4200
npm --prefix backend test ; npm --prefix backend run test:e2e
npm --prefix frontend test ; npm --prefix frontend run e2e:web
node scripts/project-guardian.mjs --full
node docs/prototypes/kit/build.mjs         # สร้างต้นแบบใหม่หลังแก้ kit/screens
```

---

## 2. สถานะตั้งต้น (ตรวจใหม่ 2026-12-14)

- migration ล่าสุด **`0077_terms_20261214tour.sql`** → เลขถัดไป **`0078`** (0066/0068/0069 ไม่เคยถูกสร้าง · ห้ามใช้ซ้ำ) · ทุกครั้งต้องเปิดโฟลเดอร์ `backend/sql/migrations/` เช็กก่อนออกเลข
- tour มีเส้นทางตรวจหลายเส้นทางแล้ว (`tour_route_tb` + `tour_round_tb.tour_route_id`) · คอลัมน์ตารางรอบเดิมใน `tour_site_tb` เป็น legacy
- session: server ต่ออายุ + ตั้ง cookie ใหม่ตอนต่ออายุแล้ว (A5) · แอดมิน 12 ชม. ไม่ sliding + passkey (A6) · เครื่องกลาง 12 ชม. และ **ตัดเมื่อจบกะ** (D-47)
- `/api/health`: Postgres ล่ม = 503 · Redis/Push ล่ม = 200 `degraded` (D-48)
- เทสต์: backend unit **200** · backend e2e (Postgres จริง) **~290** · frontend unit **201** · Playwright web **~57** · `data-testid` เพิ่มในหน้าสำคัญของ tour/auth แล้ว
- `tour_digest_open_tb` + `tour_round_dispute_tb` มีแล้ว (0076 · D-45/D-46) · สรุปเช้ามี `avg_7d` และ `disputes_open`
- `docs/privacy-policy-draft.md` มีร่างแล้ว ช่องผู้ควบคุมข้อมูลว่าง
- retention ใน `scheduler.service.ts`: log/ผลสแกน/tour scan/รอบ/สลิป/แจ้งเตือน/data access = 1 ปี · รูปตู้ 30 วัน · log ตู้ 90 วัน · **พิกัดดิบยาม 90 วัน** (E13) · client error 30 วัน (A4)
- backup/staging: สคริปต์/ไฟล์พร้อมใน `deploy/` แต่ยังไม่รันบนเครื่องจริง · ต้องใช้วิธี Docker Compose ตาม D-43
- โดเมนจริงยังไม่ตัดสิน (W-04) · นำร่องใช้ `hub.sjp-dev.net/smmb` (D-42)


---

## 3. วิธีทำงานร่วม (ใช้กับทุกงาน)

### 3.1 หลักการ
- **ครบในสายตาผู้ดูผล · เรียบง่ายสำหรับคนหน้างาน** (D-15) — ยาม/เจ้าหน้าที่ไม่เพิ่มขั้นตอน
- แพ็กจำกัดแค่ "ความลึกของการดูผล" · การสแกน/ปิดรอบ/SOS/ตรวจตู้ไม่ขึ้นกับแพ็ก (D-06) · บังคับ feature ที่ server
- ข้อมูลส่วนบุคคลตัดที่ server (กฎ 7) · เจ้าของ/ผู้ดูแลสถานที่ไม่เห็นพิกัดดิบของยาม
- ไม่มีคิวออฟไลน์ · ไม่ซิงก์ทีหลัง (กฎ 5)

### 3.2 ขั้นตอนรี UI ต่อบทบาท (D-37)
1. **ล็อกพฤติกรรม** — เขียน Playwright ครบทุกขั้นของบทบาทบน UI เดิม · เช็กลิสต์ = รหัสหน้าของบทบาทใน `registry.ts` (ทุกหน้าที่กดได้ ≥ 1 เส้น)
2. ติด `data-testid` ให้ปุ่ม/ช่องสำคัญ · เทสต์หาจาก testid ไม่ใช่ข้อความ
3. เขียนหน้าใหม่ตาม `ui-direction-v1-all.html` (หมวดของบทบาทนั้น) · **คง testid เดิม**
4. เทสต์ชุดเดิมต้องผ่าน **โดยไม่แก้เทสต์** · ถ้าต้องแก้ = การใช้งานเปลี่ยน → จดเหตุผล + ขออนุมัติผู้ใช้
5. ถ่ายภาพ 375px × สว่าง/มืด วางคู่ต้นแบบ เก็บใน `reports/`
6. รันสคริปต์ตรวจ (คมชัด ≥ 3:1 · ไม่ล้น/ไม่ถูกตัด · หน้าแจ้งผลกึ่งกลาง) — ย้ายจากที่ใช้ตรวจต้นแบบไปไว้ `frontend/visual/` แล้วผูกกับ guardian
7. ผ่าน staging (D-31) → จึงนับว่าเสร็จ

### 3.3 กฎหน้าตาที่ได้จากต้นแบบ (ต้องตามให้ตรง)
- บทบาททั่วไป: พื้นเทา `#f4f4f4` / การ์ดขาว · **ปุ่มหลักสีหมึก** `#1f1f1f` (มืด `#e8e8e8`) · แดงแบรนด์ `#9a2f36` เฉพาะจุดเน้น · การ์ด 20px · ปุ่ม/ชิปแคปซูล · ขอบ ring 1px ไม่มีเงา
- แอดมิน: Marlow — แถบไอคอน 56 + เมนู 248 + แถบบน 56 · **ปุ่มหลักสีแบรนด์** · การ์ด 12 / ปุ่ม 8 · Sarabun
- มือถือ: แท็บล่างลอย (กระจกเฉพาะแท็บ + แถบบน · มี fallback ทึบ) · หัวเรื่องใหญ่ · กลุ่มรายการแบบ iOS
- **ปุ่ม SOS ลอยเหนือแท็บล่างในระยะนิ้วโป้ง · กดค้าง 3 วิ + แถบเติม** (D-25)
- **หน้าแจ้งผล (มีไอคอนใหญ่/วงแหวน) จัดกึ่งกลางทั้งแนวตั้งและนอน** · รายการ/กล่องข้างในชิดซ้าย
- **ทุกจุดที่ตั้งธีมเอง ต้องตั้งสีตัวอักษรใหม่** (บั๊กที่เจอในต้นแบบ: ตัวหนังสือมืดบนพื้นมืด)
- หน้า QR ประจำตัวขาวเสมอ แม้ธีมมืด (ใช้โทเคนธีมสว่างทั้งหน้า)
- ช่องที่กำลังพิมพ์ขอบหมึก · ขอบแดงเฉพาะช่องผิด
- ตัวอย่างวิธีทำทั้งหมดอยู่ใน `docs/prototypes/kit/extra.css` หัวข้อ "แก้รอบตรวจ 2026-12-11"

---

## 4. ระลอก 1 — นำร่องจุดตรวจ (ด่านเปิดใช้)

> ผู้ใช้จริง: CEO (เจ้าของสถานที่) · 2 สถานที่ (สนามกอล์ฟ · โกดัง) · ยามเดินสแกน · ไม่มี SOS (D-02)
> ทำตามลำดับกลุ่ม A → F ได้ แต่งานที่ไม่ชนไฟล์กันทำคู่ขนานได้ (ดูคอลัมน์ "ต้องรอ")

### กลุ่ม A — ฐานระบบ (ทำก่อน · เกือบทั้งหมดเป็นงานเซิร์ฟเวอร์)

| รหัส | งาน | อิง | ไฟล์ที่แตะ/สร้าง | เกณฑ์เสร็จ | ต้องรอ | สถานะ |
|---|---|---|---|---|---|---|
| **R1-A1** | สำรองข้อมูล: `pg_dump` 03:10 → เข้ารหัส `age` → `rclone` ขึ้น R2/B2 · เก็บรายวัน 14 / สัปดาห์ 8 / เดือน 6 · สำรอง `.env` + คีย์ลายเซ็นแยก · ล้มแล้วยิง webhook · **Docker (D-43):** `docker exec smmb-postgres-1 pg_dump` | D-27 · W-05 · D-43 | สร้าง `deploy/backup/smmb-backup.sh` + `deploy/backup/smmb-backup.cron` + `deploy/backup/README.md` · แก้ `docs/DEPLOY_UBUNTU.md` §11 | ซ้อม `pg_restore` ลงฐานทดสอบสำเร็จ · จดวันที่ + ขนาดไฟล์ + ที่เก็บ off-site ใน W-05 (ไม่ใส่ค่าลับ) | พี่ซีเนียร์โอเคที่เก็บคลาวด์ | 🟨 2026-12-14 — รันสคริปต์จริงแบบ Docker + stub age/rclone สำเร็จ: dump 1.24 MB · secrets tar มี `.env`/compose/keys · restore ได้ 69 ตาราง · รอคลาวด์ + age/rclone จริงบนเครื่อง |
| **R1-A2** | เฝ้าระบบ: UptimeRobot ยิง `/api/health` ทุก 5 นาที · แจ้งอีเมล + แอป ถึง 2 คน · เตือนแยก `redis=down` · คง `health-monitor.yml` เป็นตัวสำรอง | D-28 · W-06 | `docs/DEPLOY_UBUNTU.md` (หัวข้อใหม่ "เฝ้าระบบ") · ตรวจ `health.controller.ts` ว่าแยกสถานะ redis ได้ | ปิด Redis ใน staging แล้วได้แจ้งเตือนจริง 1 ครั้ง (จดเวลา) | โดเมน (W-04) สำหรับ URL | 🟨 2026-12-14 — เขียนขั้นตอน UptimeRobot/keyword/ทดสอบ Redis แล้ว · health แยกสถานะได้จริง · รอสร้าง account + ตั้ง URL |
| **R1-A3** | Staging บนเครื่องเดิม: `/smmb-staging/` + `/smmb-staging-api` · ฐาน `smmb_staging` · คีย์แยกทุกชุด · แถบ "ระบบทดสอบ" · **Docker (D-43):** ใช้ compose project/path แยกตามเครื่องจริง | D-31 · D-43 | `deploy/nginx-smmb.conf` (location ใหม่) · `deploy/smmb-backend-staging.service` (ใหม่) · `deploy/docker-compose.staging.yml` + `env.staging.example` + `backend.env.staging.example` · `scripts/deploy.sh` (`--target staging`) · runtime config เว็บ (`build:hub:staging` → `environment: "staging"`) · แถบใน `area-shell.ts` | deploy staging ได้ · e2e:web ชี้ staging ผ่าน · QR ที่ออกจาก staging ใช้กับ prod ไม่ได้ (เทสต์ลายเซ็น) | พี่ซีเนียร์โอเคเครื่อง | 🟨 2026-12-14 — compose staging (55433/6380) + migrate 74 → 69 ตาราง · `build:hub:staging` เขียน `apiBase=/smmb-staging-api` + `environment=staging` · แถบ “ระบบทดสอบ” ใน AreaShell แล้ว · รอ deploy เครื่องจริง |
| **R1-A4** | ดัก error ฝั่งผู้ใช้: `ErrorHandler` กลาง + `unhandledrejection` → `POST /api/v1/client-errors` · รวมซ้ำ + ตัวนับ · เก็บ 30 วัน · 5xx เข้าที่เดียวกัน · แท็บ "ข้อผิดพลาด" ใน D11 · error ใหม่/ > 20 ครั้งต่อชม. → webhook | D-38 | migration `client_error_tb` · `backend/src/client-error/` (ใหม่) · `scheduler.service.ts` (ลบ 30 วัน) · `frontend/src/app/core/error-reporter.ts` (ใหม่) · `app.config.ts` · `pages/admin/admin-system.ts` (`AdminLogs` = D11) · `docs/api.md` | เทสต์: payload ไม่มีเบอร์/ชื่อ/พิกัด/query string · rate limit ทำงาน · error ซ้ำนับรวม | — | ✅ 2026-12-11 — migration `0074_client_error.sql` · `ClientErrorService`/controller (public · 30/นาที/IP · fingerprint รวมซ้ำ · ตัด query/เบอร์/UUID) · exception filter เก็บ 5xx source=server + user · `core/client-errors.ts` + `ErrorHandler` + `unhandledrejection` + 5xx interceptor · D11 แท็บ "ข้อผิดพลาด" · retention 30 วันใน scheduler · unit 183/183 (+4) · e2e 279/279 (+4 · security รู้จัก route public ใหม่) · frontend 201/201 (+2) · webhook รอ A2 (UptimeRobot/D-28 ยังไม่มี URL) |
| **R1-A5** | session ต่ออายุเองเมื่อใช้งาน (sliding 30 วัน) ทุกบทบาท · งานสำคัญยังขอรหัสซ้ำ | D-35 | `backend/src/auth/session.service.ts` (เลื่อน `expire_date` เมื่อ `last_seen` เก่ากว่า 1 วัน) · เทสต์ใน `backend/test/auth.e2e-spec.ts` | ใช้งานต่อเนื่องไม่หลุด · ทิ้งไว้ > 30 วันหลุด | ✅ 2026-12-11 — server เลื่อน `expire_date` อยู่แล้ว · เพิ่มตั้ง **cookie ใหม่** ตอนต่ออายุ (เดิม cookie ตัดที่ 30 วันจากวันล็อกอิน) · e2e auth 24/24 (เทสต์ใหม่ 1) · งานอ่อนไหว "ขอรหัสซ้ำตามเดิม" ยังไม่มีกลไกเดิมในโค้ด → รวมกับ A6 (passkey แอดมิน) |
| **R1-A6** | ป้องกันแอดมิน: passkey บังคับ ≥ 1 เครื่อง · ล็อกอิน = รหัสผ่าน + passkey · รหัสกู้คืนพิมพ์ 1 ชุด · session แอดมิน 12 ชม. ไม่ sliding · ยืนยันซ้ำ 5 นาทีก่อน: เปิดดูเบอร์ / รหัสลับตู้ / อนุมัติสลิป / รีเซ็ตรหัส · เข้าจากเครื่องใหม่แจ้งแอดมินคนอื่น | D-36 | migration `admin_passkey_tb` + `admin_recovery_code_tb` · `backend/src/auth/passkey.*` (ใหม่ · ใช้ไลบรารี WebAuthn มาตรฐาน) · `backend/src/db/create-admin-cli.ts` (`npm run admin:create`) · guard ยืนยันซ้ำบน route อ่อนไหวใน `backend/src/admin/` · หน้า A04 ขั้นที่ 2 สำหรับแอดมิน | เทสต์: แอดมินไม่มี passkey เข้า `/admin/*` ไม่ได้ · route อ่อนไหวเกิน 5 นาทีต้องยืนยันใหม่ · บทบาทอื่นไม่เปลี่ยน | — (ตัดสินหลัง D-32 → จัดไว้ระลอก 1 เพราะข้อมูลจริงของ CEO/ยามเข้าระบบรอบนี้ · ย้ายได้ถ้าผู้ใช้สั่ง) | ✅ 2026-12-11 — migration `0067_admin_passkey.sql` (passkey + recovery/setup codes + session admin 12 ชม. + revoke session แอดมินเดิม) · `@simplewebauthn/server` 13 · `PasskeyService`/controller (signin 2 ขั้น · setup/กู้คืนรหัสใช้ครั้งเดียว · reauth 5 นาที · แจ้งแอดมินคนอื่นเมื่อเครื่องใหม่) · `AdminReauthGuard` บน route อ่อนไหว · `admin:create` พิมพ์รหัสตั้งต้น 24 ชม. + รหัสกู้คืน · หน้า A04 ตั้ง/ยืนยัน passkey · interceptor ยืนยันซ้ำแล้วยิงซ้ำ · e2e 6 + unit 4 |
| **R1-A7** | `health`: Postgres ล่ม 503 · Redis/Push ล่ม 200 `degraded` + monitor แยก redis | D-48 | `health.controller.ts` · `health.spec.ts` · api.md/DEPLOY | unit 4/4 · monitor อ่าน `"redis":"down"` ได้ | — | ✅ 2026-12-14 — unit 4/4 · รันจริง: Redis down → `200 degraded` · Postgres down → `503` |
| **R1-A8** | ออกเวร (manual/auto) ตัด session เครื่องกลางเท่านั้น | D-47 | `tour-shift.service.ts` · `tour-shared-device.e2e-spec.ts` | e2e 4/4 | — | ✅ 2026-12-14 |
| **R1-A9** | ข้อตกลง tour ฉบับ `2026-12-14-tour` + บังคับทุกบทบาท tour | D-49 | migration `0077` · `docs/terms-...` · `gen-terms.mjs` · guard/me/session | ผู้ใช้ tour เก่าเจอ TERMS_UPDATE_REQUIRED · e2e | — | ✅ 2026-12-14 |

### กลุ่ม B — ฐาน UI ใหม่ (ทำก่อนกลุ่ม D)

| รหัส | งาน | อิง | ไฟล์ | เกณฑ์เสร็จ | สถานะ |
|---|---|---|---|---|---|
| **R1-B1** | ย้ายโทเคนจาก `kit/base.css` + `extra.css` เข้า `styles.css` เป็นโทเคนกลาง (สี ธีมสว่าง/มืด มุม ring ตัวอักษร Geist + Noto Sans Thai + JetBrains Mono) · **ไม่ลง DaisyUI ฝั่งบทบาททั่วไป** · ไม่ชนตัวแปร `.admin-layout` ของ Marlow · คง `--text-scale` + โหมดง่าย/ปกติ | D-24/26 · §3.3 | `frontend/src/styles.css` · `frontend/visual/gen-theme.mjs` (ถ้าต้อง regenerate tailwind) | หน้าเดิมทุกหน้ายังใช้ได้ (e2e:web ผ่าน) · ธีมมืดไม่มีตัวหนังสือจม | ✅ 2026-12-12 — ชั้น `--ui-*` (สี/edge/glass/map/ring/radius) ครบสว่าง+มืดใน `styles.css` ไม่ทับ token Marlow · Geist self-host `public/fonts/Geist-Variable.woff2` + `@font-face` (ไทยตก Noto) · `--font-mono` กลาง · `SKIP_RATE_LIMIT` เฉพาะ e2e (production ปิด) · e2e:web 27/27 + axe ธีมมืดผ่าน · แก้ข้อความเทสต์ SOS ที่ค้างเป็น "มีคนรับเรื่องแล้ว" |
| **R1-B2** | โครงมือถือใหม่: แท็บล่างลอยหดเมื่อเลื่อน · แถบบนกระจกเมื่อเลื่อน · หัวเรื่องใหญ่ · navbar หน้าย่อย (ย้อนกลับ + ชื่อ + ปุ่มขวา) · `prefers-reduced-transparency` | §3.3 | `layout/area-shell.ts` · `shared/tab-bar.ts` · `shared/page-header.ts` | ภาพเทียบต้นแบบผ่าน · แป้นพิมพ์/โฟกัสยังใช้ได้ (a11y.spec) | ✅ 2026-12-12 — แท็บลอยกระจก (fallback ทึบ + reduced-motion) หดเหลือไอคอนเมื่อ scrollY > 24 · PageHeader sticky กระจกเมื่อเลื่อน · หัวเรื่องใหญ่ `clamp(26–32px)` หน้าหลัก/ย่อบนหน้าย่อย · แอดมินคงหัวหน้า Marlow · axe 7/7 (รวมธีมมืด/โทนกลางคืน) · e2e:web 28/28 (เพิ่มเทสต์หด/ขยาย + กระจก) |
| **R1-B3** | ชิ้นส่วนกลาง: การ์ด · กลุ่มรายการ iOS · ชิป · ปุ่ม (หมึก/ขอบ/ขาว/SOS) · toggle · segmented · ฟอร์ม (ช่อง/โฟกัสหมึก/ผิดแดง) · notice · timeline · empty state · หน้าแจ้งผลกึ่งกลาง (`result-view.ts`) · แผ่นยืนยันแบบ iOS (`confirm-dialog.ts`) · ไอคอนครบชุดใน `kit/sprite.html` | §3.3 | `styles.css` · `shared/result-view.ts` · `shared/confirm-dialog.ts` · `shared/state-view.ts` · `shared/icon.ts` | หน้าตัวอย่างชิ้นส่วนใน `/demo` (devTools เท่านั้น) ตรงต้นแบบทั้ง 2 ธีม | ✅ 2026-12-12 — ปรับ `.card/.list` มุม 20 + ring, ปุ่ม/ชิป/segmented แคปซูล, ฟอร์มโฟกัสหมึก · เพิ่ม `.notice` (info/warn/bad) + `.timeline` + `.ios-group` · หน้า **`/demo/kit`** (devTools) แสดงการ์ด/รายการ/ชิป/ปุ่ม/สวิตช์/ฟอร์ม/notice/timeline/empty/result/confirm/ไอคอน · axe ผ่านทั้งสว่าง+มืด |
| **R1-B4** | สคริปต์ตรวจภาพอัตโนมัติ (คมชัด/ล้น/กึ่งกลาง) จากที่ใช้ตรวจต้นแบบ → `frontend/visual/ui-audit.mjs` · เรียกจาก guardian | D-37 (5) | `frontend/visual/ui-audit.mjs` (ใหม่) · `scripts/project-guardian.mjs` | รันกับแอปจริงได้ · รายงานเข้า `reports/` | ✅ 2026-12-12 — `ui-audit.mjs` สตาร์ท backend mock + เสิร์ฟ dist เอง · ตรวจ 9 หน้า/ธีมที่ 375×812 (A04 · H03/H12 · O01 · L01 · D01 · UI kit สว่าง+มืด) · จับตัวอักษร <10px · รูปขยายเกิน natural · ล้นแนวนอน (ยกเว้นกล่องเลื่อน/แผนที่) · ข้อความหัวข้อ/ปุ่มถูกตัด · จุดกึ่งกลางแท็บ/ผล/empty · ออกรายงาน `reports/ui-audit-*.md` · guardian `--full` เรียกและผ่าน 19.1s · `npm run visual:audit` |

### กลุ่ม C — ล็อกพฤติกรรมก่อนรี UI (ต่อบทบาท)

| รหัส | บทบาท / หน้า | ไฟล์เทสต์ | สถานะ |
|---|---|---|---|
| **R1-C1** | สมัคร/ล็อกอิน A01–A17 + L01 (เฉพาะที่ใช้ใน tour: A01–A05, A12–A14, A17) + หน้าร่วม `/settings/*` `/error/*` | `frontend/e2e/signup.spec.ts` (ขยาย) · `frontend/e2e/common.spec.ts` (ใหม่) | ✅ 2026-12-12 — `common.spec.ts` 16 เคส: A01 LINE/คัดลอกลิงก์ · A02 ติดตั้ง 3 ขั้น · A03 ข้ามไปก่อน · A04 ช่องว่าง/รหัสผิด/ล็อกอินจริง/ลืมรหัส · A05 3 ประเภทบัญชี · A12 วิธีเปิด+ออกจากระบบ · A13 SOS/191 · A14 เปลี่ยนรหัสจริงแล้วล็อกอินใหม่ · A17 ต้องยอมรับข้อตกลง→หน้ารออนุมัติ · settings (notifications→device-check, display สลับธีม, my-data) · error 3 แบบ · e2e:web 45/45 |
| **R1-C2** | เจ้าของสถานที่ P00–P09 | `frontend/e2e/tour.spec.ts` → แยก `tour-owner.spec.ts` | ✅ 2026-12-12 — แยก `tour-owner.spec.ts` 3 เคส: P00 pending (API signup) · อนุมัติ→P01→P02 สร้างสถานที่→P03→P04 ครบ 4 แท็บ→P05 QR (เพิ่มจุดผ่าน API)→P06 3 แท็บ→P07→P08→P09 · สถานที่เดโม (แผนที่/QR/เบอร์ยาม) · **แก้บั๊กจริง:** A17 สมัครแล้วยังไม่ยอมรับข้อตกลงกลาง → พาไป A13 (`returnTo=/site/pending`) ก่อน · `tour.spec.ts` เหลือเทสต์ยาม |
| **R1-C3** | ยาม G01–G07 + `/g/:token` + `/p/:token` | `frontend/e2e/tour-guard.spec.ts` (ใหม่) | ✅ 2026-12-12 — 3 เคส: G01 เข้า/ออกเวร + G04 แผนที่/นำทาง + G06 ไม่มีคำชวน + G07 ตั้งค่า · `/p/:token` → G02/G03 ผ่าน + G05 แจ้งปัญหา · `/g/:token` ก่อนล็อกอิน → สมัครยาม → ยอมรับข้อตกลงกลาง (แก้บั๊กเดียวกับ A17) → `/guard` (ยังไม่ได้รับมอบหมายสถานที่ตามจริง) · ลบ `tour.spec.ts` เดิม · e2e:web 49/49 |
| **R1-C4** | ผู้ดูแลสถานที่ M01–M02 + `/mi/:token` (D-34 · ดูอย่างเดียว) | `frontend/e2e/tour-manager.spec.ts` (ใหม่) | ✅ 2026-12-12 — 2 เคส: `/mi/:token` ก่อนล็อกอิน → เห็นเจ้าของ/สถานที่/ข้อจำกัด → สมัคร → ยอมรับข้อตกลงกลาง (แก้บั๊กเดียวกับยาม) → M01 เห็นสถานที่ → M02 แผนที่/จุดตรวจ/แท็บบันทึก · ไม่มีปุ่มแก้ไข/QR · token ผิด → “ไม่พบคำชวนนี้” · เพิ่ม `aria-label` ให้ลิงก์สถานที่ |
| **R1-C4b** | แอดมิน D18 + D14 (คิวสลิป) | `frontend/e2e/admin.spec.ts` / `plan.spec.ts` (ขยาย · ประสานกับ branch `ui/admin-marlow`) | ✅ 2026-12-12 — `admin-tour.spec.ts`: D18 อนุมัติ/ปฏิเสธคำขอเปิดใช้ + คิวขอลืมรหัสของยามใหม่ → รีเซ็ตรหัสแสดงครั้งเดียว · `plan.spec.ts` +1: D14 ปฏิเสธสลิปพร้อมเหตุผล → คิวหาย + สถานะ rejected · e2e:web 53/53 |

ทุกงาน C: ติด `data-testid` ในหน้าเดิม · เทสต์หาจาก testid · ผ่าน 3 รอบติด

### กลุ่ม D — รี UI ตามต้นแบบ (หลัง B + C ของบทบาทนั้น)

| รหัส | หน้า | ต้นแบบ (หมวด) | ไฟล์ | สถานะ |
|---|---|---|---|---|
| **R1-D1** | A01–A05, A12–A14, A17 | "สมัคร/ล็อกอิน" | `pages/auth/auth-start.ts` · `auth-account.ts` · `auth-parts.ts` · `join-site.ts` | ✅ 2026-12-12 — ชั้น `.auth-layout` ใช้โทเคน B1 (หัวเรื่องใหญ่/การ์ด 20/ฟิลด์ 54/ปุ่มแคปซูล) · A01 เปลี่ยนเป็น big mark + timeline 2 ขั้น · A03 เพิ่มประโยชน์ 3 ข้อ + notice เตือนเจ้าหน้าที่ · A04/A05 หัวเรื่องใหญ่ · คงข้อความ/ปุ่ม/testid เดิม · e2e:web 53/53 + axe ผ่าน |
| **R1-D2** | หน้าร่วม | "หน้าร่วม" | `pages/notif-settings.ts` · `pages/owner/owner-display.ts` (`/settings/display`) · `pages/my-data.ts` · `pages/error-screen.ts` | ✅ 2026-12-12 — ชั้น `.settings-page` (การ์ด 20/ring · หัวข้อ 17px + ไอคอนบับเบิล · แถวเครื่อง/สวิตช์ · danger zone tinted) ใช้กับ notif/display/my-data · error ใช้ `.error-page` พื้น radial + กว้าง 460 · เพิ่ม a11y สแกน 3 settings + 3 error · e2e:web 54/54 |
| **R1-D3** | P00–P09 | "เจ้าของสถานที่" | `pages/tour/tour-owner.ts` · `tour-owner-edit.ts` · `shared/tour-map.ts` | ✅ 2026-12-12 — ชั้น `.site-page` (การ์ด 20/ring · progress 8px แบรนด์ · hover/active การ์ด · ชิป/หัวข้อ) ครบ P00–P09 · แผนที่มุม 20 + ring + พื้น map token · เปลี่ยน role แผนที่เป็น `region` (แก้ nested-interactive จากLeaflet) · เพิ่ม a11y P01/P03–P08 · e2e:web 55/55 |
| **R1-D4** | G01–G07 · `/g/:token` | "ยาม" | `pages/guard/guard.ts` · `pages/tour/invite-landing.ts` | ✅ 2026-12-12 — ชั้น `.guard-page` (การ์ด 20/ring · ปุ่มสแกนสูง 68 + เงาแบรนด์ · ผลสแกนหัวใหญ่ · progress 8px · ฟิลด์ 52 · เมนูตั้งค่า) ครบ G01–G07 + `/g` · เพิ่ม a11y G01/G04/G06/G07 + `/g` · e2e:web 56/56 |
| **R1-D5** | D18 · D14 | "แอดมิน" (Marlow) | `pages/admin/admin-tour.ts` · `admin-plans.ts` · `admin-plan-payments.ts` — **ต่อจาก branch `ui/admin-marlow`** | ✅ 2026-12-12 — D18 การ์ดสรุป 2 ตัวเลข + คำขอเป็นการ์ดมีไอคอนในกรอบ + ปุ่มชุดเดิม · D14 payment/slip panel ระยะและเส้นแบ่งชัด · คง `.card`/`.row`/ข้อความที่เทสต์ใช้ · เพิ่ม a11y D18/D14 · e2e:web 57/57 |

เกณฑ์เสร็จทุกงาน D = §3.2 ข้อ 4–7

### กลุ่ม E — ฟีเจอร์จุดตรวจ (backend + เว็บ · ทำคู่กับ D ได้ถ้าไม่ชนไฟล์)

| รหัส | งาน | อิง | ตาราง / ไฟล์ | เกณฑ์เสร็จ | สถานะ |
|---|---|---|---|---|---|
| **R1-E1** | **เส้นทางตรวจ**: 1 สถานที่หลายเส้นทาง · เส้นทาง = ชื่อ + ชุดจุด + ตารางรอบ ≤ 4 ช่วง/วัน · สแกน 1 ครั้งนับให้ทุกเส้นทางที่อยู่ในรอบ · ไม่บังคับลำดับ · ฟรี 1 / Pro ไม่จำกัด · ย้ายตารางเดิมใน `tour_site_tb` เป็นเส้นทาง "ทุกจุด" ให้ทุกสถานที่ (migration ข้อมูล) | D-17 | migration: `tour_route_tb` · `tour_route_checkpoint_tb` · `tour_round_tb` เพิ่ม `tour_route_id` · คอลัมน์ตารางรอบเดิมใน `tour_site_tb` คงไว้เป็น legacy · `backend/src/tour/rounds.ts` (currentRoundsForCheckpoint) · `tour-scan.service.ts` (inRound จากทุกเส้นทาง) · `tour-round.service.ts` (ปิดรอบต่อเส้นทาง) · `tour-routes.ts` (เส้นทางหลักอัตโนมัติ) · `docs/api.md` §16 | `rounds.spec.ts` + e2e ครอบหลายเส้นทาง/จุดซ้ำ · `tour-rounds.e2e` ปิดรอบต่อเส้นทาง · สถานที่เดิมผลไม่เปลี่ยนหลัง migrate | ✅ 2026-12-11 — migration `0060` (backfill 10/10 สถานที่ · รอบเก่าเชื่อมครบ) · API `GET/POST /tour/sites/:id/routes` + `PATCH/DELETE /tour/routes/:id` · ปิดรอบต่อเส้นทาง (แจ้งเตือนเฉพาะเส้นทางหลัก = E7) · unit 33/33 · e2e tour/tour-rounds/routes 10/10 · เพดานฟรี 1 เส้นทางบังคับที่ F2 |
| **R1-E2** | **ลดความซับซ้อนเส้นทาง**: มีเส้นทางเดียว = เรียก "ตารางรอบ" · ปุ่ม "แยกเป็นหลายเส้นทาง" · เลือกจุดด้วยแตะหมุด/ลากวง/ติ๊ก · เทมเพลต (กลางคืนทุก 2 ชม. · 24 ชม.ทุก 1 ชม. · เปิด-ปิด) · ปักจุดใหม่เข้าเส้นทางหลักเอง · เตือนจุดไม่อยู่เส้นทางไหน · พรีวิว "วันนี้ต้องสแกนรวมกี่ครั้ง" | D-17a | `pages/tour/tour-owner-edit.ts` (P04) · `shared/tour-map.ts` | e2e: สร้าง/แยก/เลือกจุด/เทมเพลต · พรีวิวตัวเลขถูก | ✅ 2026-12-14 — backend `tour-route-state.ts` (union ทุกเส้นทาง + `POST /tour/sites/:id/rounds-preview`) · เว็บ `pages/tour/tour-route-editor.ts` (เส้นทางเดียว="ตารางรอบ" · แยกหลายเส้นทาง · เทมเพลต 3 แบบ · ติ๊ก/แตะหมุด/แตะวางวง+รัศมี · เตือนจุดตกหล่น · พรีวิว · 🔒 แพ็กฟรี) · `tour-map.ts` โหมด `selectMode`/`selectedIds`/`area` · เทสต์ unit 8 · backend e2e 6 (+2) · browser `tour-owner.spec` 5 (+2: ล็อกฟรี · แยกเส้นทาง+เทมเพลต+พรีวิว+จุดตกหล่น) |
| **R1-E3** | **จุดในอาคาร + ธงผิดปกติ**: ธง `is_indoor` ต่อจุด → ไม่ใช้ GPS แม่น · ได้พิกัดหยาบเช็กรัศมีสถานที่ · ไม่ได้พิกัด = "ผ่าน (ไม่มีพิกัดยืนยัน)" · ธงผิดปกติเมื่อเวลาระหว่าง 2 สแกนสั้นเกินระยะ (ใช้พิกัดจุด) | D-18 | migration: `tour_checkpoint_tb.is_indoor` · `tour_scan_log_tb.result` เพิ่มค่า + `anomaly_flag` · `judge.ts` · หน้า P04/P06/P03 · ข้อความใน `push/messages.ts` | `judge.spec.ts` ครอบ indoor มี/ไม่มีพิกัด · ธงผิดปกติ · ก่อนติดตั้งจริง: วัดความแม่นยำ GPS ในโกดังด้วยมือถือยามจริง จดผล | ✅ 2026-12-11 — migration `0061` (`is_indoor`, `pass_no_gps`, `anomaly_flag`) · judge/สแกน/ปิดรอบ/ประวัตินับ `pass_no_gps` เป็นผ่าน · เว็บ G03/P04/P06 แสดงป้าย "ไม่มีพิกัดยืนยัน"/"ในอาคาร"/"ผิดปกติ" · unit 171/171 · e2e 248/248 (+2 เคส indoor/anomaly) · **เหลือตรวจ GPS ในอาคารจริงก่อนติดตั้ง** (G2/G3) |
| **R1-E4** | **เครื่องใช้ร่วม**: เจ้าของเปิดต่อสถานที่ · G01 ปุ่ม "เปลี่ยนผู้ใช้" · หน้าล็อกอินจำรายชื่อยามของสถานที่ (แตะชื่อ + รหัส) · session เครื่องกลางหมดเมื่อจบกะหรือไม่ใช้ 12 ชม. · ไม่มี PIN | D-19 | migration: `tour_site_tb.shared_device` · ตารางเครื่องที่ผูกกับสถานที่ · `session.service.ts` (TTL พิเศษ) · `pages/guard/guard.ts` · `pages/auth/auth-start.ts` (`AuthSignin` = A04) | e2e: สลับยาม 2 คนบนเครื่องเดียว · ผลสแกนลงชื่อถูกคน · หมดอายุ 12 ชม. | ✅ 2026-12-11 — migration `0062` (`tour_site_tb.shared_device`, `session_tb.shared_device`, `tour_shared_device_tb` เก็บ hash) · public `GET /tour/shared-device/context` + `POST /tour/shared-device/signin` (session 12 ชม. ไม่ต่ออายุแบบ 30 วัน) · เจ้าของเปิด/ผูก/เลิกผูกเครื่อง · G01 "เปลี่ยนผู้ใช้" · A04 แตะชื่อยาม + รหัส · P04 การ์ดเครื่องกลาง · e2e 3 เคส (context/login/TTL/สลับยาม/ปิดใช้) |
| **R1-E5** | **เข้าเวร/ออกเวร**: ปุ่มที่ G01 · สแกนครั้งแรก = เข้าเวรอัตโนมัติ · ลืมออก → ปิดเมื่อพ้นรอบสุดท้าย · รอบพลาดแสดงคนที่เข้าเวรอยู่ / "ไม่มียามเข้าเวร" · ไม่มีสาย/ขาด/ลงโทษ | D-40 | migration `tour_shift_tb` · `tour-scan.service.ts` · `tour-round.service.ts` · `pages/guard/guard.ts` · P03/P06 | e2e + เทสต์ปิดเวรอัตโนมัติ | ✅ 2026-12-11 — migration `0070` (`tour_shift_tb` · 1 คนเปิดเวรได้ครั้งละ 1 สถานที่) · `GET/POST /tour/my/shift` · สแกนครั้งแรกเริ่มเวร (`start_source=scan`) · scheduler ปิดเวรหลังรอบสุดท้ายของวันเริ่มเวร (`end_source=auto`) · `logs?tab=rounds.guards_on_shift` + P06 แสดง "ไม่มียามเข้าเวร" · G01 ปุ่มเข้า/ออกเวร · unit 5 · e2e 4 |
| **R1-E6** | **ผู้ดูแลสถานที่**: เชิญด้วยลิงก์แบบยาม (7 วัน ใช้ครั้งเดียว) · ดูภาพรวม/แผนที่/บันทึก + รับแจ้งเตือนเฉพาะสถานที่ · แก้ไม่ได้ · ความเป็นส่วนตัวเท่าเจ้าของ · ฟรี 1 คน/สถานที่ · ตั้งต่อสถานที่ว่าแจ้งเตือนชนิดไหนถึงใคร | D-34 | migration `tour_site_manager_tb` + `tour_manager_invite_tb` (หรือขยายตารางคำชวนเดิมด้วย `kind`) · `tour-scope.ts` (ขอบเขตใน SQL) · `tour.controller.ts` · หน้า P07 (แท็บผู้ดูแล) · บทบาทใหม่ใน registry (เช่น `site_manager` · ใช้คำนำหน้า tour ในโค้ด) | e2e: ผู้ดูแลเห็นเฉพาะสถานที่ตัวเอง · route แก้ไขตอบ 404 · ไม่มีพิกัดดิบในคำตอบ | ✅ 2026-12-11 — migration `0063` (บทบาท `tour_manager` · ตาราง manager/invite/notify) · ลิงก์ `/mi/<token>` (สมัครใหม่หรือบัญชีเดิมกดรับ) · `GET /tour/my/managed-sites(/:id/logs)` อ่านอย่างเดียว ขอบเขตใน SQL · `/manager` (M01/M02) · P04 การ์ดผู้ดูแล + ตั้งค่าแจ้งเตือน · แจ้งเตือน missed/issue ถึงผู้ดูแล (ปิดได้) · e2e 3 เคส (สมัครใหม่/บัญชีเดิม/1 คนต่อสถานที่/ไม่มีพิกัดดิบ/ตั้งค่าแจ้งเตือน) |
| **R1-E7** | **แจ้งเตือน 3 ระดับ + ช่วงเงียบ**: 🔴 ด่วน (ทั้งรอบไม่มีสแกน · ยามแจ้งปัญหา · ข้ามช่วงเงียบ) · 🟠 สรุปเช้า · ⚪ ในแอป · ช่วงเงียบค่าเริ่ม 22:00–06:00 · ค่าเริ่ม: ด่วน → ผู้ดูแลสถานที่ · CEO ได้ด่วนเฉพาะพลาดทั้งรอบติดกัน 2 รอบ · เลิกส่ง `tour_missed` ทีละรอบ | D-21 · D-34 | migration ตารางตั้งค่าแจ้งเตือนต่อสถานที่ · `tour-round.service.ts` · `push/messages.ts` · `notification.service.ts` · P08 · `PATROL_IMPLEMENTATION_SPEC.md` §4.4 | `tour-rounds.e2e-spec.ts`: ด่วนส่งครั้งเดียว · ช่วงเงียบไม่ส่งระดับรอง · พลาดติด 2 รอบถึง CEO | ✅ 2026-12-11 — migration `0071` (quiet/digest/scan_count) · ในแอปทุกรอบ (ไม่ push) · ด่วนเฉพาะรอบที่ไม่มีการสแกนเลย ข้ามช่วงเงียบ → ผู้ดูแล + เจ้าของตามเกณฑ์ติดกัน · `tour_issue` ด่วนทันที · P04 ตั้งค่า quiet/digest/เกณฑ์ · e2e 3 เคส |
| **R1-E8** | **สรุปเช้า 07:00**: push 1 บรรทัด → หน้าสรุปในแอป (% ครบต่อสถานที่ + เทียบ 7 วัน · ต้องดู: จุดพลาด/ปัญหา/สแกนผิดสังเกต/แจ้งเข้าระบบไม่ได้ · ยามที่สแกน ไม่จัดอันดับ ไม่โชว์พิกัด · ไม่มีเรื่อง = "เมื่อคืนเรียบร้อย") · ไม่ส่งช่วงลองใช้/วันไม่มีรอบ · ผู้ดูแลรับเฉพาะสถานที่ตัวเอง | D-39 | `backend/src/tour/tour-digest.service.ts` (ใหม่) · `scheduler.service.ts` · route `GET /tour/digest` · หน้าใหม่ (เช่น `P10` ใน registry) · `push/messages.ts` | เทสต์: เนื้อหาถูกตามกรณี · ส่งครั้งเดียว/วัน · ข้ามวันไม่มีรอบ | ✅ 2026-12-11 — `TourDigestService` + scheduler ทุกนาที · `tour_digest` 1 ครั้ง/วัน/ผู้รับ (tag ตามวัน) · หน้าสรุป P10/M03 · สรุปเฉพาะวันมีรอบ · งด push ในช่วงเงียบแต่เก็บในแอป · ยังไม่เทียบเฉลี่ย 7 วัน/ผู้ช่วยดูผล (ระลอก 3) · unit 3 · e2e digest |
| **R1-E9** | **ช่วงลองใช้ต่อสถานที่** (ค่าเริ่ม 3 วัน): ไม่ส่งด่วนพลาดทั้งรอบ/สรุปเช้าถึงเจ้าของ · แอดมินเห็นผลแทน · เปิดจริงด้วยมือหรือหมดเอง | D-33 | migration `tour_site_tb.trial_until` · `tour-round.service.ts` · `tour-digest.service.ts` · D18 | เทสต์: ช่วงลองใช้ไม่ส่ง · หลังหมดส่งปกติ | ✅ 2026-12-11 — migration `0072` · `PUT /tour/sites/:id/trial` (0 = เปิดจริง) + admin route · ด่วน/สรุปถึงเจ้าของถูกงดและส่งแอดมินแทนระหว่าง trial · ผู้ดูแลยังได้ · P04 การ์ดเริ่ม/จบ · e2e 3 เคส (API, ด่วน, สรุป) |
| **R1-E10** | **โหมดเดินติดตั้ง**: พิมพ์ QR เปล่า (สถานะ "ยังไม่ผูก" · ยามสแกน = `BAD_QR`) → ติดจริง → "ติดตั้งจุดนี้" + สแกน → พิกัดเฉลี่ย 10 วิ → ตั้งชื่อ/เลือกหมุด → ผูก · GPS อ่อน → ติดธงในอาคาร · หน้าสรุป · สิทธิ์ "ผู้ติดตั้ง" ชั่วคราวหมดเอง · ทางเดิมยังอยู่ · **schema:** `tour_qr_code_tb.tour_checkpoint_id` ต้องเป็น nullable (เดิม NOT NULL) + เปลี่ยน `status CHECK` เป็น `('active','revoked','unbound')` + ทบทวน `uq_tour_qr_active` | D-22 | migration: `tour_qr_code_tb` สถานะ `unbound` (ทำ checkpoint_id nullable) · `tour_installer_grant_tb` · `tour.service.ts` · หน้าใหม่ (ติดตั้ง) + P05 (พิมพ์ QR เปล่า) | e2e: ผูก QR เปล่า · ยามสแกนก่อนผูกได้ `BAD_QR` · สิทธิ์หมดอายุแล้วใช้ไม่ได้ | ✅ 2026-12-11 — migration `0064` (QR เปล่า + `tour_site_id` + `install_accuracy_m` + grants) · `POST/GET /tour/sites/:id/blank-qr` · `GET/POST/DELETE .../installers` · `/install` (พิมพ์ QR/เก็บพิกัด 10 วิ/ผูกจุด) · P04 การ์ดโหมดติดตั้ง · grant หมดอายุเอง · e2e 3 เคส |
| **R1-E11** | **เข้าระบบไม่ได้ตอนกลางคืน**: ปุ่ม "แจ้งว่าเข้าระบบไม่ได้" ที่หน้าล็อกอิน (ไม่ต้องล็อกอิน · rate limit) → คิวแอดมิน + แจ้งผู้ดูแลสถานที่ · รอบพลาดช่วงนั้นติดหมายเหตุ · ช่องทางแอดมิน 08:00–20:00 แสดงที่หน้าล็อกอิน/error | D-35 | ต่อยอด `tour_reset_request_tb` (เพิ่ม `reason`, `site`, เวลาที่แจ้ง) · route สาธารณะ `@Public()` · A04 (`pages/auth/auth-start.ts`) · D10 (เวลารับเรื่อง) | เทสต์ rate limit · หมายเหตุขึ้นในสรุปเช้า | ✅ 2026-12-11 — migration `0065` (`kind/reason/tour_site_id`) · `POST /tour/login-help` (public · 5/10 นาที · ไม่บอกว่าเบอร์มี) · D18 แสดง kind/reason/site · A04 ปุ่ม + เวลา 08:00–20:00 · แจ้งแอดมิน+ผู้ดูแล · `login_help` ในสรุปเช้า · e2e 3 เคส |
| **R1-E12** | **ตรวจความพร้อมเครื่อง**: แจ้งเตือน · กล้อง · GPS (ความแม่นยำ) · ติดตั้งเป็นแอปแล้วหรือยัง · คำแนะนำปิดประหยัดแบตตามยี่ห้อ · ใช้ตอนรับคำชวน/ติดตั้ง/อบรม · ต่อยอด `shared/push-status.ts` + `/me/push/status` | D-29 · W-11 | หน้าใหม่ (เช่น `/settings/device-check` ข้าง `pages/notif-settings.ts`) · `core/push-notifications.ts` · `shared/push-status.ts` | ใช้ได้บน iPhone (ติดตั้งแล้ว) + Android Chrome · แสดงผลถูกเมื่อปิดสิทธิ์ | ✅ 2026-12-11 — หน้า `/settings/device-check` (5 ส่วน: แจ้งเตือน/กล้อง/GPS ≤25 ม./ติดตั้งเป็นแอป/คำแนะนำแบตตามยี่ห้อ iPhone-Samsung-Xiaomi-OPPO-vivo-Android) · `core/device-readiness.ts` + unit 4 · Playwright 375px ผ่าน · ลิงก์จากหน้าตั้งค่าการแจ้งเตือน · แก้ seed dev-mock ให้ QR มี `tour_site_id` |
| **R1-E13** | **พิกัดดิบยาม 90 วัน**: ล้างเฉพาะ lat/lng/accuracy ใน `tour_scan_log_tb` หลัง 90 วัน · ผล/เหตุผล/ระยะ/เวลาเก็บครบ 1 ปี | D-30 | `scheduler.service.ts` (UPDATE ภายใต้ `allow_log_purge`) · migration ถ้าต้องผ่อน trigger append-only เฉพาะคอลัมน์พิกัด | เทสต์ scheduler: แถว > 90 วันพิกัดเป็น null ฟิลด์อื่นครบ | ✅ 2026-12-14 — migration `0075_tour_coord_purge.sql` (trigger ผ่อนเฉพาะ lat/lng/accuracy เมื่อ purge on) · scheduler UPDATE 90 วัน · e2e 14/14 (พิกัดเก่า null · 10 วันคงอยู่ · result/reason/ระยะครบ · UPDATE ปกติยัง 42501) · api.md §12 + PATROL ข้อ 26 |
| **R1-E14a** | **โต้แย้งจุดพลาด + เปิดสรุป**: ผู้ดูแล/เจ้าของโต้แย้งภายใน 7 วัน · เจ้าของตัดสิน · ไม่ลบผลเดิม · บันทึก "เปิดสรุปวันนั้นไหม" (D-41) | D-41 · D-45/46 | migration `0076` · `tour-dispute.service.ts` · `tour.controller.ts` · P06/M02/D18 · `tour_digest_open_tb` | e2e: ยื่น/ซ้ำ/นอกเวลา/ตัดสินครั้งเดียว/ขอบเขตสถานที่ · digest open วันละครั้ง · unit+e2e ผ่าน | — | ✅ 2026-12-14 — migration `0076` · e2e 4 เคส · frontend build/unit ผ่าน |
| **R1-E14b** | **รายงานนำร่อง 5 ตัวชี้วัด**: first-pass · confirmed % · urgent latency · digest 4 สัปดาห์ · uptime | D-41 | `TourPilotService` · `GET /admin/tour/pilot` · D18 แท็บ "รายงานนำร่อง" · `docs/api.md` | ตัวเลขจาก DB 4 ตัว + uptime external · e2e | E14a | ✅ 2026-12-14 — 4 ตัวชี้วัดจาก DB · uptime = external UptimeRobot · e2e 4/4 · build ผ่าน |

### กลุ่ม F — แพ็กเกจจุดตรวจ

| รหัส | งาน | อิง | ไฟล์ | เกณฑ์เสร็จ | สถานะ |
|---|---|---|---|---|---|
| **R1-F1** | migration `0059`: `product` (`box`/`tour`) ใน `plan_tb` + `plan_change_request_tb` + `user_plan_tb` · 1 บัญชี = 1 แพ็กต่อผลิตภัณฑ์ · แพ็ก tour ฟรี/Pro ตาม D-14 (ตัวเลขแอดมินแก้ได้ D14) · **ต้องแก้ constraint เดิมให้เป็นต่อผลิตภัณฑ์พร้อมกัน:** `user_plan_tb` EXCLUDE gist (เดิม `user_id` อย่างเดียว → เพิ่ม `product`) · `uq_plan_default` (เดิม unique ทั้งระบบ → ต่อ `product`) · `uq_plan_request_open` (เดิม `user_id` → `(user_id, product)`) · ให้แพ็ก tour ฟรีตอนอนุมัติ `site_owner` | D-05 · D-14 · D-20 | `backend/sql/migrations/0059_plan_product.sql` · `backend/src/plan/` · `backend/src/auth/me.service.ts` · `backend/src/auth/account.service.ts` · `backend/src/admin/admin-plan.service.ts` · `docs/api.md` | e2e `plan-switch` เดิมผ่าน + เคส tour (ถือ box+tour พร้อมกัน · คำขอค้างคนละผลิตภัณฑ์ · สลับ tour ไม่กระทบ box) | ✅ 2026-12-11 — migration 0059 · e2e plan-switch 6/6 · backend e2e 241/241 · unit 160/160 · seed `tour_free`/`tour_pro`/`box_pro` · 404 เมื่อไม่มีบทบาทของผลิตภัณฑ์ |
| **R1-F2** | บังคับข้อจำกัดที่ server: จำนวนสถานที่/จุด/ยาม/เส้นทาง · ความลึกประวัติ · ฟีเจอร์ Pro ล็อกแสดง 🔒 → หน้าเลือกแพ็ก tour | D-05 · D-06 · D-14 | `backend/src/tour/*` (เช็กใน service + SQL) · หน้า P* | เทสต์: เกินเพดานแพ็กฟรีได้ error code ใหม่ (เพิ่มใน api.md §15) · สแกน/ปิดรอบไม่ถูกจำกัด | ✅ 2026-12-11 — `TourPlanService` อ่าน `features` ของแพ็ก tour active (fallback ฟรี 1/30/5/1/30) · บังคับ sites/checkpoints/routes/guards ตอนสร้าง · `history_days` กรองใน SQL ของ `logs` (เจ้าของ/ผู้ดูแล) · `GET /tour/my/plan` + `locked` สำหรับ 🔒 · helper `PLAN_FEATURE_REQUIRED` · e2e 3 เคส + ปรับ tour-routes ใช้ Pro |
| **R1-F3** | แอดมินตั้ง Pro ให้ลูกค้านำร่องตรงที่ D09 | D-20 | `pages/admin/admin-people.ts` · `backend/src/admin/` | ตั้ง/ถอนได้ · มี log | ✅ 2026-12-11 — D09 แยกแท็บแพ็กตู้/จุดตรวจ · ตั้ง/ถอน Pro (กลับฟรี) · admin user detail มี `tour_plan` · audit `user.plan.set` · `tour_pro` เปิดให้มอบ (migration 0073) · e2e 2 เคส |

### กลุ่ม G — ปฏิบัติการนำร่อง

| รหัส | งาน | อิง | ผลลัพธ์ | ต้องรอ | สถานะ |
|---|---|---|---|---|---|
| **R1-G1** | ตัดสินโดเมน (โดเมน QR แยกจากโดเมนแอป) → ตั้ง `PUBLIC_BASE_URL` / `QR_ALLOWED_HOSTS` · ต่ออายุอัตโนมัติ | W-04 | บันทึกใน DECISIONS + DEPLOY | **ผู้ใช้ + พี่ซีเนียร์** | ⬜ |
| **R1-G2** | ทดสอบมือถือจริง: iPhone (ติดตั้งแอป · iOS ≥ 16.4) + Android 2 เครื่อง (Samsung + Xiaomi/OPPO/vivo) × จอเปิด/จอดับ/ทิ้ง 30 นาที · จดวินาที | D-29 · W-11 | ตารางผลใน `docs/FLOW_AND_GAPS.md` W-11 · **ผ่าน = แจ้งเตือนถึง ≤ 60 วิ ทุกสถานะ** | รุ่นเครื่องจริงของ CEO/ยาม | ⬜ |
| **R1-G3** | วันติดตั้ง: อนุมัติ (D18) + ตั้ง Pro + สร้างสถานที่ล่วงหน้า · เดินติดตั้งด้วยโหมด E10 · CEO ตรวจแผนที่/รอบ/เส้นทาง · อบรมยาม 30 นาที (รับคำชวน · E12 · เดิน 1 รอบ · ลองกรณีผิด) · เปิดช่วงลองใช้ 3 วัน | D-33 | เช็กลิสต์ `docs/PILOT_SETUP_CHECKLIST.md` (ใหม่) · คู่มือยาม 1 หน้ามีรูป `docs/GUARD_QUICK_GUIDE.md` (ใหม่) | G1 · E10 · E12 | 🟨 2026-12-13 — **เตรียมเอกสารครบ** (เช็กลิสต์ก่อน/วันติดตั้ง/ถอยกลับ + คู่มือยาม 1 หน้า) · ยังรอ G1 (โดเมน) + G2 (รุ่นมือถือ) เพื่อลงวันจริงและเก็บหลักฐาน ≤60 วิ |
| **R1-G4** | CEO ลองบน staging 1–2 วันด้วยข้อมูลจุดจริง ก่อนย้ายไป prod | D-31 | — | A3 | ⬜ |
| **R1-G5** | นำร่อง 4 สัปดาห์ · คุย CEO/ยาม 15 นาทีทุกสิ้นสัปดาห์ จดใน `docs/pilot/week-N.md` · ตัดสินตามเกณฑ์ D-41 | D-41 | ผลประเมิน → ระลอก 2 / ขยาย 2 สัปดาห์ / หยุดแก้ | E14 | ⬜ |

**ด่านเปิดนำร่อง (ปรับตาม D-32 เมื่อ 2026-12-11):** ยึดขอบเขตรอบ 1 ของ D-32 ไม่ใช่ E1–E14 ครบ

- **ด่านวันติดตั้ง (ต้องครบ):** A1 ซ้อม restore แล้ว · A2 แจ้งเตือนจริงแล้ว · A3 · A5 · A6 · **A7–A9** · B1–B4 · C1–C4 · D1–D5 · **E1, E3, E4, E5, E6, E7, E9, E10, E12, E14a** · F1–F3 · G1 · G2 ผ่าน · guardian `--full` ผ่าน · ผ่าน staging + G4
- **ทำหลังเปิดใช้ (ไม่บล็อกวันติดตั้ง):** E2 (UX ลดความซับซ้อนเส้นทาง — ใช้ทางเดิมก่อน) · E8 (ต้องเสร็จก่อนหมดช่วงลองใช้ 3 วัน) · E13 (ข้อมูลเก่าสุดตอนเปิดใช้ยังไม่ถึง 90 วัน → มีเวลา ~3 เดือน) · A4 (กลางรอบ 1 ก่อนข้อมูลจริงเยอะ)

---

## 5. ระลอก 2 — ระบบตู้

| รหัส | งาน | อิง | ไฟล์หลัก | ต้องรอ | สถานะ |
|---|---|---|---|---|---|
| **R2-1** | ล็อกพฤติกรรม (C) + รี UI (D) บทบาท เจ้าของบ้าน H* · ไรเดอร์ R* · เจ้าหน้าที่ O* · หัวหน้า L* · ช่าง T* — ตามต้นแบบหมวดเดียวกัน · SOS ลอยระยะนิ้วโป้ง (D-25) · ห้ามบอกเจ้าหน้าที่เรื่อง Snapface (O05–O08) · หน้า QR ประจำตัวขาวเสมอ · T02-b เปลี่ยนชื่อเป็น "ฟังเสียงจากตู้" (buzzer ตามโปรโตคอล §2.5) | D-24/25/26/37 | `pages/owner-home.ts` + `pages/owner/*` · `pages/officer/*` · `pages/head-home.ts` + `pages/head/*` · `pages/rider/rider.ts` · `pages/technician/technician-boxes.ts` · `frontend/e2e/{owner,officer,sos,rider}.spec.ts` | — | ✅ 2026-12-14 — PR #41 owner hero/วันนี้ตรวจแล้ว · #42 officer progress ก่อนปุ่มสแกน · #43 head title ภาพรวมทีมวันนี้ · #44 rider title แจ้งส่งของ · #45 technician title ตู้ที่ได้รับมอบหมาย · T02-b ใช้ "ฟังเสียงตู้" แล้ว · Playwright 63/63 + a11y + UI audit ผ่าน · ✅ 2026-12-15 ไรเดอร์ R01–R04 ครบตามต้นแบบ (`ui-direction-v1-all.html` หมวด rider): code-display+keypad ตัวอักษรจริง+กล้องในแอป · ข้อความถึงเจ้าของ (migration `0083`) · `box_code` · `retry_at` · หน้าแจ้งผลเต็มจอ · ✅ 2026-12-15 หัวหน้า L02–L11 ครบตามต้นแบบ (`ui-direction-v1-all.html` หมวด head): `src/head-ui.css` (scoped `[data-area='head']` โทเคน `--ui-*`) · L04 "ภาพรวมวันนี้" hero-m/kpi-strip/segfull/SOS ขึ้นบนสุดเมื่อเปิด · L05 segfull 3 สถานะ+avatar/รายละเอียดสมาชิกแบบกลุ่ม · L06/L07 segfull+ios-group+ปุ่มบันทึกด้านขวาบน · L08 "Log การตรวจ" status-ico · L10 ฟอร์ม+ปุ่มบันทึก (รหัสกลุ่มย้ายไป L11) · L11 กลุ่มเมนู+แผ่นรหัสกลุ่ม · L02/L02-b/L03 หน้ากึ่งกลาง big-ico · `e2e/head.spec.ts` 8/8 · a11y head 3/3 (สว่าง+มืด) · unit 206/206 · ✅ 2026-12-15 เจ้าหน้าที่ O01–O16 ครบตามต้นแบบ (`ui-direction-v1-all.html` หมวด officer): `src/officer-ui.css` (ชั้น `--ui-*` · ปุ่มหลักหมึก · fullscreen `.o-full` plain/ok/sos/qr/cam · hero-m/ios-group/segfull/radio-rows) · O01 greeting+hero+ปุ่มสแกน(ปิดเมื่อมี SOS รอรับ)+การ์ด SOS ในหน้า+ปุ่มเปิดเสียง (ซ่อน `sos-banner` เฉพาะ O01) · O02–O08 หน้าสแกน/พิมพ์รหัส/QR ประจำตัว/ผลเต็มจอ · O09–O12 SOS หน้าจอใหม่+ปุ่มนำทาง · O13–O16 ตั้งค่า/ประวัติ/รายละเอียดตู้ · เพิ่มไอคอน siren/volume/flag/qr/refresh/phone-call/smartphone/nav · `data-testid` หน้าหลักเจ้าหน้าที่ · ui-audit เพิ่ม O01/O02-b/O12/O13/O14/O15 (สว่าง+มืดบางหน้า) ผ่าน · a11y เจ้าหน้าที่ (สว่าง+มืด) ผ่าน · officer.spec+sos.spec 5/5 · unit 206/206 · ✅ 2026-12-15 เจ้าของสถานที่ P00–P09 ครบตามต้นแบบ (ui-direction-v1-all.html หมวด site): src/site-ui.css (ชั้น --ui-* · จำกัด [data-area=site] · ปุ่มหลักหมึก · hero-m/ios-group/segfull/toggle/print-sheet) · P00 full pending + ติดต่อแอดมิน · P01 hero วันนี้+กลุ่มสถานที่ · P02 แผนที่ขอบเขตวงกลม+รอบตรวจ · P03 hero+legend+ต้องดู+จัดการ · P04 segfull 4 แท็บ+จุดตรวจ/ตั้งค่าเป็นกลุ่ม · P05 พิมพ์ QR จริงด้วย QrImage+A4/สติกเกอร์ · P06 3 แท็บเป็น segfull+status-ico+ระยะ · P07 ปุ่มชวนยาม+รายการยาม/ลิงก์ · P08 ย้าย per-site notify settings มาไว้พร้อมเลือกสถานที่+toggle+แพ็กเกจ · P09 แจ้งเตือน · backend: GET /tour/me/owner-request เพิ่ม site_name, GET /tour/sites/:id เพิ่ม guards_on_shift (+api.md+เทสต์) · e2e frontend/e2e/tour-owner.spec.ts 5/5 · backend e2e tour+tour-shift 9/9 · a11y site ผ่าน · visual audit site P01–P09+P02 สว่าง/มืด ผ่านทุกหน้า (reports/ui-audit-2026-12-15T04-42.md) · ภาพคู่เทียบ 375px สว่าง/มืด 20 ภาพ (reports/site-ui-2026-12-15/) · frontend unit 211/211 · backend unit 200/200 · ✅ 2026-12-15 งานช่าง T01–T05 ตามต้นแบบ (`ui-direction-v1-all.html` หมวด tech): `src/tech-ui.css` + `phoneLayout` (T01–T02-c นอกกรอบ Marlow · คง URL/สิทธิ์ admin) · T01 เช็กลิสต์ 6 แถวจากสถานะตู้จริง+แผงทดสอบ/สแกน QR/ตั้ง Wi-Fi/เสียง · T02 หน้าตัวอย่าง Wi-Fi (ปุ่มตา) · T02-b เปลี่ยนชื่อ "เสียงจากตู้"+ติ๊ด 3 · T02-c เต็มจอ+3 ข้อ+ปุ่มลองใหม่ · T03 "ตู้ของฉัน"+notice วันหมดสิทธิ์+chip เสร็จ · T04 สถานะ/เฟิร์มแวร์ (เพิ่ม `fw` ใน `/technician/boxes`)+ปุ่ม Wi-Fi/ทดสอบ+ส่งต่อเจ้าของบ้านย่อ · T05 ตั้งค่าช่าง + `TABS.technician` · e2e tech 2/2 + technician-pages/admin 4/4 + a11y tech ผ่าน · unit 211/211 · ui-audit tech ผ่าน · ✅ 2026-12-15 ยาม G01–G07 + /g/:token ครบตามต้นแบบ (`ui-direction-v1-all.html` หมวด guard): `src/guard-ui.css` (scoped `[data-area='guard'] .guard-page` + `.g-invite-landing` · โทเคน `--ui-*` · `g-full` plain/ok/cam · hero-m/ios-group/status-ico) · G01 greeting+hero+ยังไม่ตรวจ/นำทาง+เวร/เปลี่ยนผู้ใช้/คำชวน · G02 กล้องเต็มจอ+พิมพ์รหัส (กล้องไม่พร้อมเปิดช่องพิมพ์ให้อัตโนมัติ) · G03 ผลเต็มจอ 3 แบบครบทุก reason · G04 แผนที่+สถานะ+`last_scan_at`+ปุ่มไปสแกน (ไม่ขอ GPS บนหน้านี้) · G05 ฟอร์ม+ปุ่มล่าง+success · G06/G07 กลุ่ม iOS+ConfirmDialog+footer · `/g/:token` สรุปคำชวน+ทุกสถานะล็อกอิน/สมัคร · backend read-model: `/my/sites` owner_name+pending_checkpoints, `/my/sites/:id` owner_name+last_scan_at, scan `next_round`, `/my/owners` sites (+api.md+เทสต์) · e2e tour-guard 5/5 · a11y ยามผ่าน · ui-audit G01/G06/G07 สว่าง+มืดผ่าน · frontend unit 211/211 · backend unit 200/200 |
| **R2-2** | ตัดแบตเตอรี่ทั้งโปรเจ็กต์: หน้า H03/D01/D03/T* · `low_battery` + `MUTABLE_NOTIFICATION_TYPES` · ฟิลด์ API · ตัวกรอง · เอกสาร · migration `DROP COLUMN battery_pct, battery_date` (สำรองทันทีก่อนรัน) · **คง** ค่าตัวอย่าง HMAC (โปรโตคอล §1.1 / `box-crypto.spec.ts` / `link_signer.cpp`) + หมายเหตุ · server รับฟิลด์แบตจากบอร์ดแล้วทิ้ง · **ไม่แตะเฟิร์มแวร์** | D-12 · D-13 | `backend/src/box/*` · `push/messages.ts` · `docs/api.md` · `docs/*` · migration ใหม่ | — | ✅ 2026-12-14 — migration `0078` drop `battery_pct/battery_date/charging` · backend/frontend/notifications/tests/docs · box/push e2e 65/65 · frontend unit 203/203 |
| **R2-3** | เจ้าของเลือกหน่วยงานจากแผนที่ H16 → ส่งคำขอ → หัวหน้ารับเข้าโซน (ทางเดิมยังอยู่) | D-09 | `pages/owner/owner-agencies.ts` · `backend/src/agency/zone-request.service.ts` · L06 | — | ✅ 2026-12-14 — migration `0080` · owner POST + head queue/decide + H16 button + L06 queue · agency e2e 20/20 |
| **R2-4** | ปุ่ม "ขอติดตั้งตู้" → คิวแอดมิน (D16/D15) → ช่างติดตั้ง+ผูกให้ · ฟีเจอร์ 🔒 พาไปหน้าเลือกแพ็ก | D-16 · D-20 | `pages/owner/*` · `pages/admin/admin-technician-requests.ts` · `pages/owner/owner-technician.ts` · `backend/src/box/install-request.*` | — | ✅ 2026-12-14 — migration `0081` · owner ฟอร์ม H13-c · admin คิว D15 · แจ้งเตือน · box e2e 52/52 (เคส D-16) |
| **R2-5** | ยามสถานที่ตรวจตู้: ส่งรหัสกลุ่มหน่วยงานผ่านลิงก์คำชวน tour | D-11 | `tour-guard.service.ts` · `pages/tour/tour-owner-edit.ts` · `backend/src/agency/` | — | ✅ 2026-12-14 — migration `0082` group_code ใน invite · รับคำชวนแล้วเพิ่ม agency_member pending + แจ้งหัวหน้า · tour e2e 5/5 |
| **R2-6** | ตู้นำร่อง 1–2 ใบ · เก็บตัวเลข 2 สัปดาห์ (ออนไลน์ในช่วงตรวจ · อ่านผ่านครั้งแรก % · เวลาสแกนถึงผ่าน · ไฟหมด) → ปิด W-01 | ข้อ 38 · W-01 | — | **สถานที่ติดตู้ (ค้างถาม)** | ⬜ |
| **R2-7** | ทดสอบ Web Push SOS บนมือถือเจ้าหน้าที่จริง (Android) | W-11 | ตาราง W-11 | R2-6 | ⬜ |
| **R2-8** | นโยบายความเป็นส่วนตัว + ข้อตกลงฉบับใหม่รอบเดียว: ระบุทุกระยะเก็บ (รวม client error 30 วัน · พิกัดยาม 90 วัน · ไฟล์สำรองถึง 6 เดือน · ข้อมูลการชำระ 5 ปี) · เทสต์ว่าตัวเลขนโยบายตรงค่าคงที่ใน `scheduler.service.ts` · ขั้นตอนเหตุข้อมูลรั่ว 72 ชม. 1 หน้า | D-30 · W-10 · ข้อ 39 | `docs/privacy-policy-draft.md` → `docs/terms-<ฉบับ>.md` · `node docs/scripts/gen-terms.mjs <ฉบับ> <เลข migration>` · `docs/INCIDENT_RESPONSE.md` (ใหม่) | **ผู้ควบคุมข้อมูล + อีเมล · นักบัญชี (5 ปี)** | ⬜ |
| **R2-9** | อัปเดตเอกสารให้ตรงของจริง: `CLAUDE.md` (เอาแบตออก · บทบาทผู้ดูแลสถานที่ · กฎ session · passkey แอดมิน) · `smmb-design.md` · `HANDOFF.md` · `GLOSSARY.md` | กฎ "วิธีทำงาน" | เอกสาร | — | ⬜ |

---

## 6. ระลอก 3 — หลังนำร่อง

| รหัส | งาน | อิง |
|---|---|---|
| **R3-1** | ภาพรวมทุกสถานที่ · แนวโน้ม 7/30/90 · ผลงานยามรายคน · จุดเสี่ยงบนแผนที่ (Pro tour) | D-14 |
| **R3-2** | รายงาน PDF/CSV รายสัปดาห์/เดือน (ใช้ข้อมูลชุดเดียวกับสรุปเช้า D-39) | D-14 · D-39 |
| **R3-3** | ผู้ช่วยดูผลแบบเต็ม (tour) + ผู้ช่วยดูผลตู้ (ปลด `H15*` บางส่วน · ดูอย่างเดียว) | D-14 |
| **R3-4** | สรุปรายเดือน/PDF ของตู้ Pro | D-14 |
| **R3-5** | ราคาแพ็กจริง (D-14 ชั่วคราว) → ปรับที่ D14 | D-14 |
| **R3-6** | ข้อเสนอ: ตารางเวรเต็มรูป · หน่วยงานส่วนตัวอัตโนมัติ · ตู้เป็นจุดตรวจพรีเมียม | D-40 · DECISIONS "ข้อเสนอ" |

---

## 7. งานที่รอคำตอบ (ห้ามเดา — หยุดถามผู้ใช้)

| เรื่อง | รอใคร | บล็อกงาน |
|---|---|---|
| โดเมนจริง (โดเมน QR แยกจากโดเมนแอป) | ผู้ใช้ + พี่ซีเนียร์ | R1-G1 → R1-A2, พิมพ์ QR (R1-G3) |
| ที่เก็บ backup บนคลาวด์ + เครื่อง staging | พี่ซีเนียร์ | R1-A1, R1-A3 |
| รุ่นมือถือจริงของ CEO/ยาม | ผู้ใช้ | R1-G2 |
| ผู้ควบคุมข้อมูล + อีเมลใช้สิทธิ์ + ผู้รับผิดชอบข้อมูล | ผู้ใช้ / ฝ่ายกฎหมาย | R2-8 |
| ข้อมูลการชำระเก็บ 5 ปีไหม | นักบัญชีบริษัท | R2-8 |
| สถานที่ติดตู้นำร่อง | ผู้ใช้ + CEO | R2-6, R2-7 |
| ราคาแพ็ก Pro จริง | ผู้ใช้ | R3-5 |

---

## 8. ลำดับ migration ที่คาดไว้ (จองเลขตามตารางนี้ · 2026-12-11)

> **จองเลขแล้ว** เพื่อกันชนระหว่าง session ที่ทำงานขนาน — ห้ามใช้เลขข้าม/แทรกกลาง · งานที่ไม่ได้จองไว้ให้ต่อท้ายเลขสุดท้ายของรอบนั้น แล้วอัปเดตตารางนี้ทันที

| ลำดับ | เนื้อหา | งาน |
|---|---|---|
| `0059` | `plan_tb.product` + `plan_change_request_tb.product` + `user_plan_tb.product` + แก้ 3 constraint · seed แพ็ก tour | R1-F1 |
| `0060` | เส้นทางตรวจ (`tour_route_*`) + ย้ายตารางรอบเดิมเป็นเส้นทาง "ทุกจุด" | R1-E1 |
| `0061` | `tour_checkpoint_tb.is_indoor` + ผลสแกนแบบไม่มีพิกัด + `anomaly_flag` | R1-E3 |
| `0062` | เครื่องกลาง (`shared_device` + `tour_shared_device_tb` + `session_tb.shared_device`) | R1-E4 |
| `0063` | ผู้ดูแลสถานที่ + บทบาท `tour_manager` | R1-E6 |
| `0064` | QR สถานะ `unbound` + `tour_installer_grant_tb` | R1-E10 |
| `0065` | ขยาย `tour_reset_request_tb` (login help) | R1-E11 |
| `0067` | `admin_passkey_tb` + `admin_recovery_code_tb` | R1-A6 |
| `0070` | `tour_shift_tb` (เข้าเวร/ออกเวร) | R1-E5 |
| `0071` | ระดับแจ้งเตือน (`tour_site_notify_tb` quiet/digest + `tour_round_tb.scan_count`) | R1-E7 · E8 |
| `0072` | `tour_site_tb.trial_until` (ช่วงลองใช้) | R1-E9 |
| `0073` | `tour_pro` เปิดให้มอบ | R1-F3 |
| `0074` | `client_error_tb` | R1-A4 |
| `0075` | ผ่อน trigger เฉพาะพิกัดเพื่อล้าง 90 วัน | R1-E13 |
| `0076` | `tour_round_dispute_tb` + `tour_digest_open_tb` | R1-E14a (D-45/D-46) |
| `0077` | ข้อตกลง tour ฉบับ `2026-12-14-tour` | A-6 (D-49) |
| `0078` | `DROP COLUMN battery_pct, battery_date, charging` | R2-2 ✅ |
| `0079` | `box_tb.tour_site_id` (D-07) | R2-4 ✅ |
| `0080` | `zone_box_request_tb.agency_id` + zone nullable + owner request index (D-09) | R2-3 ✅ |
| `0081` | `box_install_request_tb` (D-16) | R2-4 ✅ |
| `0082` | `tour_guard_invite_tb.group_code` (D-11) | R2-5 ✅ |
| `0083` | ข้อตกลงฉบับรวมหลังรีระบบ (จอง) | R2-8 |

> เลข `0066`, `0068`, `0069` ไม่ถูกสร้าง — ห้ามนำกลับมาใช้ · งานใหม่ต่อท้าย `0078` ขึ้นไปตามลำดับจริงในโฟลเดอร์

ทุก migration: ชื่อตาราง `<เอกพจน์>_tb` · PK `<ตาราง>_id` · `created_date` + `updated_date` (log มีแค่ `created_date`) · schema `app` · ขอบเขตข้อมูลกรองใน SQL · ไม่ส่งแถวดิบออก API (mapper)

---

## 9. พร้อมท์ย่อยสำหรับสั่งทีละงาน (คัดลอกไปใช้)

```
ทำงาน <รหัสงาน> ตาม docs/REBUILD_PLAN.md
- อ่าน §0 พร้อมท์หลัก + แถวของ <รหัสงาน> + ข้อตกลง D-xx ที่แถวอ้างใน docs/REBUILD_DECISIONS.md
- ถ้าเป็นงาน UI: ทำ §3.2 ครบ (ล็อกเทสต์ก่อน · คง testid · เทียบต้นแบบ docs/prototypes/ui-direction-v1-all.html หมวด <หมวด>)
- ถ้าแถวมี "ต้องรอ" ที่ยังไม่มีคำตอบ ให้หยุดและถามผม
- เสร็จแล้ว: รันเทสต์ทั้งหมด + guardian --full · อัปเดตสถานะในแผน · สรุปสิ่งที่เปลี่ยน + ไฟล์ + หลักฐาน · ยังไม่ commit จนกว่าผมสั่ง
```

# คู่มือใช้ผังโค้ด (graphify) — SMMB

ผังความรู้ของทั้ง repo (backend · frontend · firmware · docs) อยู่ที่ `graphify-out/` (ถูก `.gitignore` · สร้างเองในเครื่อง)
สร้าง/อัปเดตล่าสุด 2026-12-02 · ~5,270 โหนด · ~13,300 เส้น · 258 กลุ่ม (community)

## ไฟล์ที่ต้องรู้

| ไฟล์ | ใช้ทำอะไร |
|---|---|
| `graphify-out/GRAPH_REPORT.md` | สรุปอ่านเร็ว: กลุ่มหลัก · โหนดที่เชื่อมมากสุด · คำถามแนะนำ — **เปิดอันนี้ก่อน** |
| `graphify-out/graph.html` | ผังโต้ตอบ (แสดงระดับกลุ่ม เพราะเกิน 5,000 โหนด) |
| `graphify-out/graph.json` | ข้อมูลดิบ ให้ query |

## คำสั่ง (รันที่ root ของ repo · เครื่องนี้ไม่มี `graphify` ใน PATH ใช้ `python -m graphify`)

```powershell
python -m graphify update .                       # อัปเดตหลังแก้โค้ด (AST ล้วน ไม่เสีย token)
python -m graphify query "SOS เลื่อนขั้นยังไง"     # ถามผัง (BFS กว้าง) · เติม --dfs เพื่อตามเส้นเดียว
python -m graphify path "AuthContext" "withTx"    # เส้นทางสั้นสุดระหว่าง 2 แนวคิด
python -m graphify explain "AppError"             # อธิบายโหนดเดียว
```

เปลี่ยนเฉพาะเอกสาร/รูป → ต้องสั่ง `/graphify --update` ในแชท (ใช้ LLM) · โค้ดอย่างเดียว `update` พอ
ถ้าผังเก่า: เทียบ `git rev-parse HEAD` กับ "Built from commit" ใน GRAPH_REPORT.md

## แผนที่ — เริ่มหาจากกลุ่มไหน

| เรื่อง | กลุ่ม / โหนดเริ่มต้นในผัง | ไฟล์จริง |
|---|---|---|
| ล็อกอิน/บทบาท/ข้อตกลง | `Auth Me Endpoints`, `Auth DTOs and Terms`, `AuthContext` | `backend/src/auth/` |
| ตรวจตู้ + QR ประจำตัว | `Officer Check and QR Scanner`, `QrIssueService`, `Web Officer Inspection` | `backend/src/inspection/`, `frontend/.../officer` |
| โปรโตคอลตู้ ↔ เซิร์ฟเวอร์ | `Box Protocol API`, `Firmware Link Protocol` | `backend/src/box/`, `firmware/lib/smmb_link/` |
| SOS + งานเบื้องหลัง | `SOS and Scheduler`, `Owner SOS Pages`, `officer-sos-state.ts` | `backend/src/sos/`, `backend/src/scheduler/` |
| หน่วยงาน/โซน/หัวหน้า | `agency.controller.ts`, `Zone Service`, `Head Zones UI`, `Zone Requests Controller` | `backend/src/agency/` |
| แอดมิน | `AdminBoxService`, `Admin Box Diagnostics`, `Admin QR Cases`, `Web Admin API Client` | `backend/src/admin/`, `frontend/.../admin` |
| ช่างติดตั้ง | `Technician Requests and Photos`, `TechnicianBoxService` | `backend/src/technician/` |
| ฐานข้อมูล/ธุรกรรม | `Db`, `withTx` (78 เส้น — ใน transaction ส่ง `db` ต่อเสมอ) | `backend/src/db/` |
| เฟิร์มแวร์ | `Firmware Main Sleep Loop`, `Firmware Camera QR`, `Firmware Camera Apps and OTA` | `firmware/` |
| เว็บ: routing/session/i18n | `Web Routing and Session`, `I18n`, `Tr`, `screenUrl()` | `frontend/src/app/core/`, `screens/registry.ts` |

## โหนดใหญ่ (แก้แล้วกระทบกว้าง — ระวัง)

`AuthContext` (143) · `Auth` (140) · `Tr`/`I18n` (ข้อความไทย/อังกฤษ) · `screenUrl()` · `AppError` (86) · `AdminApi` (82) · `withTx()` (78)

## วิธีใช้ให้คุ้ม

1. **ก่อนแก้โค้ด**: `explain` โหนดที่จะแตะ แล้วดูว่าเชื่อมกับอะไร → ตามกฎ CLAUDE.md (กฎข้อ 6, 9, 12) ตรวจ caller ให้ครบ
2. **หา "ใครเรียกฟังก์ชันนี้"**: `query` หรือ `path` เร็วกว่า grep เมื่อข้ามชั้น (web → API → service → SQL)
3. **ผังไม่ใช่กฎ**: เส้น `INFERRED` (~5%) เป็นการเดา ต้องเปิดไฟล์ยืนยัน · กฎของระบบยึด `CLAUDE.md` + `docs/` เสมอ
4. ชื่อกลุ่มบางอันเป็นชื่อโหนดฮับ (เช่น `withTx`) เพราะยังไม่ได้ติดป้ายด้วย LLM — สั่ง `/graphify` แล้วขอ "label" เพื่อได้ชื่อไทย/อ่านง่ายขึ้น

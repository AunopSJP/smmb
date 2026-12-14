# ทะเบียนข้อยกเว้น TECH-STACK (SMMB)

> เอกสารนี้บันทึกจุดที่โปรเจ็คต่างจาก `docs/TECH-STACK.md` ตามข้อกำหนดของ Tech-Stack เอง
> ("เจ้าของโปรเจ็คสั่งยกเว้นได้ทุกข้อ เมื่อสั่งชัดเจนแล้วให้ทำตามและจดข้อยกเว้นไว้ในเอกสารของโปรเจ็ค")
> อัปเดต 2026-12-12 · งาน UI แอดมินตาม `docs/ui-marlow.md` ดูรายละเอียดที่ `docs/UI-ADMIN-MARLOW.md`

## 1. ข้อยกเว้นที่มีอยู่ก่อนงาน UI นี้ (โครงสร้างโปรเจ็ค)

Tech-Stack กำหนด Nx/Prisma/hey-api/TanStack Query/Signal Forms/ESLint/Husky แต่โปรเจ็คนี้เลือกโครงเดิมและมีเทสต์/เอกสารรองรับแล้ว — **ไม่แก้ในงาน UI**:

| เรื่อง | Tech-Stack | โปรเจ็คนี้ | เหตุผล/ที่มา |
|---|---|---|---|
| โครง repo | Nx monorepo (`apps/web`, `apps/api`) | `frontend/` + `backend/` แยก | เริ่มก่อนใช้ Nx · CLAUDE.md ระบุโครงนี้ |
| ORM | Prisma 7 | SQL + migration runner เอง (`backend/sql/migrations`) | คุม SQL/trigger/append-only log ได้ตรงกว่า · CLAUDE.md |
| API client | @nestjs/swagger + @hey-api/openapi-ts | service เขียนมือใน `frontend/src/app/core/*` | รูปแบบ error/`code` ของ `api.md` ไม่ตรง OpenAPI มาตรฐาน |
| Data fetching | TanStack Angular Query | service + signal | ทำงานร่วมกับ `LiveRefresh` เดิม |
| ฟอร์ม | Signal Forms | Angular forms เดิม | โค้ดฟอร์มจำนวนมาก · ยังไม่ย้าย |
| Lint/format | ESLint + Prettier + Husky | oxlint + Prettier (ไม่มี Husky) | มีอยู่ใน CI/`project-guardian` |
| Error format | `{statusCode,message,errors[]}` | `{code,message}` ตาม `api.md` §0 | client ตัดสินจาก `code` (กฎ CLAUDE.md ข้อ 10) |
| Pagination | `?page=&pageSize=` | cursor/limit + "โหลดเพิ่ม" | `api.md` เป็นสัญญาที่เจ้าของยืนยัน |

## 2. ข้อยกเว้นของงาน UI แอดมิน (2026-12-12)

เจ้าของเลือก **"ผิว + โครง ทุกหน้าจอ"** และ **"ตัดโหมดง่ายเฉพาะแอดมิน"** ดังนั้น:

1. **DaisyUI prefix `d-`** — ใช้ `d-btn` ฯลฯ ไม่ใช่ `btn` ตามตารางผนวกของ ui-marlow (กันชนคลาสเดิม `btn/card/menu/collapse/status`)
2. **ธีมชื่อ `light`/`dark`** — ไม่ใช่ `marlow`/`marlow-dark` เพื่อใช้ `data-theme` เดิมของ `DisplaySettings`
3. **Sarabun เฉพาะ `.admin-layout`** — ทั้งแอปยังใช้ Noto Sans Thai จนกว่าจะอนุมัติสลับทั้งระบบ + re-baseline
4. **ตัวอักษร 13px คูณ `--text-scale`** — ไม่ล็อกตาย เพื่อคงฟีเจอร์ตั้งขนาดตัวอักษร
5. **ตัดโหมดง่ายเฉพาะแอดมิน** — `AdminShell` บังคับ `data-mode="default"` ใน `/admin/*`; บทบาทอื่นยังใช้โหมดง่าย
6. **ไม่มี ⌘K ค้นข้อมูล** — ค้นเฉพาะเมนู/หน้าจาก registry (ไม่แตะ API)
7. **ไม่มีตัวแบ่งหน้าเลข / เลือกคอลัมน์ / กราฟ** — คง "โหลดเพิ่ม" ตาม `api.md`; export CSV ของ log มีแล้ว; ECharts ยังไม่มีข้อมูลอนุกรมเวลา
8. **TanStack Table** ใช้เรียงคอลัมน์ D03/D09/D11 แล้ว แต่ pagination ยังเป็น cursor/limit + "โหลดเพิ่ม" (ไม่เปลี่ยนสัญญา API)
9. **ฟอร์มสร้าง** — กล่องลงทะเบียนตู้ใช้ CDK Dialog 480px; ฟอร์มสร้างอื่นของแอดมินยังเป็นฟอร์มในหน้า (ถ้ามี)
10. **ตารางมือถือของ D01/D03 เป็นการ์ด** ไม่เปลี่ยนเป็นตารางเลื่อนแนวนอน

## 3. สิ่งที่ทำตาม Tech-Stack แล้วในงานนี้

- DaisyUI 5.8.3 (CSS-first `@plugin`) + ธีม 2 ชุด
- Angular CDK (`cdkTrapFocus` ในลิ้นชัก/ชีต · `Dialog` ในกล่องลงทะเบียนตู้ · `LiveAnnouncer` ใน Toast · `ConnectedOverlay` ของช่องค้นหา)
- `@angular/aria` (combobox + listbox ของช่องค้นหาเมนู)
- TanStack Table 9 (เรียงคอลัมน์ D03/D09/D11)
- @ng-icons/core + @ng-icons/lucide (ไอคอนทั้งแอป)
- @fontsource Sarabun / JetBrains Mono
- Vitest + Playwright (เพิ่มสคริปต์ตรวจ UI และ e2e)
- Tailwind v4 CSS config (ไม่มี `tailwind.config.js`)

## 4. เมื่อต้องการปิดข้อยกเว้น

- เพิ่มตัวแบ่งหน้าเลข/เลือกคอลัมน์ → เปลี่ยน API เป็น `page/pageSize` + state ของคอลัมน์ (TanStack มีอยู่แล้ว)
- สลับฟอนต์ทั้งแอป → แก้ `--font` + re-baseline ภาพทุกบทบาท
- ขยาย ⌘K ไปค้นข้อมูล (ไม่ใช่แค่เมนู) → เพิ่ม endpoint ค้นหา (combobox ใช้ @angular/aria แล้ว)
- เปิดกราฟ → ECharts + endpoint อนุกรมเวลา

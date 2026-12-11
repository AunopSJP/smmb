# UI แอดมินตามมาตรฐาน ui-marlow — บันทึกการนำมาใช้

> เริ่ม 2026-12-12 · branch `ui/admin-marlow` · เอกสารอ้างอิง: `docs/ui-marlow.md` (คัดลอกจากไฟล์กลาง) และ `docs/TECH-STACK.md`
> ข้อยกเว้นระดับโปรเจ็ค/สแตก: `docs/TECH-STACK-DEVIATIONS.md`
> ขอบเขต: **ทุกหน้า `/admin/*` + D01 (`pages/admin-home.ts`) + โครง `AreaShell` เฉพาะแอดมิน** · ไม่แตะบทบาทอื่น

## 1. ค่าที่โปรเจ็คเลือก (4 ช่องของ ui-marlow §3)

| ช่อง | ค่า | หมายเหตุ |
|---|---|---|
| brand | `#9a2f36` (ธีมสว่าง) · `#d4787f` (ธีมมืด) | แดงแบรนด์เดิม · ธีมมืดสว่างขึ้นให้ตัวอักษรผ่าน 4.5:1 (ค่าเดิม `#c4545c` ได้ ~4.15) |
| tone | `neutral` | เทากลาง (`#f6f6f5` / `#090909`) |
| font | `Sarabun` (มี Noto Sans Thai เป็น fallback) | เฉพาะ `.admin-layout` — ทั้งแอปยังใช้ Noto จนกว่าจะอนุมัติสลับทั้งระบบ |
| primary | `brand` | ปุ่มหลักใช้สีแบรนด์ (สว่าง) / ธีมมืดใช้เฉดอ่อนกว่าตามกฎ accent ของ Marlow |

## 2. เครื่องมือ (ตาม TECH-STACK)

- **DaisyUI 5.8.3** ผ่าน `@plugin "daisyui"` ใน `src/tailwind.css` (ไฟล์ generate จาก `visual/gen-theme.mjs`)
  - ใช้ **prefix `d-`** เพื่อไม่ชนคลาสเดิมของโปรเจ็ค (`btn`, `card`, `menu`, `collapse`, `status`, `tabs`, `stat`)
  - ธีม `light`/`dark` (ชื่อเดิมของ `DisplaySettings`) · `theme` ตั้งจาก `data-theme` + `prefers-color-scheme`
  - `exclude: textrotate` เพราะ DaisyUI 5.8.3 + prefix ทำให้ keyframes `rotator` เพี้ยน (`89.d-9999%`)
- **Angular CDK** — `cdkTrapFocus` / auto-capture ใช้กับลิ้นชักและชีต; `Esc` คืนโฟกัส
- **@ng-icons/lucide** — `shared/icon.ts` เปลี่ยนมาเรนเดอร์ SVG จาก Lucide (ชื่อ `IconName` เดิมคงไว้ 31 ตัว)
- **Sarabun / JetBrains Mono** ผ่าน `@fontsource/*` (โหลดใน `angular.json`)
- **TanStack Table 9** — ใช้กับตาราง D03 (ตู้), D09 (ผู้ใช้), D11 (ประวัติ) สำหรับ state การเรียงคอลัมน์; ตัวกรอง/ค้นหา/จัดกลุ่มยังเป็นของหน้าและ API เดิม (cursor/limit)

## 3. สิ่งที่ทำในรอบนี้

1. **โครง shell ใหม่** (`layout/admin-shell.ts`, `layout/admin-nav.ts`)
   - ≥1280: แถบไอคอน 56 + เมนู 248 + เนื้อหา
   - 1024–1279: มีทั้งสองแถบ (แผงข้างของหน้ารายละเอียดยังไม่มี)
   - 768–1023: แถบไอคอนอย่างเดียว + ปุ่มเมนูเปิดลิ้นชัก 280px
   - <768: แถบบน + ลิ้นชัก (ไม่มีแท็บล่าง)
   - แถบบน 56: breadcrumb · ค้นหาเมนู/หน้า (`Ctrl/⌘K`, `event.code==='KeyK'`) · ปุ่มหลัก "ลงทะเบียนตู้" · กระดิ่ง · โปรไฟล์
   - ชีตขวา 420: แจ้งเตือน (ใช้ `NotificationList` เดิม) และโปรไฟล์ (ธีม + ลิงก์ตั้งค่า + ออกจากระบบ)
2. **โทเคน Marlow** ใต้ `.admin-layout` (สี/ขอบ/มุม 12-10-8-6/ไม่มีเงา/สเกลตัวอักษร 11-12-13-15-20-24)
3. **สเกลตัวอักษร Marlow × `--text-scale`** — ผู้ใช้ยังตั้งขนาดตัวอักษรได้ (ไม่ล็อกตาย 13px)
4. **ตัดโหมดง่ายเฉพาะแอดมิน** — `AdminShell` บังคับ `data-mode="default"` ระหว่างอยู่ใน `/admin/*` แล้วคืนค่าเดิมเมื่อออก (เจ้าของ/เจ้าหน้าที่/หัวหน้ายังใช้โหมดง่ายได้) · หน้าตั้งค่าการแสดงผลมีข้อความบอกบัญชีผู้ดูแลว่าคอนโซลใช้โหมดปกติเสมอ
5. **D01**: แถบ KPI เดียว → การ์ด KPI แยกใบ (7 ใบ; มือถือ 2, แท็บเล็ต 4, จอใหญ่ 7)
6. **D03**: รหัสตู้เป็น mono · `?new=1` เปิดกล่องลงทะเบียนตู้ 480px (CDK Dialog) · ปุ่มบนแถบบน/เมนูข้างเปิดกล่องเดียวกัน
7. **กล่องลงทะเบียนตู้ 480px** (`pages/admin/admin-register-dialog.ts`) — ฟอร์มจำนวน 1–50, error ในฟอร์ม, สำเร็จแล้วบันทึกผลลง `AdminBoxesRefresh` ให้ D03 แสดง QR 3 ใบ
8. **Toast** เปลี่ยนเป็น DaisyUI `d-toast` + `d-alert` และประกาศผ่าน CDK `LiveAnnouncer` · error ค้างจนกดปิด
9. **ค้นหาเมนู** ใช้ `@angular/aria` combobox + listbox + CDK connected overlay (ลูกศร/Enter/Esc ทำงาน, `Ctrl/⌘K`)
10. **TanStack Table** ใช้กับการเรียงคอลัมน์ D03/D09/D11 (หัวคอลัมน์กดเรียง, ลูกศร ▲▼, `aria-label` บอกทิศทาง)
11. **D18** มี empty-state card (ใช้ `EmptyState`) ทั้งแท็บคำขอเปิดใช้และขอลืมรหัส
12. **PageHeader**: variant แอดมิน หัวเรื่อง 15/600 · ซ่อนกระดิ่งในหน้า (กระดิ่งอยู่บนแถบบน) · ปุ่มย้อนกลับ 32px
13. **ป้าย/ตาราง/ช่องกรอก/ปุ่ม** ปรับความสูง 32/28/24 และรัศมีตามมาตรฐานผ่านชั้น `.admin-layout`
14. **ฟอนต์ Sarabun** เฉพาะแอดมิน

## 4. ข้อยกเว้นที่จดไว้ (ต่างจากไฟล์กลาง)

1. **ไม่คัดลอก §4.1 ตรงตัว** — โปรเจ็คไม่มี DaisyUI มาก่อนและมีระบบโทเคน/ธีม/โหมดของตัวเอง จึงผูกธีม DaisyUI เข้ากับตัวแปรเดิม; ชื่อธีมเป็น `light`/`dark` (ไม่ใช่ `marlow`/`marlow-dark`) เพื่อใช้ `data-theme` เดิม
2. **prefix `d-`** — คลาสในเทมเพลตเป็น `d-btn` ไม่ใช่ `btn` ตามตารางผนวก
3. **13px ไม่ล็อก** — คูณ `--text-scale` (0.95–1.35) ตามฟีเจอร์ accessibility ที่มีอยู่
4. **ไม่มี ⌘K ค้นข้อมูล** — ค้นหาเฉพาะเมนู/หน้าจาก registry (ไม่แตะ API)
5. **ไม่มีตัวแบ่งหน้าแบบเลขหน้า / เลือกคอลัมน์ / กราฟ** — คง "โหลดเพิ่ม" ตาม `api.md`; มี export CSV ของ log แล้ว; ยังไม่มีข้อมูลอนุกรมเวลาสำหรับกราฟ
6. **Sarabun เฉพาะแอดมิน** — ทั้งแอปยังใช้ Noto Sans Thai (เปลี่ยนทั้งระบบต้อง re-baseline ทุกบทบาท)
7. **ตารางบนมือถือของ D01/D03 ยังเป็นการ์ด** — ไม่เปลี่ยนเป็นตารางเลื่อนแนวนอน (อ่านง่ายกว่า)
8. **ไอคอนเป็น Lucide ผ่าน @ng-icons** แต่คงชื่อ `IconName` เดิมและขนาด 14/16/18/20 ตามบริบท

## 5. หลักฐานการตรวจ (2026-12-12)

```sh
cd frontend
npx ng build          # ผ่าน · เตือน budget initial 748.83 kB (>500 kB) และ admin-home.css 7.20 kB (>7 kB)
npx ng test --watch=false   # 35 ไฟล์ · 195 เทสต์ ผ่าน
node visual/admin-marlow-check.mjs http://localhost:4301
```

ผลวัดจากเบราว์เซอร์ (1440): breadcrumb "แอดมิน/ภาพรวม" · h1 15px · การ์ด KPI radius 12px · แถบไอคอน 56 · เมนู 248 · แถบบน 56 · ฟอนต์ Sarabun (โหลดจริง) · `data-mode=default` · ธีมมืดพื้น `#0f0f0f` ตัวอักษร `#f5f5f5` · ปุ่มหลักสว่าง ขาวบน `#9a2f36` / มืด หมึกบน `#d4787f` · ลิ้นชัก `role=dialog` + focus trap + ปุ่มปิด · ชีตแจ้งเตือนเปิด/ปิดด้วย Esc ได้ · หน้าเจ้าของบ้านยังใช้งานได้ (`/home`)

**ตรวจฟีเจอร์ที่เพิ่มรอบนี้ (Playwright):**
- combobox `@angular/aria`: `aria-expanded=true` · listbox 2-3 options · ลูกศรลง + Enter ไปหน้าที่เลือก (`/admin/config`) · popup อยู่ใต้ช่องค้นหา (CDK connected overlay)
- กล่องลงทะเบียนตู้: เปิดจากปุ่มบนแถบบน · กว้าง **480px** · โฟกัสช่องจำนวน · ส่งแล้วปิดเอง + toast + QR 3 ใบใน D03
- Toast: `.d-alert.d-alert-success` + ข้อความใน `.cdk-live-announcer-element` = "ลงทะเบียนตู้แล้ว"
- TanStack Table: D03 หัวคอลัมน์กดเรียงได้ (สถานะ ▲) · D09 ชื่อ▲ → สถานะเรียงใหม่ · D11 เวลา ▼ → ▲
- D18: empty-state card ทั้งสองแท็บ

**ผลตรวจรับล่าสุด:** `node visual/verify-admin.mjs` → `problems none` (รวม combobox, dialog 480 + toast + QR, TanStack D03/D09/D11, D18) · axe (WCAG 2A/AA) serious/critical = **none** (17 หน้าแอดมิน × 1440/375 × 2 ธีมสำหรับ 2 หน้าหลัก) · `ng build` 748.83 kB ผ่าน · unit 195/195 · lint มีแค่ warning เดิม 3 รายการ · Playwright: `admin` 3/3 · `a11y` 6/6 · `owner`+`officer`+`regressions`+`signup` 8/8 · `sos` 2/3 โดยข้อ "SOS สองเครื่อง" **fail เหมือนกันบน commit พ่อ `d66a1e2`** (ตรวจด้วย worktree แยก) = ปัญหาเดิม ไม่เกี่ยวกับงาน UI นี้ · `project-guardian --full` ผ่านทุกด่าน (WARN เฉพาะไฟล์ untracked ของงานอื่น + 8 ไฟล์ที่ไม่มี marker โหมด ซึ่งรวม dialog ใหม่ที่ใช้เลย์เอาต์เดียวโดยตั้งใจ)

ภาพหลักฐาน: `frontend/.visual/marlow/final-*.png`

## 6. งานที่ยังไม่ทำ (ถ้าต้องการ parity เต็ม)

- ตัวแบ่งหน้าแบบเลขหน้า + ตัวเลือกคอลัมน์ (ต้องแก้ backend เป็น `page/pageSize` และเพิ่ม state ของคอลัมน์)
- กล่องยืนยันแบบ CDK Dialog 400px แทน `ConfirmDialog` เดิม (ปัจจุบันใช้ `Confirm` service)
- กราฟ ECharts ใน D01 (เมื่อมีข้อมูลอนุกรมเวลา)
- สลับฟอนต์ทั้งแอปเป็น Sarabun + re-baseline ภาพทุกบทบาท
- ตรวจ axe ครบ 768/1024 และทุกหน้า (รอบนี้ตรวจ 1440/375 ของหน้าหลัก + e2e a11y ทุกบทบาท)
- แก้เทสต์ SOS สองเครื่องที่มีปัญหาเดิมบน `d66a1e2` (ไม่ใช่งาน UI)


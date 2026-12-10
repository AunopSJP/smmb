# แผนปรับ UX/UI และลดโค้ด SMMB (UX/UI Unslop + Ponytail Plan)

> วันที่สำรวจ: 2026-12-09 · ฐานโค้ด: branch `style/tailwind-batch3` (`d404f35`) · กรอบคิด: `/ponytail` (ระดับ `full`)
> วิธีการสำรวจ: รันเว็บจริง (`ng serve` + mock backend) สแกนด้วย Playwright + `@axe-core/playwright` ครบ 7 บทบาท × 4 ขนาดจอ (`390, 768, 1024, 1440`) × 2 โหมด (`default, easy`) × 2 ธีม (`light, dark`) = 1,440 ชุดมุมมอง · 774 ภาพหน้าจอ · แบ่ง Swarm 7 บทบาท (`owner`, `officer`, `head`, `admin`, `technician`, `rider`, `auth`) สำรวจแบบ read-only
> ภาพหน้าจอหลักฐานของปัญหาระดับสูงอยู่ที่ [`docs/plans/ux-ui-unslop/`](./ux-ui-unslop/)

---

## 1. สรุปภาพรวม

1. **WCAG AA Contrast ตกจริง 3 จุด และ ARIA ผิด 1 จุด**: หน้าเขียวเต็มจอ `O08` และ `A09` ใช้พื้นกล่องโปร่งขาว `rgb(255 255 255 / 15%)` ทับ `--success-bg` ทำให้ contrast เหลือ `4.31:1` (< `4.5:1`) ทั้งสว่าง/มืด, หน้า `A03` ธีมมืดสี `--sos` บน `.info-box` เหลือ `4.31:1`, และตาราง `D03` ใส่ `aria-sort` บน `<button>` โดยตรง (`critical`)
2. **พื้นที่แตะต่ำกว่า 44px กระจายทั้งแอปเมื่อจอ ≥1024px และในปุ่มย่อยมือถือ**: `styles.css` ขยาย `.segmented` เป็น 44px เฉพาะ `<1024px` และ `.admin-layout` บีบ `.btn`/`.field` เหลือ 40px รวมกับปุ่ม sidebar แอดมิน (28–36px), ปุ่มย้อนกลับ `O02` (40px), ปุ่ม `×` ใน `L07` (40px), `.chip-toggle` (42px) และ `<summary>` ใน `A10`/`D04`/`D09` (21–28px)
3. **Dropdown `<select>` ทั้ง 18 จุดยังเป็น native OS**: `styles.css` ทำ custom style ให้ `radio`/`checkbox` กลางแล้ว แต่ยังไม่มี `appearance: none` + chevron กลางให้ `select` (มีเพียง `H12` ที่เขียน `@supports (appearance: base-select)` แยกไว้เอง 45 บรรทัด)
4. **AI Slop & จุดขัดการใช้งานตามบทบาท**: `T04` มีปุ่มหลักสีแดง `.btn` แย่งกัน 2 ปุ่ม, `O02`/`O02-c` โหมดง่ายใส่ `easy:mt-4` ดันปุ่มหลุด thumb zone, `L08` จอคอมหัววันสลับคอลัมน์กับรายการ, `L10` และ `H03` ยังมี `linear-gradient`, `A10` มี `<details>` การ์ดซ้อนการ์ด, และไรเดอร์ `R01`–`R04` ไม่มีปุ่มสลับภาษา `TH/EN`
5. **โอกาสลดโค้ดก้อนใหญ่ (~650–780 บรรทัด) โดยไม่เปลี่ยนพฤติกรรม**: ลบ dead CSS ใน `styles.css` (~200 บรรทัด), `admin-home.css` (~88 บรรทัด — แก้ warning เกิน 7 kB ทันที), `owner-*`/`officer-*`/`head-*`/`auth-*`/`area-shell.ts`, ยุบ `block [display:block]` ที่ตกค้างจาก codemod Tailwind, และย้ายหน้าแจ้งผลที่เขียนซ้ำไปใช้ `app-result-view`

---

## 2. ตารางปัญหา

> หมายเหตุเรื่องสถานะ Tailwind (`style/tailwind-batch3`): งานใน `styles.css` และหน้าคอมโพเนนต์ที่ย้ายเป็น utility แล้วส่วนใหญ่ **ทำได้เลย** โดยไม่ขัดกับการย้าย Tailwind (เพราะแก้กฎกลางหรือแก้คลาสใน template ตรง ๆ) · ยกเว้นการลบกฎส่วนกลางบางตัวใน `styles.css` ที่ต้องตรวจด้วย `visual/globalref.mjs` ก่อนลบ

| รหัสหน้า | ปัญหา | ผลกระทบต่อผู้ใช้ | วิธีแก้ที่เล็กที่สุด (ponytail) | ไฟล์ที่ต้องแตะ | ระดับ | ลดโค้ด (บรรทัด) | ความเสี่ยง | รอ Tailwind ไหม |
|---|---|---|---|---|---|---:|---|---|
| **O08** | WCAG AA contrast ตก `4.31:1` (<4.5) บน `.summary` (`rgb(255 255 255 / 15%)` ทับ `#157347`) ทั้งสว่าง/มืด และมีจุดคั่น `·` ลอยเมื่อ `checked_at` ว่าง ([ภาพ](./ux-ui-unslop/O08_default_light_390.png)) | เจ้าหน้าที่ยืนกลางแดดจ้าอ่านสรุปตรวจแล้ว/หลังถัดไปยาก | เปลี่ยนพื้น `.summary` เป็น `rgb(0 0 0 / 20%)` (~6.7:1) และครอบ `· {{ time(...) }}` ด้วย `@if` | `frontend/src/app/pages/officer/officer-check.ts:1256,1339` | **สูง** | 0 | ต่ำมาก | ไม่ต้อง |
| **A09** | WCAG AA contrast ตก `4.31:1` (4 จุด) บนกล่องขั้นตอน `bg-[rgb(255_255_255/15%)]` ทับพื้นเขียว `bg-success-bg` ทั้งสว่าง/มืด ([ภาพ](./ux-ui-unslop/A09_default_light_390.png)) | เจ้าของบ้านอ่านขั้นตอนหลังผูกตู้และปุ่มรองไม่ชัด | เปลี่ยนเป็น `bg-[rgb(0_0_0/18%)]` (≥7:1) | `frontend/src/app/pages/auth/auth-owner.ts:493` | **สูง** | 0 | ต่ำมาก | ไม่ต้อง |
| **A03** | WCAG AA contrast ตก `4.31:1` ในธีมมืด (`--sos` `#e8686e` บน `.info-box` `#2a2e33`) ([ภาพ](./ux-ui-unslop/A03_default_dark_390.png)) | คำเตือน "เจ้าหน้าที่ต้องเปิดไว้ จึงจะได้รับ SOS" อ่านยากในธีมมืด | ปรับโทเคน `--sos` ธีมมืดจาก `#e8686e` → `#f07a80` (≥4.9:1) | `frontend/src/styles.css:120,150` | **สูง** | 0 | ต่ำ | ไม่ต้อง |
| **D03** | `[critical] aria-allowed-attr` (4 จุด @1024px): ใส่ `[attr.aria-sort]` บน `<button class="th">` โดยตรง ([ภาพ](./ux-ui-unslop/D03_default_light_1024.png)) | โปรแกรมอ่านจอแจ้ง error และไม่อ่านสถานะเรียงคอลัมน์ | ย้าย `aria-sort` ไปที่ wrapper `role="columnheader"` หรือเปลี่ยนเป็น `aria-pressed` | `frontend/src/app/pages/admin/admin-boxes.ts:127-132` | **สูง** | 0 | ต่ำ | ไม่ต้อง |
| **O02, O02-c** | โหมด `easy` ใส่ `easy:mt-4` ทับ `mt-auto` บน `.sheet` ทำให้กล่องลอยกลางจอ ปุ่มหลักหลุด thumb zone ที่ 390px + ปุ่มย้อนกลับ `size-10` (40px) ([ภาพ](./ux-ui-unslop/O02_easy_light_390.png)) | เจ้าหน้าที่ถือมือเดียวหน้าตู้ต้องเอื้อมนิ้วขึ้นกลางจอและกดย้อนกลับพลาดง่าย | ลบ `easy:mt-4` ทั้ง 2 จุด และเปลี่ยน `size-10` → `size-11` | `frontend/src/app/pages/officer/officer-check.ts:87,107,185` | **สูง** | 0 | ต่ำมาก | ไม่ต้อง |
| **T04** | ปุ่มหลักสีแดง `.btn` แย่งกัน 2 ปุ่มในหน้าเดียว ("ตั้งค่าด้วยมือถือเครื่องนี้" + "ทดสอบปลุกตู้ + กล้อง") ทั้ง `default`/`easy` ([ภาพ](./ux-ui-unslop/T04_default_light_390.png)) | ช่างหน้างานสับสนว่าต้องกดขั้นไหนก่อน | ส่ง `[secondary]="!online()"` ให้ `<app-box-test>` และเพิ่ม `secondary` input ให้ `BoxSetupQr` ส่ง `[secondary]="online()"` | `frontend/src/app/pages/technician/technician-boxes.ts:118,122`, `frontend/src/app/shared/box-setup-qr.ts:65,95` | **สูง** | -3 | ต่ำ | ไม่ต้อง |
| **L08** | กริด 2 คอลัมน์จอคอม (`≥1280px`) ไม่ใส่ `col-span-full` ให้ `<li>` หัววัน (`วันนี้`, `2 ธ.ค.`) ทำให้หัววันสลับคอลัมน์กับรายการ ([ภาพ](./ux-ui-unslop/L08_default_light_1440.png)) | หัวหน้าบนจอคอมจับคู่รายการตรวจกับวันที่ผิดทันที | เพิ่ม `min-[1280px]:col-span-full` ให้ `<li>` หัววัน | `frontend/src/app/pages/head/head-log.ts:140,143` | **สูง** | 0 | ต่ำมาก | ไม่ต้อง |
| **L10** | `.savebar` ใช้ `[background:linear-gradient(...)]!` ลอยบังช่องกรอก ([ภาพ](./ux-ui-unslop/L10_default_light_1024.png)) | ขัดกฎห้าม gradient และขอบแถบไม่ชัดเมื่อเลื่อนฟอร์ม | ลบ utility gradient ใช้ `<div class="savebar">` มาตรฐานจาก `styles.css:2045` | `frontend/src/app/pages/head/head-agency-profile.ts:50` | **สูง** | 1 | ต่ำมาก | ไม่ต้อง |
| **A10** | การ์ดซ้อนการ์ด (`details.opt.form-section` ครอบ `<app-profile-extras>` ที่มี `details.form-section` ข้างใน) + `summary` สูง 24px ([ภาพ](./ux-ui-unslop/A10_default_light_390.png)) | ผู้ใช้ต้องกดกาง 2 ชั้นซ้อนกันและแตะหัวข้อพับยาก | ลบ `<details>` ชั้นนอกใน `A10` (วาง `<app-profile-extras class="easy-hide">` ตรง ๆ เหมือน `L01`) + ตั้ง `details.opt > summary { min-block-size: 44px; }` | `frontend/src/app/pages/auth/auth-officer.ts:82-88`, `frontend/src/styles.css:1564-1570` | **สูง** | 6 | ต่ำ | ไม่ต้อง |
| **Admin Sidebar & D01–D17** | พื้นที่แตะ `<44px` ใน sidebar (`.collapse` 32px, `.twisty` 28px, `.out` 36px, `.theme-switch` 34px, `.nav-search` 39px) และปุ่มย่อยมือถือ: `D01` ลิงก์ `ดู` กว้าง 8.8px, `D04`/`D09` `<summary>` 21–28px ([ภาพ D01](./ux-ui-unslop/D01_default_light_1024.png), [D04](./ux-ui-unslop/D04_default_light_1024.png)) | กดพลาดง่ายบนมือถือ/จอสัมผัส และปุ่มไอคอน sidebar เล็กเกินไป | แยกตามอุปกรณ์: มือถือ/จอสัมผัส (`pointer: coarse`)/โหมด `easy` + ปุ่มฟอร์ม/ตัวกรองหลัก + `<summary>` + `D01` ลิงก์ `ดู` บังคับ `≥44px`; ปุ่มไอคอนใน sidebar จอคอมเมาส์ (`pointer: fine`) ขยายเป็น `36–40px` เพื่อคงความแน่นบนจอคอม | `frontend/src/styles.css`, `layout/area-shell.ts`, `shared/page-header.ts`, `pages/admin-home.css`, `pages/admin/admin-box-reports.ts:186`, `pages/admin/admin-technician-create.ts:12` | **สูง** | 0 | ต่ำ | รอหลัง merge Tailwind |
| **Admin Sidebar** | โหมด `easy` บนจอคอมซ่อนกลุ่ม `system` ทั้งหมดยกเว้น `display` (`area-shell.ts:179`) ขัดกับแท็บล่างมือถือที่แสดง `D16` ทุกโหมด | แอดมินเปิดโหมดง่ายบนจอคอมแล้วหาเมนูระบบ/log/เปลี่ยนรหัสไม่เจอ | ลบ `[class.easy-hide]` ที่ `area-shell.ts:179` ให้แสดงกลุ่ม "ระบบ" ครบเหมือนโหมดปกติ | `frontend/src/app/layout/area-shell.ts:179` | **สูง** | 1 | ต่ำ | รอหลัง merge Tailwind |
| **H13, H13-d, O12, O15, L06, L08, A08** | ปุ่ม `.segmented button` (38px), `.segmented.chips button` (34px) ต่ำกว่า 44px ที่จอ ≥1024px และ `.chip-toggle` (42px) ต่ำกว่า 44px ทุกจอ ([ภาพ](./ux-ui-unslop/H13-d_default_light_1024.png)) | แตะยากบนแท็บเล็ตแนวนอน/จอสัมผัส และ `.chip-toggle` ตกเกณฑ์ 44px บนมือถือ | ยก `min-block-size: 44px` เป็นค่าฐานใน `styles.css:876,902,1608` แล้วลบกฎซ้ำใน `@media` `:941-942` และ `[&_button]:min-h-11!` ใน `head-members.ts:44` | `frontend/src/styles.css:876,902,941-942,1608`, `pages/head/head-members.ts:44` | **สูง** | 4 | ต่ำ | ไม่ต้อง |
| **L07, L07-b, L07-c** | ปุ่ม `×` ลบช่วงเวลาและปุ่ม `×` นำบ้านออกขนาด `size-10` (40×40px) ทุกขนาดจอทั้ง `default`/`easy` ([ภาพ](./ux-ui-unslop/L07_default_light_390.png)) | แตะพลาดง่ายทั้งมือถือและโหมดง่าย | เปลี่ยน `size-10` → `size-11` ทั้ง 2 จุด | `frontend/src/app/pages/head/head-zones.ts:250,324` | **สูง** | 0 | ต่ำมาก | ไม่ต้อง |
| **R01–R04** | ไม่มีปุ่มสลับภาษา `TH/EN` ให้ไรเดอร์ (เข้า `/settings/display` ไม่ได้เพราะติด `requireSignedIn`) ([ภาพ](./ux-ui-unslop/R02_default_light_390.png)) | ไรเดอร์ต่างชาติ/ใช้ภาษาอังกฤษเปลี่ยนภาษาไม่ได้เลย | เพิ่มปุ่ม `TH/EN` (`min-h-11 ms-auto`) 1 ปุ่มขวาบนของ `app-brand` + อ่าน `navigator.language` อัตโนมัติครั้งแรกเมื่อยังไม่มีค่าใน `localStorage` | `frontend/src/app/shared/brand.ts:10-18`, `core/display-settings.ts` | **สูง** | -6 | ต่ำ | รอหลัง merge Tailwind |
| **R02** | `<ol class="mb-2.5">` ขาดคลาส `.how` (แสดงเป็น native list `1. 2.`) + การ์ดขั้นตอนฟุ่มเฟือยสำหรับไรเดอร์ ([ภาพ](./ux-ui-unslop/R02_default_light_390.png)) | ดูหลุดดีไซน์และเพิ่มข้อความที่ต้องอ่านตอนรีบส่งของ | ลบการ์ด `.easy-hide` (`rider.ts:176-182`) ใช้ประโยคสั้นบรรทัดเดียวร่วมกันทั้งสองโหมด | `frontend/src/app/pages/rider/rider.ts:176-183` | **สูง** | 7 | ต่ำมาก | รอหลัง merge Tailwind |
| **ทุกหน้าที่มี `<select>` (18 จุด)** | `<select>` ทั้งแอป (`H12`, `H13`, `L04`, `L07` time-select, `L08`, `D03`, `D04` ×4, `D09`, `DEMO`, `A10`, `L01`) ใช้ `appearance: auto` แบบ native OS | หน้าตา dropdown ไม่เข้าธีมและต่างกันตาม OS | ย้ายสไตล์ `select` กลาง (`appearance: none` + inline SVG chevron + `@supports (appearance: base-select)` จาก `owner-history.ts:257-301`) ไปไว้ใน `styles.css` ที่เดียว | `frontend/src/styles.css:1646`, `pages/owner/owner-history.ts:257-301` | **กลาง** | 40 | ต่ำ | ไม่ต้อง |
| **H03** | `.sos-bar::before` ใช้ `linear-gradient(to bottom, transparent, var(--bg) 40%)` | ขัดกฎห้าม gradient | เปลี่ยนเป็นพื้นทึบ `background: var(--bg); border-block-start: 1px solid var(--line);` | `frontend/src/app/pages/owner-home.css:119` | **กลาง** | 0 | ต่ำมาก | ไม่ต้อง |
| **D05–D08** | ป้ายตัวพิมพ์ใหญ่ห่าง ๆ (`text-transform: uppercase; letter-spacing: 0.04em/0.08em`) ใน `admin-qr.ts:124,630-631` และ `admin-people.ts:168,738` | ขัดกฎห้ามป้ายตัวพิมพ์ใหญ่ห่าง ๆ (AI slop) | ลบ `text-transform: uppercase` และลด `letter-spacing` (คง `tracking` เฉพาะช่องพิมพ์/แสดงรหัส 8 ตัว) | `frontend/src/app/pages/admin/admin-qr.ts:124,630-631`, `pages/admin/admin-people.ts:168,738` | **กลาง** | 4 | ต่ำมาก | ไม่ต้อง |
| **T03, T04** | `T03` ใช้ `<nav class="list">` แทน `<nav class="menu">`, ไอคอนไม่ตรงระบบ (`sun`/`user`/`list`), ฮาร์ดโค้ดลิงก์ `my-data` แทน `<app-my-data-link />`; `technician-boxes.ts` ไม่มี mode marker (`guardian` เตือน) | หน้าตาเมนูไม่เหมือนบทบาทอื่น และไม่ผ่าน `3-mode coverage` | เปลี่ยนเป็น `<nav class="menu">` + `.mi`/`.chev` + `<app-my-data-link />` + ใส่ `easy-hide` ที่ข้อความอธิบายรอง | `frontend/src/app/pages/technician/technician-boxes.ts:42,57-62,131`, `shared/box-setup-qr.ts:69,75` | **กลาง** | 0 | ต่ำ | ไม่ต้อง |
| **R03-c, R04** | `R03-c` ปุ่มหลักลิงก์ไป `R02` ว่าง ๆ (ไม่มี `?qr=`) + กล่องข้อความซ้อน 2 กล่อง; `R04` จอ ≥701px ถูกบีบเป็นแถบเขียว 440px เพราะ `main.full` ยังโดน `max-inline-size` | ไรเดอร์ต้องกดซ้ำอีก 1 แตะ และหน้าเขียวเต็มจอดูแคบผิดสัดส่วนบนจอใหญ่ | เปลี่ยนลิงก์เป็น `url('R01')` + ยุบกล่องข้อความ, เพิ่ม `max-inline-size: none` ให้ `main.full` | `frontend/src/app/pages/rider/rider.ts:337-345`, `layout/area-shell.ts:606-608` | **กลาง** | 3 | ต่ำ (ตรวจ `H09`/`O08`/`A09` คู่กัน) | ไม่ต้อง |
| **A08, A15** | `A08` ช่องชื่อตู้ขึ้นกรอบแดง `invalid` ทันทีก่อนผู้ใช้พิมพ์; `A15` แสดงข้อความเกริ่นซ้ำ 2 บรรทัดติดกันในโหมดปกติ (`auth-account.ts:263-264`) | ผู้ใช้ตกใจเหมือนกรอกผิดตั้งแต่เปิดหน้า และข้อความเกริ่นดันฟอร์มลงล่าง | เพิ่ม `tried()` guard ใน `A08` และใส่ `easy-only` ให้บรรทัด 264 ใน `A15` | `frontend/src/app/pages/auth/auth-owner.ts:424`, `pages/auth/auth-account.ts:263-264` | **กลาง** | 0 | ต่ำมาก | ไม่ต้อง |
| **H12-b/c/d** | แยก `@if (display.easyMode())` สองก้อนทั้งที่โครงสร้างการ์ดหลักเหมือนกัน | โค้ดซ้ำ แก้ข้อความต้องแก้ 2 ที่ | รวมเป็น template เดียวใช้ `.easy-hide` | `frontend/src/app/pages/owner/owner-history.ts:563-586,690-712,799-824` | **กลาง** | 50 | กลาง | ไม่ต้อง |
| **ทั้งแอป (70 จุด)** | คลาสตกค้างจาก codemod Tailwind: `block [display:block]` (24+ จุด), `[font:inherit]` + `!` ซ้ำซ้อน, และ `styles.css` ตาย (`.tile`, `.tiles`, `.stats`, `.stat`, `.truncate`, `.clamp-*`, `.empty-state`, `.dash`) | ทำให้ Initial bundle เกิน 500 kB warning (`510.01 kB`) และโค้ดรก | ลบ `[display:block]` ซ้ำและลบ dead CSS หลังตรวจด้วย `visual/globalref.mjs` | `frontend/src/styles.css` และ template 18 ไฟล์ | **ต่ำ** | ~220 | ต่ำ | **รอจบ Tailwind batch สุดท้าย** (สำหรับ `styles.css`) |

---

## 3. โอกาสลดโค้ด (Ponytail Deduplication & Dead Code)

| # | รายการที่ลบหรือรวมได้ | หลักฐาน (`ไฟล์:บรรทัด`) | ลดได้ (บรรทัด) | สิ่งที่ต้องตรวจว่าพฤติกรรมไม่เปลี่ยน |
|---|---|---|---:|---|
| 1 | ลบ Dead CSS ส่วนกลางใน `styles.css`: `.tile`/`.tiles`, `.stats`/`.stat`/`.stat-icon`, `.truncate`/`.clamp-1..4`, `.empty-state`, `.dash`, `.easy-kpi`, `.adv-head` | `frontend/src/styles.css:315-341, 789-818, 1514, 1794-1809, 1917-1948, 2221, 2653-2750` | ~200 | รัน `node frontend/visual/globalref.mjs` ยืนยันไม่มี template ใดอ้างคลาสเหล่านี้แล้ว |
| 2 | ลบ Dead CSS ใน `admin-home.css` (`.easy-kpis`, `.easy-kpi`, `.easy-l`, `.easy-actions`, `.adv-head`, `.fwrow`) — **แก้ budget warning >7 kB ทันที** | `frontend/src/app/pages/admin-home.css:424-490` | ~88 | เปิด `D01` ทั้ง `default`/`easy` ที่ `390` และ `1024px` ตรวจ layout เหมือนเดิม |
| 3 | ลบ Dead CSS & Dead methods ใน `owner-*` (`.offline .checks/.two`, `.adv-line/.adv-note/.adv-card/.adv-cause`, `.counts/.cell`, `notifyOptions`, helper โหมดละเอียดเก่า) | `pages/owner-home.ts:543-559,797-904`, `owner-sos.ts:195-201,281,330-340,492-515,602-604`, `owner-history.ts:387-394,498-518,892-902`, `owner-display.ts:221-233`, `owner-settings.ts:380-406` | ~135 | รัน `ng test` + `ng build` ยืนยันไม่มี spec หรือ template เรียก method เหล่านี้ |
| 4 | ลบ Dead CSS & Dead code ใน `officer-*` (`.cam-strip`, `.aim`, `.grid3`, `.tech` ซ้ำ 6 คอมโพเนนต์, `.tech-muted`, `copyQr`, `expText`, helper โหมดละเอียดเก่าใน `officer-home.ts`) | `pages/officer/officer-check.ts:120-133,322-326,723-725,952-979,1023-1028`, `officer-sos.ts:365-371,576-579,611-624`, `officer-home.ts:22-34,213-256,286-289` | ~135 | ตรวจ flow `O01→O08` และ `O09→O12` + `ng test` |
| 5 | ย้ายหน้าแจ้งผลที่เขียน markup `.result` ซ้ำไปใช้ `app-result-view` ที่มีอยู่แล้ว (`O04`, `O04-b`, `O06-c`, `O09` สถานะจบ, `A11`, `L02`) | `pages/officer/officer-check.ts:476-570,1159-1187`, `officer-sos.ts:226-303`, `pages/auth/auth-officer.ts:224-378`, `pages/head/head-setup.ts:248-341` | ~140 | ตรวจว่าปุ่มหลักยังอยู่ใน thumb zone, `O06-c` คงปุ่มส้ม `.orange`, `L02`/`A11` ยังแสดง `ContactCard` และ redirect ครบ |
| 6 | ลบ Dead CSS ใน `error-screen.ts` (`.result`, `.bubble`, `.message`, `.actions`), `auth-start.ts` (`.mail`, `.mailline`), `admin-boxes.ts` (`.past-qr`, `.past`, `.status`), `admin-qr.ts` (`.note`), `head-zones.ts` (`.browse`, `.officer`, `.grow`) | `pages/error-screen.ts:122-166`, `auth-start.ts:166-176`, `admin-boxes.ts:198-217,369-389`, `admin-qr.ts:127-132`, `head-zones.ts:232-233,489-536` | ~120 | ตรวจ `/error/*`, `A04`, `D03`, `D05`, `L06`–`L07` และใบพิมพ์ QR |
| 7 | ลบ Dead code `MOCK_SCREENS`/`mock()`/`.demo` และ `.admin-layout` ซ้ำใน `area-shell.ts` | `layout/area-shell.ts:120,227-232,286-294,589-594,731,759` | ~25 | ตรวจ sidebar กว้าง `264px` เหมือนเดิมและไม่มีแถบ `.demo` |
| 8 | รวม helper ซ้ำ: ลอจิก `role/caption/back` ของหน้าตั้งค่าร่วม 3 หน้า (`notif-settings`, `my-data`, `owner-display`), CSS `.group-head`/`.go` ของตารางแอดมิน, และ `showGroupCode` ใน `head-members.ts:153` | `pages/notif-settings.ts:138-163`, `my-data.ts:213-234`, `owner-display.ts:193-200`, `admin-boxes.ts:182-197`, `admin-people.ts:594-607`, `head-members.ts:153-156` | ~95 | ตรวจปุ่มย้อนกลับของ `/settings/*` ทุกบทบาท และหัวกลุ่มใน `D03`/`D09`/`D11` |

*(รวมคาดว่าลดโค้ดได้สุทธิ **~650–780 บรรทัด** โดยไม่เพิ่ม abstraction เกินจำเป็น)*

---

## 4. ลำดับการทำ (1 ชุด = 1 กลุ่มหน้า = 1 commit)

```mermaid
flowchart LR
  B0["ชุด 0: ฐานกลาง styles.css + area-shell + page-header"]
  B1["ชุด 1: เจ้าหน้าที่ (O01–O16)"]
  B2["ชุด 2: เจ้าของบ้าน (H03–H16)"]
  B3["ชุด 3: หัวหน้าหน่วยงาน (L02–L11)"]
  B4["ชุด 4: แอดมิน (D01–D17)"]
  B5["ชุด 5: ช่างติดตั้ง + ไรเดอร์ (T03–T04, R01–R04)"]
  B6["ชุด 6: Auth & Error (A01–A16, /error/*)"]
  B7["ชุด 7: เก็บกวาด Dead CSS หลังจบ Tailwind"]

  B0 --> B1
  B0 --> B2
  B0 --> B3
  B0 --> B4
  B0 --> B5
  B0 --> B6
  B1 & B2 & B3 & B4 & B5 & B6 --> B7
```

- **ทำก่อนใคร (ต้องเสร็จก่อนชุดอื่น)**:
  - **ชุด 0 — ฐานกลาง (`styles.css`, `area-shell.ts`, `page-header.ts`)**: แก้ `--sos` ธีมมืด (`A03`), ยก `.segmented`/`.chip-toggle`/`details.opt > summary`/`.admin-layout` เป็น `44px`, ใส่ custom `<select>` กลาง, แก้ `main.full`, ลบ `MOCK_SCREENS` ใน `area-shell.ts`
- **ทำขนานกันได้ทันทีหลังชุด 0 (ไฟล์ไม่ทับกันเลย)**:
  - **ชุด 1 — เจ้าหน้าที่ (`pages/officer/*`)**: แก้ `O08` contrast (`rgb(0 0 0 / 20%)`) + จุดคั่นลอย, แก้ `O02`/`O02-c` thumb zone & back 44px, ลบ dead CSS/code, ย้ายหน้าแจ้งผลไป `app-result-view`
  - **ชุด 2 — เจ้าของบ้าน (`pages/owner-home.*`, `pages/owner/*`, `notif-settings.ts`, `my-data.ts`)**: ลบ `linear-gradient` ใน `H03`, ลบ CSS `select` ซ้ำใน `H12`, รวม `easy`/`default` ใน `H12-b/c/d`, ลบ dead CSS/methods, รวม helper ย้อนกลับ `/settings/*`
  - **ชุด 3 — หัวหน้า (`pages/head/*`, `pages/head-home.ts`)**: แก้ `L08` `col-span-full`, ลบ gradient `.savebar` ใน `L10`, ขยายปุ่ม `×` `L07` เป็น 44px, ลบ dead CSS/code ใน `head-zones`/`head-members`, ย้าย `L02` ไป `app-result-view`
  - **ชุด 4 — แอดมิน (`pages/admin-home.*`, `pages/admin/*`)**: แก้ `D03` `aria-sort`, แก้ `<44px` ใน `D01`/`D04`/`D09`, ลบป้าย uppercase ห่าง ๆ ใน `D05`/`D09`, ลบ dead CSS ใน `admin-home.css` (แก้ warning 7 kB) และ `admin-boxes`/`admin-qr`
  - **ชุด 5 — ช่างติดตั้ง + ไรเดอร์ (`pages/technician/*`, `shared/box-setup-qr.ts`, `pages/rider/rider.ts`, `shared/brand.ts`)**: แก้ปุ่มแดงแย่งกันใน `T04`, ปรับเมนู `T03` + ใส่ mode marker, แก้ `R02`/`R03-c` + ปุ่ม `TH/EN` (ตามคำตอบข้อ 7)
  - **ชุด 6 — Auth & Error (`pages/auth/*`, `pages/error-screen.ts`)**: แก้ `A09` contrast, ลบการ์ดซ้อนการ์ดใน `A10`, แก้ `A08` invalid-on-load + `A15` ข้อความซ้ำ, ลบ dead CSS ใน `error-screen.ts` & `auth-start.ts`
- **รอจบการย้าย Tailwind (`style/tailwind-batch3`) ก่อน**:
  - **ชุด 7 — เก็บกวาด `styles.css` & Tailwind bloat**: ลบ dead selectors ~200 บรรทัดใน `styles.css` (ตรวจด้วย `visual/globalref.mjs`) และลบ `block [display:block]` ซ้ำซ้อนทั่วโปรเจ็ค เพื่อดึง Initial bundle กลับต่ำกว่า `500 kB`

---

## 5. เกณฑ์ผ่านของแต่ละชุด

ทุกชุดต้องผ่านครบทั้ง 5 ข้อก่อน commit:
1. `npm --prefix frontend run build` ผ่านไม่มี error (และตรวจว่า `admin-home.css` ต่ำกว่า 7 kB หลังชุด 4 / Initial bundle ลดลงหลังชุด 7)
2. `npm --prefix frontend test -- --watch=false` ผ่าน 100%
3. ไม่มี horizontal overflow ที่ `390px` (และตรวจ `768`, `1024`, `1440` × `default`/`easy` × `light`/`dark` + axe-core WCAG AA 0 serious/critical)
4. Flow หลักยังเดินได้ครบ: ล็อกอิน (`A04`) → ตรวจตู้ (`O01→O08`, คงหน้า "กำลังบันทึกผลการตรวจ…" 8 วิ และไม่มีคำว่าถ่ายรูป) → SOS (`H08→O12`, คงไซเรนปิดเสียงเองไม่ได้) → ไรเดอร์ (`R01→R04`)
5. `node scripts/project-guardian.mjs --full` ผ่านไม่มี FAIL (และ `3-mode coverage` ไม่ขึ้น WARN หลังชุด 5)

---

## 6. สิ่งที่ตั้งใจไม่แตะ (พร้อมเหตุผล)

- **Flow และข้อความที่ตกลงไว้แล้ว**: `O08` 8 วิ, ห้ามบอกเจ้าหน้าที่เรื่อง Snapface, ไซเรน SOS ปิดเองไม่ได้, เสียงเตือนตอนตู้อ่าน QR ผ่าน, QR ประจำตัวอายุ 30 วิ — คงพฤติกรรมเดิม 100%
- **`R01` กับ `O02-b` (พิมพ์รหัส 8 ตัว)**: ไม่สร้าง wrapper component ใหญ่ครอบทั้งฟอร์ม เพราะ logic submit/error ต่างกันมาก — ตาม `/ponytail` คงแยกไว้สะอาดกว่า
- **`T04` กับ `T01` (ติดตั้งตู้)**: คนละบทบาท/สิทธิ์ API (`TechnicianApi` vs `AdminApi`) และคนละขั้นตอน — ไม่รวมกัน
- **`admin-box-print-sheet.ts`**: คงหน่วย `pt`/`mm` และสีขาว-ดำ (`#fff`/`#000`) สำหรับกระดาษพิมพ์ตามสเปก
- **ฟีเจอร์ที่ตัดออกแล้ว**: LINE login, OTP, ชำระเงิน, ปุ่มหน้าตู้, LED, GPS ตอนสแกน, หน้ารวมบ้านบนแผนที่, `H15*` — ไม่แตะและไม่เสนอเพิ่ม

---

## 7. ข้อสรุปจากการตัดสินใจ (`/grill-me` — ปิดครบทุกข้อแล้ว)

1. **จังหวะเริ่มงานเทียบกับ Tailwind**: ✅ ปิด/merge `style/tailwind-batch3` ให้จบก่อน แล้วค่อยแตก branch ใหม่สำหรับ UX/UI Unslop ทำรวดเดียวทั้งชุด 0–7
2. **เกณฑ์พื้นที่แตะ 44px บนจอคอม (`≥1024px`)**: ✅ แยกตามอุปกรณ์ — มือถือ/จอสัมผัส (`pointer: coarse`)/โหมด `easy` + ปุ่มฟอร์ม/ตัวกรองหลัก (`.segmented`, `.chip-toggle`, `<summary>`, `O02`, `L07`, `D01`) บังคับ `≥44px` ทุกจอ ส่วนปุ่มไอคอนใน sidebar แอดมินบนจอเมาส์ (`pointer: fine`) ขยายเป็น `36–40px` เพื่อคงความแน่นบนจอคอม
3. **Sidebar แอดมินโหมด `easy` บนจอคอม (`area-shell.ts:179`)**: ✅ แสดงกลุ่ม "ระบบ" (`D16`, `D11`, การแสดงผล, การแจ้งเตือน, `A14`) ครบเหมือนโหมดปกติ ให้ตรงกับแท็บล่างมือถือ
4. **ปุ่มสลับภาษา `TH/EN` สำหรับไรเดอร์และหน้าก่อนล็อกอิน**: ✅ เพิ่มปุ่ม `TH / EN` (`≥44px`) ไว้ขวาบนของ `app-brand` + อ่าน `navigator.language` อัตโนมัติครั้งแรกเมื่อยังไม่มีค่าใน `localStorage`
5. **หน้าไรเดอร์ `R02` โหมดปกติ**: ✅ ยุบการ์ดขั้นตอน 2 ข้อ (`rider.ts:176-182`) เหลือประโยคสั้นบรรทัดเดียวเหมือนโหมดง่าย
6. **ขอบเขตการรีแฟกเตอร์ลดโค้ด**: ✅ ทำครบทั้งหมดรวม 2 รายการระดับกลาง (ย้ายหน้าแจ้งผลไป `app-result-view` + รวม template `easy`/`default` ใน `H12-b/c/d` ลดโค้ดรวม ~650–780 บรรทัด)

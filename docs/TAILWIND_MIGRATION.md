# ย้ายสไตล์ frontend ไป Tailwind CSS v4

> branch `style/tailwind-v4` · เริ่ม 2026-12-03 · **ห้ามเปลี่ยนหน้าตา/พฤติกรรม แม้ 1 พิกเซล** · ห้าม push/deploy จนกว่าผู้ใช้สั่ง

## กติกา (ผู้ใช้สั่ง)

- ไม่เปิด Preflight · ไม่ใช้ค่าเริ่มต้นของ Tailwind · โทเคนเดิมใน `styles.scss` ผูกเข้า `@theme inline`
- คง `data-theme`, `data-mode`, `data-text-size`, `--text-scale`, breakpoint เดิม
- ไม่เปลี่ยนโครง DOM, logic, ข้อความ, API · คงชื่อคลาสเชิงความหมายเดิมใน markup แล้วเติม utility ต่อท้าย
- ส่วนที่เสี่ยงเพี้ยน (Leaflet, `::ng-deep`, print, `@keyframes`, transition, `prefers-reduced-motion`, selector ซับซ้อน) คง CSS เดิม
- ทุกชุดต้องผ่าน build · test · lint · ภาพต่าง 0 พิกเซล จึง commit · **ห้ามอัปเดต baseline / เพิ่ม threshold**

## โครงที่ตั้งไว้ (ชุด 0)

| ไฟล์ | หน้าที่ |
|---|---|
| `frontend/.postcssrc.json` | เปิด `@tailwindcss/postcss` |
| `frontend/src/tailwind.css` | **CSS ธรรมดา** (Tailwind ใช้กับ Sass ตรง ๆ ไม่ได้) · `source(none)` + `@source` ทีละไฟล์ที่ย้ายแล้ว |
| `frontend/angular.json` | `src/tailwind.css` ต่อท้าย `styles` |
| `frontend/visual/` | ชุดถ่ายภาพเทียบ (`serve.mjs` · `capture.mjs` · `compare.mjs` · `run-tier-a.sh`) |
| `frontend/.visual/` | ภาพ baseline/รอบเทียบ + `baseline-dist/` (build ก่อนย้าย) · **gitignore** |

## สิ่งที่พบตอนวางระบบ (ต้องจำ)

1. **CSS เดิมไม่อยู่ใน `@layer` → ชนะ utility เสมอ** (unlayered ชนะ layered ไม่ว่า specificity/ลำดับ) · ย้ายองค์ประกอบใด ลบกฎเดิมของมันใน commit เดียวกัน · ห้ามห่อ `styles.scss` ด้วย layer (จะเปลี่ยนการแย่งกับสไตล์คอมโพเนนต์)
2. **ห้ามสแกนทั้งโปรเจ็ค**: Tailwind สร้าง `.flex .grid .hidden .block .table .border .ring .blur .filter .collapse .visible …` จากคำธรรมดาในโค้ดเดิม · จึงใช้ `source(none)` และเพิ่ม `@source` ทีละไฟล์
3. **ห้าม import `theme.css`** — รั่วค่าเริ่มต้น (`--radius-xs/-sm/-lg`, `--font-mono`, `--ease-out`, `--default-transition-*`) เข้า `:root`
4. Angular **ไม่ได้รัน PostCSS กับ inline SCSS ของคอมโพเนนต์** (JS chunk ที่ build ออกมาเหมือน baseline ทุกไบต์) → Tailwind ทำงานกับ `tailwind.css` ไฟล์เดียว · ใช้ `@apply`/`@reference` ในคอมโพเนนต์ไม่ได้
5. ตอนยังไม่มี utility เลย build ขึ้นคำเตือน `Expected ";"` จาก `src/tailwind.css:3` (Tailwind ปล่อย `@layer utilities` เปล่า) — หายเองเมื่อมี utility แรก
6. ช่วง `max-width: 1023px` เดิมคือ ≤1023 แต่ `max-*` ของ Tailwind เป็น `<` เคร่งครัด → เขียน `max-[1024px]` (ตรวจด้วยภาพที่ความกว้างขอบ)
7. **ที่มี warning อยู่ก่อนแล้ว** (ไม่ใช่ผลจากการย้าย): budget `admin-home.scss` 7.21 kB และ `owner-home.scss` 7.33 kB เกิน 7 kB (warning · ยังไม่ถึง error 8 kB) · lint มี warning 3 รายการ

## วิธีถ่ายภาพเทียบ

```sh
# 1) backend mock ของ e2e (ต้องคงเครื่องเดิมไว้ตลอดงาน — ห้ามรีเซ็ตฐาน ไม่งั้นข้อมูลเวลาในหน้าจะเปลี่ยน)
E2E_DB_PORT=55339 node e2e/scripts/start-backend.mjs        # พอร์ต 3211 (เครื่อง Windows ที่ 54339 ถูกสงวนไว้)
# 2) เสิร์ฟ build ที่จะเทียบ (baseline = .visual/baseline-dist ; รอบใหม่ = ng build --output-path .visual/new)
node visual/serve.mjs .visual/baseline-dist 4212
node visual/serve.mjs .visual/new/browser 4213
# 3) ถ่าย + เทียบ
sh visual/run-tier-a.sh .visual/A-new http://localhost:4213
node visual/compare.mjs .visual/A-base1 .visual/A-new
```

- ชุด A = ทุกหน้า · th/default/light/normal · 11 ความกว้าง (390 599 600 700 701 768 1023 1024 1279 1280 1440)
- ชุดเต็ม (ก่อน commit ของแต่ละบทบาท) = `capture.mjs --langs th,en --modes default,easy --themes light,dark --sizes normal,large,xlarge --roles <บทบาท>` (ถ่าย baseline จาก `baseline-dist` ตอนนั้น)
- ตรึง: เวลา client (`context.clock.setFixedTime`) · ไทล์แผนที่ · animation · service worker · prefs บัญชีตั้งผ่าน `PATCH /me` ให้ตรงชุดที่ถ่าย · ออกจากระบบทุกรอบ (รายการเครื่องที่เข้าสู่ระบบจะไม่โต)

## ถ่ายไม่ได้ / ยังไม่ครอบคลุม (รายงานตามที่ผู้ใช้สั่ง)

- หน้าบทบาท `technician` (`T*`) — ไม่มีบัญชีช่างใน mock seed
- หน้าที่ path มีพารามิเตอร์ (`:id` ฯลฯ) — registry ระบุแต่ถ่ายตรง ๆ ไม่ได้
- สถานะที่ต้องเกิดจากข้อมูลสด (SOS กำลังเปิด, ตู้ออฟไลน์, ผลตรวจ) — ถ่ายเฉพาะสถานะที่ข้อมูล mock ตั้งต้นให้
- ภาพนิ่งไม่พิสูจน์ hover/focus/transition → คง selector เหล่านั้นเป็น CSS เดิม

## เครื่องมือย้าย (codemod) — `frontend/visual/`

| ไฟล์ | หน้าที่ |
|---|---|
| `migrate.mjs` | ย้ายทีละ "ประกาศ CSS" ของ `styles` ในคอมโพเนนต์ไปเป็น utility ใน template · `--report` ดูสถิติ · `--write` เขียนไฟล์ |
| `sources.mjs` | สร้าง `@theme inline` + `@source inline(...)` ใน `src/tailwind.css` จากผล codemod (utility เฉพาะที่ใส่จริง ไม่สแกนโปรเจ็ค) |
| `capture.mjs` / `run-tier-a.sh` / `run-chain.sh` | ถ่ายภาพทุกหน้า (ล็อกต่อบัญชี · รอ DOM นิ่ง · ตั้ง prefs ผ่าน `PATCH /me`) |
| `compare.mjs` | เทียบภาพ: `compare.mjs <base1> <base2> -- <run>` ผ่านเมื่อเหมือนทุกพิกเซลกับภาพใดภาพหนึ่งที่ build เดิมเคยวาดเอง |
| `missing.mjs` · `overlap.mjs` · `cssdiff.mjs` | ตรวจว่า utility ถูกสร้างครบ · ไม่ชนชื่อคลาสเดิม · CSS เดิมครบทุกไบต์ |
| `crop.mjs` · `bbox.mjs` | ดูตำแหน่ง/ขยายส่วนที่ภาพต่างกัน |

หลักการของ codemod (ย้ายเฉพาะที่พิสูจน์ได้ว่าผลเท่าเดิม):
- ย้ายเฉพาะ `.name { … }` ที่ทุกการใช้ใน template เป็น `class="…"` แบบ static (ไม่มี `[class.name]` / `ngClass` / interpolation) และไม่ถูกอ้างใน selector อื่น / TS / e2e / `styles.scss`
- ไม่ย้ายประกาศที่ชนกับกฎอื่นที่ตรงกับ element เดียวกัน ตั้ง property วงศ์เดียวกัน และ specificity ≤ กฎที่จะย้าย (เดิมแพ้ ย้ายแล้วจะชนะเพราะ CSS เดิมไม่อยู่ใน layer) · ตรวจโครง `>` / descendant จาก template จริง
- ไม่ย้าย `transition` / `animation` / `will-change` / `content` / custom property / `!important`
- ตรวจกลับด้วย Tailwind จริง: class ที่เลือกต้องสร้างประกาศเดียวที่ตรงกับของเดิม ไม่งั้นลองรูปแบบ arbitrary property แล้วไม่ผ่านก็ไม่ย้าย
- **ห้ามผูก `--radius-*` เข้า `@theme`** — ชื่อซ้ำกับตัวแปรเดิม (`--radius-sm: var(--radius-sm)` วนรอบตัวเอง มุมโค้งหายทั้งแอป) · ภาพเทียบจับได้ตอนทดสอบรอบแรก
- `@source inline("…")` ตัวแบ่งคือช่องว่างเท่านั้น ขึ้นบรรทัดใหม่ในสตริงทำให้ token ตัวท้ายบรรทัดหาย → หนึ่งบรรทัดต่อหนึ่ง `@source inline`

## ข้อค้นพบสำคัญระหว่างทำ (ต้องจำ)

1. **ห้ามใช้ `@layer` เลย** — วัดแล้วว่าแค่มี `@layer` อยู่ในหน้า (แม้เป็น `@layer a, b;` ว่าง ๆ ที่ไม่เกี่ยวกับอะไร) Chromium จะวาดมุมโค้งของแถบบันทึก D10 ต่างไป 1/255 ใน 16 พิกเซล · `src/tailwind.css` จึงนำเข้า `utilities.css` แบบไม่ใส่ `layer(...)` และไม่ประกาศลำดับ layer · utility ที่ได้มี specificity (0,1,0) อยู่หลัง `styles.scss` → กฎเดิมที่ specificity สูงกว่าและสไตล์คอมโพเนนต์ยังชนะ · codemod ตรวจชนกันแบบเข้มไว้แล้ว (ไม่ย้ายประกาศที่ชนกับกฎอื่นที่ specificity ≤ กฎเดิม)
2. **คลาสตกค้างที่ไม่เคยมี CSS ถูกปลุกให้มีผล** — เช่น `<span class="easy-hide block">` ใน `admin-system.ts` พอมี utility `.block` ก็กลายเป็น `display:block` · codemod จึงไม่ใช้ชื่อ utility ที่ตรงกับโทเคนคลาสที่ template ใดใช้อยู่ (สแกนจากซอร์สก่อนย้าย) และใช้ `@source inline(...)` สร้างเฉพาะ utility ที่ใส่จริง
3. ห้ามผูก `--radius-*` เข้า `@theme` (ชื่อซ้ำกับตัวแปรเดิม วนรอบตัวเอง มุมโค้งหายทั้งแอป)
4. baseline ของ Chromium เองมีภาพ "ไม่นิ่ง" ที่ขอบ/มุม 4–37 พิกเซล (D03, D10, D09, L11, R01/R04) และบางภาพเปลี่ยนตามลำดับ/สถานะการถ่าย · เทียบจึงใช้ "ภาพใหม่ต้องเหมือนทุกพิกเซลกับภาพที่ build เดิมเคยวาดเอง" + ถ่ายคู่ในสถานะเดียวกัน (`run-pair.sh`) · session ค้างจากรอบที่ถูกฆ่ากลางคันทำให้หน้า S-mydata สูงขึ้น → ต้องเคลียร์ด้วย `revoke-others` ก่อนถ่าย
5. เครื่องหน่วยความจำต่ำ (16 GB · ว่าง ~2–3.5 GB): ใช้ 2 โปรเซสต่อรอบ · ระบบหยุดงานเบื้องหลังเองเมื่อเต็ม

## สถานะงาน (2026-12-03)

| ชุด | สถานะ |
|---|---|
| 0 ตั้งค่า Tailwind + ชุดถ่ายภาพ + baseline | ✅ |
| 1 ย้ายอัตโนมัติรอบแรก: 340 ประกาศ · 114 utility · 42 ไฟล์ (≈13% ของ 2,664) | ⏳ แก้ไฟล์แล้ว **ยังไม่ commit** |

ผลภาพเทียบ (build ที่ย้ายแล้ว เทียบ baseline สดที่ถ่ายสถานะเดียวกัน):
- ชุด A (ทุกหน้า · th/default/light/normal · 11 ความกว้างรวมความกว้างขอบ breakpoint): **เหมือนทุกพิกเซล 1,142/1,144** · D10@600 ใหม่ = ภาพที่ baseline วาดเองได้ (eaaa2f) · L11@700 (ไอคอนหมุด 37 พิกเซล) ถ่ายซ้ำแบบเดียวกับรอบยาว 143/143 เหมือน baseline
- ทีละปัจจัย @390/1024: อังกฤษ 206/208 (R01 ×2 ต่าง 4 พิกเซล — flake เดิมของ baseline ที่ช่อง input หน้าไรเดอร์) · โหมดง่าย 208/208 · ธีมมืด 207/208 (R04@390 4 พิกเซล flake เดิม) · ตัวอักษรใหญ่ 208/208
- **ยังไม่ได้ถ่าย:** ตัวอักษรใหญ่มาก (xlarge) · หน้าพิมพ์ (`--media print` — ไฟล์ที่ย้ายมี `box-setup-qr.ts`, `admin-boxes.ts`) · ชุดเต็ม 96 ชุด/หน้า · หน้าช่าง (ไม่มีบัญชีใน mock)
- `build` · `build:hub` (Initial 470.53 kB เดิม 471.90 kB) · lint (เตือน 3 เท่าเดิม) · unit 195 ผ่าน (รันที่สถานะก่อนแก้ชื่อ utility รอบสุดท้าย) · **e2e ยังไม่ได้รัน**

ยังเป็น CSS เดิม: `styles.scss` 2,874 บรรทัด · กฎ `:host` · compound/descendant selector (~330 กฎ) · hover/focus · media query · Leaflet · `::ng-deep` · print · keyframes · transition

ที่ต้องทำต่อ: (1) ถ่าย xlarge + print ของ baseline/ใหม่ (`sh visual/run-sweep.sh` แก้รายการให้เหลือสองอย่างนี้) (2) รัน `build:hub` + lint + unit + e2e บนสถานะสุดท้าย (3) commit · (4) ขยาย codemod/ย้ายมือส่วนที่เหลือ

## บทเรียนชุดที่ 1–2 (branch style/tailwind-system)

- ชุดที่ 1 (commit a607c46): styles.scss → styles.css + @theme inline + @layer · ตรวจด้วย `visual/styldiff.mjs` (เทียบสไตล์คำนวณทุก element ระหว่าง baseline กับ build ใหม่ — เจอบั๊กชื่อโทเคนวนรอบตัวเองได้ภายในไม่กี่วินาที เร็วกว่าถ่ายภาพมาก)
- **ห้ามห่อ styles.css ส่วนที่เหลือเข้า @layer components**: กฎส่วนกลางหลายตัวชนะสไตล์ในคอมโพเนนต์ด้วย specificity ที่สูงกว่า (เช่น `.admin-layout .panel.flush .tbl td { padding: 0 }` บนมือถือ) พอห่อเข้า layer สไตล์คอมโพเนนต์ (อยู่นอก layer) จะชนะเสมอ → ตารางแอดมินพัง 51 จุด · ต้องย้ายสไตล์คอมโพเนนต์เป็น utility ก่อน แล้วค่อยย้ายกฎส่วนกลางเข้า layer
- ใช้ `visual/rules.mjs` ดูกฎทุกตัวที่ตรงกับ element (รวมใน @layer/@media) ว่าตัวไหนชนะ

- **เขียนมือ: กฎส่วนกลางที่อ้างลูกหลาน (เช่น `.result h1`, `.field input`, `button`) ชนะ utility ที่อยู่ใน layer** → ตั้งค่าเดียวกันซ้ำที่ element นั้นต้องใช้ `text-xl!` (important) · ตรวจด้วย styldiff ตอนเปิดสถานะที่ซ่อนอยู่ (เช่น /r/done?house=… หรือโหมดง่ายด้วย LS=) ไม่ใช่แค่หน้าแรก
- `font-[inherit]` ตั้งแค่ font-family — ใช้ `[font:inherit]` · `grow` (flex-grow:1) ต่างจาก `flex-1` (1 1 0%) ใช้ `flex-1` แทน `flex: 1` เดิม

- **คลาสความหมายที่สไตล์ส่วนกลางอ้างถึง ห้ามลบออกจาก template** (เช่น `kpi`, `kpis`, `override`, `qr-grid` ที่ `styles.css` มีกฎ `.admin-layout app-admin-box .kpi`) — ลบแล้วกฎส่วนกลางหลุดและหน้าเพี้ยน · ใช้ `node visual/globalref.mjs <base-commit>` ตรวจก่อน commit (แสดงคลาสที่หายจาก template แต่ styles.css ยังอ้างอยู่) · เก็บชื่อเดิมไว้แล้วเติม utility ต่อท้าย
- `styldiff` จับคู่ element ด้วยตำแหน่งในโครง DOM (ไม่ใช้ลำดับรวม) และรอได้ด้วย `SLEEP=<ms>` สำหรับหน้าที่โหลดข้อมูลช้า (หน้าตู้ของแอดมิน)
- กฎส่วนกลางโหมดง่าย (เช่น `:root[data-mode=easy] .circle`) ชนะ utility ที่อยู่ใน layer → ต้องใช้ `!` (เช่น `size-10!`)

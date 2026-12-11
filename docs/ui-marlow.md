# มาตรฐานหน้าตา: ui-marlow (ฉบับภาษาคน + AI อ่านเข้าใจ)

> **คำสั่งสำหรับ AI:** ไฟล์นี้เป็น **มาตรฐานกลางด้านหน้าตาและพฤติกรรมของ UI** ใช้คู่กับ `TECH-STACK.md` ไม่ผูกกับโปรเจกต์ใด ต้นแบบคือเว็บ **Marlow Studio** (https://marlow-studio-e-commerce-store-admin-v1.21st.app/) หน้าแอดมินร้านค้าออนไลน์ ทำตามไฟล์นี้แล้วหน้าจอต้องออกมา **โครงเดียวกับ Marlow ทุกค่า** โปรเจกต์ปรับได้แค่ **เนื้อหา** และ **4 ช่องปรับ** ในหัวข้อ 3 เท่านั้น
>
> ค่าในไฟล์นี้วัดจากเว็บต้นแบบจริง ณ 2026-12-11 จาก 2 ทาง: (1) ค่าที่เบราว์เซอร์คำนวณ (computed style) และ (2) ไฟล์ CSS ต้นฉบับของเว็บ (Tailwind v4 ที่คอมไพล์แล้ว + ชื่อคลาสใน HTML) **โครงหน้า (shell) วัดครบที่ 1440×900, 1024×768, 768×1024 และ 375×812 ทั้งธีมสว่างและมืด** · หน้าย่อยและคอมโพเนนต์วัดที่ 1440 ธีมสว่าง ค่าธีมมืดของคอมโพเนนต์มาจากโทเคนที่สลับตามธีม (วัดจริงทั้งสองธีม) · สถานะ hover อ่านจากคลาสต้นฉบับ (`hover:` ใน `@media (hover:hover)`) · focus และ disabled อ่านจากคลาสและตรวจซ้ำในเบราว์เซอร์ ยกเว้นค่าที่มีป้ายกำกับ:
> - **(ประมาณ)** = ดูจากภาพหน้าจอ ไม่ได้วัดตัวเลขตรง ให้ทำใกล้เคียงที่สุด
> - **(ออกแบบเพิ่ม)** = ต้นแบบไม่มีเรื่องนี้ หรือมีแต่มีข้อบกพร่อง จึงออกแบบให้เข้ากับภาษาเดียวกัน
> - **(ปรับเพื่อภาษาไทย/การเข้าถึง)** = ต่างจากต้นแบบโดยตั้งใจ

ไฟล์ตระกูล `ui-*.md` ทุกไฟล์ใช้หัวข้อ 12 ข้อเดียวกันและเรียงเหมือนกัน เพื่อให้สลับสไตล์ได้โดยไม่ต้องเรียนรู้โครงไฟล์ใหม่

**Marlow ต่างจาก ui-cairn ตรงไหน (อ่านก่อนสลับไฟล์):** มุมเหลี่ยมกว่า (ปุ่ม 8px การ์ด 12px ไม่ใช่แคปซูล) · กรอบนอกและเมนูข้างเปลี่ยนสีตามธีม (ไม่ได้มืดตลอด) · มีแถบไอคอน 56px ซ้ายสุดเพิ่มอีกชั้น · ค้นหาคำสั่งเป็นเมนูที่ลงมาจากช่องค้นหาบนแถบบน (ไม่ใช่กล่องกลางจอ) · คลิกแถวแล้วไปหน้ารายละเอียดเต็มหน้า (ไม่ใช่แผงลอย) · ฟอร์มสร้างเปิดเป็นกล่องกลางจอ · แผงลอยขวาใช้กับแจ้งเตือนและโปรไฟล์

---

## 1. วิธีใช้ไฟล์นี้

- **ใช้กับหน้าไหน:** เจ้าของโปรเจกต์เป็นคนบอก (ทั้งระบบ / เฉพาะหน้าแอดมิน / เฉพาะบางบทบาท) **ถ้ายังไม่ได้บอก ให้ถามก่อนลงมือ** ห้ามเดาเอง
- **เก็บไว้ในโปรเจกต์:** คัดลอกไปไว้ที่ `docs/ui-marlow.md` แล้วเขียนบรรทัดนี้ลง `CLAUDE.md` (และ `AGENTS.md`) ของโปรเจกต์:

  ```
  UI: docs/ui-marlow.md · ใช้กับ: <หน้า/บทบาท> · brand: <สี> · tone: neutral|soft · font: <ฟอนต์> · primary: ink|brand
  ```
- **ลำดับการลงมือในโปรเจกต์ใหม่:** วางโทเคน (หัวข้อ 4) → โครงหน้า (5) → คอมโพเนนต์ (6) → รูปแบบการใช้งาน (7) → หน้าแม่แบบ (8) → ตรวจตามเช็กลิสต์ (12)
- **เนื้อหาเปลี่ยนได้ โครงเปลี่ยนไม่ได้:** ชื่อเมนู ข้อความ ข้อมูล จำนวนการ์ด เปลี่ยนตามระบบ แต่ขนาด ระยะ ความโค้ง ตำแหน่ง และพฤติกรรม ต้องตามไฟล์นี้
- ต้นแบบเป็นร้านค้าออนไลน์ ระบบอื่นให้เทียบหน้าที่ของหน้า เช่น "คำสั่งซื้อ" = เอกสารหลักของระบบ · "สินค้า" = รายการที่มีรูป · "จัดส่ง" = งานที่ไหลผ่านหลายขั้น
- งานที่ไฟล์นี้ไม่ครอบคลุม ให้ออกแบบโดยใช้โทเคนและคอมโพเนนต์ในไฟล์นี้ประกอบ ถ้าไม่แน่ใจให้ถามเจ้าของโปรเจกต์

## 2. ลำดับความสำคัญ (เมื่อข้อกำหนดขัดกัน)

1. **คำสั่งของเจ้าของโปรเจกต์** ที่สั่งชัดเจน (จดไว้ในเอกสารของโปรเจกต์)
2. **แผนของโปรเจกต์** ที่ยืนยันแล้ว
3. **ไฟล์นี้** สำหรับทุกเรื่อง **หน้าตาและพฤติกรรมของ UI**
4. **TECH-STACK.md** สำหรับ **เครื่องมือ** และทุกเรื่องที่ไม่ใช่หน้าตา (โครงสร้างโค้ด, API, ความปลอดภัย, การทดสอบ)

> **ข้อยกเว้นที่เจ้าของสั่ง (2026-12-11):** เรื่องหน้าตา ไฟล์นี้อยู่เหนือหัวข้อ "ธีม (DaisyUI)" และ "Responsive" ของ Tech-Stack ผลที่ตามมา:
> - **มีธีมมืด** ให้เลือก (ตามเครื่อง / สว่าง / มืด) เหมือน Marlow ไม่ใช่ปิดเป็นค่าเริ่มต้น
> - ทดสอบที่ **375 / 768 / 1024 / 1440** (หัวข้อ 9)
> - ใช้ธีม DaisyUI 2 ธีม (`marlow` และ `marlow-dark`) · **เมนูข้างเปลี่ยนสีตามธีมของหน้า** (ไม่บังคับมืดแบบ ui-cairn)
>
> กฎ Tech-Stack ที่ **ยังบังคับเหมือนเดิม** เพราะไม่ขัดกับต้นแบบ: ใช้ Tailwind v4 + DaisyUI v5, ไอคอน Lucide ผ่าน `@ng-icons`, กราฟ ECharts, ตาราง TanStack Table, แผงลอย/กล่องโต้ตอบด้วย Angular CDK, คีย์บอร์ดด้วย `@angular/aria`, **ห้ามใส่ค่าสีตรง ๆ ในหน้าจอ** (ใส่ได้เฉพาะไฟล์ธีม)
>
> **แปลงเครื่องมือของต้นแบบเป็นของ Tech-Stack:** Marlow เขียนด้วย Next.js + React · Radix UI · cmdk · Recharts · next/font เวลาทำตามไฟล์นี้ให้ใช้ของ Tech-Stack แทนทั้งหมด: Radix Dialog/Popover/Select → Angular CDK Dialog/Overlay + `@angular/aria` · cmdk → `@angular/aria` combobox + listbox · Recharts → ECharts (`ngx-echarts`) · next/font → `@fontsource/*` · ลากวางบนบอร์ด → CDK Drag & Drop · หน้าตาต้องออกมาเหมือนกัน

## 3. ช่องที่โปรเจกต์ปรับได้ (มี 4 ช่องเท่านั้น)

| ช่อง | ค่าเริ่มต้น (= Marlow) | ตัวเลือก | ผลต่อหน้าจอ |
|---|---|---|---|
| **1. brand** สีแบรนด์ | `#2f6fed` (น้ำเงิน) · ธีมมืด `#5b8def` | สีใดก็ได้ 1 สี + ค่าที่สว่างขึ้นสำหรับธีมมืด · ตัวเลือกสำเร็จรูปที่ Marlow มีให้ (วัดจริง): ส้ม `#e4531d`/`#f0693a` · เขียว `#1f8a5b`/`#2fb67a` · ม่วง `#7a56c2`/`#9a79e0` · กราไฟต์ `#3b3b3b`/`#e8e8e8` | ใส่ที่ `--color-accent` (+ `--color-accent-content`) ทั้งสองธีม · สีกราฟ `chart-2…5` คำนวณจากสีแบรนด์ให้เอง · ใช้ได้เฉพาะจุดในตาราง "จุดที่ใช้สีแบรนด์" ด้านล่าง |
| **2. tone** โทนพื้น | `neutral` (เทากลาง) | `neutral` · `soft` | เปลี่ยนชุดสีพื้น/ขอบ/ตัวหนังสือ (ตารางในหัวข้อ 4.3) |
| **3. font** ฟอนต์ | `Geist` (ละติน, แพ็กเกจ `@fontsource/geist`) + `Sarabun` (ไทย) · ตัวเลข/รหัส `JetBrains Mono` | ฟอนต์ใดก็ได้ที่มีน้ำหนัก 400/500/600 | แก้ทั้งบรรทัด `@import` ของฟอนต์ และ `--font-sans` / `--font-mono` ให้ **ชื่อ family ตรงกับที่แพ็กเกจลงทะเบียน** (เช่น `@fontsource-variable/*` ใช้ชื่อ `"<ชื่อ> Variable"`) |
| **4. primary** สีปุ่มหลัก | `ink` (หมึก `#1f1f1f` / ธีมมืด `#f5f5f5`) | `ink` · `brand` | `ink` = ปุ่มหลักสีหมึก แบบ Marlow · `brand` = คัดลอก `--color-accent` → `--color-primary` **และ** `--color-accent-content` → `--color-primary-content` ทั้งสองธีม |

**กฎความคมชัดของสีแบรนด์ (ออกแบบเพิ่ม):** สีแบรนด์ถูกใช้กับตัวหนังสือ 12–13px (ลิงก์ในการ์ด) และเป็นพื้นของตัวเลขแจ้งเตือน จึงต้องมีความคมชัด **≥ 4.5:1** กับ `base-100` ของธีมนั้น และ `accent-content` ต้อง ≥ 4.5:1 กับ `accent` · ผลคำนวณของค่าที่ให้ไว้:

| สี | บนการ์ด (`base-100`) | `accent-content` บนสีแบรนด์ | สรุป |
|---|---|---|---|
| น้ำเงิน สว่าง `#2f6fed` | 4.55 | ขาว 4.55 | ผ่าน (เฉียด) · **บนพื้นเมนูข้าง `#f6f6f5` ได้แค่ 4.21 ไม่ผ่าน** → ตัวหนังสือสีแบรนด์วางได้บน `base-100` เท่านั้น |
| น้ำเงิน มืด `#5b8def` | 5.65 | ขาว 3.23 ✗ · หมึก `#0a0a0a` 6.13 ✓ | ธีมมืดใช้ `accent-content: #0a0a0a` (ออกแบบเพิ่ม: Marlow ใช้ตัวขาวบนป้ายแจ้งเตือน ซึ่งคมชัดไม่พอ) |
| ส้ม สว่าง `#e4531d` | 3.78 ✗ | ขาว 3.78 ✗ | ใช้ `#c2410c` แทน (5.18) |
| เขียว สว่าง `#1f8a5b` | 4.33 ✗ | ขาว 4.33 ✗ | ใช้ `#187a4f` แทน (5.34) |
| ม่วง `#7a56c2` / `#9a79e0` | 5.33 / 5.38 | ขาว 5.33 / หมึก 5.83 | ผ่าน |
| กราไฟต์ `#3b3b3b` / `#e8e8e8` | 11.2 / 14.9 | ขาว 11.2 / หมึก 16.2 | ผ่าน แต่สีแบรนด์จะเหมือนสีปุ่มหลัก จุดเด่นหายไป |

ทุกสีแบรนด์ในธีมมืดใช้ `accent-content: #0a0a0a` (ตัวขาวบนสีสว่างไม่ผ่านทุกตัว) · ถ้าเลือก `tone: soft` ให้ตรวจซ้ำกับพื้นของ soft (หัวข้อ 4.3)

**จุดที่ใช้สีแบรนด์ (`accent`) ได้ (วัดจาก Marlow) นอกจากนี้ห้ามใช้:**

1. สี่เหลี่ยมโลโก้บนสุดของแถบไอคอน (32px มุม 8px)
2. ตัวเลขบนกระดิ่งแจ้งเตือน และจุด "ยังไม่อ่าน" 8px
3. จุดสี 6px หน้าช่องทางขายในเมนูข้าง (ความทึบ 70%)
4. ลิงก์ตัวหนังสือในการ์ด ("เปิดคลังสินค้า", "ดูคำสั่งซื้อ", "อัปเกรด") **วางบน `base-100` เท่านั้น**
5. วงแหวนโฟกัส 1px ของทุกตัวควบคุมและช่องกรอก (หัวข้อ 11)
6. กราฟ: ชุดข้อมูลหลัก (`chart-1`), เฉดไล่ `chart-2…5`, เส้น sparkline, แถบสัดส่วน
7. ตัวเลือกที่เลือกอยู่ของตัวเลือกสีและการ์ดเลือกธีม (วงแหวน 2px)
8. ปุ่มหลัก **เฉพาะเมื่อช่อง 4 = `brand`**

## 4. โทเคน (คัดลอกไปวางได้ทันที)

### 4.1 ไฟล์ธีม `apps/web/src/styles.css`

```css
@import "tailwindcss";
@import "@fontsource/sarabun/400.css";
@import "@fontsource/sarabun/500.css";
@import "@fontsource/sarabun/600.css";
@import "@fontsource/jetbrains-mono/400.css";
@import "@fontsource/jetbrains-mono/500.css";
@import "@fontsource/geist/400.css";      /* ช่อง 3 · ชื่อ family = "Geist" */
@import "@fontsource/geist/500.css";
@import "@fontsource/geist/600.css";
/* ทดสอบคอมไพล์แล้ว 2026-12-11: tailwindcss 4.3.5 + @tailwindcss/cli 4.3.5 + daisyui 5.8.3
   + @fontsource/geist·sarabun·jetbrains-mono 5.3.1 · ตรวจว่าทุกคลาสในไฟล์นี้ออกมาใน CSS จริง */

@plugin "daisyui" { themes: false; }

/* ───────── ธีมสว่าง ───────── */
@plugin "daisyui/theme" {
  name: "marlow";
  default: true;
  prefersdark: false;
  color-scheme: light;

  --color-base-100: #ffffff;          /* การ์ด ตาราง ช่องกรอก ปุ่มรอง */
  --color-base-200: #f6f6f5;          /* กรอบนอก: แถบไอคอน + เมนูข้าง (tone: neutral) */
  --color-base-300: #f3f3f2;          /* hover, เมนูที่เลือก, ช่องย่อย, ราง segmented */
  --color-base-content: #0a0a0a;      /* ตัวหนังสือหลัก */
  --color-primary: #1f1f1f;           /* ช่อง 4: ink · ถ้า brand ให้ใส่ค่าเดียวกับ accent */
  --color-primary-content: #fcfcfc;
  --color-secondary: #f3f3f2;         /* ป้ายกลาง */
  --color-secondary-content: #0a0a0a;
  --color-accent: #2f6fed;            /* ช่อง 1: brand */
  --color-accent-content: #ffffff;
  --color-neutral: #0a0a0a;           /* แคปซูลนับของแท็บที่เลือก (= สีตัวหนังสือ/สีพื้น สลับกัน) */
  --color-neutral-content: #ffffff;
  --color-info: #2c5fdd;
  --color-info-content: #fafafa;
  --color-success: #137738;
  --color-success-content: #fafafa;
  --color-warning: #a84f00;
  --color-warning-content: #171717;
  --color-error: #cc2631;
  --color-error-content: #fafafa;

  --radius-selector: 0.375rem;  /* 6px: ป้าย ปุ่มเล็ก h-7 ปุ่มใน segmented */
  --radius-field: 0.5rem;       /* 8px: ปุ่ม ช่องกรอก select h-8 */
  --radius-box: 0.75rem;        /* 12px: การ์ด ตาราง กราฟ กล่องโต้ตอบ แผงลอย */
  --size-selector: 0.25rem;
  --size-field: 0.25rem;        /* ใช้ขนาด -sm = สูง 32px */
  --border: 1px;
  --depth: 0;                   /* แบน ไม่มีเงา */
  --noise: 0;
}

/* ───────── ธีมมืด ───────── */
@plugin "daisyui/theme" {
  name: "marlow-dark";
  default: false;
  prefersdark: false;        /* แอปเลือกให้เองตามค่าที่ผู้ใช้ตั้ง (ตามเครื่อง/สว่าง/มืด) */
  color-scheme: dark;

  --color-base-100: #151515;
  --color-base-200: #090909;
  --color-base-300: #202020;
  --color-base-content: #f5f5f5;
  --color-primary: #f5f5f5;           /* ช่อง 4: ink · ถ้า brand ให้ใส่ค่าเดียวกับ accent */
  --color-primary-content: #0a0a0a;
  --color-secondary: #202020;
  --color-secondary-content: #f5f5f5;
  --color-accent: #5b8def;            /* ช่อง 1: brand (สว่างขึ้น) */
  --color-accent-content: #0a0a0a;    /* ออกแบบเพิ่ม: ต้นแบบใช้ขาว (3.2:1 ไม่ผ่าน) */
  --color-neutral: #f5f5f5;
  --color-neutral-content: #0f0f0f;
  --color-info: #6ca8ff;
  --color-info-content: #171717;
  --color-success: #59d38c;
  --color-success-content: #171717;
  --color-warning: #fcb442;
  --color-warning-content: #171717;
  --color-error: #f4595b;
  --color-error-content: #fafafa;

  --radius-selector: 0.375rem;
  --radius-field: 0.5rem;
  --radius-box: 0.75rem;
  --size-selector: 0.25rem;
  --size-field: 0.25rem;
  --border: 1px;
  --depth: 0;
  --noise: 0;
}

/* ───────── โทเคนเสริม (สลับตามธีมเอง) ───────── */
[data-theme="marlow"], :root:not([data-theme]) {
  --page: #ffffff;                       /* พื้นพื้นที่เนื้อหา (ขวาของเมนูข้าง) */
  --popover: #ffffff;                    /* เมนูลอย ผลค้นหา */
  --edge: rgb(0 0 0 / 0.09);             /* ขอบการ์ด/ปุ่มรอง/เส้นคั่น (ring 1px) */
  --control-edge: rgb(0 0 0 / 0.14);     /* ขอบช่องกรอก/select (ring 1px ด้านนอก) */
  --field-edge: rgb(0 0 0 / 0.16);       /* ขอบช่องค้นหา/stepper/checkbox (inset) */
  --ink-muted: #525252;                  /* ตัวหนังสือรอง */
  --ink-subtle: #404040;                 /* เมนูข้างปกติ หัวคอลัมน์ ปุ่มไร้กรอบ */
  --placeholder: #8a8a8a;
  --info-soft: #e8f1ff;
  --success-soft: #e4f9e8;
  --warning-soft: #fff0d8;
  --error-soft: #ffebea;
  --warning-fill: #f5a91f;               /* จุดสีของสถานะ "ต้องดู" */
}
[data-theme="marlow-dark"] {
  --page: #0f0f0f;
  --popover: #1a1a1a;
  --edge: rgb(255 255 255 / 0.13);
  --control-edge: rgb(255 255 255 / 0.20);
  --field-edge: rgb(255 255 255 / 0.20);
  --ink-muted: #b3b3b3;
  --ink-subtle: #d0d0d0;
  --placeholder: #7d7d7d;
  --info-soft: #222a35;
  --success-soft: #202b24;
  --warning-soft: #30281e;
  --error-soft: #342120;
  --warning-fill: #f5a91f;
}

@theme inline {
  --font-sans: "Geist", "Sarabun", ui-sans-serif, system-ui, sans-serif;  /* ช่อง 3 */
  --font-mono: "JetBrains Mono", ui-monospace, monospace;
  --text-title: 15px;  --text-title--line-height: 24px;   /* หัวหน้า หัวส่วน */
  --text-body: 13px;   --text-body--line-height: 20px;    /* ปุ่ม เมนู ตาราง เนื้อหา */
  --text-meta: 12px;   --text-meta--line-height: 20px;    /* คำอธิบาย เวลา ป้าย KPI */
  --text-micro: 11px;  --text-micro--line-height: 16px;   /* ป้าย 18px หัวกลุ่ม kbd */
  --text-figure: 24px; --text-figure--line-height: 1;     /* ตัวเลข KPI */
  --color-page: var(--page);
  --color-popover: var(--popover);
  --color-edge: var(--edge);
  --color-control-edge: var(--control-edge);
  --color-field-edge: var(--field-edge);
  --color-ink-muted: var(--ink-muted);
  --color-ink-subtle: var(--ink-subtle);
  --color-placeholder: var(--placeholder);
  --color-info-soft: var(--info-soft);
  --color-success-soft: var(--success-soft);
  --color-warning-soft: var(--warning-soft);
  --color-error-soft: var(--error-soft);
  --color-warning-fill: var(--warning-fill);
  --color-chart-1: var(--color-accent);
  --color-chart-2: color-mix(in oklab, var(--color-accent) 58%, white);
  --color-chart-3: color-mix(in oklab, var(--color-accent) 68%, black);
  --color-chart-4: color-mix(in oklab, var(--color-accent) 36%, white);
  --color-chart-5: color-mix(in oklab, var(--color-accent) 44%, black);
  --shadow-float: 0 1px 2px rgb(0 0 0 / 0.06), 0 8px 24px rgb(0 0 0 / 0.10);
  --shadow-overlay: 0 2px 6px rgb(0 0 0 / 0.08), 0 24px 64px rgb(0 0 0 / 0.18);
  --ease-out-soft: cubic-bezier(0.22, 1, 0.36, 1);
}

@theme {
  --animate-fade-in: fade-in 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  --animate-fade-out: fade-out 0.12s ease-in;
  --animate-fade-quick: fade-in 0.15s ease-out;   /* แทนการเลื่อน/ขยาย เมื่อผู้ใช้ลดการเคลื่อนไหว (ปรับเพื่อการเข้าถึง) */
  --animate-pop-in: pop-in 0.16s cubic-bezier(0.22, 1, 0.36, 1);
  --animate-pop-out: pop-out 0.11s ease-in;
  --animate-dialog-in: dialog-in 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  --animate-dialog-out: dialog-out 0.14s ease-in;
  --animate-sheet-in-right: sheet-in-right 0.26s cubic-bezier(0.22, 1, 0.36, 1);
  --animate-sheet-out-right: sheet-out-right 0.18s ease-in;
  --animate-sheet-in-left: sheet-in-left 0.26s cubic-bezier(0.22, 1, 0.36, 1);
  --animate-sheet-out-left: sheet-out-left 0.18s ease-in;
  --animate-blur-in: blur-in 0.32s cubic-bezier(0.22, 1, 0.36, 1);
  --animate-skeleton: skeleton 1.6s ease-in-out infinite;

  @keyframes fade-in { from { opacity: 0; } }
  @keyframes fade-out { to { opacity: 0; } }
  @keyframes pop-in { from { opacity: 0; transform: scale(0.96) translateY(-4px); } }
  @keyframes pop-out { to { opacity: 0; transform: scale(0.97); } }
  @keyframes dialog-in { from { opacity: 0; transform: translateY(8px) scale(0.97); } }
  @keyframes dialog-out { to { opacity: 0; transform: translateY(4px) scale(0.98); } }
  @keyframes sheet-in-right { from { transform: translateX(100%); } }
  @keyframes sheet-out-right { to { transform: translateX(100%); } }
  @keyframes sheet-in-left { from { transform: translateX(-100%); } }
  @keyframes sheet-out-left { to { transform: translateX(-100%); } }
  @keyframes blur-in { from { opacity: 0; filter: blur(4px); transform: translateY(3px); } }
  @keyframes skeleton { 50% { opacity: 0.55; } }
}

@layer base {
  html { font-family: var(--font-sans); -webkit-font-smoothing: antialiased; }
  ::placeholder { color: var(--placeholder); }
  /* โฟกัส: วงแหวน 1px สีแบรนด์ ทุกตัวควบคุม (ตรงกับต้นแบบ ซึ่งใช้ !important ทับคลาส ring อื่น) */
  /* ช่องกรอกไร้กรอบที่อยู่ในกรอบ (bg-transparent) ไม่มีวงแหวนของตัวเอง กรอบด้านนอกแสดงแทน */
  :is(button, a, [role="tab"], [role="radio"], [role="switch"]):focus-visible,
  input:not([type="checkbox"], [type="radio"], [type="range"], .bg-transparent):focus-visible,
  textarea:not(.bg-transparent):focus-visible, select:focus-visible {
    outline: none !important;
    box-shadow: 0 0 0 1px var(--color-accent) !important;
  }
  * {
    scrollbar-width: thin;
    scrollbar-color: color-mix(in oklab, var(--color-base-content) 18%, transparent) transparent;
  }
  /* ตาข่ายกันพลาด: แอนิเมชันการเคลื่อนที่ใช้ motion-safe: อยู่แล้ว (หัวข้อ 10) ตรงนี้กันของที่หลุด
     ไม่ให้วนซ้ำ และตัด transition ทิ้ง (ปรับเพื่อการเข้าถึง) */
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
  }
}
```

หลังวางแล้ว ใช้คลาสได้แบบนี้: `bg-page`, `bg-popover`, `ring-edge`, `ring-control-edge`, `ring-field-edge`, `text-ink-muted`, `text-ink-subtle`, `text-title`, `text-body`, `text-meta`, `text-micro`, `text-figure`, `bg-info-soft`, `bg-warning-fill`, `bg-chart-1`…`bg-chart-5`, `shadow-float`, `shadow-overlay`, `ease-out-soft`, `motion-safe:animate-sheet-in-right`, `motion-reduce:animate-fade-quick`

### 4.2 สเกลตัวอักษร (ล็อก)

ต้นแบบใช้สเกลของตัวเองทั้งหมด (ไม่มี `text-xs/sm/base` ของ Tailwind) · ตัวหนังสือพื้นฐานของทั้งแอปคือ 13px

| ใช้กับ | ขนาด / น้ำหนัก / บรรทัด | คลาส |
|---|---|---|
| ตัวเลข KPI | 24px / 500 / 1 · `tabular-nums` · tracking −0.02em (เฉพาะตัวเลข) | `text-figure font-medium tabular-nums tracking-[-0.02em]` |
| ตัวเลขใหญ่กลางกราฟวงกลม/มาตรวัด | 27px / 500 / 1 · tabular-nums · −0.02em | `text-[27px] leading-none font-medium tabular-nums tracking-[-0.02em]` |
| หัวหน้า "ตั้งค่า" (หน้าเดียวที่ต่าง) | 20px / 500 / 30px | `text-[20px] font-medium` |
| หัวเรื่องสถานะว่าง | 16px / 500 | `text-[16px] font-medium` |
| หัวข้อหน้า (h1) · หัวส่วน (h2) · ชื่อในแผงข้าง | 15px / 600 / 24px | `text-title font-semibold` |
| ชื่อกล่องโต้ตอบ / แผงลอย | 15px / 500 / snug | `text-title font-medium leading-snug` |
| ชื่อร้านบนเมนูข้าง | 15px / 600 | `text-title font-semibold` |
| ปุ่ม · เมนูข้าง · ข้อความตาราง · ช่องกรอก · ป้ายช่องกรอก · ชื่อการ์ดกราฟ · เนื้อหา | 13px / 500 (ปุ่ม เมนูที่เลือก ป้ายช่องกรอก ชื่อการ์ด) · 400 (ที่เหลือ) / 20px | `text-body` |
| คำอธิบายใต้หัวข้อหน้า · ชื่อช่อง KPI · เวลา · คำอธิบายย่อย · ชื่อร้านรอง | 12px / 400 (ชื่อช่อง KPI 500) / 20px · `text-ink-muted` | `text-meta text-ink-muted` |
| ปุ่มใน segmented · ชิปสูง 21px | 12px / 500 | `text-meta font-medium` |
| ป้ายสูง 18px · หัวกลุ่มเมนู · หัวกลุ่มผลค้นหา · kbd · แคปซูลนับ | 11px / 500 / 16px | `text-micro font-medium` |
| ตัวเลขบนกระดิ่ง | 10px / 600 / 16px | `text-[10px] leading-4 font-semibold` |
| รหัสอ้างอิง (MS-1403) ในตาราง | 13px / 500 · `font-mono` | `font-mono text-body font-medium` |
| รหัสรอง (SKU MS-DRE-110) | 12px / 400 · `font-mono` · `text-ink-muted` | `font-mono text-meta text-ink-muted` |
| ชื่อสินค้าในกริด | 16px / 500 (ต้นแบบไม่ได้ตั้งขนาด จึงเป็นค่าตั้งต้นของปุ่ม) + ราคา 16/500 tabular | `text-base font-medium` |

### 4.3 ช่อง 2 — ชุดสีเมื่อเลือก `tone: soft` (ออกแบบเพิ่ม)

Marlow มีแค่โทนเทากลาง ชุด `soft` คือพื้นแบบกระดาษอุ่นและลดความต่างของสีลงเล็กน้อยให้สบายตา (ธีมสว่างไม่ขาวจัด ธีมมืดไม่ดำสนิท ตัวหนังสือไม่ดำ/ขาวจัด) **ตรวจความคมชัดแล้วทุกคู่** · แทนค่าเหล่านี้ในข้อ 4.1 (ส่วนอื่นเหมือนเดิม)

| โทเคน | neutral (ค่าเริ่มต้น) | soft | ความคมชัดของ soft |
|---|---|---|---|
| สว่าง `base-100` / `--popover` | `#ffffff` | `#fffdf9` | ตัวหนังสือหลัก 15.8 · รอง 7.3 |
| สว่าง `base-200` (กรอบนอก) | `#f6f6f5` | `#f3f0eb` | ตัวหนังสือเมนู 9.2 |
| สว่าง `base-300` / `secondary` | `#f3f3f2` | `#f0ede7` | ตัวหนังสือรอง 6.3 |
| สว่าง `--page` | `#ffffff` | `#faf8f4` | |
| สว่าง `base-content` / `--ink-muted` / `--ink-subtle` | `#0a0a0a` / `#525252` / `#404040` | `#24211d` / `#5a554e` / `#433f39` | |
| สว่าง `--placeholder` | `#8a8a8a` | `#8c867d` | 3.55 (เท่ากับต้นแบบ) |
| สว่าง `primary` / `primary-content` (ink) | `#1f1f1f` / `#fcfcfc` | `#24211d` / `#fbf9f5` | 15.2 |
| สว่าง `--edge` / `--control-edge` / `--field-edge` | `rgb(0 0 0 / .09 · .14 · .16)` | `rgb(40 30 20 / .10 · .15 · .17)` | |
| สว่าง `accent` (ถ้าใช้น้ำเงินค่าเริ่มต้น) | `#2f6fed` | `#2a63d6` | บนการ์ด 5.36 · ขาวบนสี 5.45 (ค่าเดิม `#2f6fed` บน `#fffdf9` ได้ 4.48 ไม่ผ่าน) |
| มืด `base-100` / `--popover` | `#151515` / `#1a1a1a` | `#1e1d1a` / `#23221e` | ตัวหนังสือหลัก 13.6 · รอง 7.5 |
| มืด `base-200` (กรอบนอก) | `#090909` | `#12110f` | ตัวหนังสือเมนู 11.5 |
| มืด `base-300` / `secondary` | `#202020` | `#2a2824` | ตัวหนังสือรอง 6.5 · สีแบรนด์ 4.55 |
| มืด `--page` | `#0f0f0f` | `#181715` | |
| มืด `base-content` / `--ink-muted` / `--ink-subtle` | `#f5f5f5` / `#b3b3b3` / `#d0d0d0` | `#ebe6dd` / `#b2aca2` / `#cfc9bf` | |
| มืด `--placeholder` | `#7d7d7d` | `#7f796f` | 3.9 |
| มืด `primary` / `primary-content` (ink) | `#f5f5f5` / `#0a0a0a` | `#ebe6dd` / `#181715` | 14.4 |
| มืด `neutral` / `neutral-content` | `#f5f5f5` / `#0f0f0f` | `#ebe6dd` / `#181715` | |
| มืด `--edge` / `--control-edge` / `--field-edge` | `rgb(255 255 255 / .13 · .20 · .20)` | `rgb(255 245 230 / .12 · .19 · .19)` | |
| สถานะ (info/success/warning/error และ `-soft`) | ตามข้อ 4.1 | เหมือนเดิม | |

### 4.4 ความโค้ง ระยะ ขอบ เงา (ล็อก)

| เรื่อง | ค่า |
|---|---|
| การ์ด KPI · การ์ดกราฟ · ตาราง · การ์ดสินค้า · การ์ดบนบอร์ด · คอลัมน์บอร์ด · กล่องโต้ตอบ · แผงลอย · การ์ดตั้งค่า · เมนูลอย select | 12px (`rounded-box`) |
| รายการในการ์ด (กิจกรรม, แถบจัดส่ง) · การ์ดส่วนของฟอร์ม · การ์ดรายละเอียด · กล่องผลค้นหา · กล่องเลือกจำนวน (stepper) · การ์ดแผนในเมนูข้าง · ส่วนย่อยมีกรอบ | 10px (`rounded-[10px]`) |
| ปุ่ม/ช่องกรอก/select สูง 32px · ปุ่มไอคอน · แถบไอคอน · ช่องย่อย (tile) · ไอคอนหัวหน้า · รูปสินค้า · แถวในเมนูลอย | 8px (`rounded-field` / `rounded-lg`) |
| ปุ่มสูง 28px · ป้าย · แถวเมนูข้าง · ปุ่มใน segmented · แคปซูลนับ · แถวผลค้นหา · ตัวเลือกสี · รูปสินค้าเล็ก 28px | 6px (`rounded-selector` / `rounded-md`) |
| checkbox | 5px |
| kbd | 4px |
| แถบสัดส่วน · จุดคำอธิบายกราฟ | 3px |
| รูปคน · จุดสถานะ · สวิตช์ · แถบความคืบหน้าบาง | วงกลม (`rounded-full`) |
| มุมแบบ squircle | ต้นแบบใส่ `[corner-shape:squircle]` บนการ์ด ปุ่ม ป้ายเกือบทุกตัว · ใส่ได้ (เบราว์เซอร์ที่ไม่รองรับจะเป็นมุมมนปกติ) |
| ขอบ | **ใช้ `ring-1 ring-edge` แทน border และแทนเงาทุกที่** (ต้นแบบเขียนเป็น `shadow-[0_0_0_1px]` ซึ่งให้ผลเท่ากัน) · ช่องกรอก/select ใช้ `ring-1 ring-control-edge` (ด้านนอก) · ช่องค้นหา stepper checkbox ใช้ `ring-1 ring-inset ring-field-edge` · เส้นคั่นใช้ `border-edge` |
| เงา | **ไม่มีเงาบนการ์ด/ปุ่ม** · เงามีเฉพาะของที่ลอยทับ: แผงลอยขวา `shadow-overlay` · เมนูลอย select และปุ่มผู้ช่วย `shadow-float` · กล่องโต้ตอบกลางจอ **ไม่มีเงา** (มีแค่ ring + ฉากหลังมืดเบลอ) · การ์ดบนบอร์ดตอน hover ยกขึ้น `shadow-[0_0_0_1px_var(--color-edge),0_4px_12px_-6px_rgb(0_0_0/0.12)]` |
| ระยะห่างหลัก | ขอบเนื้อหา 16px (<768) / 24px (≥768) (`p-4 md:p-6`) · ระหว่างส่วนในหน้า 24px (`gap-6`) · หัวส่วนกับเนื้อหา 12px (`gap-3`) · ระหว่างการ์ดในกริด 12px (KPI) / 16px (การ์ดใหญ่) · ในการ์ด 16px (KPI) / 20px (กราฟ ฟอร์ม) · แผงข้าง 320px `p-5 gap-5` |

## 5. โครงหน้า (shell)

```
┌ ไอคอน 56 ┬ เมนูข้าง 248 ──────┬ พื้นที่เนื้อหา (bg-page) ──────────────────────────────┬ แผงข้าง 320 ┐
│ [■]โลโก้ │ ชื่อร้าน   @handle │ แถบบน h-14 · border-b                                    │ (xl ขึ้นไป  │
│          │ [+ เพิ่มสินค้า]    │  ร้าน / ภาพรวม   [🔍 ค้นหา…      ⌘K]  ส่งออก [+สร้าง] 🔔 ● │  เฉพาะหน้า   │
│ ▣ ภาพรวม │ ▣ ภาพรวม ◀ bg-300 ├──────────────────────────────────────────────────────────┤  ภาพรวม/     │
│ ▤ คำสั่ง │ ร้านค้า            │ [▣] หัวข้อหน้า 15/600              [ปุ่มรอง] [ปุ่มหลัก]  │  รายละเอียด) │
│ ▤ สินค้า │ ▤ คำสั่งซื้อ     4 │     คำอธิบาย 12 ink-muted                                 │  การ์ดร้าน   │
│ ▤ ลูกค้า │   ▸ ร่าง          │ แท็บ / segmented / การ์ด / ตาราง …                        │  ช่องย่อย    │
│ ▤ วิเคราะห์│ ช่องทางขาย        │                                                          │  กำหนดการ    │
│          │ • ร้านออนไลน์    2 │                                                          │              │
│ ✦ ◐ ?   │ [แผน Pro · อัปเกรด]│                                                     (✦)  │              │
└──────────┴───────────────────┴──────────────────────────────────────────────────────────┴──────────────┘
  bg-base-200 ทั้งสองแถบ (เปลี่ยนตามธีม) · border-r border-edge            ปุ่มผู้ช่วยลอยมุมขวาล่าง (ใช้เมื่อจำเป็น)
```

### 5.1 กรอบนอก

- `div.flex.h-dvh.overflow-hidden.bg-base-200.text-base-content` · `html, body` สูง 100% และไม่เลื่อน (เลื่อนเฉพาะ main)
- **ไม่มีแผ่นเนื้อหาลอย** (ต่างจาก ui-cairn): พื้นที่เนื้อหาเต็มความสูง ชิดขอบ พื้น `bg-page` (สว่าง = ขาว, มืด = `#0f0f0f`) แยกจากเมนูด้วยเส้น `border-r border-edge`
- กรอบนอกและเมนู **เปลี่ยนสีตามธีม**: สว่าง `#f6f6f5` · มืด `#090909`

### 5.2 แถบไอคอนและเมนูข้าง

**แถบไอคอน** (ตั้งแต่ 768px): `w-14 flex flex-col items-center gap-1 py-3 border-r border-edge bg-base-200`
- บนสุด: โลโก้ 32px มุม 8px พื้น `accent` ไอคอนขาว · ห่างข้างล่าง 12px (`mb-3`)
- ไอคอนหน้าหลัก 5 ตัว (ภาพรวม คำสั่งซื้อ สินค้า ลูกค้า วิเคราะห์): ปุ่ม 36px (`size-9`) มุม 8px ไอคอน 18px · ปกติ `text-ink-muted hover:bg-base-300 hover:text-base-content` · เลือกอยู่ `bg-base-100 text-base-content ring-1 ring-edge`
- ล่างสุด: ปุ่มไอคอน 32px 3 ตัว (ผู้ช่วย · สลับธีม · ช่วยเหลือ) `text-ink-subtle hover:bg-base-300`
- ปุ่มสลับธีมกดแล้ววน: ตามเครื่อง → สว่าง → มืด

**เมนูข้าง** (ตั้งแต่ 1024px): `w-[248px] border-r border-edge bg-base-200` · ข้างใน `flex h-full flex-col px-3 pt-4 pb-3`
- **หัวเมนู:** ชื่อร้าน 15/600 (ละติน tracking −0.01em) + ชื่อย่อ 12 `text-ink-muted` ชิดขวา
- **ปุ่มสร้างหลัก** เต็มความกว้างใต้หัวเมนู: ปุ่มรอง (`bg-base-100 ring-1 ring-edge`) ไอคอน `plus` + "เพิ่มสินค้า" `mt-3 justify-start`
- **รายการเมนู** `nav.mt-3.flex-1.overflow-y-auto`:
  - แถว `flex h-8 items-center gap-2.5 rounded-md px-2.5 text-body` ไอคอน Lucide 16px
  - ปกติ: `text-ink-subtle hover:bg-base-300 hover:text-base-content`
  - เลือกอยู่: `bg-base-300 font-medium text-base-content` · `aria-current="page"` (**ไม่ใช้สีแบรนด์**)
  - ตัวเลขค้างชิดขวา: `text-meta text-ink-muted tabular-nums` (ไม่มีแคปซูล)
  - **เมนูย่อย** แสดงตลอด (ไม่พับ): `ml-4 h-7 gap-2 px-2 text-body` ไอคอน 14px สีเดียวกับเมนูปกติ
  - **หัวกลุ่ม** (ร้านค้า / ช่องทางขาย / อื่น ๆ): `px-2.5 pb-1.5 text-micro font-medium text-ink-muted` · ละติน = ตัวพิมพ์ใหญ่ `tracking-[0.04em]` · ไทย = ตัวปกติ ไม่เว้นระยะ (ปรับเพื่อภาษาไทย)
  - กลุ่ม "ช่องทางขาย" ใช้ **จุด 6px สีแบรนด์ ความทึบ 70%** แทนไอคอน
- **การ์ดแผนท้ายเมนู:** `mt-3 rounded-[10px] border border-edge p-3` = "แผน Pro" 13/500 + ป้าย "ทดลอง" · แถบความคืบหน้า · "เหลือ 9 วัน" 12 `text-ink-muted` + ลิงก์ "อัปเกรด" สีแบรนด์ · **ใส่พื้น `bg-base-100`** เพื่อให้ลิงก์สีแบรนด์คมชัดพอ (ออกแบบเพิ่ม: ต้นแบบวางบนพื้นเมนู ได้แค่ 4.21:1)

### 5.3 แถบบน

- `header.flex.h-14.shrink-0.items-center.gap-3.border-b.border-edge.px-3.md:px-5` อยู่นิ่ง
- ซ้าย: ปุ่ม `menu` 32px (จอแคบ ดูหัวข้อ 9) → **เส้นทาง (breadcrumb)** `text-body`: ชื่อร้าน `text-ink-muted hover:text-base-content` · `/` `text-ink-muted` · หน้าปัจจุบัน 500 (ซ่อนเมื่อ <640px)
- กลาง: **ช่องค้นหา** `mx-auto w-full max-w-[460px]` สูง 32px (หัวข้อ 6.5) placeholder "ค้นหาคำสั่งซื้อ สินค้า ลูกค้า" + kbd `⌘K` / `Ctrl K` ชิดขวา: `rounded-[4px] bg-page px-1.5 text-micro leading-[18px] text-ink-muted ring-1 ring-edge font-sans` · กดแล้วเปิดผลค้นหาแบบเมนูลง (หัวข้อ 7.1)
- ขวา `flex items-center gap-3` (เรียงจากซ้าย): ปุ่มรอง "ส่งออก" (≥1024px) → **ปุ่มหลักของทั้งระบบ 1 ปุ่ม** (`plus` + "สร้างคำสั่งซื้อ", ≥640px) → กระดิ่ง → รูปโปรไฟล์ 32px
- **กระดิ่ง:** ปุ่มไอคอนไร้กรอบ 32px มุม 8px ไอคอน `bell` 16px · ตัวเลขลอย `-top-1 -right-1`: `min-w-4 h-4 rounded-md bg-accent px-1 text-[10px] leading-4 font-semibold text-accent-content tabular-nums ring-2 ring-page` · `aria-label="แจ้งเตือน, ยังไม่อ่าน 8"` · กดแล้วเปิดแผงลอยขวา (หัวข้อ 7.2)
- **รูปโปรไฟล์:** ปุ่มวงกลม รูป 32px `ring-1 ring-inset ring-edge` · กดแล้วเปิดแผงลอยขวา "โปรไฟล์" (ธีม · สีแบรนด์ · ตั้งค่า · ทีม · การชำระเงิน · ออกจากระบบ)

### 5.4 พื้นที่เนื้อหา

- `div.flex.min-w-0.flex-1.flex-col.bg-page.@container/main` → แถบบน + `main.min-h-0.flex-1` · ใน main เลื่อนได้แนวตั้ง
- หน้าไม่มีแผงข้าง: `div.h-full.overflow-y-auto` → `grid w-full grid-cols-[minmax(0,1fr)] gap-6 p-4 md:p-6 @container` **ไม่จำกัดความกว้างสูงสุด**
- หน้ามีแผงข้าง (ภาพรวม, รายละเอียด): `flex h-full` = เนื้อหา `flex-1 overflow-y-auto` + `aside.w-[320px].shrink-0.overflow-y-auto.border-l.border-edge` (แสดงตั้งแต่ 1280px) ข้างใน `p-5 gap-5`
- **หัวหน้า (page header):** `flex flex-wrap items-center justify-between gap-3`
  - ซ้าย `flex min-w-0 items-center gap-2.5`: (ปุ่มย้อนกลับ 32px แบบรอง ไอคอน `arrow-left` เฉพาะหน้ารายละเอียด) + **ช่องไอคอน** 32px มุม 8px `bg-base-300 text-ink-muted` ไอคอน 16px (ไอคอนเดียวกับเมนู) + h1 15/600 + คำอธิบาย 12 `text-ink-muted` (ตัดด้วย `…`) **1 บรรทัดที่บอกตัวเลขหรือสถานะตอนนี้** (เช่น "404 คำสั่งซื้อ · ต้องจัดส่ง 4", "อัปเดตเมื่อสักครู่", "กด J และ K เพื่อเลื่อนรายการ")
  - ขวา: ปุ่มรอง/ตัวกรองของหน้า + ปุ่มหลักของหน้า (ถ้ามี) · หน้าภาพรวมมีรูปคนซ้อนกัน + ชิป "สด" (จุด `error` 6px)
- หน้าที่มีหน้าย่อยในตัว (ภาพรวม): แท็บลิงก์ใต้หัวหน้า `px-4 pt-3 md:px-6` (หัวข้อ 6.6)

## 6. คอมโพเนนต์

ตัวควบคุมมาตรฐานสูง 32px (ขนาด `-sm` ของ DaisyUI) · ตัวควบคุมรองในแถบเครื่องมือ แผงข้าง และแถวตั้งค่าสูง 28px · **ข้อควรระวัง:** `btn-sm` / `input-sm` ของ DaisyUI ตั้งตัวอักษร 12px ต้องเติม `text-body` (13px) ทุกครั้ง

### 6.1 ปุ่ม

ทุกปุ่ม: `font-medium whitespace-nowrap select-none gap-1.5 transition-[background-color,color,box-shadow,opacity] duration-150` ไอคอน 16px · **hover อยู่ใน `@media (hover:hover)`** (Tailwind v4 ทำให้เอง: จอสัมผัสไม่ค้างสี hover)

| ชนิด | คลาส | ใช้เมื่อ |
|---|---|---|
| หลัก | `btn btn-sm btn-primary h-8 rounded-field px-2.5 text-body font-medium border-0 shadow-none hover:bg-primary/90` | การกระทำหลัก 1 อย่างต่อพื้นที่ ("สร้างคำสั่งซื้อ", "บันทึกการเปลี่ยนแปลง", "อนุมัติการคืน") |
| รอง | `btn btn-sm h-8 rounded-field px-2.5 text-body font-medium bg-base-100 border-0 ring-1 ring-edge shadow-none hover:bg-base-300` | ทุกปุ่มอื่น (ส่งออก, คอลัมน์, ยกเลิก, เปิดคำสั่งซื้อ) |
| รองเล็ก | แบบรอง + `h-7 rounded-selector` | ในแถบเครื่องมือ แผงข้าง แถวตั้งค่า ("ส่งออก" เหนือตาราง, "ดูลูกค้า", "เยี่ยมชม") |
| ไร้กรอบ (ghost) | `btn btn-sm btn-ghost h-7 rounded-selector px-2.5 text-body text-ink-subtle hover:bg-base-300 hover:text-base-content` | การกระทำรอง ("อ่านทั้งหมดแล้ว", "ใช้ภาพวาด") |
| อันตราย | `btn btn-sm h-7 rounded-selector px-2.5 text-body border-0 shadow-none bg-error/8 text-error hover:bg-error/14` · ธีมมืด `bg-error/16 hover:bg-error/22` | ลบ / ปิดถาวร · **ต้องมีกล่องยืนยันเสมอ** |
| ไอคอน | `btn btn-sm btn-ghost btn-square size-8 rounded-field text-ink-subtle hover:bg-base-300 hover:text-base-content` | กระดิ่ง, ปุ่มปิด, เมนู |
| ไอคอนมีกรอบ | แบบรอง + `size-8 p-0` | ปุ่มย้อนกลับในหัวหน้า |
| ⋯ ในแถว | `grid size-7 place-items-center rounded-field text-ink-muted hover:bg-base-300 hover:text-base-content` ไอคอน `ellipsis` 16px | ท้ายแถวรายการ `aria-label="ตัวเลือกของ MS-1403"` |
| ลิงก์ | `text-meta font-medium text-accent hover:underline` | หัวการ์ด ("เปิดคลังสินค้า") · บน `base-100` เท่านั้น |
| ปิดใช้ (disabled) | ทุกชนิด: `disabled:pointer-events-none disabled:opacity-50` · กำลังทำงาน: `aria-disabled:cursor-progress` | |

- ข้อความบนปุ่มขึ้นต้นด้วยกริยา ("สร้างคำสั่งซื้อ", "ซิงก์ทั้งหมด", "อนุมัติการคืน") · ไอคอนนำหน้า 16px ใส่เกือบทุกปุ่ม
- ห้ามมีปุ่มหลักมากกว่า 1 ปุ่มในการ์ด/ส่วนเดียวกัน · ปุ่มคู่ในกล่องโต้ตอบ: ยกเลิก (รอง) ซ้าย · ยืนยัน (หลัก/อันตราย) ขวา

### 6.2 การ์ด

- **การ์ดมาตรฐาน:** `rounded-box bg-base-100 ring-1 ring-edge` ไม่มีเงา ไม่มี border
- **การ์ดกราฟ (figure):** `grid gap-4 p-5` · หัว (`figcaption`) `flex items-start justify-between gap-3` = ชื่อ 13/500 + คำอธิบาย 12 `text-ink-muted` (`grid gap-0.5`) · ขวา: ลิงก์สีแบรนด์หรือ segmented
- **การ์ดส่วนของฟอร์ม/รายละเอียด:** `rounded-[10px] bg-base-100 ring-1 ring-edge p-5 grid gap-4` · หัว h2 15/600
- **การ์ดรายการ:** `rounded-[10px] bg-base-100 ring-1 ring-edge overflow-hidden divide-y divide-edge`
- **ช่องย่อย (tile):** `rounded-lg bg-base-300 p-3` = ชื่อ 12 `text-ink-muted` + ค่า 13/500 (หรือ 15/600 tabular สำหรับตัวเลข) · ใช้ในแผงข้างและหัวรายละเอียด เรียง `grid grid-cols-2 gap-2` (หรือ `@3xl:grid-cols-4 gap-3`)
- **ส่วนย่อยมีกรอบ:** `rounded-[10px] border border-edge p-4 grid gap-3` · หัวเล็ก 12/500 `text-ink-muted` (ละติน ตัวพิมพ์ใหญ่ tracking 0.04em · ไทย ตัวปกติ)
- **การ์ดในแผงข้าง (ร้าน):** ภาพปก `h-28 rounded-[10px] ring-1 ring-edge` → โลโก้ 64px มุม 12px `ring-2 ring-page -mt-12` → ชื่อ 15/600 + ป้ายสถานะ → ลิงก์ 13 `text-ink-muted` → ปุ่มรองเล็ก 3 ปุ่ม `grid grid-cols-3 gap-2` → ช่องย่อย 2 ช่อง → ช่องเป้าหมาย (ชื่อ + % + แถบความคืบหน้า + "฿8,997 จาก ฿65,000") → "กำหนดการ" (ไอคอนในช่อง 36px มุม 8px พื้นสถานะอ่อน + ชื่อ 13/500 + เวลา 12)

### 6.3 แถว KPI

- `grid gap-3 @2xl:grid-cols-3` (หน้าภาพรวม 3 ช่อง) · `@2xl:grid-cols-4` (หน้าวิเคราะห์) · **แต่ละช่องเป็นการ์ดแยก** (ไม่ใช่แถบเส้นคั่นแบบ ui-cairn)
- แต่ละช่อง `rounded-box bg-base-100 ring-1 ring-edge p-4 grid gap-2`:
  - ชื่อ 12/500 `text-ink-muted`
  - แถวกลาง `flex items-end justify-between gap-3`: ตัวเลข `text-figure` 24/500 tabular · ขวา sparkline 80×28 เส้น 2px สี `chart-1` ไม่มีแกน
  - แถวล่าง `flex items-center gap-1 text-meta`: ค่าเปลี่ยนแปลง 12/500 tabular + ไอคอน `arrow-up-right` / `arrow-down-right` 14px สี `text-success` / `text-error` (มีคำว่า "เพิ่มขึ้น/ลดลง" แบบ `sr-only`) + "เทียบช่วงก่อน" `text-ink-muted`
- เหนือแถว KPI: หัวส่วน 15/600 ซ้าย + segmented ช่วงเวลา ขวา (7 วัน / 30 วัน / 90 วัน)

### 6.4 ชิปและป้าย

| ชนิด | คลาส |
|---|---|
| ป้ายสถานะ (สูง 18) | `inline-flex h-[18px] items-center gap-1.5 rounded-selector px-1.5 text-micro font-medium` + จุด `size-1.5 rounded-full` + สีตามความหมาย |
| สีความหมาย | ข้อมูล/ใหม่ `bg-info-soft text-info` จุด `bg-info` · ดี/ชำระแล้ว `bg-success-soft text-success` จุด `bg-success` · ต้องดู/รอ `bg-warning-soft text-warning` จุด `bg-warning-fill` · ปัญหา/หมด `bg-error-soft text-error` จุด `bg-error` · กลาง `bg-base-300 text-base-content` (ไม่มีจุด) |
| ชิปใหญ่ (สูง 21) | `h-[21px] rounded-selector px-2 text-meta font-medium` · แบบมีกรอบ `ring-1 ring-inset ring-edge` (ชิป "สด" จุด `bg-error`) |
| สถานะแบบตัวหนังสือ (ไม่มีพื้น) | `h-[18px] gap-1.5 text-meta font-normal text-ink-subtle` + จุด 6px สีสถานะ · ใช้ในคอลัมน์ "การชำระเงิน" และ "สถานะสต็อก" |
| แคปซูลนับในแท็บ | `rounded-selector px-1.5 text-micro leading-[18px] tabular-nums` · ปกติ `bg-base-300 text-ink-muted` · แท็บที่เลือก `bg-neutral text-neutral-content` |
| แคปซูลนับในคอลัมน์บอร์ด | `h-[18px] min-w-[18px] rounded-selector px-1 text-micro font-medium tabular-nums bg-base-100 text-ink-subtle ring-1 ring-edge` |
| ป้ายจำนวน (เช่น "95 ชิ้น", "8 ล่าสุด") | ป้ายสูง 18 สีกลาง `bg-base-300 text-base-content` |

### 6.5 ช่องกรอก

| ชนิด | คลาส / ค่า |
|---|---|
| ช่องข้อความ | `input input-sm h-8 w-full rounded-field px-2.5 text-body bg-base-100 border-0 ring-1 ring-control-edge hover:ring-inset hover:ring-base-content/15 aria-invalid:ring-error/60 disabled:opacity-50 disabled:cursor-not-allowed` · โฟกัส = วงแหวน 1px สีแบรนด์ (กฎใน `@layer base`) |
| ช่องค้นหา | กรอบ `flex h-8 items-center gap-2 rounded-field px-2.5 text-body bg-base-100 ring-1 ring-inset ring-field-edge hover:ring-base-content/25 has-[input:focus-visible]:ring-accent` + ไอคอน `search` 16px `text-ink-muted` + `input` ไร้กรอบ `bg-transparent outline-none` · กว้าง `max-w-[260px]` เหนือตาราง / `max-w-[280px]` เหนือกริดสินค้า / 256px ในหน้าตั้งค่า |
| select | ปุ่ม `flex h-8 w-full items-center justify-between gap-2 rounded-field px-2.5 text-body bg-base-100 ring-1 ring-control-edge hover:ring-inset hover:ring-base-content/15` + `chevron-down` 16px `text-ink-muted` · ยังไม่เลือก = `text-ink-muted` |
| เมนูลอยของ select | CDK Overlay `min-w-[max(ความกว้างปุ่ม,160px)] max-h-80 overflow-hidden rounded-box bg-popover ring-1 ring-edge shadow-float p-1 motion-safe:animate-pop-in motion-reduce:animate-fade-quick` · ตัวเลือก `relative flex rounded-lg py-1.5 pr-8 pl-2.5 text-body` ชี้อยู่ `bg-base-300` · ที่เลือกอยู่มีเครื่องหมายถูก 16px ชิดขวา (`absolute right-2.5`) · ปิดใช้ `opacity-50` |
| กล่องเลือกจำนวน (stepper) | `inline-flex h-9 overflow-hidden rounded-[10px] bg-base-100 ring-1 ring-inset ring-field-edge focus-within:ring-accent` = ปุ่ม `−` / `+` สี่เหลี่ยม 36px ไอคอน 14px `text-ink-muted hover:bg-base-content/5 active:bg-base-content/8 disabled:opacity-40` + ตัวเลข 13/500 กลาง tabular |
| สวิตช์ | `toggle toggle-sm w-[34px]` = 34×20 (ตรวจในเบราว์เซอร์แล้ว: `toggle-sm` ได้ 33×20 จึงเติมความกว้าง) `p-[3px]` · ปิด `bg-base-content/15 hover:bg-base-content/20` · เปิด `bg-primary` · ปุ่มกลม 14px ขาว เงา `0 1px 2px rgb(0 0 0/.2)` เลื่อน 14px `duration-150 ease-out` · ธีมมืดตอนเปิดปุ่มกลมใช้ `primary-content` |
| checkbox | `checkbox checkbox-xs rounded-[5px]` = 16px (ตรวจในเบราว์เซอร์แล้ว: `checkbox` เปล่าได้ 24px) · ขอบ `ring-1 ring-inset ring-field-edge hover:ring-base-content/35` · เลือก/ครึ่ง = `bg-primary text-primary-content` |
| ป้ายช่องกรอก | 13/500 อยู่เหนือช่อง ห่าง 6px (`grid gap-1.5`) · ต้นแบบใช้ `leading-none` → **ใช้ `leading-5` (20px)** (ปรับเพื่อภาษาไทย) |
| คำอธิบาย/ข้อผิดพลาด | 12px ใต้ช่อง `text-ink-muted` · ผิด = `text-error` + `aria-invalid` (ring `error/60`) |
| ตัวเลือกสี | สี่เหลี่ยม 28px มุม 6px `ring-1 ring-edge` เรียง `flex flex-wrap gap-2` · ที่เลือกอยู่ `ring-2 ring-accent` (`role="radio"` + `aria-checked`) |
| ช่องพิมพ์ยืนยัน | ช่องข้อความ + ป้าย "พิมพ์ **<ชื่อ>** เพื่อยืนยัน" · ปุ่มยืนยันปิดใช้จนพิมพ์ตรง (หัวข้อ 7.3) |

### 6.6 แท็บและ segmented

- **แท็บกรองพร้อมจำนวน** (เหนือตาราง): กลุ่ม `flex gap-1 overflow-x-auto border-b border-edge` · แท็บ `-mb-px inline-flex h-9 items-center gap-1.5 border-b-2 px-2.5 text-body font-medium` ปกติ `border-transparent text-ink-muted hover:text-base-content` · เลือกอยู่ `border-base-content text-base-content` · ทุกแท็บมีแคปซูลนับ (6.4) · `role="tablist"` · บนมือถือเลื่อนแนวนอนได้
- **แท็บลิงก์หน้าย่อย** (ภาพรวม: สรุป / คำสั่งซื้อ / สินค้า / ลูกค้า / กิจกรรม): `h-9 border-b-2 px-3 text-body leading-9` แบบเดียวกันแต่ไม่มีตัวนับ · **ต้องใส่ `overflow-x-auto`** (ออกแบบเพิ่ม: ต้นแบบไม่ได้ใส่ จึงล้นออกนอกจอ 53px ที่ 375px)
- **segmented** (ช่วงเวลา / ตัวกรอง / สถานะ / ธีม): ราง `inline-flex h-7 items-center gap-0.5 rounded-field bg-base-300 p-0.5` · ปุ่ม `relative h-6 px-2 rounded-selector text-meta font-medium text-ink-muted hover:text-base-content` · เลือกอยู่ `text-base-content` + แผ่นรองด้านหลัง `absolute inset-0 rounded-selector bg-base-100 ring-1 ring-edge` (ธีมมืด `bg-base-content/12`) · ใช้ในฟอร์มแบบเต็มความกว้างได้ (`flex w-full [&>button]:flex-1`)
- **segmented ไอคอน** (สลับมุมมองตาราง/กริด): ราง `p-0.5 rounded-field bg-base-300` · ปุ่ม 28px มุม 6px ไอคอน 16px · เลือกอยู่ `bg-base-100 ring-1 ring-edge`

### 6.7 ตาราง

- อยู่ในการ์ด `relative overflow-x-auto rounded-box bg-base-100 ring-1 ring-edge` · `table.w-full.border-collapse.text-body` · จอแคบเลื่อนแนวนอนในการ์ด
- แถวเครื่องมือเหนือตาราง `flex flex-wrap items-center gap-2`: ช่องค้นหา 260px (ซ้าย) · ขวา (`ml-auto`): ปุ่มรองเล็ก "ส่งออก" (`download`) + ปุ่มรอง "คอลัมน์" (`columns-3`, เลือกคอลัมน์ที่แสดง จำไว้ในเครื่อง)
- หัวตาราง `tr.border-b.border-edge` · `th.h-9.px-3.text-meta.font-medium.text-ink-subtle.whitespace-nowrap.first:pl-4.last:pr-4` · คอลัมน์ที่เรียงได้เป็นปุ่ม `-mx-1.5 inline-flex items-center gap-1 rounded-selector px-1.5 py-0.5 hover:bg-base-300 hover:text-base-content` + ไอคอน `chevrons-up-down` 14px ความทึบ 50% · กำลังเรียง: `arrow-up`/`arrow-down` 14px + ชื่อ `text-base-content` · คอลัมน์ตัวเลขชิดขวา (ไอคอนอยู่ซ้ายชื่อ)
- แถว `border-b border-edge/60 last:border-b-0 hover:bg-base-300/50 data-[state=selected]:bg-base-300/70 cursor-pointer transition-colors` · `td.px-3.py-2.5.leading-5.align-middle.first:pl-4.last:pr-4` · แถวสูง 41px (มีรูป 36px = 62px)
- คอลัมน์แรก checkbox (44px) · รหัส `font-mono text-body font-medium` · วันที่ `text-ink-muted tabular-nums` · ชื่อลูกค้า 500 · ตัวเลข/เงิน ชิดขวา `font-medium tabular-nums` · สถานะการชำระเงิน = สถานะแบบตัวหนังสือ · สถานะงาน = ป้ายสถานะ
- สินค้าในแถว: รูป 36px มุม 8px `ring-1 ring-edge` + ชื่อ 500 + SKU `font-mono text-meta text-ink-muted`
- แถบสต็อกในแถว: ราง `h-1.5 w-24 rounded-full bg-base-300` · เติม `bg-base-content` (หมด = `bg-error`, ต่ำ = `bg-warning-fill`) · ขีดจุดสั่งซื้อใหม่ `w-[1.5px] bg-base-content/50` · ตัวเลข 13/500 tabular
- เนื้อตารางจางเข้า `0.24s ease-out` ตอนโหลด/เปลี่ยนหน้า
- **คลิกที่ใดก็ได้ในแถว → ไปหน้ารายละเอียด** (หัวข้อ 7.4) · checkbox และปุ่มในแถวไม่ส่งต่อการคลิก
- ไม่มีแถบสลับสี (zebra)
- **ตัวแบ่งหน้า** ใต้ตาราง `nav.flex.flex-wrap.items-center.justify-between.gap-3`: ซ้าย "**1–12** จาก 404" 13 `text-ink-muted tabular-nums` (ช่วงเป็น `text-base-content`) · ขวา: "ก่อนหน้า" / "ถัดไป" (`h-8 min-w-8 rounded-field px-2 text-body font-medium hover:bg-base-300 disabled:opacity-40` + chevron) · เลขหน้า 32px · หน้าปัจจุบัน พื้น `bg-primary text-primary-content` (แผ่นรองเลื่อนตาม) · `…` · จอ <640px เหลือปุ่มลูกศรสองปุ่ม + "1" ตรงกลาง (ป้าย "ก่อนหน้า/ถัดไป" เป็น `sr-only`)

### 6.8 รายการและฟีดกิจกรรม

- **ฟีดกิจกรรม** (การ์ดรายการ `rounded-[10px]` + segmented ตัวกรอง ทั้งหมด / คำสั่งซื้อ / สต็อก / การคืน ที่หัวส่วน): แถว `li.flex.items-center.gap-1.pr-2` = ลิงก์ `flex flex-1 items-center gap-3 px-4 py-3 hover:bg-base-300` (รูปคน 32px **หรือ** ช่องไอคอน 32px มุม 8px พื้นสถานะอ่อน + ไอคอนสีสถานะ) → ข้อความ 13 มีส่วนสำคัญ 500 (ชื่อคน, รหัส, สินค้า) + เวลา 12 `text-ink-muted` → ป้ายสถานะ → ปุ่ม ⋯ 28px
- **แถบงานค้าง** (จัดส่ง 4 ขั้น): การ์ดรายการ `grid divide-y @xl:grid-cols-4 @xl:divide-x @xl:divide-y-0` · แต่ละช่องเป็นลิงก์ `flex items-center gap-3 px-3.5 py-3 hover:bg-base-300` = วงแหวนความคืบหน้า 32px มีตัวเลขกลาง + ชื่อ 13/500 + "เก่าสุด เมื่อวาน" 12 `text-ink-muted` + รูปคนซ้อน 20px · หัวส่วนขวามี "งานค้าง 12" 12 `text-ink-muted` + ไอคอน `clock` 14px
- **รายการในการ์ด** (สินค้าต่ำกว่าจุดสั่งซื้อ): แถว `flex items-center gap-2.5 py-1` = รูป 28px มุม 6px + ชื่อ 13 ตัด `…` + ป้ายสถานะ
- **รายการเลือกได้** (สัดส่วนสต็อก): ปุ่ม `grid w-full grid-cols-[10px_1fr_auto] items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-base-300`
- **ไทม์ไลน์** (หน้ารายละเอียด): `ol.relative.flex.flex-col.gap-8` เส้นแนวตั้ง `w-px bg-edge` ที่ `left-[11px]` · แต่ละจุด `grid grid-cols-[24px_1fr] gap-x-3.5` = วงกลม 24px `ring-1 ring-edge bg-base-100` ไอคอน 14px → เวลา 12 `text-ink-muted tabular-nums` → หัวข้อ 13/500 → รายละเอียด 13 `text-ink-muted leading-relaxed`
- **รายการสินค้าในคำสั่งซื้อ:** แถว `flex items-center gap-3 px-4 py-3` = รูป 40px มุม 6px + ชื่อ 13/500 + "สี · ไซซ์ · SKU" 12 `text-ink-muted` + "8 × ฿102.30" 13 `text-ink-muted tabular-nums` + ยอด `w-24 text-right` 13/500 · ท้ายการ์ด `dl.grid.gap-1.5.border-t.border-edge.bg-base-300/40.px-4.py-3` (ยอดรวมย่อย · ค่าส่ง · ภาษี `text-ink-muted` · รวม 500)
- **รายการคุณสมบัติ** (แผงข้าง): `dl.grid.grid-cols-[auto_1fr].gap-x-4.gap-y-1.5.text-body` ชื่อ `text-ink-muted` · ค่าชิดขวา · รหัสติดตามพัสดุ `font-mono`

### 6.9 ความคืบหน้า รูปคน กราฟ

- **แถบความคืบหน้า:** ราง `h-1 rounded-full bg-base-content/10` · เติม `bg-base-content`
- **แถบสัดส่วน** (ยอดขายตามช่องทาง): ราง `relative h-2 rounded-[3px] bg-base-300` · เติม `bg-chart-1 rounded-[3px]` · ขีดเป้าหมาย `w-px bg-base-content/50` ยื่นบนล่าง 2px · หัวแถว `flex justify-between text-body` ชื่อ 500 + ค่า `text-ink-muted tabular-nums`
- **วงแหวนความคืบหน้า** 32px ตัวเลข 500 อยู่กลาง (แถบงานค้าง)
- **รูปคน** วงกลม 20 / 24 / 28 / 32 / 36 / 44 / 56px · `ring-1 ring-inset ring-edge` · ซ้อนกัน `-space-x-2` ขอบ `ring-2 ring-base-100` · เกินแสดง "+1" วงกลม `bg-ink-muted/20 text-micro font-medium text-ink-subtle`
- **กราฟ (ECharts):** ไม่มีกรอบ · เส้นตารางทึบ 1px สี `edge` (ไม่เป็นเส้นประ) · ตัวอักษรแกน 12px `ink-subtle` · คำอธิบายชุดข้อมูลเป็นสี่เหลี่ยม 8px มุม 3px + 12px `text-ink-muted` เรียงแนวนอน `gap-x-4` อยู่ใต้หัวการ์ด · เส้นหนา 2px · พื้นใต้เส้นไล่สีชุดนั้นจาก 14% ลงไป 2% · ชุดที่ 1 = `chart-1` (แบรนด์) ชุดเทียบ (ช่วงก่อน) = `chart-4` · **ECharts อ่าน `color-mix()` ไม่ได้** ให้ส่งค่าเป็น hex: สว่าง `chart-1…5` = `#2f6fed #86aff9 #183f8d #b3cefd #081f4c` · มืด = `#5b8def #9ebef9 #33528e #c2d7fc #182a4d` (วัดจากต้นแบบ) · ถ้าเปลี่ยนสีแบรนด์ ให้อ่านค่าจริงตอนรันด้วย `getComputedStyle(el).backgroundColor` ของ element ทดสอบที่ใส่ `bg-chart-N` แล้วส่งให้ ECharts และอ่านใหม่เมื่อสลับธีม · กราฟวงกลม/heatmap ใช้เฉดไล่ `chart-1…5` · แท่งมุมบนมน 4px · จุดที่ชี้อยู่ขยายเข้า `0.22s ease-out-soft` · **ทุกกราฟมีตารางข้อมูล `sr-only` ต่อท้าย พร้อม `<caption>` 1 ประโยค**

### 6.10 สถานะว่าง กำลังโหลด แจ้งเตือน

- **ว่าง:** กลางพื้นที่ `grid min-h-[max(360px,calc(100dvh-230px))] place-items-center` → `flex flex-col items-center gap-4 px-6 py-10 text-center` · ภาพประกอบ SVG 200×140 เป็นหน้าจอ/เอกสารจำลองสีเทา มีวงรีเงาบาง ๆ ด้านล่าง · หัวข้อ 16/500 ("ยังไม่มีคำสั่งซื้อ") · คำอธิบาย 13 `text-ink-muted leading-normal text-pretty max-w-[38ch]` บอก **ว่าข้อมูลจะมาจากไหนและไปโผล่ที่ไหน** ("เมื่อลูกค้าชำระเงิน หรือคุณสร้างคำสั่งซื้อเอง จะขึ้นที่นี่และในคิวจัดส่ง") · ปุ่มหลัก + ปุ่มรอง (`mt-1 gap-2`) · คำอธิบายใต้หัวหน้าเปลี่ยนเป็น "ยังไม่มีคำสั่งซื้อ"
- **แถบแจ้งทั้งหน้า:** อยู่ใต้แถบบน เต็มความกว้าง `flex justify-between gap-3 border-b border-edge bg-info-soft px-4 py-2 text-meta text-info md:px-6` + ปุ่มการกระทำชิดขวา `font-medium underline-offset-4 hover:underline`
- **กำลังโหลด:** skeleton รูปทรงเดียวกับของจริง `bg-base-300 motion-safe:animate-skeleton` (ความทึบลงไป 55% วน 1.6s · ผู้ใช้ที่ลดการเคลื่อนไหวเห็นเป็นแถบนิ่ง) · ห้ามใช้วงหมุนกลางจอสำหรับทั้งหน้า
- **toast** (ประมาณ): ต้นแบบมีชุดแอนิเมชัน toast (เข้า: จาง + เลื่อนขึ้น 12px + ย่อ 0.98 · ออก: ปัดไปขวา 24px) แต่ไม่ได้เห็นตัวจริง · ใช้ service + ตำแหน่งตาม Tech-Stack (`toast-top toast-end`) หน้าตาเป็นการ์ด `rounded-box bg-popover ring-1 ring-edge shadow-float px-4 py-3` ข้อความ 13 ไอคอน 16px สีตามความหมาย ปุ่มปิดไอคอน

## 7. รูปแบบการใช้งาน (พฤติกรรมที่ทำให้เป็น Marlow)

### 7.1 ค้นหาและคำสั่ง (⌘K / Ctrl+K) — เมนูลงจากช่องค้นหา

- เปิดจาก: คลิกช่องค้นหาบนแถบบน · คีย์ `Ctrl+K` / `⌘K` (โฟกัสช่องค้นหาแล้วเปิดผล)
- **จับคีย์ด้วย `event.code === 'KeyK'` และ (`ctrlKey` || `metaKey`)** ห้ามใช้ `event.key === 'k'` (แป้นพิมพ์ไทยเปิดอยู่ `key` จะเป็นตัวไทย คีย์ลัดไม่ทำงาน) และต้อง `preventDefault()`
- ช่องค้นหาเป็น `role="combobox"` `aria-expanded` `aria-controls` → ผลเป็นแผงลอย **ใต้ช่องค้นหา** (ไม่ใช่กลางจอ): `absolute top-full left-1/2 -translate-x-1/2 mt-2 w-[min(560px,calc(100vw-24px))] overflow-hidden rounded-[10px] bg-popover ring-1 ring-edge` ไม่มีฉากหลัง
- แถวบน `flex items-center gap-1 border-b border-edge p-2`: ปุ่มขอบเขต ทั้งหมด / คำสั่งซื้อ / สินค้า / ลูกค้า (`h-7 rounded-selector px-2.5 text-body` ที่เลือก `bg-base-300 font-medium` อื่น `text-ink-muted hover:bg-base-300`) + คำแนะนำชิดขวา 11px `text-ink-muted` "↑↓ เลื่อน · ↵ เปิด · esc ปิด" (≥640px)
- รายการ `max-h-[min(420px,60vh)] overflow-y-auto p-1.5` · หัวกลุ่ม `px-2.5 pb-1 text-micro font-medium text-ink-muted` (ละติน = ตัวพิมพ์ใหญ่ tracking 0.04em · ไทย = ตัวปกติ: "ไปที่", "คำสั่ง") · รายการ `flex h-9 items-center gap-2.5 rounded-selector px-2.5 text-body` ไอคอน 16px `text-ink-muted` ในช่อง 24px · รายการที่ชี้อยู่ `bg-base-300`
- ไม่ได้พิมพ์: แสดง "ไปที่" (หน้าหลัก 5 หน้า) + "คำสั่ง" (สร้างคำสั่งซื้อ, เพิ่มสินค้า) · พิมพ์แล้ว: ผลตามขอบเขต
- ทำด้วย `@angular/aria` combobox + listbox + CDK Overlay (ลูกศรเลื่อน, Enter เปิด, Esc ปิดและคืนโฟกัส)
- **คีย์ลัดตัวอักษรเดียว** (J / K เลื่อนรายการ) ทำงานเฉพาะตอนโฟกัส **ไม่ได้** อยู่ในช่องกรอก และต้องบอกในคำอธิบายของหน้านั้น ("กด J และ K เพื่อเลื่อนรายการ") · หน้าช่วยเหลือมีส่วน "คีย์ลัด"

### 7.2 แผงลอยขวา (sheet) — แจ้งเตือนและโปรไฟล์

- ใช้กับ: **แจ้งเตือน** (กระดิ่ง) และ **โปรไฟล์** (รูปคนบนแถบบน) · **ไม่ใช้กับรายละเอียดของแถว** (ไปเป็นหน้า ดู 7.4)
- CDK Dialog (ดักโฟกัสในแผง · `Esc` ปิด · คืนโฟกัสให้ปุ่มที่เปิด) · `role="dialog"`
- ตำแหน่ง: `fixed inset-y-2 right-2 w-[calc(100vw-16px)] max-w-[420px]` (ห่างขอบจอ 8px ทุกด้าน) · `rounded-box bg-base-100 ring-1 ring-edge shadow-overlay` · ฉากหลัง `bg-black/30` (ธีมมืด `bg-black/60`) `motion-safe:animate-fade-in` · แผงเลื่อนเข้า `motion-safe:animate-sheet-in-right` (0.26s) ออก `motion-safe:animate-sheet-out-right` (0.18s) · ผู้ใช้ที่ลดการเคลื่อนไหว: แผงและฉากหลัง `motion-reduce:animate-fade-quick` (จางอย่างเดียว 0.15s)
- หัว `flex items-start justify-between gap-4 px-5 pt-5 pb-3`: ชื่อ 15/500 + คำอธิบาย 13 `text-ink-muted leading-relaxed` ("ยังไม่อ่าน 8") + ปุ่มปิด `x` 32px · เนื้อ `flex-1 overflow-y-auto px-5 pb-5`
- **แจ้งเตือน:** แถวบน = ป้ายกลาง "ล่าสุด 8" + ปุ่ม ghost "อ่านทั้งหมดแล้ว" (`check-check`) · รายการ `grid gap-0.5` แต่ละแถวเป็นปุ่ม `flex items-start gap-3 rounded-lg px-2.5 py-2.5 text-left hover:bg-base-300` = ช่องไอคอน 32px พื้นสถานะอ่อน → ข้อความ 13/500 (ตัดได้ 2 บรรทัด) + เวลา 12 `text-ink-muted` → จุด 8px `bg-accent` ถ้ายังไม่อ่าน · ท้ายรายการ: ปุ่ม "ตั้งค่าการแจ้งเตือน"
- **โปรไฟล์:** การ์ด `rounded-[10px] bg-base-300 p-4 flex gap-4` (รูป 56px + ชื่อ 15/600 + อีเมล 12 + "เจ้าของ · ร้าน · แผน" 12) → หัวเล็ก "รูปแบบ" (ไอคอน `palette` 14px) + การ์ดเลือกธีม 3 ใบ `grid grid-cols-3 gap-2` (`flex flex-col items-center gap-1.5 rounded-lg py-3 text-meta font-medium` ไอคอน `sun`/`moon`/`monitor` 16px · ที่เลือก `bg-base-100 ring-2 ring-accent` · อื่น `ring-1 ring-edge text-ink-muted hover:bg-base-300`) + ตัวเลือกสีแบรนด์ (สี่เหลี่ยม 32px มุม 8px ที่เลือก `ring-2 ring-base-content ring-offset-2 ring-offset-base-100` + เครื่องหมายถูกขาว) → เมนู `grid gap-0.5` แถว `flex items-center gap-3 rounded-lg px-3 py-2.5 text-body hover:bg-base-300` ไอคอน 16px `text-ink-muted` (ตั้งค่า · ทีม · การชำระเงิน · การเชื่อมต่อ) → "ออกจากระบบ" สี `text-error`
- บนมือถือ: แผงกว้างเต็มจอลบ 16px (ค่าเดียวกัน `w-[calc(100vw-16px)]`)

### 7.3 กล่องโต้ตอบกลางจอ (dialog) — ฟอร์มสร้างและการยืนยัน

- ใช้กับ: **ฟอร์มสร้างสั้น ๆ** (สร้างคำสั่งซื้อ, สร้างโค้ดส่วนลด, เชิญคน) และ **กล่องยืนยัน**
- CDK Dialog · ตำแหน่งกลางจอ `w-[calc(100vw-32px)] max-h-[calc(100dvh-48px)] overflow-y-auto` · กว้าง **480px** (ฟอร์ม) / **400px** (ยืนยัน) · `rounded-box bg-base-100 ring-1 ring-edge p-5 sm:p-6 grid gap-4` **ไม่มีเงา** · ฉากหลัง `bg-black/40 backdrop-blur-[2px]` (ธีมมืด `bg-black/60`) · เข้า `motion-safe:animate-dialog-in` (0.22s: เลื่อนขึ้น 8px + ขยายจาก 0.97) ออก `motion-safe:animate-dialog-out` (0.14s) · ลดการเคลื่อนไหว: `motion-reduce:animate-fade-quick`
- หัว `grid gap-1.5 pr-8`: ชื่อ 15/500 + คำอธิบาย 13 `text-ink-muted leading-relaxed` (บอกผลที่ตามมา: "เพิ่มคำสั่งซื้อที่รับทางโทรศัพท์ ข้อความ หรือหน้าร้าน จะเข้าคิวจัดส่งทันที") · ปุ่มปิด `x` 28px มุม 6px `absolute top-3.5 right-3.5`
- ฟอร์ม `grid gap-4` (ช่องคู่ใช้ `grid grid-cols-2 gap-3`) · ช่องแรกถูกโฟกัสทันที
- ท้าย `mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end`: (ยอดรวม 13 `text-ink-muted mr-auto`) "ยกเลิก" (รอง) + "สร้างคำสั่งซื้อ" (หลัก) · **ปุ่มยืนยันปิดใช้จนกว่าช่องที่บังคับจะครบ** (`opacity-50`)
- URL บอกว่าเปิดอะไรอยู่ (`/orders?new=1`) เพื่อกดย้อนกลับ/ส่งลิงก์ได้
- **ยืนยันการลบแบบพิมพ์ชื่อ:** หัว "ลบ Marlow Studio?" + คำอธิบายผลที่ตามมา → ป้าย "พิมพ์ **Marlow Studio** เพื่อยืนยัน" + ช่องข้อความ → "ยกเลิก" (รอง) + ปุ่มอันตราย "ลบร้าน" **ปิดใช้ (`opacity-50 pointer-events-none`) จนพิมพ์ตรงทุกตัว** · ใช้กับการกระทำที่กระทบทั้งระบบ · การลบรายการเดียวใช้กล่องยืนยันธรรมดา (ไม่ต้องพิมพ์)

### 7.4 หน้ารายละเอียด — คลิกแถวแล้วไปหน้าใหม่

- คลิกแถวในตาราง/การ์ดในกริด/รายการ → **เปลี่ยนหน้า** ไปที่ `/<ชนิด>/<id>` (เช่น `/orders/o1403`, `/products/p1`, `/customers/c1`) · เส้นทางบนแถบบนยาวขึ้น ("ร้าน / คำสั่งซื้อ / MS-1403")
- หัวหน้า: ปุ่มย้อนกลับ 32px + ช่องไอคอน + h1 (รหัส + ป้ายสถานะ) + คำอธิบาย ("สั่งเมื่อ 7 ธ.ค. 20:55 · ขายส่ง") · ขวา: ปุ่มหลัก 1 ปุ่ม = ขั้นต่อไปของงาน ("ทำเครื่องหมายว่าแพ็กแล้ว", "บันทึกการเปลี่ยนแปลง")
- เนื้อหา: ส่วน `section.grid.gap-3` = หัวส่วน 15/600 + การ์ด (รายการ · ไทม์ไลน์ · ประวัติ)
- แผงข้าง 320px (≥1280px): ส่วนคั่นด้วย `border-t border-edge pt-5` · ส่วนแรก (ลูกค้า) = รูป 36px + ชื่อ 13/500 + อีเมล 12 → ที่อยู่/อีเมลพร้อมไอคอน 16px → ปุ่มรองเล็กเต็มความกว้าง "ดูลูกค้า" · ส่วนถัดไป = รายการคุณสมบัติ (6.8) + ปุ่มรองเล็ก
- ต่ำกว่า 1280px แผงข้างหายไปในต้นแบบ → **ให้ย้ายเนื้อหาแผงข้างลงไปต่อท้ายเนื้อหาหลัก** (ออกแบบเพิ่ม: ต้นแบบซ่อนทั้งก้อน ข้อมูลลูกค้า/การชำระเงินจึงมองไม่เห็นที่ 1024 และ 768)

### 7.5 รายการ + รายละเอียดข้างกัน (master–detail)

- ใช้กับงานที่ต้องไล่ดูทีละรายการ (คำขอคืนสินค้า, รีวิวรอตอบ)
- การ์ดเดียว `m-4 md:mx-6 grid min-h-0 flex-1 overflow-hidden rounded-[10px] bg-base-100 ring-1 ring-edge md:grid-cols-[340px_minmax(0,1fr)]` สูงเต็มที่เหลือ (หน้านี้ไม่เลื่อนทั้งหน้า เลื่อนแยกสองฝั่ง)
- ซ้าย: `ul.overflow-y-auto.md:border-r.border-edge` · แต่ละรายการเป็นปุ่ม `flex items-start gap-3 border-b border-edge px-4 py-3 text-left hover:bg-base-300` = รูป 28px + ชื่อ 13/500 + วันที่ 12 ขวา + "เหตุผล · รหัส" 13 `text-ink-muted` ตัด 1 บรรทัด · ที่เลือก `bg-base-300`
- ขวา `@container overflow-y-auto p-5 grid gap-4`: หัว (รหัส 15/600 + ป้าย + คำอธิบาย 13 · ปุ่ม "เปิดคำสั่งซื้อ" รอง / "อนุมัติการคืน" หลัก / "ปฏิเสธ" รอง) → ช่องย่อย 4 ช่อง `rounded-[10px] bg-base-300 p-3` (ชื่อ 12 + ค่า 15/600 tabular) → ส่วนย่อยมีกรอบ (เหตุผล + คำพูดลูกค้าใน `blockquote.border-l-2.border-edge.pl-3` · สินค้าที่ส่งคืน · ยอดคืนเงิน)
- คีย์ลัด J / K เลื่อนรายการ (บอกในคำอธิบายหน้า)
- จอแคบ (<768): เหลือรายการ กดแล้วเปิดรายละเอียดเต็มจอ (ประมาณ)

### 7.6 ผู้ช่วย AI (ใช้เมื่อจำเป็น)

> ใช้เฉพาะเมื่อระบบมีผู้ช่วย AI · **เครื่องมือ AI/แชตไม่มีใน Tech-Stack ต้องถามเจ้าของโปรเจกต์ก่อนเลือก** · ไฟล์นี้กำหนดเฉพาะหน้าตาและพฤติกรรม

- **ปุ่มลอย** มุมขวาล่าง (≥768px): `size-12 rounded-full bg-white text-neutral-900 shadow-float ring-1 ring-black/10 hover:scale-105 motion-reduce:hover:scale-100` ไอคอน `sparkles` 20px · `aria-label="ถามผู้ช่วย"` · มีปุ่มเปิดเดียวกันที่แถบไอคอนด้วย · ปุ่มลอยเป็นขาวทั้งสองธีมตามต้นแบบ
- **แผงผู้ช่วย** แทรกเข้าโครงหน้า (ไม่ลอยทับ) ระหว่างเมนูกับเนื้อหา: `w-[360px] shrink-0 flex-col border-r border-edge bg-page` (≥768px) เนื้อหาหลักหดตาม · จำสถานะเปิด/ปิดไว้ในเครื่อง
- หัว `h-14 border-b border-edge px-4` = ไอคอน `sparkles` 16px + "ผู้ช่วย" 500 + ปุ่มปิด 32px
- เริ่มต้น: "มีอะไรให้ช่วยไหม" 15/600 + คำอธิบาย 13 `text-ink-muted` (บอกว่าอ่านอะไรได้และจะถามก่อนเปลี่ยนข้อมูล) → คำถามแนะนำ 5 ข้อ: ปุ่ม `w-full rounded-lg bg-base-100 ring-1 ring-edge px-3 py-2 text-left text-body hover:bg-base-300`
- ช่องพิมพ์ติดล่าง `border-t border-edge p-3`: กรอบ `flex items-end gap-1 rounded-box bg-base-100 py-1.5 pr-1.5 ring-1 ring-inset ring-field-edge hover:ring-base-content/25 focus-within:ring-accent` + `textarea` ไร้กรอบ 13 `leading-[1.55]` ขยายตามข้อความ + ปุ่มส่ง 28px มุม 10px `btn-primary` ไอคอน `arrow-up` · ว่าง = `bg-base-300 text-ink-muted` · กด `active:scale-[0.92]`
- คำตอบที่กำลังพิมพ์: คำจางเข้าทีละคำ (blur 3px → 0, 0.38s) + เคอร์เซอร์กะพริบ (1.05s) · จุดสามจุดตอนรอ

### 7.7 การบันทึก

- **หน้าฟอร์มเต็มหน้า** (แก้ไขสินค้า): แก้ได้ทั้งหน้า กด "บันทึกการเปลี่ยนแปลง" (ปุ่มหลักในหัวหน้า) ครั้งเดียว
- **สวิตช์ในรายการ** (แสดงคอลเลกชันในร้าน, เปิดช่องทางขาย) และ **หน้าตั้งค่า**: บันทึกทันทีเมื่อเปลี่ยน (ประมาณ) · ช่องข้อความบันทึกตอนออกจากช่อง
- เปลี่ยนแล้วแสดงผลทันที ถ้าบันทึกไม่สำเร็จให้คืนค่าเดิม + toast ข้อผิดพลาด (ออกแบบเพิ่ม)
- **ข้อยกเว้น:** การกระทำที่ย้อนไม่ได้หรือกระทบบัญชี/สิทธิ์/เงิน ต้องผ่านกล่องยืนยันเสมอ (7.3)

## 8. หน้าแม่แบบ

ใช้โครงเหล่านี้เป็นจุดเริ่ม แล้วเปลี่ยนเนื้อหาตามระบบ · หัวข้อย่อยตามหน้าจริงของ Marlow

### 8.1 ภาพรวม (dashboard)

1. หัวหน้า: ไอคอน + "ภาพรวม" + "Marlow Studio · อัปเดตเมื่อสักครู่" · ขวา: รูปคนซ้อน 24px + "+1" + ชิป "สด"
2. แท็บลิงก์หน้าย่อย: สรุป / คำสั่งซื้อ / สินค้า / ลูกค้า / กิจกรรม
3. ส่วน "ภาพรวม": หัวส่วน + segmented 7/30/90 วัน → KPI 3 ช่อง (6.3)
4. ส่วน "จัดส่ง": หัวส่วน + "งานค้าง 12" → แถบงานค้าง 4 ขั้น (6.8)
5. การ์ดกราฟ "รายได้" (เส้น 2 ชุด: ช่วงนี้ vs ช่วงก่อน, 30 วัน)
6. กริด `grid gap-4 @4xl:grid-cols-2`: การ์ด "สต็อก" (มาตรวัดครึ่งวง 260px + "72%" 27px + รายการเลือกได้ 3 ระดับ + บรรทัดสรุป + รายการสินค้าใกล้หมด) | การ์ด "ยอดขายตามช่องทาง" (แถบสัดส่วนพร้อมขีดเป้าหมาย)
7. ส่วน "กิจกรรมล่าสุด" (`id="activity"`): segmented ตัวกรอง + ฟีด (6.8)
8. แผงข้าง 320px (≥1280px): การ์ดร้าน (6.2)

### 8.2 รายการ + ตาราง (list)

ใช้กับ คำสั่งซื้อ · คลังสินค้า · ลูกค้า · คำสั่งซื้อร่าง · ตะกร้าที่ถูกทิ้ง · ส่วนลด

หัวหน้า (ไอคอน + ชื่อ + "404 คำสั่งซื้อ · ต้องจัดส่ง 4" · ปุ่มหลักถ้ามี เช่น "สร้างร่างใหม่") → แท็บกรองพร้อมจำนวน (ทั้งหมด / ยังไม่จัดส่ง / กำลังแพ็ก / พร้อมส่ง / ส่งแล้ว / ส่งถึงแล้ว / คืน) → แถวเครื่องมือ (ค้นหา + ส่งออก + คอลัมน์) → ตาราง (6.7) → ตัวแบ่งหน้า · คลิกแถวไปหน้ารายละเอียด (7.4) · หน้าคำสั่งซื้อร่าง / ตะกร้าที่ถูกทิ้ง / ส่วนลด ใช้โครงเดียวกัน แต่ไม่มีแท็บ และมีสวิตช์ในแถวได้ (ประมาณ)

### 8.3 หน้ารายละเอียด (detail)

ตาม 7.4 · **คำสั่งซื้อ:** ส่วน "สินค้า" (รายการ + สรุปยอด) → ส่วน "ไทม์ไลน์" · แผงข้าง: ลูกค้า / การจัดส่ง / การชำระเงิน · **ลูกค้า:** ส่วน "ประวัติคำสั่งซื้อ" (การ์ดรายการ แถวสูง 45px) · แผงข้าง: รูป 44px + ชื่อ 15/600 + อีเมล + ป้ายกลุ่ม (VIP) + ที่อยู่ + ช่องย่อย 2×2 (คำสั่งซื้อ · ยอดใช้จ่าย · …)

### 8.4 กริดสินค้า (grid)

- หัวหน้า: ไอคอน + "สินค้า" + "34 สินค้า · ขายอยู่ 32" · ขวา: segmented ไอคอน (ตาราง/กริด) + ปุ่มหลัก "เพิ่มสินค้า"
- แถวเครื่องมือ `flex justify-between`: segmented ทั้งหมด / ขายอยู่ / ร่าง / เก็บแล้ว · ช่องค้นหา 280px
- กริด `ul.grid.grid-cols-2.gap-4.@2xl:grid-cols-3.@4xl:grid-cols-4`
- การ์ดสินค้าเป็นปุ่มทั้งใบ: `grid gap-3 rounded-box bg-base-100 p-3 ring-1 ring-edge text-left hover:bg-base-300/40` → รูป `aspect-[4/5] rounded-lg overflow-hidden bg-base-300 ring-1 ring-edge` → ชื่อ 16/500 ตัด `…` + ราคา 16/500 tabular → "หมวด · สี" 12 `text-ink-muted` → แถวล่าง ป้ายสถานะ + "เหลือ 95 ชิ้น" 12 (ต่ำ = `text-warning`)

### 8.5 ฟอร์มแก้ไขเต็มหน้า (edit)

- หัวหน้า: ปุ่มย้อนกลับ + ไอคอน + ชื่อสินค้า + SKU (mono) · ปุ่มหลัก "บันทึกการเปลี่ยนแปลง"
- กริด `grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]`
- ซ้าย `grid gap-4`: การ์ดส่วนของฟอร์ม (6.2) เรียงลงมา: **รายละเอียด** (ชื่อ · หมวด select · สถานะ segmented เต็มความกว้าง · ตัวเลือกสี) → **ราคา** (`grid gap-4 sm:grid-cols-3`: ราคา · ต้นทุน · ช่องย่อย "กำไร 66% / ฿51.74 ต่อชิ้น") → **สต็อกตามไซซ์** (ป้าย "95 ชิ้น" ที่หัว + stepper 5 ช่อง `grid grid-cols-2 gap-3 sm:grid-cols-5` + "จุดสั่งซื้อใหม่" stepper + คำอธิบายผลที่ตามมา 13)
- ขวา: การ์ดตัวอย่าง `rounded-[10px] bg-base-100 ring-1 ring-edge p-4 grid gap-3 lg:sticky lg:top-0` = หัว "ภาพปก" + คำอธิบาย 12 ขวา → รูป `aspect-[4/5] rounded-lg` → ปุ่มรองเล็ก "เปลี่ยนรูป" (`upload`) + ghost "ใช้ภาพวาด" → คำอธิบาย 12 → แถวสรุป `border-t border-edge pt-3` (ชื่อ 13/500 + "หมวด · สถานะ" 12 · ราคา 15/600 ขวา)
- หน้า "เพิ่มสินค้า" ใช้โครงเดียวกัน (ประมาณ)

### 8.6 บอร์ดจัดส่ง (kanban)

- หัวหน้า: ไอคอน `square-kanban` + "จัดส่ง" + "12 คำสั่งซื้อต้องส่งออก · ลากการ์ดเพื่อเลื่อนขั้น"
- `flex items-start gap-3 overflow-x-auto pb-1` (ซ่อนแถบเลื่อน) · คอลัมน์ `min-w-[260px] flex-1 basis-0 rounded-box border border-edge p-2.5 transition-colors duration-200`
- หัวคอลัมน์ `flex items-center gap-2 px-1` = จุด 8px สีขั้น (รอหยิบ `bg-warning-fill` · กำลังแพ็ก `bg-info` · พร้อมส่ง/ส่งแล้ว `bg-success`) (ประมาณ: สีขั้นหลังจากขั้นแรก) + ชื่อ 13/500 + แคปซูลนับ + ปุ่ม ⋯ 24px ชิดขวา
- การ์ด `mt-3 flex flex-col gap-2` · การ์ดงาน `rounded-box bg-base-100 p-3 ring-1 ring-edge transition-shadow duration-200` hover ยกขึ้น (4.4) · ข้างใน: แถวป้าย (ขนส่ง) → "MS-1399 · ชื่อลูกค้า" 13/500 snug → "7 ชิ้น · ฿569.80 · ขายส่ง" 12 `text-ink-muted` → เส้นคั่น `h-px bg-base-300 mt-3` → ท้าย: ไอคอนเวลา + "สั่งเมื่อวาน" (เลยกำหนด = `text-warning`) ซ้าย · รูปคน 24px ขวา
- ท้ายคอลัมน์: ghost "+ สร้างคำสั่งซื้อ"
- ลากวางด้วย CDK Drag & Drop (`cursor-grab active:cursor-grabbing`, `touch-none`) · การ์ดโฟกัสได้ด้วยคีย์บอร์ด

### 8.7 รายการ + รายละเอียดข้างกัน (คืนสินค้า)

ตาม 7.5 · หัวหน้า: "คืนสินค้า" + "23 รายการ · กด J และ K เพื่อเลื่อนรายการ"

### 8.8 วิเคราะห์ (analytics)

หัวหน้า (ขวา: segmented 2 ชุด ยอดขาย/ลูกค้า + 7/30 วัน) → KPI 4 ช่อง (ไม่มี sparkline) → กริด `grid gap-4 @4xl:grid-cols-[1.4fr_1fr]`: กราฟแท่ง "รายได้ตามหมวด" (แท่งสีเดียว `chart-1` มุมบน 4px) | กราฟวงกลม "สัดส่วนช่องทาง" (เฉดไล่ `chart-1…5` + ตัวเลขกลาง + ตารางคำอธิบาย ชื่อ · ยอด · %) → กริด 2 คอลัมน์: "ขายดี" (รายการรูป 28px + ชื่อ + แถบสัดส่วน + ยอด) | "ช่วงเวลาที่มีคำสั่งซื้อ" (heatmap วัน × ชั่วโมง เฉดไล่สีแบรนด์ + ช่องย่อยสถิติ 4 ช่อง) (ประมาณ: รายละเอียดภายในการ์ดล่าง)

### 8.9 การ์ดเชื่อมต่อ (ช่องทางขาย)

หัวหน้า (ปุ่มรอง "การเชื่อมต่ออื่น" + ปุ่มหลัก "ซิงก์ทั้งหมด") → KPI 4 ช่อง → กริด 2 คอลัมน์ของการ์ดช่องทาง: ไอคอน + ชื่อ 13/500 + ป้าย ("เชื่อมต่อแล้ว" success / "ต้องดู" warning / "ยังไม่เชื่อมต่อ" กลาง) + ลิงก์ 12 · ปุ่มรองเล็ก "ซิงก์ตอนนี้" ขวาบน · ช่องย่อย 3 ช่อง (ตัวเลข 15/600 + คำอธิบาย) · แถวสวิตช์ 2 แถว · ท้ายการ์ด ลิงก์สีแบรนด์ + ghost "ยกเลิกการเชื่อมต่อ" · การ์ดที่ยังไม่เชื่อมต่อมีปุ่มหลัก "เชื่อมต่อ" → ส่วน "ปัญหาการซิงก์" (การ์ดรายการพร้อมปุ่ม "เปิดสินค้า" / "ลองใหม่") (ประมาณ: วัดจากภาพหน้าจอ)

### 8.10 ตั้งค่า (settings)

- หน้านี้ไม่มีช่องไอคอนในหัวหน้า: h1 20/500 (ละติน tracking −0.015em) + คำอธิบาย 13 `text-ink-muted mt-1` · ช่องค้นหาการตั้งค่า 256px ชิดขวา (`@min-[560px]:w-64`) · `pb-5`
- `grid gap-6 @min-[760px]:grid-cols-[180px_minmax(0,1fr)] @min-[760px]:gap-10`
- ซ้าย: เมนูหมวด 180px `sticky top-4` · แถว `flex h-8 items-center gap-2 rounded-field px-2.5 text-body` ไอคอน 16px · ปกติ `text-ink-muted hover:bg-base-300/60` · เลือกอยู่ `bg-base-300 font-medium text-base-content` · กดแล้วเลื่อนไปหมวดนั้น · จอแคบเป็นแถวเลื่อนแนวนอน
- ขวา `flex flex-col gap-6`: แต่ละหมวด = h2 13/500 + คำอธิบาย 13 `text-ink-muted` → การ์ด `mt-3 rounded-box bg-base-100 ring-1 ring-inset ring-edge divide-y divide-edge` → แถว `flex flex-col gap-2.5 px-4 py-3.5 @min-[560px]:flex-row @min-[560px]:items-center @min-[560px]:justify-between @min-[560px]:gap-6`: ซ้าย ชื่อ 13/500 + คำอธิบาย 13 `text-ink-muted` (บอกผลที่ตามมา) · ขวา ตัวควบคุม (`@min-[560px]:max-w-[55%] justify-end`)
- หมวด **"การแสดงผล"** มีเสมอ: "บันทึกในเบราว์เซอร์นี้เท่านั้น" + ธีม (segmented สว่าง / มืด / ตามเครื่อง) + สีแบรนด์ (ตัวเลือกสี 28px ที่เลือก `ring-2 ring-base-content`)
- **โซนอันตราย** ล่างสุด: h2 `text-error` · การ์ด `ring-error/35` · ปุ่มอันตรายเล็ก · กล่องยืนยันแบบพิมพ์ชื่อ (7.3)
- ช่องค้นหาการตั้งค่าซ่อนแถว/หมวดที่ไม่ตรง

### 8.11 หน้าอื่นที่ใช้แม่แบบเดิม (ประมาณ)

หน้าต่อไปนี้นับองค์ประกอบและดูภาพหน้าจอเท่านั้น ให้ประกอบจากแม่แบบข้างบน ห้ามคิดรายละเอียดใหม่:
- **คอลเลกชัน:** หัวหน้า + ปุ่มหลัก "สร้างคอลเลกชัน" → การ์ดรายการ แต่ละแถวมีสวิตช์ "แสดงในร้าน"
- **รีวิว:** หัวหน้า ("52 รีวิว · รอตอบ 22") + segmented ตัวกรอง → รายการ (แบบ 7.5 หรือการ์ดรายการ)
- **การชำระเงิน:** แท็บกรอง + ตาราง → ส่วน "บัตรที่ใช้" และ "เงินโอนเข้าบัญชี" (การ์ดรายการ)
- **ทีม:** หัวหน้า + ปุ่มหลัก "เชิญคน" → การ์ดคน (รูป · ชื่อ · ตำแหน่ง)
- **ช่วยเหลือ:** ส่วน "เริ่มต้นใช้งาน" · "คำถามที่พบบ่อย" · "คีย์ลัด" (การ์ดรายการ)

## 9. Responsive

จุดเปลี่ยนเป็นค่ามาตรฐานของ Tailwind v4: `sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280 (วัดจาก CSS ต้นฉบับ) · กริดในเนื้อหาใช้ **container query** ตามความกว้างพื้นที่เนื้อหา (`@container` + `@xl:` `@2xl:` `@4xl:` `@min-[560px]:` …)

| ความกว้าง | โครง (วัดจริงทั้งสองธีม) |
|---|---|
| **≥ 1280px** | แถบไอคอน 56 + เมนูข้าง 248 + เนื้อหา + แผงข้าง 320 (เฉพาะหน้าภาพรวม/รายละเอียด) · แถบบน: เส้นทาง · ค้นหา 460 · ส่งออก · สร้าง · กระดิ่ง · รูป |
| **1024–1279px** | แถบไอคอน + เมนูข้าง + เนื้อหา · **แผงข้างหาย** (ดู 7.4 ให้ย้ายลงใต้เนื้อหา) |
| **768–1023px** | **เหลือแถบไอคอน 56 อย่างเดียว** (ไม่มีเมนูข้าง) · ปุ่ม "ส่งออก" ซ่อน · ปุ่มหลักยังอยู่ · ปุ่มผู้ช่วยลอยอยู่ · ขอบเนื้อหา 24px |
| **640–767px** | ไม่มีแถบไอคอน · ปุ่ม `menu` ซ้ายสุดเปิดลิ้นชัก · มีเส้นทาง · ปุ่มหลักยังอยู่ · ไม่มีปุ่มผู้ช่วยลอย · ขอบเนื้อหา 16px |
| **< 640px** | แถบบน `px-3`: `menu` · ค้นหา (ยืดเต็ม) · กระดิ่ง · รูป · **ไม่มีเส้นทาง ไม่มีปุ่มหลักบนแถบบน** (ปุ่มหลักของแต่ละหน้าในหัวหน้ายังอยู่ · สร้างคำสั่งซื้อได้จากผลค้นหา "คำสั่ง") · ปุ่มคู่ในกล่องโต้ตอบเรียงซ้อนแนวตั้ง (ยืนยันอยู่บน) |

- **ลิ้นชักเมนู** (<1024px): `fixed inset-0 z-40` = ฉากหลังเป็นปุ่ม `bg-black/40` (กดปิด) + `aside` ชิดซ้าย `inset-y-0 left-0 w-[280px] border-r border-edge bg-page` สูงเต็มจอ ไม่มีมุมมน · เนื้อหาเหมือนเมนูข้างทุกอย่าง · ปุ่มปิด 32px `absolute top-3 right-3`
- **แก้ข้อบกพร่องของต้นแบบที่ต้องทำ (ออกแบบเพิ่ม):**
  1. **768–1023px ไม่มีทางเข้าเมนูเต็ม** (ปุ่ม `menu` ซ่อนตั้งแต่ 768 แต่เมนูข้างโผล่ตั้งแต่ 1024 หน้าคลังสินค้า/คืนสินค้า/ตั้งค่า จึงเข้าได้จากการค้นหาอย่างเดียว) → ให้ปุ่ม `menu` แสดงจนถึง 1023px (`lg:hidden`) วางถัดจากแถบไอคอน
  2. **ลิ้นชักไม่ใช่กล่องโต้ตอบ** → ทำด้วย CDK Dialog (`role="dialog"`, ดักโฟกัส, Esc ปิด, คืนโฟกัส) เลื่อนเข้า `motion-safe:animate-sheet-in-left` ออก `motion-safe:animate-sheet-out-left` (ลดการเคลื่อนไหว `motion-reduce:animate-fade-quick`)
  3. **ปุ่มปิดลิ้นชักทับชื่อร้านรอง** → หัวเมนูในลิ้นชักเว้นขวา `pr-10`
  4. **แท็บลิงก์หน้าย่อยล้นจอที่ 375** → ใส่ `overflow-x-auto` (6.6)
- ตาราง: เลื่อนแนวนอนในการ์ด (ไม่เปลี่ยนเป็นการ์ด) · แท็บกรอง: เลื่อนแนวนอน · ตัวแบ่งหน้าย่อเหลือลูกศร
- แผงลอยขวา: กว้างเต็มจอลบ 16px · กล่องโต้ตอบ: กว้างเต็มจอลบ 32px
- KPI: 1 คอลัมน์ จนพื้นที่เนื้อหากว้างถึง `@2xl` (672px) จึงเป็น 3–4 คอลัมน์ · แถบงานค้างเรียงลงจนถึง `@xl` (576px)
- **ทดสอบทุกหน้าที่ 375, 768, 1024, 1440** ห้ามมีการเลื่อนแนวนอนทั้งหน้า และห้ามมีเนื้อหาล้นแล้วถูกตัดหาย

## 10. การเคลื่อนไหว

| อะไร | ค่า (วัดจาก CSS ต้นฉบับ) |
|---|---|
| hover / เปลี่ยนสี (ปุ่ม แถว เมนู) | `150ms cubic-bezier(.4,0,.2,1)` |
| เงา/ยก/จาง (การ์ดบนบอร์ด ปุ่มลอย) | `200ms cubic-bezier(0,0,.2,1)` |
| สวิตช์ | ปุ่มกลมเลื่อน `150ms ease-out` |
| ฉากหลังของแผง/กล่อง | จางเข้า `180ms ease-out-soft` · ออก `120ms ease-in` |
| เมนูลอย select | pop-in (ย่อ 0.96 + เลื่อน 4px + จาง) `160ms ease-out-soft` · ออก `110ms ease-in` |
| กล่องโต้ตอบกลางจอ | เข้า (เลื่อนขึ้น 8px + ย่อ 0.97 + จาง) `220ms ease-out-soft` · ออก `140ms ease-in` |
| แผงลอยขวา / ลิ้นชักซ้าย | เลื่อนเข้า `260ms ease-out-soft` · ออก `180ms ease-in` |
| เนื้อตารางเปลี่ยนหน้า | จางเข้า `240ms ease-out` |
| ตัวเลข/เนื้อหาสำคัญ | blur-in (blur 4px + เลื่อน 3px) `320ms ease-out-soft` |
| จุดบนกราฟที่ชี้อยู่ | ขยายเข้า `220ms ease-out-soft` |
| ปุ่มลอยผู้ช่วย | hover ขยาย 1.05 |
| skeleton | ความทึบ 1 → 0.55 วน `1.6s ease-in-out` |
| `ease-out-soft` | `cubic-bezier(0.22, 1, 0.36, 1)` |

- **ห้ามให้เนื้อหาจริงมองไม่เห็นนานเกิน 300ms** เพราะรอแอนิเมชัน (ตารางต้องอ่านได้ทันที)
- **เคารพ `prefers-reduced-motion`**: แอนิเมชันการเคลื่อนที่ทุกตัวเขียนเป็น `motion-safe:animate-…` · ของที่ลอยเข้า (แผง กล่อง เมนู ลิ้นชัก) ใส่ `motion-reduce:animate-fade-quick` (จางอย่างเดียว 0.15s) · skeleton นิ่ง · transition ถูกตัดด้วยตาข่ายใน `@layer base` (ปรับเพื่อการเข้าถึง · ต้นแบบทำบางส่วน: แอนิเมชันอยู่ใน `motion-safe:` และปุ่มลอยไม่ขยาย แต่ transition ยังทำงาน และไม่มีจางแทน)
- ไม่มีแอนิเมชันวนซ้ำตลอดเวลา (ยกเว้น skeleton ระหว่างโหลด และเคอร์เซอร์ตอนผู้ช่วยกำลังตอบ)

## 11. การเข้าถึง + ภาษาไทย

> **6 จุดที่ปรับเพื่อภาษาไทยและการเข้าถึง (ชุดเดียวกับ ui-cairn):** (1) เคารพ `prefers-reduced-motion` (หัวข้อ 10) · (2) จอสัมผัสกดได้ 40px · (3) ไม่มี letter-spacing ติดลบกับข้อความไทย · (4) หัวเล็กภาษาไทยไม่ใช้ตัวพิมพ์ใหญ่และไม่เว้นระยะ · (5) line-height ของข้อความไทยไม่ต่ำกว่า 20px · (6) ตัวรหัส/ตัวเลขใช้ JetBrains Mono · การแก้ข้อบกพร่องอื่นของต้นแบบติดป้าย (ออกแบบเพิ่ม)

### การเข้าถึง

- **โฟกัสคีย์บอร์ด:** วงแหวน 1px สี `accent` บนทุกปุ่ม ลิงก์ แท็บ radio switch และช่องกรอก (กฎ `!important` ใน `@layer base` ทับคลาส `ring` อื่น ตรงกับต้นแบบ) · ช่องค้นหาที่มีกรอบครอบ แสดงวงแหวนที่กรอบแทน · ความคมชัดของวงแหวนกับการ์ด 4.55:1 (เกิน 3:1 ที่กำหนด)
- ปุ่มที่มีแต่ไอคอนต้องมี `aria-label` ภาษาเดียวกับหน้า · กระดิ่งบอกจำนวนในชื่อ ("แจ้งเตือน, ยังไม่อ่าน 8") · ปุ่ม ⋯ บอกว่าของแถวไหน ("ตัวเลือกของ MS-1403")
- เมนูที่เลือกอยู่ใส่ `aria-current="page"` · แท็บใช้ `role="tablist"` / `tab`
- แผงลอย/กล่องโต้ตอบ/ลิ้นชัก: ดักโฟกัส · Esc ปิด · คืนโฟกัส (CDK ทำให้)
- กราฟทุกตัวมี `<caption>` 1 ประโยค + ตาราง `sr-only` · ทิศทางของค่าเปลี่ยนแปลงมีคำ `sr-only` ("เพิ่มขึ้น", "ลดลง")
- สีไม่ใช่ทางเดียวที่บอกความหมาย (ป้ายมีคำ, จุดสถานะมีชื่อสถานะต่อท้าย)
- hover อยู่ใน `@media (hover:hover)` (จอสัมผัสไม่ค้างสี)
- ขนาดกดขั้นต่ำ 28px (ต้นแบบ) · บนจอสัมผัสเพิ่มพื้นที่กดเป็น 40px ด้วย `pointer-coarse:h-10` / `pointer-coarse:size-10` (ไม่เปลี่ยนหน้าตาบนจอคอม) (ปรับเพื่อการเข้าถึง)
- ตัวเลขแจ้งเตือนในธีมมืดใช้ตัวหนังสือสีหมึก (`accent-content #0a0a0a`) (ออกแบบเพิ่ม: ต้นแบบใช้ขาวบน `#5b8def` ได้ 3.2:1)

### ภาษาไทย

- ฟอนต์: ค่าเริ่มต้น `"Geist", "Sarabun"` = ตัวละตินและตัวเลขเป็น Geist ตัวไทยเป็น Sarabun อัตโนมัติ (ถ้าช่อง 3 เลือกฟอนต์อื่น ต้องมีตัวไทยหรือมี Sarabun ต่อท้าย)
- **ห้ามใส่ letter-spacing ติดลบกับข้อความที่มีภาษาไทย** (สระบน/วรรณยุกต์ชนกัน) ต้นแบบใช้ −0.01em กับหัวข้อหน้า หัวส่วน ชื่อแผง ชื่อร้าน · −0.015em กับหัวหน้าตั้งค่าและหัวสถานะว่าง · −0.005em กับชื่อการ์ดบนบอร์ด → ข้อความไทยตั้ง `tracking-normal` ทั้งหมด · ใช้ค่าติดลบได้เฉพาะตัวเลข KPI (−0.02em) (ปรับเพื่อภาษาไทย)
- หัวเล็กที่ Marlow ใช้ตัวพิมพ์ใหญ่ + `tracking-[0.04em]` (หัวกลุ่มเมนู หัวกลุ่มผลค้นหา หัวส่วนย่อยในหน้าคืนสินค้า): ข้อความไทยใช้ตัวปกติ น้ำหนัก 500 ไม่เว้นระยะตัวอักษร (ปรับเพื่อภาษาไทย)
- ย่อหน้า/คำอธิบายที่เป็นไทยใช้ `leading-relaxed` (≥1.6) · **ห้ามตั้ง line-height ต่ำกว่า 20px กับข้อความไทย** (สระล่างโดนตัด): ป้ายช่องกรอกที่ต้นแบบใช้ `leading-none` (13px) → `leading-5` · `text-micro` (16px) ที่เป็นไทย → `leading-5` ยกเว้นในป้ายสูง 18px ให้ใช้ `leading-[18px]` · ชื่อกล่องโต้ตอบ `leading-snug` → `leading-normal` (ปรับเพื่อภาษาไทย)
- ตัวรหัส/ตัวเลขใช้ JetBrains Mono ตาม Tech-Stack แทน `ui-monospace` ของต้นแบบ (หน้าตาใกล้เคียง)
- วันเวลา: แบบสัมพันธ์เมื่อใกล้ ("8 นาทีที่แล้ว", "เมื่อวาน", "วันนี้ 17:00") · ไกลกว่านั้นใช้วันที่ไทยสั้น ("7 ธ.ค. 20:55", "พ. 9 ธ.ค.") ผ่านฟังก์ชันกลาง `thaiDate` ตาม Tech-Stack · เวลา 24 ชั่วโมง · เงินผ่าน pipe กลาง (`฿8,997.00`)
- น้ำเสียงข้อความ (ตามต้นแบบ): สั้น ตรง บอกตัวเลขหรือสถานะ · คำอธิบายใต้หัวข้อบอก "ตอนนี้มีเท่าไร" หรือ "หน้านี้ทำอะไรได้" · ทุกการตั้งค่ามีคำอธิบายผลที่ตามมา · สถานะว่างบอกว่าข้อมูลจะมาจากไหน · ปุ่มเป็นกริยา · ไม่ใช้อีโมจิ ไม่ใช้เครื่องหมายตกใจ

## 12. กฎเหล็ก + เช็กลิสต์ตรวจงาน

### กฎเหล็ก

1. **ไม่มีเงาบนการ์ดและปุ่ม** ขอบใช้ `ring-1 ring-edge` เท่านั้น · เงามีแค่แผงลอยขวา เมนูลอย และปุ่มลอย
2. **ความโค้ง 4 ระดับเท่านั้น:** 12px (การ์ด ตาราง กล่อง แผง) · 10px (รายการ ส่วนฟอร์ม) · 8px (ปุ่ม/ช่องกรอก 32px ช่องย่อย) · 6px (ปุ่ม 28px ป้าย แถวเมนู) · **ไม่มีแคปซูล** ยกเว้นรูปคน จุด สวิตช์
3. **ตัวควบคุมสูง 32px** (ขนาด `-sm`) · ในแถบเครื่องมือ/แผงข้าง/แถวตั้งค่าสูง 28px · ตัวหนังสือพื้นฐาน 13px
4. **สีแบรนด์ใช้เฉพาะ 8 จุดในหัวข้อ 3** · เมนูที่เลือกอยู่ใช้สีเทา ไม่ใช่สีแบรนด์ · สีความหมาย (เขียว/ส้ม/แดง/น้ำเงิน) ใช้บอกสถานะเท่านั้น
5. **กรอบนอกและเมนูข้างเปลี่ยนสีตามธีม** (`base-200`) · เนื้อหาเต็มความสูงชิดขอบ ไม่ใช่แผ่นลอย
6. **ปุ่มหลัก 1 ปุ่มต่อพื้นที่** · ปุ่มหลักของทั้งระบบอยู่แถบบน
7. **คลิกแถวแล้วไปหน้ารายละเอียด** · ฟอร์มสร้างสั้น ๆ และการยืนยันเปิดเป็นกล่องกลางจอ · แจ้งเตือนและโปรไฟล์เปิดเป็นแผงลอยขวา
8. **ค้นหาคำสั่ง `Ctrl/⌘+K` เป็นเมนูลงจากช่องค้นหาบนแถบบน** ทุกระบบ
9. **การกระทำที่ย้อนไม่ได้ต้องมีกล่องยืนยัน** และใช้ปุ่มแบบอันตราย · ลบทั้งระบบต้องพิมพ์ชื่อยืนยัน
10. **ห้ามใส่ค่าสีตรง ๆ ในหน้าจอ** ใช้คลาสจากโทเคนเท่านั้น (ค่าสีอยู่ในไฟล์ธีมที่เดียว)
11. ไอคอน **Lucide 16px** ทั้งระบบ (แถบไอคอน 18px · ในแถวย่อย/ปุ่มเล็กในตาราง 14px · ปุ่มลอย 20px)
12. ตัวเลขที่ต้องเทียบกัน (KPI, ตาราง, เงิน) ใช้ `tabular-nums` · รหัสใช้ `font-mono`
13. ไม่มี gradient (ยกเว้นพื้นใต้เส้นกราฟ), แสงเรือง, อีโมจิในป้าย, ตัวพิมพ์ใหญ่ทั้งคำ (ยกเว้นหัวเล็กภาษาอังกฤษ)

### เช็กลิสต์ก่อนส่งงาน

- [ ] วางโทเคนหัวข้อ 4 ครบ และกรอก 4 ช่องปรับลง `CLAUDE.md` ของโปรเจกต์แล้ว · ตรวจความคมชัดของสีแบรนด์ตามตารางหัวข้อ 3
- [ ] ≥1280px: แถบไอคอน 56 + เมนูข้าง 248 + แถบบนสูง 56 + แผงข้าง 320 ในหน้าภาพรวม/รายละเอียด · กรอบนอกเปลี่ยนสีตามธีม
- [ ] เมนูที่เลือกอยู่ = พื้น `base-300` ตัวหนา (ไม่ใช่สีแบรนด์) · เมนูย่อยเยื้อง 16px
- [ ] การ์ดไม่มีเงา ขอบ ring 1px มุม 12px · ปุ่ม/ช่องกรอกมุม 8px สูง 32px · ไม่มีแคปซูล
- [ ] สีแบรนด์ไม่โผล่นอก 8 จุด · ตัวหนังสือสีแบรนด์อยู่บน `base-100` เท่านั้น
- [ ] คลิกแถวในตารางไปหน้ารายละเอียด · ปุ่มย้อนกลับ + เส้นทางบนแถบบนถูกต้อง
- [ ] กระดิ่งและรูปโปรไฟล์เปิดแผงลอยขวา 420px · ฟอร์มสร้างเปิดกล่องกลางจอ 480px · URL เปลี่ยนตาม · Esc ปิดได้
- [ ] `Ctrl+K` เปิดผลค้นหาใต้ช่องค้นหาได้ทั้งตอนแป้นไทยและอังกฤษ
- [ ] แท็บกรองมีจำนวน · ตารางเรียงได้ เลือกคอลัมน์ได้ · รหัสเป็นตัว mono · มีตัวแบ่งหน้า
- [ ] ทุกหน้ามีสถานะว่างและ skeleton ตามข้อ 6.10
- [ ] ธีมมืดใช้ได้ (ตามเครื่อง / สว่าง / มืด) และอ่านออกทุกหน้า
- [ ] ทดสอบที่ 375 / 768 / 1024 / 1440 ไม่มีการเลื่อนแนวนอนทั้งหน้า · แก้ข้อบกพร่อง 4 ข้อในหัวข้อ 9 แล้ว (ปุ่มเมนูที่ 768–1023, ลิ้นชักเป็น dialog, ปุ่มปิดไม่ทับ, แท็บไม่ล้น) · แผงข้างย้ายลงใต้เนื้อหาเมื่อ <1280
- [ ] ข้อความไทยไม่มี letter-spacing ติดลบ · สระบน/ล่างไม่โดนตัด (ป้ายช่องกรอก `leading-5`)
- [ ] โฟกัสคีย์บอร์ดมองเห็น (วงแหวน 1px สีแบรนด์) · ปุ่มไอคอนมี `aria-label` · กราฟมีตาราง `sr-only`
- [ ] `prefers-reduced-motion` ปิดการเลื่อน/ขยาย/blur แล้ว

---

### ภาคผนวก: แปลงค่าจาก Marlow → คลาส

| ค่าที่วัดได้จาก Marlow | คลาส Tailwind / DaisyUI |
|---|---|
| ปุ่ม 32px มุม 8 · 13/500 · `px 10` `gap 6` | `btn btn-sm h-8 rounded-field px-2.5 gap-1.5 text-body font-medium` |
| ปุ่มเล็ก 28px มุม 6 | `h-7 rounded-selector px-2.5` |
| ปุ่มรอง `shadow 0 0 0 1px rgba(0,0,0,.09)` | `bg-base-100 ring-1 ring-edge` |
| แถวเมนูข้าง 32px มุม 6 · 13 · `px 10` `gap 10` · ปกติ `#404040` | `h-8 rounded-md px-2.5 gap-2.5 text-body text-ink-subtle` |
| เมนูย่อย 28px · `ml 16` `px 8` `gap 8` · ไอคอน 14 | `ml-4 h-7 px-2 gap-2 [&_svg]:size-3.5` |
| หัวกลุ่ม 11/500 ตัวพิมพ์ใหญ่ `tracking .04em` `px 10 pb 6` | `px-2.5 pb-1.5 text-micro font-medium uppercase tracking-[0.04em] text-ink-muted` |
| แถบไอคอน 56 · ปุ่ม 36 มุม 8 · ไอคอน 18 | `w-14` · `size-9 rounded-lg [&_svg]:size-[18px]` |
| การ์ด มุม 12 ring 1px `rgba(0,0,0,.09)` | `rounded-box ring-1 ring-edge` |
| การ์ด KPI `p 16` `gap 8` · ตัวเลข 24/500 −0.02em | `p-4 gap-2` · `text-figure font-medium tracking-[-0.02em] tabular-nums` |
| การ์ดกราฟ/ฟอร์ม `p 20` `gap 16` | `p-5 gap-4` |
| ช่องย่อย มุม 8 `#f3f3f2` `p 12` | `rounded-lg bg-base-300 p-3` |
| ป้าย 18px `0 6px` 11/500 มุม 6 + จุด 6 | `h-[18px] px-1.5 text-micro font-medium rounded-selector` + `size-1.5 rounded-full` |
| แคปซูลนับในแท็บ 18px 11 มุม 6 | `px-1.5 text-micro leading-[18px] rounded-selector` |
| segmented ราง 28 `p 2` มุม 8 · ปุ่ม 24 `px 8` 12/500 มุม 6 | `h-7 p-0.5 rounded-field bg-base-300` · `h-6 px-2 text-meta font-medium rounded-selector` |
| แท็บ 36 `px 10` 13/500 เส้นใต้ 2px | `h-9 px-2.5 text-body font-medium border-b-2` |
| หัวตาราง 36 12/500 `#404040` · เซลล์ `10px 12px` 13 lh 20 | `h-9 px-3 text-meta font-medium text-ink-subtle` · `px-3 py-2.5 leading-5 text-body` |
| ช่องกรอก 32 มุม 8 ring นอก `rgba(0,0,0,.14)` · โฟกัส ring 1px แบรนด์ | `h-8 rounded-field ring-1 ring-control-edge` (+ กฎโฟกัสใน base) |
| ช่องค้นหา ring inset `rgba(0,0,0,.16)` · hover `foreground/25` | `ring-1 ring-inset ring-field-edge hover:ring-base-content/25` |
| stepper 36 มุม 10 | `h-9 rounded-[10px] ring-1 ring-inset ring-field-edge` |
| สวิตช์ 34×20 `p 3` ปุ่ม 14 | `w-[34px] h-5 p-[3px]` · `size-3.5` |
| แผงลอย 420 ห่างขอบ 8 มุม 12 ฉากหลัง `black/30` | `fixed inset-y-2 right-2 w-[calc(100vw-16px)] max-w-[420px] rounded-box shadow-overlay` + `bg-black/30` |
| กล่องโต้ตอบ 480 / 400 มุม 12 `p 20 / 24` ฉากหลัง `black/40` blur 2px | `max-w-[480px] rounded-box p-5 sm:p-6` + `bg-black/40 backdrop-blur-[2px]` |
| ผลค้นหา 560 ใต้ช่องค้นหา `mt 8` มุม 10 · รายการ 36 มุม 6 | `w-[min(560px,calc(100vw-24px))] mt-2 rounded-[10px]` · `h-9 px-2.5 rounded-selector` |
| แถบบน 56 `px 20` (มือถือ 12) เส้นล่าง | `h-14 px-3 md:px-5 border-b border-edge` |
| เนื้อหา `24px` (มือถือ 16) gap 24 | `p-4 md:p-6 gap-6` |
| เมนูข้าง 248 `pt 16 px 12 pb 12` · แผงข้าง 320 `p 20 gap 20` | `w-[248px] px-3 pt-4 pb-3` · `w-[320px] p-5 gap-5` |
| ลิ้นชักมือถือ 280 ฉากหลัง `black/40` | `w-[280px]` + `bg-black/40` |
| ปุ่มลอยผู้ช่วย 48 · แผงผู้ช่วย 360 | `size-12 rounded-full shadow-float` · `w-[360px]` |
| easing `cubic-bezier(.22,1,.36,1)` | `ease-out-soft` |

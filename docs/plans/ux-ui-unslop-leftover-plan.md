# แผนงานต่อ: เก็บงานที่เหลือของ UX/UI Unslop (สำหรับโมเดลที่ทำตามคำสั่ง)

> เขียนเมื่อ 2026-12-09 · branch `style/ux-unslop` (commit ล่าสุดที่ตรวจ `1e85c86`) · PR AunopSJP/smmb#32
> แผนแม่: [`ux-ui-unslop-plan.md`](./ux-ui-unslop-plan.md) §3 ข้อ 5 ("ย้ายหน้าแจ้งผลไปใช้ `app-result-view`")
> ขนาดงาน: แก้ 2 ไฟล์ · ไม่เพิ่มไฟล์ใหม่ · ไม่แตะ backend · คาดว่าโค้ดลดลงราว 20–30 บรรทัด

---

## 0. อ่านก่อนเริ่ม (กติกาที่ห้ามละเมิด)

1. **แก้ได้แค่ 2 ไฟล์นี้เท่านั้น**
   - `frontend/src/app/pages/officer/officer-sos.ts`
   - `frontend/src/app/pages/auth/auth-officer.ts`
   ถ้าคิดว่าต้องแก้ไฟล์อื่น → **หยุด แล้วรายงานผู้ใช้** ห้ามแก้เอง
2. **ข้อความที่ผู้ใช้เห็นต้องเหมือนเดิมทุกตัวอักษร** (ไทยและอังกฤษ) ยกเว้นจุดที่แผนนี้เขียนข้อความใหม่ไว้ให้ชัด ๆ เท่านั้น เพราะเทสต์ e2e ค้นหาจากข้อความ เช่น `มีคนรับเรื่องแล้ว`
3. **ห้ามลบ CSS ส่วนกลาง** `.result`, `.big-icon`, `.push-end`, `.pad` ใน `frontend/src/styles.css` เพราะหน้าอื่นยังใช้อยู่ (`owner-history`, `rider`, `auth-owner`, `auth-start`, `technician` ฯลฯ)
4. **ห้ามแก้** `frontend/src/app/shared/result-view.ts` เพราะ input ที่มีอยู่ครบสำหรับงานนี้แล้ว
5. **ห้ามเปลี่ยนลอจิก TypeScript** (method, signal, computed, `check()`, `exit()`, `leave()`, `signout()`, `sosPhase` ฯลฯ) งานนี้แก้แค่ **template** กับ **`imports: [...]` ของ `@Component`**
6. ข้อความทุกตัวใช้ `i18n.t({ th, en })` เหมือนเดิม ส่วนคอมเมนต์ในโค้ด (ถ้าจะเพิ่ม) เขียนเป็นภาษาไทย
7. **ไม่ push** · commit ได้ 1 commit ตอนท้าย (ดู §5)
8. ถ้าโค้ดจริงไม่ตรงกับที่แผนนี้ยกมา (เลขบรรทัดเลื่อน ข้อความต่าง หรือหาบล็อกไม่เจอ) → **หยุด แล้วรายงานว่าไม่ตรงตรงไหน** ห้ามเดา

---

## 0.5 ขั้นแรกสุด: เก็บผลก่อนแก้ (baseline) — ทำก่อนแตะโค้ด

ค่าที่ตรวจไว้ ณ `1e85c86` (2026-12-09):

| การตรวจ | คำสั่ง | ค่าก่อนแก้ |
|---|---|---|
| Unit test | `npm --prefix frontend test -- --watch=false` | 35 ไฟล์ · **195 เทสต์ผ่านทั้งหมด** |
| Lint | `npm --prefix frontend run lint` | exit 0 · **0 error · 4 warning** (รายการด้านล่าง) |
| Guardian | `reports/guardian-2026-12-09T03-17.md` | **PASS** ทุกข้อ ไม่มี FAIL/WARN |

warning ของ lint ที่มีอยู่แล้ว (**ห้ามแก้** ถึงจะอยู่ในไฟล์ที่เราแก้ก็ตาม ให้รายงานเฉย ๆ):

```
src/app/pages/auth/auth-officer.ts:493  no-misleading-character-class
src/app/pages/head/head-zones.ts:710    require-array-sort-compare
src/app/pages/auth/auth-officer.ts:351  no-meaningless-void-operator
src/app/core/scan-chime.spec.ts:34      no-misused-spread
```

(เลขบรรทัดของ `auth-officer.ts` จะเลื่อนหลังแก้งาน B แต่ต้องยังเป็น warning 2 ตัวเดิม ไม่มีตัวใหม่)

**ให้รัน 2 คำสั่งแรกอีกรอบก่อนเริ่ม** ถ้าตัวเลขไม่ตรงตารางนี้ (เช่น มีคนแก้ branch ต่อไปแล้ว) ให้ใช้ตัวเลขที่รันได้จริงเป็น baseline แล้วจดไว้ในรายงาน

**เกณฑ์ใน §5 คือ "ไม่แย่กว่า baseline"** · ปัญหาที่มีอยู่ก่อนแล้ว (lint warning, guardian, e2e ที่ล้มก่อนแก้) **ห้ามแก้ ให้รายงานอย่างเดียว**

---

## 1. ความรู้พื้นฐานที่ต้องใช้

### 1.1 `app-result-view` คืออะไร

คอมโพเนนต์หน้าแจ้งผลตัวเดียวทั้งแอป อยู่ที่ `frontend/src/app/shared/result-view.ts` (class `ResultView`) และจัดลำดับให้เองดังนี้:

```
ไอคอนในวงกลม → หัวข้อ (h1) → คำอธิบาย (body) → หมายเหตุ (note)
→ เนื้อหาเสริม (สิ่งที่วางไว้ระหว่างแท็กเปิด–ปิด = ng-content)
→ ปุ่มหลัก → ปุ่มรอง → บรรทัดสถานะใต้ปุ่ม (footnote, aria-live)
```

input ที่ใช้ในงานนี้:

| input | ชนิด | ความหมาย |
|---|---|---|
| `icon` | `'info' \| 'check' \| 'close' \| 'alert' \| …` (ต้องเป็นชื่อใน `shared/icon.ts`) | ไอคอนในวงกลม (บังคับ) |
| `tone` | `'neutral' \| 'ok' \| 'warn' \| 'danger'` (ค่าเริ่มต้น `neutral`) | สีวงกลม: เขียว = สำเร็จ, ส้ม = ต้องดู, แดง = ปัญหา |
| `title` | string | หัวข้อ (บังคับ) |
| `body` | string | คำอธิบายใต้หัวข้อ |
| `footnote` | string | ข้อความเล็กใต้ปุ่ม (โปรแกรมอ่านหน้าจออ่านให้เมื่อข้อความเปลี่ยน) |
| `primaryLabel` + `primaryLink` (+ `primaryQuery`) | string / string / object | ปุ่มหลักแบบลิงก์ |
| `primaryLabel` + `(primary)` | string / event | ปุ่มหลักแบบกดแล้วเรียก method |
| `primaryClass` | string | คลาสเพิ่มของปุ่มหลัก เช่น `'secondary'`, `'orange'` |
| `secondaryLabel` + `(secondary)` | string / event | ปุ่มรองแบบกดแล้วเรียก method |
| `thumb` | boolean | ปุ่มชิดล่างจอ (หน้าเจ้าหน้าที่ที่ถือมือเดียว) |

**ข้อควรรู้:** เนื้อหาเสริมที่วางไว้ข้างในจะถูกจัดกึ่งกลางและหดตามเนื้อหา จึง**ต้องใส่ `w-full text-start`** ให้การ์ด/กล่องที่วางข้างในเสมอ

### 1.2 ตัวอย่างที่ทำไปแล้ว (ให้ทำตามแบบนี้)

commit `e87a8e3` ย้ายหน้า O04, O04-b, O06-c, L02 และ A11 (ระงับ/ปฏิเสธ) ไปแล้ว ดู diff ได้ด้วยคำสั่ง:

```powershell
git show e87a8e3 -- frontend/src/app/pages/auth/auth-officer.ts frontend/src/app/pages/officer/officer-check.ts
```

รูปแบบการแปลง:

```
<div class="result">                         →  <app-result-view
  <span class="big-icon X">…</span>          →    icon="…" tone="…"
  <h1>หัวข้อ</h1>                             →    [title]="…"
  <p class="muted small">คำอธิบาย</p>        →    [body]="…"
</div>                                       →  >
<section class="card">…</section>            →    <section class="card w-full text-start">…</section>
<a class="btn push-end" [routerLink]="X">ป้าย</a>  →  (ย้ายไปเป็น [primaryLabel] + [primaryLink])
                                             →  </app-result-view>
```

---

## 2. งาน A — หน้า O09 สถานะจบ 5 แบบ (`officer-sos.ts`)

### 2.1 ตำแหน่ง

ไฟล์ `frontend/src/app/pages/officer/officer-sos.ts` · คอมโพเนนต์ `selector: 'app-officer-sos-case'` (หัวคอมเมนต์ `// ── O09 · SOS เข้า / O09-b มีคนรับแล้ว / O09-c เจ้าของยกเลิก`) ราวบรรทัด 166

ใน template มี `@switch (phase())` ให้แก้ **5 บล็อก**:

| # | บล็อก | บรรทัดโดยประมาณ (ตรวจ ณ `1e85c86`) |
|---|---|---|
| A1 | `@case ('taken') {` | 226–247 |
| A2 | `@case ('closed') {` | 248–265 |
| A3 | `@case ('cancelled') {` | 266–280 |
| A4 | `@case ('mine') {` | 281–290 |
| A5 | `} @else if (phase() === 'taken') {` (ตอนยังไม่มีข้อมูลการ์ด `card()`) | 295–303 |

**ห้ามแตะ** `@case ('waiting')` (หน้าแดงรับเรื่อง), `@default` และ `@else` ตัวสุดท้าย ("กำลังโหลด…")

### 2.2 แก้ `imports` ของคอมโพเนนต์นี้

ก่อน:

```ts
  selector: 'app-officer-sos-case',
  imports: [RouterLink, Icon, MapPin, SosHouseDetails],
```

หลัง:

```ts
  selector: 'app-officer-sos-case',
  imports: [RouterLink, MapPin, SosHouseDetails, ResultView],
```

- เอา `Icon` ออกจาก**คอมโพเนนต์นี้เท่านั้น** เพราะหลังแก้แล้ว `<app-icon>` ใน O09 อยู่แค่ในบล็อกที่ย้ายไป · **ห้ามลบ** `import { Icon } from '../../shared/icon';` บรรทัดบนสุดของไฟล์ เพราะคอมโพเนนต์อื่นในไฟล์เดียวกันยังใช้อยู่
- ก่อนลบ ให้ยืนยันว่าบล็อก `@case ('waiting')` ไม่มี `<app-icon` (ตอนตรวจไม่มี) ถ้ามี ให้คง `Icon` ไว้
- คง `RouterLink` ไว้ เพราะ `@case ('waiting')` ยังใช้ `[routerLink]`
- เพิ่มบรรทัด import ไว้บนสุดของไฟล์ ต่อจาก `import { PageHeader } from '../../shared/page-header';`:

```ts
import { ResultView } from '../../shared/result-view';
```

### 2.3 A1 — `@case ('taken')`

แทนบล็อกเดิมทั้งก้อน (ตั้งแต่ `@case ('taken') {` จนถึง `}` ที่ปิดเคสนี้) ด้วย:

```html
        @case ('taken') {
          <div class="pad">
            <app-result-view
              icon="info"
              [thumb]="true"
              [title]="i18n.t({ th: 'มีคนรับเรื่องแล้ว · บ้านเลขที่ ', en: 'Already accepted · House ' }) + c.house_no"
              [body]="i18n.t({ th: 'เจ้าหน้าที่คนอื่นรับเรื่องนี้แล้ว · คุณไม่ต้องเข้าไป', en: 'Another officer accepted this case · you don’t need to go' })"
              [primaryLabel]="i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' })"
              [primaryLink]="url('O01')"
            >
              <section class="card w-full text-start">
                <dl class="kv">
                  <dt>{{ i18n.t({ th: 'รับโดย', en: 'Accepted by' }) }}</dt>
                  <dd>
                    {{ c.accepted_by?.display_name ?? takenBy() ?? '—' }}
                    @if (c.accepted_by?.agency_name) {
                      · {{ c.accepted_by?.agency_name }}
                    }
                  </dd>
                  <dt>{{ i18n.t({ th: 'แจ้งเมื่อ', en: 'Reported at' }) }}</dt><dd>{{ time(c.created_at) }}</dd>
                </dl>
              </section>
            </app-result-view>
          </div>
        }
```

> ตรวจ: ข้อความ `<dl class="kv">` ต้องเหมือนของเดิมทุกบรรทัด (คัดลอกจากของเดิม อย่าพิมพ์ใหม่) · `’` ใน `don’t` เป็นอัญประกาศโค้ง (U+2019) เหมือนของเดิม ไม่ใช่ `'`

### 2.4 A2 — `@case ('closed')`

```html
        @case ('closed') {
          <div class="pad">
            <app-result-view
              icon="check"
              tone="ok"
              [thumb]="true"
              [title]="i18n.t({ th: 'SOS นี้ปิดเรื่องแล้ว', en: 'This SOS is closed' })"
              [body]="i18n.t({ th: 'ไม่ต้องทำอะไรเพิ่ม', en: 'No action needed' })"
              [primaryLabel]="i18n.t({ th: 'ดูรายการ SOS', en: 'SOS list' })"
              [primaryLink]="url('O12')"
            >
              <section class="card w-full text-start">
                <dl class="kv">
                  <dt>{{ i18n.t({ th: 'บ้าน', en: 'House' }) }}</dt><dd>{{ i18n.t({ th: 'เลขที่ ', en: 'No. ' }) }}{{ c.house_no }}</dd>
                  @if (c.accepted_by; as a) {
                    <dt>{{ i18n.t({ th: 'ดูแลโดย', en: 'Handled by' }) }}</dt><dd>{{ a.display_name }} · {{ a.agency_name }}</dd>
                  }
                </dl>
              </section>
            </app-result-view>
          </div>
        }
```

### 2.5 A3 — `@case ('cancelled')`

```html
        @case ('cancelled') {
          <div class="pad">
            <app-result-view
              icon="close"
              [thumb]="true"
              [title]="i18n.t({ th: 'เจ้าของบ้านยกเลิก SOS แล้ว', en: 'The owner cancelled the SOS' })"
              [body]="i18n.t({ th: 'ไม่ต้องไปที่บ้านนี้แล้ว', en: 'You no longer need to go' })"
              [primaryLabel]="i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' })"
              [primaryLink]="url('O01')"
            >
              <section class="card w-full text-start">
                <dl class="kv">
                  <dt>{{ i18n.t({ th: 'บ้าน', en: 'House' }) }}</dt><dd>{{ i18n.t({ th: 'เลขที่ ', en: 'No. ' }) }}{{ c.house_no }}</dd>
                </dl>
              </section>
            </app-result-view>
          </div>
        }
```

### 2.6 A4 — `@case ('mine')`

```html
        @case ('mine') {
          <div class="pad">
            <app-result-view
              icon="check"
              tone="ok"
              [thumb]="true"
              [title]="i18n.t({ th: 'คุณรับเรื่องนี้แล้ว', en: 'You accepted this case' })"
              [body]="i18n.t({ th: 'เปิดหน้าดูแลเหตุเพื่อดูเส้นทางและปิดเรื่อง', en: 'Open the handling screen for directions and closing' })"
              [primaryLabel]="i18n.t({ th: 'เปิดหน้าดูแลเหตุ', en: 'Open handling' })"
              [primaryLink]="url('O10')"
              [primaryQuery]="{ id: c.id }"
            />
          </div>
        }
```

### 2.7 A5 — `@else if (phase() === 'taken')` (ไม่มีข้อมูลการ์ด)

```html
    } @else if (phase() === 'taken') {
      <div class="pad">
        <app-result-view
          icon="info"
          [thumb]="true"
          [title]="i18n.t({ th: 'มีเจ้าหน้าที่รับเรื่องแล้ว', en: 'Another officer accepted' })"
          [body]="i18n.t({ th: 'คุณไม่ต้องเข้าไป ทำงานต่อได้ตามปกติ', en: 'You don’t need to go — carry on' })"
          [primaryLabel]="i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' })"
          [primaryLink]="url('O01')"
        />
      </div>
    } @else {
```

(บรรทัด `} @else {` ตัวสุดท้ายคงไว้เหมือนเดิม ไม่ต้องแก้)

### 2.8 ตรวจหลังแก้งาน A (ต้องผ่านทุกข้อ)

รันใน PowerShell ที่ root ของ repo:

```powershell
Select-String -Path frontend/src/app/pages/officer/officer-sos.ts -Pattern 'class="result"'
```

ต้อง**ไม่พบ**ผลลัพธ์เลย

```powershell
Select-String -Path frontend/src/app/pages/officer/officer-sos.ts -Pattern 'app-result-view' | Measure-Object
```

ต้องได้ `Count` = **8** (A1–A3 เป็นแท็กเปิด + ปิด 3 คู่ = 6 · A4 กับ A5 เป็นแท็กปิดในตัว `/>` อย่างละ 1 = 2)

---

## 3. งาน B — หน้า A11 สถานะ "รอหัวหน้ายืนยัน" (`auth-officer.ts`)

### 3.1 ตำแหน่ง

ไฟล์ `frontend/src/app/pages/auth/auth-officer.ts` · คอมโพเนนต์ `selector: 'app-auth-waiting-head'` (ราวบรรทัด 215) · คอมโพเนนต์นี้ import `ResultView` ไว้แล้ว **ไม่ต้องแก้ `imports`**

ใน template มี `@if (state() === 'suspended') { … } @else if (state() === 'rejected') { … } @else { … }`
ให้แก้**เฉพาะบล็อก `@else {` ตัวสุดท้าย** (ราวบรรทัด 253–280) ซึ่งขึ้นต้นด้วย `<div class="result pt-10">` · **ห้ามแตะ** บล็อก suspended/rejected

### 3.2 ของเดิม (ใช้ยืนยันว่าเจอถูกที่)

```html
      } @else {
        <div class="result pt-10">
          <span class="big-icon info tracking-[0.1em]" aria-hidden="true">•••</span>
          <h1>{{ i18n.t({ th: 'รอหัวหน้ายืนยัน', en: 'Waiting for your head' }) }}</h1>
          …
        <div class="stack push-end">
          <app-enable-push [(active)]="pushOn" … />
          <button type="button" [class]="pushOn() ? 'btn' : 'btn secondary'" (click)="check()">…ตรวจสถานะอีกครั้ง…</button>
          @if (otherHome(); as h) { …กลับหน้าหลัก… } @else { …ออกจากระบบ… }
        </div>
      }
    </div>
```

### 3.3 ของใหม่

แทนตั้งแต่บรรทัด `<div class="result pt-10">` จนถึง `</div>` ที่ปิด `<div class="stack push-end">` (ไม่รวม `}` ที่ปิด `@else` และไม่รวม `</div>` ของ `<div class="stack flex-1">` ชั้นนอกสุด) ด้วย:

```html
        <app-result-view
          icon="info"
          [title]="i18n.t({ th: 'รอหัวหน้ายืนยัน', en: 'Waiting for your head' })"
          [body]="i18n.t({ th: 'ส่งคำขอเข้าหน่วยงานแล้ว · หัวหน้าจะได้รับแจ้งเตือน', en: 'Your request has been sent. Your head will be notified.' })"
          [footnote]="pushOn()
            ? i18n.t({ th: 'เมื่อหัวหน้ายืนยัน เครื่องนี้จะได้รับแจ้งเตือน', en: 'This device will be notified once your head approves' })
            : i18n.t({ th: 'ยังไม่ได้เปิดแจ้งเตือน — กลับมาเปิดแอปเพื่อดูผล', en: 'Notifications are off — open the app again to see the result' })"
          [primaryLabel]="i18n.t({ th: 'ตรวจสถานะอีกครั้ง', en: 'Check again' })"
          [primaryClass]="pushOn() ? '' : 'secondary'"
          (primary)="check()"
          [secondaryLabel]="otherHome() ? i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) : i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' })"
          (secondary)="exit()"
        >
          <section class="card w-full text-start easy-hide">
            <dl class="kv">
              <dt>{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}</dt><dd>{{ i18n.t(req().agency) }}</dd>
            </dl>
          </section>
          <app-contact-card class="w-full text-start easy-hide" [label]="{ th: 'รอนานเกินไป? ติดต่อหน่วยงาน', en: 'Waiting too long? Contact the agency' }" [contact]="req().contact" />
          <app-enable-push class="w-full" [(active)]="pushOn" [label]="{ th: 'เปิดแจ้งเตือนเพื่อรู้ผลทันที', en: 'Turn on notifications to hear right away' }" />
        </app-result-view>
```

### 3.4 เหตุผลของแต่ละจุด (ห้ามเปลี่ยนจากนี้)

- **ไอคอน `•••` → `icon="info"` สีกลาง** เพราะไม่มีไอคอน "รอ" ใน `shared/icon.ts` และห้ามเพิ่มไอคอนใหม่
- **คำอธิบาย 2 บรรทัด (มี `<br />`) → รวมเป็นบรรทัดเดียวคั่นด้วย ` · `** แบบเดียวกับที่ทำกับสถานะ rejected ใน commit `e87a8e3` (ข้อความภาษาอังกฤษเติม `.` ท้ายประโยค)
- **ข้อความเรื่องแจ้งเตือน → `footnote`** เพราะเปลี่ยนตาม `pushOn()` และ `footnote` มี `aria-live` อยู่แล้ว โปรแกรมอ่านหน้าจอจึงอ่านให้เมื่อผู้ใช้เปิดแจ้งเตือน
- **ปุ่มหลักใช้ `primaryClass`** เพื่อให้ได้พฤติกรรมเดิม: ถ้ายังไม่เปิดแจ้งเตือน ปุ่ม "ตรวจสถานะอีกครั้ง" เป็นปุ่มรอง (`btn secondary`) ถ้าเปิดแล้วเป็นปุ่มหลัก
- **ปุ่มรองใช้ `exit()`** ซึ่งมีอยู่แล้วในคลาส (`otherHome()` ? `leave(h)` : `signout()`) ห้ามเขียน method ใหม่
- **`easy-hide` ของการ์ดหน่วยงานและการ์ดติดต่อคงไว้** เพราะโหมดง่ายต้องซ่อนสองอย่างนี้เหมือนเดิม
- **`app-enable-push` อยู่ท้ายเนื้อหาเสริม** จึงยังแสดงอยู่เหนือปุ่มทันทีเหมือนของเดิม
- **ตำแหน่งที่ตั้งใจเปลี่ยน (ไม่ใช่ข้อผิดพลาด):** ข้อความเรื่องแจ้งเตือน ("เมื่อหัวหน้ายืนยัน เครื่องนี้จะได้รับแจ้งเตือน" / "ยังไม่ได้เปิดแจ้งเตือน — …") เดิมอยู่ใต้คำอธิบาย**เหนือการ์ด** ตอนนี้ย้ายไป**ใต้ปุ่ม** (ตัวข้อความเหมือนเดิม) ให้เขียนเรื่องนี้ในรายงานด้วย คนตรวจภาพจะได้ไม่เข้าใจผิดว่าข้อความหาย

### 3.5 ตรวจหลังแก้งาน B

```powershell
Select-String -Path frontend/src/app/pages/auth/auth-officer.ts -Pattern 'class="result'
```

ต้อง**ไม่พบ**ผลลัพธ์เลย

```powershell
Select-String -Path frontend/src/app/pages/auth/auth-officer.ts -Pattern 'leave\(|signout\(' 
```

ต้องยังพบ `leave(` กับ `signout(` ในส่วน TypeScript (`exit()` ยังเรียกใช้อยู่ ห้ามลบ method เหล่านี้)

---

## 4. งาน C — `[font:inherit]` 29 จุด → **ตัดออก ไม่ต้องทำ**

แผนแม่ระบุว่า `[font:inherit]` เป็นของตกค้างจาก codemod ที่ลบได้ แต่ตรวจโค้ดจริงแล้วพบว่า**ไม่ใช่**

- `frontend/src/tailwind.css` บรรทัด 4 ระบุว่า **"ไม่เปิด Preflight"** และ `styles.css` ก็ไม่มีกฎกลาง `button, input, select { font: inherit }`
- ดังนั้น `[font:inherit]` บน `<button>` / `<input>` / `<select>` (23 จุด) และ `[&_input]:[font:inherit]` ใน `head-zones.ts` (2 จุด) **ทำงานจริง** ถ้าลบ ปุ่มกับช่องกรอกจะกลับไปใช้ฟอนต์ระบบของเบราว์เซอร์
- ที่เหลือ 4 จุดเป็น `<div>` (`core/toast.ts:67`, `pages/admin/admin-box.ts:33,38,53`) ลบได้แต่ไม่ลดบรรทัดเลย และต้องเสี่ยงไปไล่เทียบกับกฎ `.kpi` ใน `styles.css`

**สรุป: ไม่แตะ `[font:inherit]` ในงานนี้**

---

## 5. ขั้นตรวจสอบก่อน commit (ทำตามลำดับ ทุกขั้นต้องผ่าน)

รันทุกคำสั่งจาก root ของ repo (`C:\aunopsjp\dev\smmb`)

### 5.1 Build

```powershell
npm --prefix frontend run build
```

- ต้อง**ไม่มี error**
- ต้อง**ไม่มี warning ใหม่**ที่ชี้มาที่ 2 ไฟล์นี้ โดยเฉพาะ `NG8113` (มี standalone import ที่ไม่ได้ใช้) ถ้าขึ้นเตือนว่า `Icon` ไม่ได้ใช้ใน `app-officer-sos-case` แสดงว่าลืมเอาออก · ถ้าขึ้นว่า `RouterLink` ไม่ได้ใช้ แสดงว่าไปแก้บล็อก `waiting` โดยไม่ตั้งใจ ให้ย้อนกลับไปตรวจ
- ต้องไม่มี error ว่าไม่รู้จัก `app-result-view` (ถ้ามี = ลืมใส่ `ResultView` ใน `imports`)

### 5.2 Unit test + lint

```powershell
npm --prefix frontend test -- --watch=false
```

```powershell
npm --prefix frontend run lint
```

- unit: ต้องผ่านทั้งหมด และจำนวนเทสต์ต้อง**ไม่น้อยกว่า baseline** (195 ตาม §0.5)
- lint: ต้อง **0 error** และ warning ต้องเป็นชุดเดิม 4 ตัวตาม §0.5 ไม่มีตัวใหม่

### 5.3 Web e2e ของ 2 flow ที่เกี่ยวข้อง

```powershell
npm --prefix frontend run e2e:web -- e2e/sos.spec.ts e2e/signup.spec.ts
```

- คำสั่งนี้เปิด backend จำลอง (พอร์ต 3211) กับเว็บ (พอร์ต 4211) ให้เอง ไม่ต้องเปิดเอง
- ถ้าล้มเพราะพอร์ตฐานข้อมูลถูกจองบน Windows ให้ตั้ง `$env:E2E_DB_PORT = '61339'` แล้วรันใหม่ (ดู `frontend/e2e/scripts/start-backend.mjs` บรรทัด 17)
- `e2e/sos.spec.ts` บรรทัด 130 ตรวจข้อความ `มีคนรับเรื่องแล้ว` ของงาน A1 โดยตรง
- `e2e/signup.spec.ts` บรรทัด 37 พาไปหน้า `/auth/waiting` (งาน B)
- **ถ้าล้ม:** อ่าน error ว่าหาข้อความ/ปุ่มอะไรไม่เจอ แล้วเทียบกับข้อความเดิม · **ห้ามแก้ไฟล์เทสต์ให้ผ่าน**

### 5.4 ตรวจด้วยตา (ถ่ายภาพหน้าจอแนบรายงาน)

1. เปิด backend จำลองกับเว็บตาม `.claude/launch.json` (ชื่อ `backend-mock` แล้วตามด้วย `frontend`) หรือใช้คำสั่ง:

   ```powershell
   npm --prefix backend run dev:mock
   ```

   ```powershell
   npm --prefix frontend start
   ```

2. ปรับหน้าต่างเป็นกว้าง **390px** แล้วดูทั้งโหมดปกติและโหมดง่าย (ตั้งที่ `/settings/display`) ทั้งธีมสว่างและธีมมืด
3. สิ่งที่ต้องเห็น:
   - **O09 ทุกสถานะ:** ไอคอนวงกลม → หัวข้อ → คำอธิบาย → การ์ด (ถ้ามี) อยู่ด้านบน และ**ปุ่มอยู่ชิดล่างจอ** (เพราะ `thumb`) · การ์ดกว้างเต็มแถว ไม่หดอยู่กลางจอ · ไม่มี scrollbar แนวนอน
   - **A11 รอหัวหน้ายืนยัน:** โหมดปกติเห็นการ์ดหน่วยงาน + การ์ดติดต่อ + ส่วนเปิดแจ้งเตือน + ปุ่ม 2 ปุ่ม + ข้อความเล็กใต้ปุ่ม · **โหมดง่ายไม่เห็นการ์ดหน่วยงานและการ์ดติดต่อ** · ตอนยังไม่เปิดแจ้งเตือน ปุ่ม "ตรวจสถานะอีกครั้ง" เป็นปุ่มรอง (พื้นไม่ทึบ)
4. **วิธีไปหน้า A11 (รอหัวหน้ายืนยัน) ด้วยข้อมูลจำลอง:** ไปที่ `http://localhost:4200/auth/signup/officer` (หน้า A10) แล้วสมัครเจ้าหน้าที่ใหม่
   - ขั้น 1: ช่อง "รหัสกลุ่มจากหัวหน้า" ใส่ `PX7K-2MQ9` (หน่วยงานจำลอง "สภ.เมือง (จำลอง)" ใน `backend/scripts/dev-mock.mjs`) แล้วกรอกช่องที่บังคับให้ครบ
   - ขั้น 2: ใช้**เบอร์ใหม่ที่ยังไม่มีในระบบ** (เช่น `0899` + ตัวเลขสุ่ม 6 หลัก) · รหัสผ่าน `pass1234` · ติ๊กยอมรับข้อตกลง → กด "ส่งคำขอสมัคร" → จะไปที่ `/auth/waiting` = A11
   - ทำซ้ำได้โดยใช้เบอร์ใหม่ทุกครั้ง · ถ้าสมัครไม่ผ่าน ให้เขียนในรายงานว่า "ยืนยัน A11 ด้วย e2e อย่างเดียว"
5. ถ้าเปิดหน้า O09 สถานะ taken/closed/cancelled ด้วยมือไม่ได้ (ต้องใช้ 2 บัญชีกับ SOS จริง) ให้เขียนในรายงานว่า "ยืนยันด้วย e2e อย่างเดียว"
6. **ห้ามแก้ข้อมูลจำลอง (seed), backend หรือฐานข้อมูล** เพื่อให้เปิดหน้าใดหน้าหนึ่งได้

### 5.5 a11y + สุขภาพโปรเจ็ค

ขณะที่ backend จำลองกับเว็บจากขั้น 5.4 ยังเปิดอยู่:

```powershell
node frontend/visual/axe-scan.mjs
```

ต้อง**ไม่พบ serious/critical** (สคริปต์ออกด้วย exit 1 ถ้าพบ)

```powershell
node scripts/project-guardian.mjs --full
```

ต้อง**ไม่มี FAIL** และไม่มี WARN ใหม่เมื่อเทียบกับ baseline (§0.5 = PASS ทุกข้อ) · ถ้าพบ WARN/FAIL ที่ไม่เกี่ยวกับ 2 ไฟล์นี้ **ห้ามแก้ ให้รายงาน**

---

## 6. Commit

เมื่อผ่านครบ §5 แล้วจึง commit **1 commit** (ไม่ push):

```powershell
git add frontend/src/app/pages/officer/officer-sos.ts frontend/src/app/pages/auth/auth-officer.ts
```

```powershell
git commit -m "Unslop รายการ 5 (ต่อ): O09 สถานะจบ (มีคนรับแล้ว · ปิดเรื่อง · ยกเลิก · ฉันรับแล้ว) และ A11 รอหัวหน้ายืนยัน ใช้ app-result-view · ปุ่มเจ้าหน้าที่ชิดล่างจอ"
```

- `git add` เฉพาะ 2 ไฟล์นี้ **ห้ามใช้ `git add -A` หรือ `git add .`** (repo มีไฟล์ภาพ/รายงานที่ไม่ควรติดเข้าไป)
- ก่อน commit รัน `git diff --stat` แล้วต้องเห็นแค่ 2 ไฟล์นี้

---

## 7. รายงานที่ต้องส่งกลับผู้ใช้

1. รายชื่อไฟล์ที่แก้ + `git diff --stat`
2. ผลของแต่ละขั้นใน §5 (ผ่าน/ไม่ผ่าน + ตัวเลข: จำนวนเทสต์ unit, จำนวน e2e ที่ผ่าน, จำนวน serious/critical ของ axe, ผล guardian)
3. ภาพหน้าจอ 390px: O09 (สถานะที่เปิดได้) และ A11 ทั้งโหมดปกติและโหมดง่าย
4. จุดที่โค้ดจริงไม่ตรงกับแผน (ถ้ามี) และสิ่งที่**ไม่ได้ทำ**พร้อมเหตุผล
5. hash ของ commit

---

## 8. เช็กลิสต์ "ห้าม" (ทวนก่อนส่งงาน)

- [ ] ไม่ได้แก้ไฟล์อื่นนอกจาก 2 ไฟล์
- [ ] ไม่ได้ลบ CSS ส่วนกลาง `.result` / `.big-icon` / `.push-end` / `.pad`
- [ ] ไม่ได้เปลี่ยนข้อความที่ผู้ใช้เห็น (ยกเว้นการรวม 2 บรรทัดเป็น ` · ` ใน A11 ตาม §3.4)
- [ ] เขียนในรายงานแล้วว่าข้อความเรื่องแจ้งเตือนของ A11 ย้ายจากเหนือการ์ดไปใต้ปุ่ม (ตั้งใจเปลี่ยน §3.4)
- [ ] ไม่ได้แก้ lint warning / guardian ที่มีอยู่ก่อน (§0.5)
- [ ] ไม่ได้แตะบล็อก `@case ('waiting')` ของ O09 และบล็อก suspended/rejected ของ A11
- [ ] ไม่ได้แก้ไฟล์เทสต์
- [ ] ไม่ได้แตะ `[font:inherit]`
- [ ] ไม่ได้ push

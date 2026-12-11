# เอกสารมาตรฐาน Tech-Stack (ฉบับภาษาคน + AI อ่านเข้าใจ)

> **คำสั่งสำหรับ AI:** เอกสารนี้เป็น **มาตรฐานกลาง** ใช้ได้กับทุกโปรเจกต์ ไม่ได้ผูกกับโปรเจกต์ใดโปรเจกต์หนึ่ง ทุกครั้งที่สร้างโปรเจกต์ เขียนโค้ด หรือปรับโครงสร้างใหม่ ให้ยึดตาม Tech-Stack และคำอธิบายหน้าที่ของแต่ละเครื่องมือในเอกสารนี้เป็นหลัก ห้ามใช้ AngularJS รุ่นเก่า (v1.x) และห้ามเอาไลบรารี UI ตัวอื่นที่ไม่ได้ระบุชื่อไว้ในเอกสารนี้มาปน (ตัวที่อยู่ใน "แคตตาล็อกตามสถานการณ์" เช่น cally, Tiptap, Leaflet, ECharts ถือว่าอนุญาตเมื่อมีงานนั้นจริง)

## วิธีใช้เอกสารนี้

- **แนบเอกสารนี้เมื่อ:** เริ่มโปรเจกต์ใหม่ หลังจากคุยวางแผนและสรุป flow ของระบบเสร็จแล้ว หรือตอนรีดีไซน์/ปรับโครงสร้างระบบเดิมใหม่
- **เก็บไว้ในโปรเจกต์ด้วย:** พอสร้างโปรเจกต์แล้ว ให้คัดลอกเอกสารนี้ไปไว้ที่ `docs/TECH-STACK.md` ของ repo และเขียนบรรทัดอ้างถึงไว้ใน `CLAUDE.md` (และ `AGENTS.md` สำหรับ AI ตัวอื่น) เพื่อให้ทุก session อ่านเอกสารนี้เองโดยไม่ต้องแนบใหม่
- **เอกสารนี้บอกว่า "ใช้เครื่องมืออะไร และใช้อย่างไร"** ส่วน "ระบบทำอะไร" (ฟีเจอร์ หน้าจอ ข้อมูล flow) ให้ยึดตามแผนที่คุยกันไว้ของแต่ละโปรเจกต์
- **เครื่องมือแบ่งเป็น 2 ระดับ**
  - **🟢 หลัก** : ใช้ทุกโปรเจกต์ ติดตั้งตั้งแต่เริ่ม
  - **🟡 ใช้เมื่อจำเป็น** : ติดตั้งเฉพาะเมื่อแผนของโปรเจกต์นั้นมีงานที่ต้องใช้จริง ห้ามติดตั้งเผื่อไว้ แต่ถ้าต้องใช้งานประเภทนั้น ให้ใช้ตัวที่กำหนดไว้ ห้ามเลือกตัวอื่นแทน
- ถ้าแผนของโปรเจกต์ขัดกับเอกสารนี้ หรือมีงานที่ไม่มีเครื่องมือกำหนดไว้ ให้ถามเจ้าของโปรเจกต์ก่อนตัดสินใจ

## ลำดับความสำคัญ (เมื่อข้อกำหนดขัดกัน)

1. **กฎเหล็ก** ในเอกสารนี้ (สูงสุด)
2. **แผนของโปรเจกต์** ที่คุยและสรุปกับเจ้าของโปรเจกต์ไว้แล้ว
3. **Tech-Stack** และข้อตกลงกลางในเอกสารนี้
4. **หลัก Ponytail** (ลดงานให้เล็กที่สุด) ใช้ลดงานได้เฉพาะ **ภายในกรอบ** ของข้อ 1-3 ห้ามอ้างเพื่อข้ามเครื่องมือหรือกฎที่บังคับไว้

> แผนของโปรเจกต์ (ข้อ 2) อยู่เหนือ Tech-Stack (ข้อ 3) ได้ **ก็ต่อเมื่อเจ้าของโปรเจกต์ยืนยันแล้วเท่านั้น** ถ้า AI เห็นว่าแผนต่างจากเอกสารนี้แต่ยังไม่มีการยืนยัน ให้ถามก่อนเสมอ
>
> **เจ้าของโปรเจกต์สั่งยกเว้นได้ทุกข้อ (รวมกฎเหล็ก)** เมื่อสั่งชัดเจนแล้ว ให้ทำตามและจดข้อยกเว้นนั้นไว้ในเอกสารของโปรเจกต์ AI ห้ามตีความยกเว้นเอง

## เวอร์ชันที่ใช้

ใช้ **รุ่น stable ล่าสุด ณ วันที่เริ่มโปรเจกต์** และไม่ต่ำกว่ารุ่นขั้นต่ำด้านล่าง

- **"stable"** หมายถึงรุ่นที่ npm ติด tag `latest` (แพ็กเกจที่ยังเป็นเลข 0.x แต่ปล่อยเป็น `latest` ถือว่าใช้ได้) ห้ามใช้รุ่น beta / rc / next / canary

> **ข้อยกเว้นที่อนุญาต (มีแค่นี้):** ของที่ผู้พัฒนายังติดป้าย beta/experimental ในเอกสารของตัวเอง แต่จำเป็นต่อ stack นี้
>
> - `@hey-api/client-angular` (ป้าย beta) ถ้าใช้ไม่ได้ ให้ถอยไปใช้ client แบบ fetch ของ hey-api แทน
> - plugin TanStack Query ของ hey-api (ป้าย experimental) ใช้ได้เสมอ เพราะเป็นตัว gen query/mutation options
> - `@tanstack/angular-query-experimental` ใช้ได้เฉพาะเมื่อ plugin ยังไม่รองรับ `@tanstack/angular-query` รุ่น stable (ดูหัวข้อ TanStack Angular Query)
>
> นอกเหนือจากนี้ห้ามใช้ของ beta/experimental

| เครื่องมือ  | รุ่นขั้นต่ำ                                                                                                                 |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| Node.js     | เลขคู่ที่เป็น LTS และเครื่องมือทุกตัวในตารางนี้รองรับครบ ขั้นต่ำ 22.12 (Angular 22 ไม่รองรับ Node 20 แล้ว)                  |
| TypeScript  | 6 ขึ้นไป (Angular 22 และ NestJS 12 ต้องใช้)                                                                                 |
| Nx          | 24.1 ขึ้นไป (รุ่นแรกที่รองรับ NestJS 12 ส่วน Angular 22 รองรับตั้งแต่ 23.1)                                                 |
| Angular     | 22 ขึ้นไป (Signal Forms และ Angular Aria เป็น stable, zoneless และ OnPush เป็นค่าเริ่มต้น, Vitest เป็น test runner มาตรฐาน) |
| TailwindCSS | v4 (ตั้งค่าผ่าน CSS `@import "tailwindcss"` ไม่ใช้ `tailwind.config.js`)                                                    |
| DaisyUI     | v5 (ใช้ผ่าน `@plugin "daisyui"` ในไฟล์ CSS)                                                                                 |
| NestJS      | 12.1 ขึ้นไป (เป็น ESM และมีระบบกัน CSRF กับ security headers ในตัวตั้งแต่ 12.1)                                             |
| Prisma      | 7 ขึ้นไป (ดูรายละเอียดที่หัวข้อ Prisma) ห้ามใช้ Prisma 8 จนกว่าจะออกรุ่น stable                                             |
| PostgreSQL  | 16 ขึ้นไป                                                                                                                   |

ล็อกเวอร์ชันไว้ใน `package.json` และ commit `package-lock.json` เสมอ ระบุ Node ใน `.nvmrc` หรือ `engines`

## Tech-Stack ที่กำหนดให้ใช้

### Frontend (ฝั่งหน้าบ้าน - สิ่งที่ผู้ใช้มองเห็นและกดเล่น)

- 🟢 **Angular (`ng`)** : **โครงสร้างหลักของหน้าเว็บ** เอาไว้แบ่งส่วนประกอบหน้าจอและจัดการข้อมูลอย่างเป็นระบบ เหมาะกับทำเว็บแอปจริงจัง (ใช้ Angular ยุคใหม่เท่านั้น)
- 🟢 **TailwindCSS** : **ชุดคำสั่งแต่งหน้าตา** เอาไว้จัดตำแหน่ง ปรับสี ขนาด และระยะห่างได้เร็วๆ ในไฟล์โค้ดเลย ไม่ต้องสลับไปเขียนไฟล์ CSS แยก
- 🟢 **DaisyUI** : **เฟอร์นิเจอร์สำเร็จรูป** วางทับบน Tailwind ทำให้มีปุ่ม การ์ด กล่องแจ้งเตือน หรือหน้าต่างเด้ง (Popup) สวยๆ พร้อมใช้ทันที

### Backend (ฝั่งหลังบ้าน - ห้องเครื่องและระบบประมวลผล)

- 🟢 **NestJS** : **ระบบหลังบ้าน** คอยรับคำสั่งจากหน้าเว็บ ไปประมวลผล แล้วส่งข้อมูลกลับ โครงสร้างคล้าย Angular ทำให้เขียนโค้ดสไตล์เดียวกันทั้งระบบ

### ETC (ตัวเสริมเพิ่มความเทพ)

- 🟢 **ng** (`Angular CLI`) : **ผู้ช่วยสร้างไฟล์อัตโนมัติ** เป็นคำสั่งหลังบ้านของ Angular เอาไว้สร้างหน้าใหม่ สร้างระบบใหม่ หรือสั่งรันโปรเจกต์ให้ได้มาตรฐานเดียวกัน (ใน Nx ให้ใช้ `nx g` / `nx serve` แทน)
- 🟢 **AngularCDK** (`@angular/cdk`) : **กลไกเบื้องหลังเฟอร์นิเจอร์** ไม่มีหน้าตาให้เห็น แต่คอยจัดการของยากๆ เช่น ระบบลากวาง (Drag & Drop), การเด้ง Overlay หรือเช็กขนาดหน้าจอ
- 🟢 **Aria** (`@angular/aria`) : **ระบบทางลาดและปุ่มลัดคีย์บอร์ด** ช่วยให้คนใช้คีย์บอร์ดกดเลื่อนเมนู (เช่น กด Tab หรือลูกศร) และโปรแกรมอ่านหน้าจอสำหรับผู้พิการ ใช้งานเว็บได้ตามมาตรฐาน (stable ตั้งแต่ Angular 22) ใช้สร้าง combobox, listbox, menu, tabs, tree ฯลฯ แบบไม่มีหน้าตา แล้วแต่งด้วย DaisyUI
- 🟢 **Icon Core** (`@ng-icons/core`) : **ปลั๊กพ่วงกลางสำหรับไอคอน** ใช้เป็นตัวกลางเสียบ Lucide เข้ากับเว็บ เผื่อวันหน้าหาไอคอนไหนใน Lucide ไม่เจอ จะได้ไปหยิบของค่ายอื่นมาเสียบเพิ่มได้ทันทีโดยโค้ดไม่พัง
- 🟢 **Lucide** (`@ng-icons/lucide`) : **กล่องไอคอนหลักของเว็บ** สไตล์เส้นมินิมอล สะอาดตา โหลดเฉพาะตัวที่ใช้ทำให้เว็บเบา
- 🟡 **TanStack Table** (`@tanstack/angular-table`) : **สมองกลจัดการตาราง** ใช้เมื่อตารางต้องมีการเรียงลำดับ (Sort), ค้นหา (Filter) หรือแบ่งหน้า (Pagination) แล้วปล่อยให้ DaisyUI แต่งหน้าตาให้สวย
- 🟡 **Virtual** : **ระบบโหลดเฉพาะแถวที่มองเห็น** ใช้เมื่อรายการหรือตารางมีข้อมูลเกินประมาณ 500 แถวในหน้าเดียว จะสร้างเฉพาะแถวที่โผล่บนหน้าจอ ทำให้เว็บไม่ค้างหรือกินแรม
  - รายการทั่วไปใช้ **CDK Virtual Scroll** (มีอยู่แล้วใน CDK) ส่วนตารางที่คุมด้วย TanStack Table ใช้ `@tanstack/angular-virtual`

### Fonts (ติดตั้งผ่าน `@fontsource/sarabun` และ `@fontsource/jetbrains-mono`)

ติดตั้งฟอนต์เป็นแพ็กเกจ npm แทนการโหลดจาก Google Fonts CDN เพื่อให้ใช้ได้ทั้ง offline, ใน Docker และใน PDF ของ Puppeteer โดยไม่ต้องพึ่งเน็ต (โหลดเฉพาะน้ำหนักที่ใช้ เช่น 400, 600, 700) แล้วผูกกับ class ของ Tailwind v4 ใน CSS: `@theme { --font-sans: "Sarabun", sans-serif; --font-mono: "JetBrains Mono", monospace; }`

- 🟢 **Sarabun** (`font-sans`) : **ฟอนต์หลักทั้งเว็บ** อ่านภาษาไทยและอังกฤษได้สบายตา เหมาะกับเนื้อหาทั่วไปและข้อความในตาราง
- 🟢 **JetBrains Mono** (`font-mono`) : **ฟอนต์ตัวเลขและรหัส** ตัวอักษรกว้างเท่ากันทุกตัว เอาไว้ใช้กับรหัสอ้างอิง เลขที่เอกสาร ตัวเลขจำนวนเงินในตาราง หรือโค้ด เพื่อให้ตัวเลขเรียงตรงกันเป๊ะ

### Database (ฐานข้อมูล - ตู้เก็บของของระบบ)

- 🟢 **PostgreSQL** : **ฐานข้อมูลหลัก** เก็บข้อมูลทั้งระบบ รองรับข้อมูลที่ผูกความสัมพันธ์กันซับซ้อนได้ดี
- 🟢 **Prisma** : **ล่ามคุยกับฐานข้อมูล** เขียนคำสั่งดึง/บันทึกข้อมูลแบบมี type ช่วยเช็กผิดตั้งแต่ตอนเขียน และมีระบบ migration ในตัว (ใช้เฉพาะตัว ORM ไม่ต้องใช้บริการ cloud ของ Prisma)
  - Prisma 7 **ต้องใช้ driver adapter** : ติดตั้ง `@prisma/adapter-pg` แล้วสร้าง client แบบ `new PrismaClient({ adapter })`
  - ค่าเชื่อมต่อฐานข้อมูลและคำสั่ง seed อยู่ใน `apps/api/prisma.config.ts` (ไม่ใส่ `url` ใน `schema.prisma` แล้ว) และไฟล์นี้ต้อง `import "dotenv/config"` เพราะ Prisma CLI ไม่โหลด `.env` เองแล้ว
  - schema อยู่ที่ `apps/api/prisma/schema.prisma` gen client ไปที่ `apps/api/src/generated/prisma` (ใส่ใน `.gitignore`) และต้องสั่ง `prisma generate` เอง เพราะ Prisma 7 ไม่ gen ให้อัตโนมัติแล้ว
  - ทุกคำสั่ง Prisma (generate / migrate / seed) ให้รันผ่าน Nx target ที่ตั้ง `cwd` เป็น `apps/api` เพราะ Prisma หา `prisma.config.ts` จากโฟลเดอร์ที่รันคำสั่ง แล้วให้ `postinstall` และขั้นตอน build เรียก target นี้ (ห้ามรัน `prisma` ตรงๆ จาก root ของ repo)
  - การบันทึกที่แตะหลายตารางพร้อมกัน (เช่น สร้างบิล + ตัดสต็อก) ต้องอยู่ใน `prisma.$transaction` เสมอ

### โครงสร้างโปรเจกต์ & การเชื่อมหน้าบ้าน-หลังบ้าน

- 🟢 **Nx monorepo** : **บ้านหลังเดียวของทั้งระบบ** เก็บ Angular กับ NestJS ไว้ใน repo เดียวกัน ใช้ build / test / lint ร่วมกัน (ตอนสร้าง workspace ให้ปฏิเสธ Nx Cloud)
  - สร้าง app ทั้งสองฝั่งผ่าน generator ของ Nx (`@nx/angular`, `@nx/nest`) ไม่ใช้ `ng new` / `nest new` แยก และต้องใช้ Nx ตามรุ่นในตาราง ไม่งั้นจะได้ Angular / NestJS รุ่นเก่ากว่าที่กำหนด
- 🟢 **@nestjs/swagger** + **@hey-api/openapi-ts** : **คู่มือ API อัตโนมัติ** NestJS สร้างไฟล์ OpenAPI ให้เอง แล้ว `@hey-api/openapi-ts` gen โค้ดเรียก API พร้อม type **และ query/mutation options ของ TanStack Angular Query** ให้ใช้ได้ทันที เป็น **แหล่ง type ของ API เพียงแหล่งเดียว** (ทำงานด้วย Node ล้วน ไม่ต้องติดตั้ง Java แบบ openapi-generator-cli)
  - เปิด **CLI plugin ของ `@nestjs/swagger`** เพื่อให้อ่าน type ของ DTO เอง ไม่ต้องใส่ `@ApiProperty()` ทุก field (ใน Nx ใส่ผ่าน `transformers` ของ build config ไม่ใช่ `nest-cli.json`)
  - ⚠️ **เช็กหลัง gen ครั้งแรกทุกโปรเจกต์:** เปิด `openapi.json` ดูว่ามี property ของ DTO ครบ ถ้าว่างแปลว่า plugin ไม่ทำงานกับ builder นั้น ให้ใส่ `@ApiProperty()` เองแทน
  - endpoint ต้องคืน **DTO class** (ไม่คืน record ของ Prisma ตรงๆ) swagger จึงรู้ type ของ response และกัน field ลับ (เช่น `passwordHash`) หลุดออกไป
  - field ที่เป็นเงิน (Decimal) ต้องระบุใน swagger ว่าเป็น `string` ไม่งั้น client ที่ gen มาจะได้ type `number` ผิด
  - ใช้ client แบบ **`@hey-api/client-angular`** (ทำงานบน `HttpClient` ของ Angular) เพื่อให้ interceptor ของ Angular ใช้ได้ เช่น ต่ออายุ token เมื่อเจอ 401 และตั้ง `baseUrl` เป็น `/api` แบบ relative เท่านั้น
  - ตั้ง Nx target เดียว (เช่น `nx run api-client:generate`) ที่ export `openapi.json` จาก NestJS แล้ว gen client ลง `libs/api-client` และ **commit ทั้ง `openapi.json` และโค้ดที่ gen** (เห็น diff ตอน API เปลี่ยน และหน้าบ้าน build ได้โดยไม่ต้องรอ api) ตั้งให้ ESLint / Prettier ข้ามโฟลเดอร์ที่ gen
- 🟢 **Docker** + **docker-compose** : **ห้องเครื่องสำเร็จรูป** รัน PostgreSQL, Redis (ถ้าใช้) และตัวแอปได้ด้วยคำสั่งเดียว ทุกเครื่องได้สภาพแวดล้อมเหมือนกัน (Docker Desktop ฟรีสำหรับใช้ส่วนตัว/องค์กรเล็ก ไม่ต้องล็อกอิน ถ้าเป็นองค์กรใหญ่ที่ต้องเสียค่า license ให้ใช้ Docker Engine บน WSL2 หรือ Podman แทน)

### Backend เพิ่มเติม

- 🟢 **class-validator** + **class-transformer** : **ด่านตรวจข้อมูลขาเข้า** แปลงข้อมูลที่ส่งมาให้เป็น class แล้วตรวจว่าถูกต้องก่อนเข้าระบบ (ต้องใช้คู่กัน ไม่งั้น `ValidationPipe` ทำงานไม่ครบ)
- 🟢 **@nestjs/config** + **Zod** : **ด่านตรวจค่าตั้งต้น** เช็กค่าใน `.env` ตอนเปิดระบบ ถ้าค่าผิดหรือขาดจะไม่ยอม start (Zod ใช้ตรวจ `.env` เท่านั้น ข้อมูลจาก request ใช้ class-validator)
- 🟢 **Security headers** (`app.useSecurityHeaders()` ในตัว NestJS 12.1+) : **เกราะป้องกัน header** ค่าเริ่มต้นเหมือน helmet 8 ไม่ต้องติดตั้งแพ็กเกจเพิ่ม (ใช้แทน helmet) ต้องเรียกก่อน `app.listen()` และเปิดหน้า Swagger UI เฉพาะตอน dev
- 🟢 **CSRF protection** (`app.enableCsrfProtection()` ในตัว NestJS 12.1+) : **กันเว็บอื่นแอบส่งคำสั่งแทนผู้ใช้** เช็กจาก header `Sec-Fetch-Site` / `Origin` ที่ browser ส่งมา ไม่ต้องใช้ token และไม่ต้องแก้โค้ดหน้าบ้าน (ต้องเป็น HTTPS หรือ localhost)
- 🟢 **@nestjs/throttler** : **ด่านจำกัดความถี่** กันการยิง request รัวๆ เกินกำหนด
  - ถ้าอยู่หลัง Caddy ต้องตั้ง `trust proxy` เป็น `1` (เชื่อ Caddy ตัวเดียว) และไม่เปิด port ของ API ออกภายนอกตรงๆ ไม่งั้นทุกคนจะถูกนับเป็น IP เดียวกัน
  - endpoint ล็อกอิน / ลืมรหัสผ่าน ตั้ง throttle เข้มกว่าปกติ
- 🟢 **Pino** (`nestjs-pino`) : **สมุดบันทึกระบบ** เขียน log แบบมีโครงสร้าง ค้นหาง่ายและเร็วกว่า logger ปกติ (ตั้ง `redact` ปิดบัง password, token, cookie, header `authorization` เสมอ)
- 🟡 **@nestjs/passport** + **passport-jwt** : **ระบบล็อกอิน** ใช้เมื่อระบบมีผู้ใช้ต้องล็อกอิน ตรวจตัวตนด้วย JWT token ที่อ่านจาก cookie (ใช้ `cookie-parser` + `ExtractJwt.fromExtractors`) ไม่ใช่จาก header `Authorization`
- 🟡 **CASL** : **ระบบกำหนดสิทธิ์ละเอียด** ใช้เมื่อระบบมีผู้ใช้หลายบทบาท (role) คุมว่าใครทำอะไรกับข้อมูลไหนได้บ้าง
- 🟡 **BullMQ** + **Redis** : **คิวงานหนัก** ใช้เมื่อมีงานที่ใช้เวลานาน เช่น ออกรายงาน ส่งอีเมล ให้ไปทำเบื้องหลัง ผู้ใช้ไม่ต้องรอ
- 🟡 **@nestjs/cache-manager** : **ความจำระยะสั้น** ใช้เมื่อมีข้อมูลที่ถูกเรียกบ่อยและไม่ค่อยเปลี่ยน เก็บผลลัพธ์ไว้ให้ตอบกลับเร็วขึ้น
- 🟡 **@nestjs/schedule** : **นาฬิกาปลุกของระบบ** ใช้เมื่อมีงานที่ต้องรันตามเวลา (cron job) ระบุ `timeZone: 'Asia/Bangkok'` ใน `@Cron` ทุกครั้ง เพราะเซิร์ฟเวอร์ตั้งเวลาเป็น UTC

### Frontend เพิ่มเติม

- 🟢 **TanStack Angular Query** : **ผู้จัดการข้อมูลจาก API** ทำ cache, refetch, สถานะ loading/error ให้อัตโนมัติ ทำงานกับ Signals ได้ดี อยู่ตระกูลเดียวกับ TanStack Table
  - **เลือกแพ็กเกจ:** ตอนเริ่มโปรเจกต์ให้เช็กเอกสาร plugin `tanstack-query` ของ `@hey-api/openapi-ts` ว่ารองรับ `@tanstack/angular-query` (stable) แล้วหรือยัง ถ้ารองรับ ใช้ตัว stable ถ้ายัง ใช้ `@tanstack/angular-query-experimental` ตามที่ plugin รองรับ (ใช้ตัวเดียวกันทั้งโปรเจกต์ ห้ามติดตั้งทั้งสองตัว)
- 🟢 **Angular Signal Forms** (`@angular/forms/signals`) : **ระบบฟอร์มยุคใหม่** สร้างฟอร์มและตรวจค่าด้วย Signals (stable ตั้งแต่ Angular 22) ใช้แบบเดียวทั้งโปรเจกต์ ห้ามผสมกับ Reactive Forms ในงานใหม่
- 🟢 **date-fns** + **@date-fns/tz** : **เครื่องมือจัดการวันที่** คำนวณ/จัดรูปแบบวันที่ แปลงเขตเวลา และแสดงชื่อเดือน/วันภาษาไทยด้วย locale `th`
  - ⚠️ date-fns **ไม่แปลงเป็นปี พ.ศ. ให้เอง** ให้ทำฟังก์ชันกลางตัวเดียว (เช่น `thaiDate`) ไว้ใน `libs/shared` ที่ใช้ `Intl.DateTimeFormat('th-TH-u-ca-buddhist', { timeZone: 'Asia/Bangkok' })` แล้วให้ pipe ฝั่งหน้าบ้านและ PDF ฝั่ง backend เรียกตัวเดียวกัน ห้ามบวก 543 กระจายหลายที่
- 🟢 **Toast** (DaisyUI `toast` + `alert` + service เล็กๆ ที่ใช้ signal) : **กล่องแจ้งเตือนเด้งมุมจอ** ไม่ต้องติดตั้งไลบรารีเพิ่ม และอัปเดตหน้าจอได้ปกติใน zoneless + OnPush
  - service ตัวเดียวทั้งแอป (`providedIn: 'root'` วางใน `apps/web/src/app/core/`) เก็บรายการเป็น signal มี `success()` / `info()` / `warning()` / `error()` ข้อความทั่วไปซ่อนเองหลังประมาณ 4 วินาที แต่ error ค้างไว้จนผู้ใช้กดปิด ข้อความที่ซ้ำกับอันที่ยังแสดงอยู่ไม่ต้องเพิ่ม และแสดงพร้อมกันไม่เกิน 3 อัน (อันเก่าสุดออกก่อน)
  - component แสดงผลวางที่ root component จุดเดียว ใช้ `toast toast-top toast-end` + `alert alert-success|info|warning|error` ทุกอันมีปุ่มปิด (`aria-label="ปิด"`) และข้อความยาวต้องตัดบรรทัดได้ ไม่ล้นจอ 375px
  - service เรียก `LiveAnnouncer` ของ Angular CDK (`@angular/cdk/a11y`) ให้ screen reader อ่านข้อความ (error ใช้ `'assertive'` นอกนั้น `'polite'`) จึงไม่ต้องใส่ `aria-live` / `role="alert"` ที่กล่องซ้ำ
  - ⚠️ ระหว่างที่ DaisyUI `modal` (`<dialog>` ที่เปิดด้วย `showModal()`) เปิดอยู่ toast จะอยู่ใต้ modal และกดไม่ได้ (z-index ช่วยไม่ได้) จึงให้ error จากการกดบันทึกฟอร์มใน modal แสดงในฟอร์มเอง ตามข้อ "จัดการ error ฝั่งหน้าบ้านที่จุดเดียว"
- 🟡 **@ngrx/signals** (SignalStore) : **คลังเก็บสถานะส่วนกลาง** ใช้เมื่อ state เริ่มซับซ้อนจน service + signal ธรรมดาไม่พอ เก็บเฉพาะ state ของหน้าจอ ข้อมูลจาก API ให้อยู่ใน TanStack Query ที่เดียว
- 🟡 **Apache ECharts** (`echarts` + `ngx-echarts`) : **ระบบกราฟ** ใช้เมื่อมีหน้า dashboard หรือรายงานที่ต้องแสดงกราฟ รองรับกราฟหลายแบบ และลื่นแม้ข้อมูลเยอะ

### Export / Report

- 🟡 **ExcelJS** : **ตัวสร้างไฟล์ Excel** ใช้เมื่อต้อง export ข้อมูลออกเป็น .xlsx
- 🟡 **Puppeteer** : **ตัวสร้าง PDF** ใช้เมื่อต้องออกเอกสาร PDF (เช่น ใบเสร็จ รายงาน) โดยเขียนหน้าตาเป็น HTML + Tailwind แล้วสั่งพิมพ์เป็น PDF สระและวรรณยุกต์ภาษาไทยด้วยฟอนต์ Sarabun แสดงถูกต้อง
  - CSS ของ template ให้ build ด้วย Tailwind CLI เป็น Nx target แล้วฝังลงใน HTML และก่อนสั่ง `page.pdf()` ต้องรอ `document.fonts.ready` ไม่งั้นจะได้ฟอนต์สำรองแทน Sarabun
  - ⚠️ ต้องโหลด Chromium (~150-200MB) ทำให้ Docker image ใหญ่ขึ้น ถือเป็นค่าใช้จ่ายที่ยอมรับแล้ว ให้ฝังฟอนต์ Sarabun ไว้ใน image และใช้ browser instance เดียวร่วมกัน ห้ามเปิดใหม่ทุก request

### คุณภาพโค้ด & การทดสอบ

- 🟢 **ESLint** (`angular-eslint`) + **Prettier** + **prettier-plugin-tailwindcss** : **ตำรวจจัดระเบียบโค้ด** ตรวจรูปแบบโค้ดให้เหมือนกันทั้งทีม และเรียง class Tailwind ให้อัตโนมัติ (ใช้ ESLint ทั้ง repo ไม่ใช้ oxlint)
- 🟢 **Husky** + **lint-staged** : **ด่านตรวจก่อน commit / push**
  - pre-commit : lint + format เฉพาะไฟล์ที่แก้
  - pre-push : `nx affected -t test` (รัน test เฉพาะส่วนที่กระทบ)
- 🟢 **Vitest** : **ระบบ unit test** ใช้ตัวเดียวทั้งฝั่ง Angular และ NestJS ไม่ใช้ Jest ใช้ค่าที่ generator ของ Nx ตั้งมาให้ (NestJS 12 ใช้ Vitest เป็นค่าเริ่มต้น)
  - ⚠️ ถ้า test ฝั่ง NestJS inject service ไม่ได้ แปลว่า vitest config ยังไม่มีตัวรองรับ decorator metadata (OXC หรือ `unplugin-swc`) ให้เพิ่มเข้าไป
- 🟢 **Playwright** : **หุ่นยนต์ทดสอบ E2E** จำลองการกดใช้งานเว็บจริงทั้ง flow

## ข้อตกลงกลาง (ใช้ทุกโปรเจกต์)

### โครงสร้างโฟลเดอร์ (Nx)

```
apps/
  web/                ← Angular
  api/                ← NestJS
    prisma/           ← schema.prisma + migrations
    prisma.config.ts  ← ค่าเชื่อมต่อ DB + seed
  web-e2e/            ← Playwright
libs/
  api-client/         ← openapi.json + โค้ดที่ gen จาก OpenAPI (ห้ามแก้มือ)
  ui/                 ← component กลางที่ใช้ซ้ำ (ย้ายมาที่นี่เมื่อถูกใช้ซ้ำจริง 2 ที่ขึ้นไปแล้วเท่านั้น)
  shared/             ← ค่าคงที่ / utility ที่ใช้ทั้งสองฝั่ง เช่น thaiDate, ปัดเศษเงิน (ห้าม import Angular/NestJS, ไม่มี type ของ API)
docs/TECH-STACK.md    ← สำเนาเอกสารนี้
CLAUDE.md / AGENTS.md ← ชี้มาที่ docs/TECH-STACK.md
docker-compose.yml
.env.example
```

### ข้อมูลและการคำนวณ

- **เงิน** : เก็บเป็น `Decimal` ใน Prisma (`@db.Decimal(18, 2)` หรือตามความละเอียดที่ต้องใช้) ห้ามใช้ `Float` / `number` คำนวณเงิน ส่งผ่าน API เป็น string
  - วิธีปัดเศษ (เช่น ปัดครึ่งขึ้น 2 ตำแหน่ง) อยู่ในฟังก์ชันกลางที่เดียว
  - **หน้าบ้านห้ามคำนวณยอดเงินจริง** ให้ backend คำนวณแล้วส่งกลับ หน้าบ้านแค่แสดงผลด้วย `Intl.NumberFormat('th-TH', { minimumFractionDigits: 2 })` ผ่าน pipe กลาง
- **วันเวลา** : เก็บเป็น UTC ด้วย `DateTime @db.Timestamptz(3)` (ค่าเริ่มต้นของ Prisma คือ `timestamp` ที่ไม่มี time zone ห้ามใช้) แสดงผลเป็นเวลา `Asia/Bangkok` ฝั่งหน้าบ้าน ใช้ปี พ.ศ. เฉพาะตอนแสดงผล และตั้ง container ทุกตัวเป็น `TZ=UTC`
- **วันที่อย่างเดียว** (เช่น วันครบกำหนด วันเกิด) : ใช้ `@db.Date` และส่งผ่าน API เป็น `"YYYY-MM-DD"` ห้ามแปลงเขตเวลา ไม่งั้นวันที่จะเลื่อนไป 1 วัน
- **ID** : ใช้ UUIDv7 (`@default(uuid(7)) @db.Uuid`) ซึ่งเรียงตามเวลา ทำ index ได้ดีกว่า v4 ไม่เปิดเผยเลข auto-increment ผ่าน API (เลขที่เอกสารที่คนอ่าน เช่น INV-2026-0001 ให้เป็นอีก field แยก)
- **ตรวจเงินขาเข้า** : field เงินใน DTO ใช้ `@IsDecimal({ decimal_digits: '0,2' })` (รับเป็น string) ไม่ใช้ `@IsNumber()`

### การล็อกอิน (เมื่อระบบมีการล็อกอิน)

- access token อายุสั้น (ประมาณ 15 นาที) + refresh token อายุยาว เก็บทั้งคู่ใน **httpOnly + Secure + SameSite=Lax cookie** ห้ามเก็บ token ใน `localStorage`
- refresh token ต้องเปลี่ยนใหม่ทุกครั้งที่ใช้ (rotation) และเก็บเป็น hash ใน DB เพื่อให้ logout / เพิกถอนได้
- รหัสผ่านเข้ารหัสด้วย **argon2** ห้ามเก็บรหัสผ่านตรงๆ หรือใช้ md5/sha
- หน้าบ้านรู้ว่าใครล็อกอินจาก `GET /api/auth/me` (ผ่าน TanStack Query) ไม่ decode token เอง ถ้าต้องซ่อนปุ่มตามสิทธิ์ ให้ส่ง rules ของ CASL มากับ `/auth/me` แล้วใช้ CASL ตัวเดียวกันเช็กฝั่งหน้าบ้าน ห้ามเขียนเงื่อนไขสิทธิ์ซ้ำ
- **ไม่ต้องเปิด CORS** เพราะหน้าเว็บกับ API อยู่ origin เดียวกัน (ผ่าน proxy ตอน dev และ Caddy ตอนขึ้นจริง) ถ้ามี frontend อื่นต่าง origin ค่อยเปิด CORS ให้ origin นั้น และใส่ไว้ใน `trustedOrigins` ของ `enableCsrfProtection` ด้วย
- **HTTPS ทุกที่ที่ไม่ใช่เครื่อง dev** (รวมระบบที่ใช้ในวง LAN ให้ใช้ Caddy `tls internal` แล้วให้เครื่องผู้ใช้เชื่อถือ root CA ของ Caddy) เพราะ cookie แบบ Secure และการกัน CSRF ต้องใช้ HTTPS
- ตอน dev ให้หน้าเว็บเรียก API ผ่าน proxy ของ Angular dev server (`/api` → NestJS) เพื่อให้อยู่ origin เดียวกัน cookie จะทำงานเหมือนตอนขึ้นจริงหลัง Caddy

### รูปแบบ API

- **Error response** ทุก endpoint ใช้รูปแบบเดียวกัน (ผ่าน Exception Filter กลาง) ข้อความเป็นภาษาไทยที่ผู้ใช้อ่านเข้าใจ:
  ```json
  {
    "statusCode": 400,
    "message": "ข้อความอ่านเข้าใจได้",
    "errors": [{ "field": "email", "message": "..." }]
  }
  ```
- **Pagination** ใช้รูปแบบเดียวกัน:
  - request: `?page=1&pageSize=20&sort=createdAt:desc&search=...`
  - response: `{ "data": [...], "meta": { "page": 1, "pageSize": 20, "total": 135 } }`
  - field ที่ใช้ `sort` / filter ได้ต้องมี whitelist ใน DTO ห้ามส่งชื่อ field จาก request เข้า Prisma ตรงๆ
  - `pageSize` จำกัดสูงสุด (เช่น 100)
- **Validation error** : ตั้ง `exceptionFactory` ของ `ValidationPipe` ให้แปลง error ของ class-validator เป็นรูปแบบ `errors[]` ด้านบน และเปิด `whitelist: true, forbidNonWhitelisted: true, transform: true` (query string ที่เป็นตัวเลขใส่ `@Type(() => Number)`)
- ชื่อ endpoint เป็นพหูพจน์ kebab-case เช่น `/api/purchase-orders/:id`
- **แก้ข้อมูลพร้อมกันหลายคน** : ตารางที่หลายคนแก้ได้ (เอกสาร, สต็อก) ให้มี field `version` แล้ว update ด้วย `where: { id, version }` + `version: { increment: 1 }` ถ้า Prisma โยน `P2025` ให้ตอบ `409 Conflict` ให้ผู้ใช้โหลดข้อมูลใหม่
- **จัดการ error ฝั่งหน้าบ้านที่จุดเดียว** ห้ามเขียนจัดการ error ซ้ำทุก component แบ่งหน้าที่ดังนี้:
  - **HTTP interceptor** : เจอ 401 ให้ต่ออายุ token แล้วลองใหม่ 1 ครั้ง ถ้ายังไม่ได้ให้ไปหน้าล็อกอิน (interceptor ไม่เด้ง toast เอง)
  - **`onError` ของ `QueryCache` + `MutationCache`** (ตั้งตอนสร้าง `QueryClient`) : error อื่นทั้งหมดแสดงด้วย toast ต้องตั้งทั้งสองตัว ถ้าตั้งแค่ `QueryCache` error ตอนกดบันทึก (mutation) จะไม่ขึ้นเลย
  - **error จากการกดบันทึกฟอร์ม** (รวมฟอร์มใน modal) : ให้ฟอร์มแสดงเอง ไม่เด้ง toast โดยใส่ `meta: { formError: true }` ใน mutation แล้วให้ `MutationCache` ข้าม toast เมื่อเจอ meta นี้ ฟอร์มแสดง `errors[]` ใต้ช่องที่ผิด และ `message` เป็น `alert alert-error` บนฟอร์ม (ใส่ `role="alert"`) การแปลง `errors[]` เป็น error ของช่องใน Signal Forms ให้ทำเป็น helper กลางตัวเดียวใน `apps/web/src/app/core/` (ที่เดียวกับ toast service เพราะ `libs/shared` ห้าม import Angular) ห้ามเขียนแปลงเองทุกฟอร์ม

### ความลับและค่าตั้งค่า

- ห้าม commit ไฟล์ `.env` (ใส่ใน `.gitignore`) ให้มี `.env.example` ที่มีทุก key แต่ไม่มีค่าจริงแทน
- ห้ามฝังรหัสผ่าน, key, token ในโค้ด ทุกค่าต้องมาจาก `.env` ผ่าน `@nestjs/config`
- ฝั่ง Angular ห้ามมีความลับใดๆ เพราะทุกอย่างที่ build ออกไปผู้ใช้เปิดดูได้

### ธีม (DaisyUI)

- ค่าเริ่มต้นใช้ธีมสว่าง (`light`) 1 ธีม และกำหนดสีหลักของแบรนด์ผ่าน custom theme ของ DaisyUI
- dark mode **ไม่ทำโดยค่าเริ่มต้น** ทำเฉพาะเมื่อแผนของโปรเจกต์ระบุไว้ (ถ้าทำ ให้ใช้ธีม `dark` ของ DaisyUI สลับผ่าน `data-theme`)
- ใช้สีผ่าน semantic class ของ DaisyUI (`bg-primary`, `text-base-content`, `bg-base-200`) ห้ามใส่ค่าสีตรงๆ ในหน้าจอ (ใส่ได้เฉพาะในไฟล์กำหนดธีม)

### Responsive

- ออกแบบแบบ **mobile-first** (เขียน class สำหรับจอเล็กก่อน แล้วเพิ่ม `md:` / `lg:`)
- ทุกหน้าต้องใช้งานได้ที่ความกว้าง **375px (มือถือ), 768px (แท็บเล็ต), 1280px (จอคอม)** ตารางกว้างให้เลื่อนแนวนอนในกรอบ (`overflow-x-auto`) หรือเปลี่ยนเป็นการ์ดบนมือถือ

### การทดสอบ (ขั้นต่ำ)

- **unit test (Vitest)** : บังคับกับ logic สำคัญ ได้แก่ การคำนวณเงิน/ภาษี, สิทธิ์ (CASL), การเปลี่ยนสถานะเอกสาร ส่วน UI ธรรมดาไม่บังคับ
- **E2E (Playwright)** : อย่างน้อย flow หลักของแต่ละ Role 1 เส้นทาง (เช่น ล็อกอิน → สร้างเอกสาร → อนุมัติ)
- ไม่ตั้งเป้า coverage เป็นตัวเลข (ตามหลัก Ponytail) แต่ test ที่มีต้องผ่านทั้งหมดก่อน push / merge (Husky pre-push + CI)

### Git

- commit message แบบ **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `chore:` …) เขียนเนื้อความเป็นไทยหรืออังกฤษก็ได้
- ทำงานบน branch แยก (`feat/xxx`, `fix/xxx`) ไม่ commit ตรงเข้า `main`

## แคตตาล็อกตามสถานการณ์ ("อยากได้ระบบแบบนี้ ใช้ตัวไหน")

ทุกตัวในส่วนนี้เป็น 🟡 ใช้เมื่อจำเป็น ฟรีทั้งหมดและไม่ต้องล็อกอิน **ยกเว้นแถวที่มี ⚠️** **ให้ลองทางที่ไม่ต้องติดตั้งอะไรเพิ่ม (คอลัมน์ "ลองก่อน") ก่อนเสมอ** ถ้าไม่พอค่อยใช้คอลัมน์ "เครื่องมือ"

### ระบบหลังบ้านและข้อมูล

| อยากได้ / เจอสถานการณ์                                               | ลองก่อน (ไม่ต้องติดตั้ง)                                                                                                                                 | เครื่องมือ                                                                                                                                  | วิธีใช้สั้นๆ                                                                                                                                                                   |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| อัปโหลดไฟล์ / รูป                                                    | `FileInterceptor` + `ParseFilePipe` (ตรวจชนิด/ขนาด) ของ NestJS เก็บลงดิสก์ (ต้อง mount volume ใน docker-compose ไม่งั้นไฟล์หายเมื่อสร้าง container ใหม่) | **Garage** 2.3+ (self-host S3-compatible ผ่าน Docker โหมด `--single-node` + volume ถาวร) + `@aws-sdk/client-s3` (`forcePathStyle: true`)    | ตั้งชื่อไฟล์ใหม่เป็น UUID ไม่ใช้ชื่อที่ผู้ใช้ส่งมา เก็บแค่ path ใน DB (MinIO เลิกพัฒนาแล้ว ห้ามใช้)                                                                            |
| ย่อ / ปรับขนาดรูป                                                    | —                                                                                                                                                        | **sharp**                                                                                                                                   | ทำตอนอัปโหลด สร้าง thumbnail เก็บคู่กัน                                                                                                                                        |
| ส่งอีเมล                                                             | —                                                                                                                                                        | **Nodemailer** (ส่ง) + **Mailpit** (Docker, ดักอีเมลตอน dev)                                                                                | ส่งผ่านคิว BullMQ ถ้าส่งเยอะ, ตอน dev ห้ามส่งออกจริง ⚠️ ตอนขึ้นจริงต้องใช้ SMTP ของผู้ให้บริการซึ่งต้องมีบัญชี → ถามเจ้าของโปรเจกต์ก่อน (กฎข้อ 10)                             |
| แจ้งเตือนแบบ realtime / อัปเดตหน้าจอทันที                            | **SSE** (`@Sse()` ของ NestJS) สำหรับส่งทางเดียว                                                                                                          | **@nestjs/websockets** + **socket.io** (เมื่อต้องคุยสองทาง เช่น แชต)                                                                        | ได้ event แล้วสั่ง `invalidateQueries` ให้ TanStack Query โหลดใหม่ ไม่เก็บข้อมูลซ้ำ                                                                                            |
| ส่วนอื่นของระบบต้องรู้เมื่อเกิดเหตุการณ์ (เช่น สร้างบิลแล้วตัดสต็อก) | เรียก service ตรงๆ                                                                                                                                       | **@nestjs/event-emitter**                                                                                                                   | ใช้เมื่อมีผู้รับเหตุการณ์ 2 ที่ขึ้นไป                                                                                                                                          |
| ค้นหาข้อความ / ค้นแบบพิมพ์ผิดได้                                     | `ILIKE` ของ PostgreSQL                                                                                                                                   | **pg_trgm** (GIN index ช่วยให้ `ILIKE` เร็วขึ้น) → ถ้าต้องค้นแบบพิมพ์ผิดได้ / จัดอันดับผลลัพธ์ ใช้ **Meilisearch** (self-host, ตัดคำไทยได้) | Full-Text Search ของ PostgreSQL ตัดคำไทยไม่ได้ ห้ามใช้กับข้อความไทย เปิด extension ผ่าน migration                                                                              |
| ประวัติการแก้ไข (ใครแก้อะไร เมื่อไร)                                 | ตาราง `audit_log` + Prisma Client extension                                                                                                              | —                                                                                                                                           | บันทึก userId, action, before/after เป็น JSON                                                                                                                                  |
| ลบแบบกู้คืนได้                                                       | field `deletedAt`                                                                                                                                        | —                                                                                                                                           | กรองผ่าน Prisma extension กลาง ไม่เขียนเงื่อนไขซ้ำทุก query field ที่ต้อง unique (เช่น email) ทำ partial unique index (`WHERE "deletedAt" IS NULL`) ด้วย SQL ใน migration      |
| นำเข้าไฟล์ Excel / CSV                                               | —                                                                                                                                                        | **ExcelJS** (อ่าน .xlsx), **papaparse** (CSV)                                                                                               | ตรวจทุกแถวด้วย class-validator แล้วรายงานแถวที่ผิดกลับไป                                                                                                                       |
| ข้อมูลตัวอย่าง / seed สำหรับ dev และ test                            | ไฟล์ seed ที่ตั้งไว้ใน `prisma.config.ts`                                                                                                                | **@faker-js/faker**                                                                                                                         | seed ต้องรันซ้ำได้ไม่พัง                                                                                                                                                       |
| เช็กว่าระบบยังทำงาน (health check)                                   | endpoint `/health` ธรรมดา                                                                                                                                | **@nestjs/terminus**                                                                                                                        | เช็ก DB / Redis ใช้กับ `healthcheck` ของ docker-compose ให้ service อื่นรอจนพร้อม (`depends_on: condition: service_healthy`) Docker ไม่ restart container ที่ unhealthy ให้เอง |
| ยืนยันตัวตน 2 ชั้น (2FA / OTP แอป)                                   | —                                                                                                                                                        | **otplib** + **qrcode**                                                                                                                     | ใช้กับ role ที่มีสิทธิ์สูง                                                                                                                                                     |
| ล็อกอินผ่าน Google / Microsoft                                       | —                                                                                                                                                        | **passport-google-oauth20** ฯลฯ                                                                                                             | ⚠️ ต้องสมัคร developer account ของผู้ให้บริการ → ต้องถามเจ้าของโปรเจกต์ก่อน (กฎข้อ 10)                                                                                         |
| แปลงตัวเลขเงินเป็นคำอ่านไทย (หนึ่งร้อยบาทถ้วน)                       | เขียนฟังก์ชันเองใน `libs/shared`                                                                                                                         | **bahttext**                                                                                                                                | ใช้ในใบเสร็จ / ใบกำกับภาษี                                                                                                                                                     |
| เลขที่เอกสารรันต่อเนื่อง (INV-2026-0001)                             | ตาราง counter + `update` แบบ `increment` (atomic) ใน transaction เดียวกับการสร้างเอกสาร                                                                  | —                                                                                                                                           | ห้ามนับจาก `count()` เพราะชนกันได้ และเลขจะไม่ข้ามถ้าการสร้างเอกสารล้มเหลว                                                                                                     |

### หน้าบ้าน

| อยากได้ / เจอสถานการณ์                       | ลองก่อน (ไม่ต้องติดตั้ง)                  | เครื่องมือ                                                                               | วิธีใช้สั้นๆ                                                                                                                                                                         |
| -------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| เลือกวันที่ (date picker)                    | `<input type="date">` + class DaisyUI     | **cally** (web component ที่ DaisyUI แนะนำ)                                              | component ที่ใช้ต้องใส่ `CUSTOM_ELEMENTS_SCHEMA` ช่องเลือกวันที่แสดงปีตามวิดเจ็ต/browser (บังคับเป็น พ.ศ. ไม่ได้ทุกตัว) และส่งค่าเป็น `YYYY-MM-DD` ส่วนข้อความแสดงผลใช้ pipe ปี พ.ศ. |
| dropdown ค้นหาได้ / autocomplete             | DaisyUI `dropdown` + `input`              | Angular CDK Overlay + `@angular/aria` combobox                                           | ห้ามเพิ่มไลบรารี select ภายนอก                                                                                                                                                       |
| ลากวาง / เรียงลำดับ                          | —                                         | **Angular CDK Drag & Drop** (มีอยู่แล้ว)                                                 | —                                                                                                                                                                                    |
| หน้าต่าง popup / dialog                      | DaisyUI `modal`                           | Angular CDK Dialog (เมื่อต้องเปิดจากโค้ด / ส่งค่ากลับ)                                   | —                                                                                                                                                                                    |
| แก้ไขข้อความแบบ rich text (ตัวหนา ลิสต์ รูป) | `<textarea>`                              | **Tiptap** (`@tiptap/core`, ใช้เฉพาะส่วนฟรี)                                             | แสดงผลผ่าน `[innerHTML]` (Angular sanitize ให้เอง) ห้ามใช้ `bypassSecurityTrustHtml` ถ้าต้องนำ HTML นี้ไปลง PDF ต้อง sanitize ฝั่ง backend ก่อน (ถามก่อนเลือกไลบรารี)                |
| แสดง Markdown                                | —                                         | **marked**                                                                               | แสดงผลผ่าน `[innerHTML]` (Angular sanitize ให้เอง) ห้ามใช้ `bypassSecurityTrustHtml`                                                                                                 |
| สร้างบาร์โค้ด / QR code                      | —                                         | **bwip-js** (ทำได้ทั้งหน้าบ้านและหลังบ้าน)                                               | QR พร้อมเพย์ใช้ **promptpay-qr** สร้างข้อความ แล้วให้ bwip-js วาดเป็น QR                                                                                                             |
| สแกนบาร์โค้ด / QR ด้วยกล้อง                  | `BarcodeDetector` ของ browser             | **barcode-detector** (polyfill ที่ใช้ ZXing-C++ WebAssembly ใช้ API เดียวกับของ browser) | วางไฟล์ `.wasm` ไว้ในเว็บเราเอง (ตั้งผ่าน `prepareZXingModule`) ไม่โหลดจาก CDN และมีช่องพิมพ์รหัสเองเป็นทางสำรองเสมอ                                                                 |
| แผนที่                                       | —                                         | **Leaflet** + **OpenStreetMap**                                                          | ไม่ต้องใช้ key (ห้ามใช้ Google Maps เพราะต้องมี key + บัตร)                                                                                                                          |
| หลายภาษา (ไทย/อังกฤษ)                        | ใช้ภาษาไทยภาษาเดียว                       | **@jsverse/transloco**                                                                   | ทำเฉพาะเมื่อแผนระบุว่าต้องมีหลายภาษา                                                                                                                                                 |
| ใช้งานแบบติดตั้งบนมือถือ / offline           | responsive ปกติ                           | **@angular/pwa** (Service Worker)                                                        | —                                                                                                                                                                                    |
| พิมพ์หน้าจอ / พิมพ์ใบเสร็จจาก browser        | CSS `@media print` + `window.print()`     | Puppeteer (ถ้าต้องได้ไฟล์ PDF)                                                           | —                                                                                                                                                                                    |
| ฟอร์มหลายขั้นตอน (wizard)                    | DaisyUI `steps` + signal เก็บขั้นปัจจุบัน | —                                                                                        | —                                                                                                                                                                                    |

### Deploy / Server (ตอนขึ้นใช้งานจริง)

| อยากได้ / เจอสถานการณ์             | เครื่องมือ                                                               | วิธีใช้สั้นๆ                                                                                                                                                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ขึ้นเซิร์ฟเวอร์ + HTTPS อัตโนมัติ  | **Caddy** (Docker)                                                       | reverse proxy: `/api` → NestJS ที่เหลือ → ไฟล์ Angular (fallback ไป `index.html`) ขอ HTTPS ให้เองเมื่อมีโดเมนจริง หรือใช้ `tls internal` ในวง LAN และตั้ง security headers ของหน้าเว็บที่ Caddy ด้วย เพราะ `useSecurityHeaders()` คุมแค่ response ของ API |
| อัปเดตโครงสร้างฐานข้อมูลตอน deploy | **`prisma migrate deploy`**                                              | รันก่อนสตาร์ท API ทุกครั้งที่ deploy ห้ามใช้ `migrate dev` / `db push` กับฐานข้อมูลจริง                                                                                                                                                                   |
| สำรองฐานข้อมูล                     | **pg_dump** + cron ของเซิร์ฟเวอร์ (`docker compose exec db pg_dump ...`) | สำรองทุกวัน เก็บแยกเครื่อง และต้องเคยทดสอบกู้คืนจริง                                                                                                                                                                                                      |
| CI ตรวจโค้ดอัตโนมัติ               | **GitHub Actions**                                                       | รัน lint + test + build ทุก push (`nx affected`) ⚠️ ใช้ได้เฉพาะเมื่อโปรเจกต์อยู่บน GitHub อยู่แล้ว (ต้องมีบัญชี) ถ้าไม่ใช่ ให้ถามก่อนตามกฎข้อ 10 ระหว่างนี้ Husky ทำหน้าที่ตรวจแทน                                                                        |

## Skills ที่ใช้ในโปรเจกต์ (เรียกใช้ตามสถานการณ์)

> **ถ้าไม่มี skill นั้นในเครื่องมือ AI ที่ใช้อยู่** (คนละเครื่อง / คนละโปรแกรม) ให้ทำตามหลักการในช่อง "หน้าที่" แทน ห้ามข้ามขั้นตอนนั้นไป
>
> **ชื่อ skill อาจต่างกันตามเครื่อง** เช่น `/design-ux` บางเครื่องลงทะเบียนเป็น `agentic-design-ux` ถ้าเรียกชื่อสั้นไม่ติด ให้ใช้ชื่อเต็ม
>
> **ถ้าคำแนะนำของ skill ขัดกับเอกสารนี้ ให้ยึดเอกสารนี้** (skill อาจอิง Angular / NestJS รุ่นเก่า เช่น NgModule หรือ Jest)

### 🔒 เปิดตลอดเวลา

- `/ponytail` : **โหมดขี้เกียจอย่างฉลาด** เลือกทางแก้ที่เล็กที่สุดแต่แก้ปัญหาได้ครบ ลดจำนวนโค้ดที่ต้องเขียน ไม่เขียนเกินจำเป็น ไม่เพิ่มของเผื่อไว้
  - skill ไม่ค้างข้าม session ให้ **เรียก `/ponytail` ตั้งแต่เริ่มทุก session** และถึงไม่ได้เรียก ก็ต้องทำตามหลักนี้อยู่ดี (ดูกฎเหล็กข้อ 12)
  - อยู่ใต้ "ลำดับความสำคัญ" ด้านบน ห้ามอ้าง ponytail เพื่อข้ามเครื่องมือหรือกฎที่บังคับไว้

### 1. ช่วงวางแผน (ก่อนเขียนโค้ด)

| Skill                               | หน้าที่                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `/grill-with-docs` หรือ `/grill-me` | **ซักถามแผนจนครบทุกมุม** ก่อนลงมือ (`/grill-with-docs` จะอัปเดตเอกสารโปรเจกต์ไปพร้อมกัน, `/grill-me` ซักอย่างเดียว) |
| `/userflow`                         | **เลือก pattern ของ flow** ให้เหมาะกับแต่ละหน้า เช่น ฟอร์ม ตาราง การค้นหา                                           |

### 2. ช่วงเขียนโค้ด

| Skill                | หน้าที่                                                                   |
| -------------------- | ------------------------------------------------------------------------- |
| `/angular-architect` | **ผู้เชี่ยวชาญ Angular** ออกแบบโครงสร้างฝั่งหน้าบ้าน                      |
| `/nestjs-expert`     | **ผู้เชี่ยวชาญ NestJS** ออกแบบโครงสร้างฝั่งหลังบ้าน                       |
| `/tdd`               | **เขียน test ก่อนโค้ด** ใช้กับ logic สำคัญ เช่น การคำนวณเงิน สิทธิ์ผู้ใช้ |
| `/diagnosing-bugs`   | **ไล่หาสาเหตุบั๊กอย่างเป็นระบบ** ใช้เมื่อเจอบั๊กหรือระบบช้า               |

### 3. ช่วงตรวจหน้าจอ (ตรวจอย่างเดียว ยังไม่แก้)

| Skill                   | หน้าที่                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------- |
| `/unslop`               | **ตรวจหน้าตาที่ดูเหมือน AI ทำ (AI Slop)** แล้วเสนอทิศทางปรับ โดยอิงหลัก User Friendly และ Responsive UI |
| `/design-ux`            | **ตรวจ UX** ว่าผู้ใช้แต่ละ Role ใช้งานหน้านั้นได้ง่าย เข้าใจ ไม่สะดุด                                   |
| `/better-colors`        | **ตรวจระบบสี** และค่าความต่างของสี (contrast)                                                           |
| `/better-typography`    | **ตรวจตัวอักษร** ขนาด ระยะบรรทัด การตัดคำ                                                               |
| `/better-layout`        | **ตรวจระยะห่างและการจัดวาง** การจัดกลุ่ม และ responsive                                                 |
| `/better-accessibility` | **ตรวจ a11y เต็มรูปแบบ** คีย์บอร์ด, focus, ARIA, screen reader                                          |
| `/better-writing`       | **ตรวจข้อความบนหน้าจอ** ปุ่ม ข้อความ error หน้าว่าง ให้เข้าใจง่าย                                       |

### 4. ช่วงลงมือแก้ UI

| Skill         | หน้าที่                                                       |
| ------------- | ------------------------------------------------------------- |
| `/impeccable` | **ลงมือทำจริง** ปรับ UI ตามทิศทางที่ skill ตรวจในข้อ 3 เสนอมา |

### 5. ก่อนส่งงาน

| Skill                             | หน้าที่                                                       |
| --------------------------------- | ------------------------------------------------------------- |
| `/code-review`                    | **ตรวจโค้ด** ก่อน merge ว่าตรงมาตรฐานและตรงกับที่วางแผนไว้    |
| `/security-reviewer`              | **ตรวจช่องโหว่** โดยเฉพาะส่วน auth และสิทธิ์                  |
| `/verification-before-completion` | **ตรวจว่าเสร็จจริง** ต้องรัน/ทดสอบให้เห็นผลก่อนบอกว่างานเสร็จ |

**ลำดับการใช้งานฝั่ง UI:** ตรวจก่อน (skill ในข้อ 3) → สรุปทิศทางให้เจ้าของโปรเจกต์อนุมัติ → ลงมือด้วย `/impeccable`

**ตัวอย่างคำสั่ง:**

- `/grill-with-docs` ซักแผนระบบ xxx ให้ครบก่อนเริ่มเขียนโค้ด
- `/unslop` ตรวจหน้า xxx และหน้าย่อยของหน้า xxx ของฝั่งผู้ใช้งาน xxx ขอทิศทางก่อน ยังไม่ต้องแก้โค้ด อิงหลัก User Friendly และ Responsive UI ด้วย
- `/design-ux` ตรวจหน้า xxx และหน้าย่อยของหน้า xxx ของฝั่งผู้ใช้งาน xxx
- `/better-colors` `/better-typography` `/better-layout` `/better-accessibility` ตรวจสี ตัวอักษร ระยะห่าง และ a11y ของหน้า xxx
- `/impeccable` ทำตามทิศทางที่เสนอมาทั้งหมดได้เลย

**ข้อกำหนด:**

- skill ในข้อ 3 ให้ **เสนอทิศทางเท่านั้น ห้ามแก้โค้ดเอง** จนกว่าจะได้รับคำสั่งให้ลงมือ
- ตอนลงมือแก้ด้วย `/impeccable` ต้องยังอยู่ในกรอบ Tech-Stack นี้ (DaisyUI + Tailwind, Lucide, Sarabun / JetBrains Mono) ห้ามเพิ่มไลบรารี UI ตัวอื่น
- ข้อเสนอเรื่องสีจาก skill ให้ลงที่ตัวแปรธีมของ DaisyUI ไม่ใส่สีตรงๆ ในหน้าจอ

## กฎเหล็กสำหรับ AI เวลาเขียนโค้ดจากเอกสารนี้

1. **ต้องใช้ Angular ยุคใหม่เท่านั้น** (Standalone Components, Signals, `@if`, `@for`) ห้ามเขียนโค้ดแบบ AngularJS 1.x (`$scope`, `ng-repeat`) และห้ามสร้าง `NgModule` ใหม่
   - zoneless และ OnPush เป็นค่าเริ่มต้นแล้ว ห้ามเพิ่ม `zone.js` กลับเข้ามา
   - ทุก route ใช้ lazy loading (`loadComponent` / `loadChildren`)
2. **หน้าตาเว็บให้ใช้ DaisyUI นำหน้า** (`btn`, `card`, `modal`, `table`) แล้วค่อยใช้ TailwindCSS จัดระเบียบและปรับแต่งเพิ่มเติม ห้ามเอา Angular Material หรือ Bootstrap มาปน
3. **ตารางข้อมูล**
   - ตารางแสดงผลธรรมดา (ไม่มี sort / filter / pagination) ใช้ class `table` ของ DaisyUI ได้เลย
   - ตารางที่มี sort / filter / pagination อย่างใดอย่างหนึ่ง ต้องใช้ `@tanstack/angular-table` คุม แล้วแต่งหน้าตาด้วย DaisyUI
   - ถ้าแบ่งหน้า / เรียง / ค้นหาที่ฝั่ง server ให้ตั้ง `manualPagination` / `manualSorting` / `manualFiltering` ของ TanStack Table ห้ามโหลดข้อมูลทั้งหมดมากรองที่หน้าบ้าน
   - ข้อมูลเกินประมาณ 500 แถวในหน้าเดียว ให้เปิด Virtual Scroll (หรือทำ pagination ฝั่ง server แทน)
4. **ไอคอนทุกตัว** ให้เรียกผ่าน `<ng-icon>` ของ `@ng-icons/core` โดยดึงไอคอนหลักจาก `@ng-icons/lucide`
5. **ฟอนต์** ตั้งค่าให้ `Sarabun` เป็นฟอนต์เริ่มต้นทั้งเว็บ และใช้ `JetBrains Mono` กับตัวเลขในตาราง รหัสอ้างอิง หรือโค้ด
6. **ฝั่ง NestJS** แบ่งโค้ดเป็น `Module` -> `Controller` -> `Service` ให้ชัดเจน และเช็กข้อมูลขาเข้าทุกครั้งด้วย `class-validator` คู่กับ `class-transformer`
   - Controller ห้ามเรียก Prisma ตรงๆ และต้องคืนผลเป็น DTO class
7. **ดึงข้อมูลจาก API ฝั่ง Angular** ให้ใช้ TanStack Angular Query กับ query/mutation options ที่ `@hey-api/openapi-ts` gen ไว้ใน `libs/api-client` เท่านั้น ห้ามเรียก `HttpClient` ตรงๆ ใน component (ยกเว้น SSE ที่ใช้ `EventSource`)
   - type ของ API มาจาก OpenAPI **แหล่งเดียว** ห้ามเขียน interface ของ request/response ซ้ำเอง และห้ามแก้ไฟล์ที่ gen มา
   - เปลี่ยน API ฝั่ง NestJS แล้วต้อง gen client ใหม่ทุกครั้ง
   - `baseUrl` ของ client ต้องเป็น `/api` แบบ relative เท่านั้น ห้ามใส่ URL เต็มอย่าง `http://localhost:3000` (cookie และการกัน CSRF จะทำงานผิด)
8. **ฐานข้อมูล** ใช้ PostgreSQL ผ่าน Prisma ทุกการเปลี่ยนโครงสร้างตารางต้องทำผ่าน migration
   - ตอน dev ใช้ `prisma migrate dev` ตอนขึ้นจริงใช้ `prisma migrate deploy` เท่านั้น ห้ามใช้ `db push` กับฐานข้อมูลที่มีข้อมูลจริง
9. **ความปลอดภัย** ถ้าระบบมีการล็อกอิน ให้ใช้ guard แบบ global (ทุก endpoint ต้องล็อกอินโดยค่าเริ่มต้น) แล้วใส่ `@Public()` เฉพาะ endpoint ที่ตั้งใจเปิดสาธารณะ และเช็กสิทธิ์ด้วย CASL ถ้ามีหลาย role
10. **ฟรีเท่านั้น ไม่ต้องล็อกอิน** ทุกเครื่องมือ ไลบรารี และบริการที่ใช้ในการพัฒนาต้องฟรี (open source / self-host) ติดตั้งผ่าน npm หรือรันเองบนเครื่อง/Docker ได้ทันที
    - ห้ามเลือกแผนเสียเงิน และห้ามใช้บริการที่ต้องสมัครบัญชีหรือล็อกอินถึงจะใช้ได้ (เช่น Sentry, Nx Cloud, Prisma Accelerate / Prisma Postgres, ฐานข้อมูล/Redis แบบ cloud ที่มีคนดูแลให้)
    - ถ้าเครื่องมือถามให้เชื่อมบริการ cloud (เช่น ตอนสร้าง Nx workspace) ให้ตอบ **No / Skip** เสมอ
    - ถ้าจำเป็นต้องใช้สิ่งที่ไม่ฟรีหรือต้องล็อกอิน ให้หยุดแล้วถามเจ้าของโปรเจกต์ก่อน ห้ามเพิ่มเอง
11. **ติดตั้งเฉพาะที่ใช้จริง** เครื่องมือ 🟡 และทุกตัวใน "แคตตาล็อกตามสถานการณ์" ให้เพิ่มเมื่อแผนของโปรเจกต์มีงานที่ต้องใช้เท่านั้น ห้ามติดตั้งเผื่อไว้ เจองานที่ตรงกับแคตตาล็อกให้ใช้ตัวที่กำหนด ถ้าไม่มีในแคตตาล็อกให้ถามก่อน
12. **เขียนให้น้อยที่สุดภายในกรอบ (หลัก Ponytail)** ใช้กับทุกงานเสมอ แม้ไม่ได้เรียก `/ponytail`
    - เลือกทางแก้ที่เล็กที่สุดที่แก้ปัญหาได้ครบ ใช้ของที่มีอยู่แล้วในโปรเจกต์ก่อนสร้างใหม่
    - ไม่สร้าง abstraction / helper / config เผื่ออนาคต ไม่แก้ส่วนที่ไม่เกี่ยวกับงาน
    - แต่ **ห้ามตัดสิ่งที่กฎข้อ 1-11 และข้อตกลงกลาง (กฎข้อ 13) บังคับไว้** เช่น validation, migration, auth, client ที่ gen จาก OpenAPI, ฟังก์ชันกลาง (`thaiDate`, ปัดเศษเงิน), จุดจัดการ error กลาง
13. **ทำตามข้อตกลงกลาง** (โครงสร้างโฟลเดอร์, เงิน, วันเวลา, การล็อกอิน, รูปแบบ API, ความลับ, ธีม, Responsive, การทดสอบ, Git) ทุกโปรเจกต์ ถ้าแผนของโปรเจกต์ต้องการต่างไปจากนี้ ให้ถามก่อน

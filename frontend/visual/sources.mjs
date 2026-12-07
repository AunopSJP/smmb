// อัปเดต src/tailwind.css จากผล codemod:
//  - @theme inline = โทเคนเดิมของ styles.scss (สี · น้ำหนักตัวอักษร · มุมโค้ง) จาก visual/.theme.css
//  - @source inline(...) = สร้าง utility เฉพาะคลาสที่ codemod ใส่ไว้จริง (visual/.migrated-classes.txt)
//    ไม่สแกนไฟล์ จึงไม่มี utility เกินจากคำธรรมดาอย่าง flex/grid/border ที่อยู่ในโค้ดเดิม
import { readFileSync, writeFileSync } from 'node:fs';

const classes = [...new Set(readFileSync('visual/.migrated-classes.txt', 'utf8').split('\n').filter(Boolean))].sort();
const theme = readFileSync('visual/.theme.css', 'utf8').trimEnd();
const head = `/* Tailwind v4 สำหรับงานย้ายสไตล์ — ดู docs/TAILWIND_MIGRATION.md
   - ไฟล์นี้ต้องเป็น CSS ธรรมดา: Tailwind ใช้กับ Sass โดยตรงไม่ได้ (styles.scss ยังเป็นไฟล์แยก)
   - ไม่เปิด Preflight และไม่ import theme.css ของ Tailwind (ไม่ให้ค่าเริ่มต้นของ Tailwind รั่วเข้าแอป)
   - source(none) + @source inline(): สร้าง utility เฉพาะคลาสที่ย้ายแล้วจริง ไม่สแกนโปรเจ็ค
     (ไม่งั้นคำเช่น flex / grid / hidden / border ในโค้ดเดิมจะกลายเป็น utility โดยไม่ตั้งใจ)
   - ไม่ใช้ @layer เลย (utility ไม่อยู่ใน layer · ไม่มี @layer ในหน้า): วัดแล้วว่าแค่มี @layer ในหน้า Chromium ก็วาดมุมโค้งของแถบบันทึก D10 ต่างไป 1/255 ใน 16 พิกเซล แม้เป็น @layer ว่างที่ไม่เกี่ยวกับอะไร
   - utility ที่ไม่อยู่ใน layer มี specificity (0,1,0) และอยู่หลัง styles.scss → กฎเดิมที่ specificity สูงกว่า/สไตล์คอมโพเนนต์ [_ngcontent] ยังชนะ · ย้ายองค์ประกอบใดต้องลบกฎเดิมของมันใน commit เดียวกัน (codemod ตรวจให้)
   - ไฟล์ส่วนที่สร้างอัตโนมัติ: แก้ผ่าน visual/migrate.mjs + visual/sources.mjs ไม่ต้องแก้มือ */
@import 'tailwindcss/utilities.css' source(none);

/* โทเคนเดิมใน styles.scss ผูกด้วย \`inline\` — utility ได้ var(--โทเคนเดิม) ตรงตัว
   ธีมมืด · data-mode · --text-scale จึงไหลตามเหมือนเดิม (ไม่ resolve ค่าครั้งเดียวที่ :root) */
${theme}

/* utility ที่ย้ายแล้ว (หนึ่งบรรทัดต่อหนึ่ง @source inline — ตัวแบ่งคือช่องว่างเท่านั้น ขึ้นบรรทัดใหม่ในสตริงจะทำให้ token ติดกัน) */
${(() => {
  const lines = [];
  for (let i = 0; i < classes.length; i += 6) lines.push('@source inline("' + classes.slice(i, i + 6).join(' ') + '");');
  return lines.join('\n');
})()}
`;
writeFileSync('src/tailwind.css', head);
console.log(classes.length, 'utilities');

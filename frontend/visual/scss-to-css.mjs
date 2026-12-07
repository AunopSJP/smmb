// styles.scss → styles.css (CSS ธรรมดา ให้ Tailwind ประมวลผลได้): ขยาย @mixin dark · แปลงคอมเมนต์ // เป็น /* */
import { readFileSync, writeFileSync } from 'node:fs';

let s = readFileSync('src/styles.scss', 'utf8').replaceAll('\r\n', '\n');
const m = /@mixin dark \{\n([\s\S]*?)\n\}\n/.exec(s);
if (!m) throw new Error('mixin not found');
const body = m[1];
s = s.replace(m[0], '');
const indented = body.split('\n').map((l) => (l ? '  ' + l : l)).join('\n');
const use = /@media \(prefers-color-scheme: dark\) \{\n  :root:not\(\[data-theme='light'\]\) \{\n    @include dark;\n  \}\n\}\n:root\[data-theme='dark'\] \{\n  @include dark;\n\}\n/;
if (!use.test(s)) throw new Error('include block not found');
s = s.replace(
  use,
  `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme='light']) {\n${indented}\n  }\n}\n:root[data-theme='dark'] {\n${body}\n}\n`,
);
s = s.replace(/^(\s*)\/\/ ?(.*)$/gm, (_, sp, t) => `${sp}/* ${t.replaceAll('*/', '* /')} */`);
writeFileSync('src/styles.css', s);
console.log('remaining @include/@mixin:', (s.match(/@include|@mixin/g) ?? []).length);

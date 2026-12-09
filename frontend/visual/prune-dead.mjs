// ลบกฎ CSS ภายในคอมโพเนนต์ที่อ้างคลาสซึ่ง template ของคอมโพเนนต์นั้นไม่ได้ใช้
//   node visual/prune-dead.mjs [--dry] <file.ts>...   (รันจากโฟลเดอร์ frontend)
// เช็กคลาสจาก template + โค้ด TS ของคอมโพเนนต์เดียวกัน · selector ที่มีคลาสไม่ใช้ = ลบทิ้งเฉพาะส่วนนั้น
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import postcss from 'postcss';

const dry = process.argv.includes('--dry');
const files = process.argv.slice(2).filter((a) => a !== '--dry');
for (const f of files) {
  let src = readFileSync(f, 'utf8');
  const starts = [...src.matchAll(/@Component\(/g)].map((m) => m.index);
  const out = [];
  // ทำจากท้ายไฟล์ขึ้นไป เพื่อไม่ให้ index เลื่อน
  for (let i = starts.length - 1; i >= 0; i--) {
    const end = i + 1 < starts.length ? starts[i + 1] : src.length;
    const chunk = src.slice(starts[i], end);
    const tm = chunk.match(/template:\s*`([\s\S]*?)`/);
    let sm = chunk.match(/styles:\s*\[?\s*`([\s\S]*?)`/);
    // ไฟล์ CSS แยก (styleUrl) → อ่าน/เขียนไฟล์นั้นแทน
    const su = !sm && chunk.match(/styleUrl:\s*'([^']+)'/);
    const cssFile = su ? join(dirname(f), su[1]) : null;
    if (cssFile) sm = [su[0], readFileSync(cssFile, 'utf8')];
    if (!tm || !sm) continue;
    // template + host bindings ('[class.x]') = ทุกอย่างในคอมโพเนนต์ยกเว้นก้อน styles
    const tpl = cssFile ? chunk : chunk.replace(sm[0], '');
    const code = cssFile ? chunk.slice(chunk.indexOf('export class')) : chunk.slice(chunk.indexOf(sm[0]) + sm[0].length);
    const used = (c) =>
      new RegExp(String.raw`(^|[^\w-])${c}([^\w-]|$)`).test(tpl) ||
      new RegExp(String.raw`['"]([^'"]*\s)?${c}(\s[^'"]*)?['"]`).test(code);
    const root = postcss.parse(sm[1]);
    const removed = new Set();
    root.walkRules((r) => {
      if (r.parent?.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
      const keep = r.selectors.filter((s) => {
        const cls = [...s.replace(/:host-context\([^)]*\)/g, '').matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]);
        const dead = cls.filter((c) => !used(c));
        dead.forEach((d) => removed.add(d));
        return dead.length === 0;
      });
      if (keep.length === 0) r.remove();
      else if (keep.length !== r.selectors.length) r.selectors = keep;
    });
    // ลบ at-rule ที่ว่างหลังตัด
    let again = true;
    while (again) {
      again = false;
      root.walkAtRules((a) => {
        if (a.nodes && a.nodes.length === 0) { a.remove(); again = true; }
      });
    }
    if (!removed.size) continue;
    out.push(`${(chunk.match(/selector:\s*'([^']+)'/) || [])[1]}: ${[...removed].join(' ')}`);
    if (!dry && cssFile) writeFileSync(cssFile, root.toString());
    else if (!dry) {
      const css = root.toString();
      const newChunk = chunk.replace(sm[1], () => css);
      src = src.slice(0, starts[i]) + newChunk + src.slice(end);
    }
  }
  if (out.length) console.log(f + '\n  ' + out.reverse().join('\n  '));
  if (!dry) writeFileSync(f, src);
}

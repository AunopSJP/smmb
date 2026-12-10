// ลบ member ของคลาสตามชื่อ (รวมคอมเมนต์ที่อยู่ติดด้านบน) — ใช้คู่กับ unused-members.mjs
//   node visual/remove-member.mjs <file.ts> <name>...
import { readFileSync, writeFileSync } from 'node:fs';

const [f, ...names] = process.argv.slice(2);
const lines = readFileSync(f, 'utf8').split('\n');

for (const n of names) {
  const decl = new RegExp(String.raw`^[ \t]+(?:protected|private)\s+(?:readonly\s+|async\s+)*${n}\b`);
  const at = lines.findIndex((l) => decl.test(l));
  if (at < 0) {
    console.log(`ไม่พบ ${n}`);
    continue;
  }
  // หาบรรทัดสุดท้ายของ member: วงเล็บสมดุลแล้วจบด้วย ; หรือ } (method)
  let depth = 0;
  let end = at;
  const isMethod = !/=/.test(lines[at].split('(')[0]);
  for (let i = at; i < lines.length; i++) {
    for (const c of lines[i]) {
      if ('({['.includes(c)) depth++;
      else if (')}]'.includes(c)) depth--;
    }
    end = i;
    const t = lines[i].trimEnd();
    if (depth === 0 && (isMethod ? t.endsWith('}') : t.endsWith(';'))) break;
  }
  // คอมเมนต์ที่ติดอยู่ด้านบน
  let start = at;
  if (/^\s*(\/\/|\/\*\*.*\*\/\s*$)/.test(lines[start - 1] ?? '')) {
    while (/^\s*(\/\/|\/\*\*.*\*\/\s*$)/.test(lines[start - 1] ?? '')) start--;
  } else if (/\*\/\s*$/.test(lines[start - 1] ?? '')) {
    let k = start - 1;
    while (k >= 0 && !/^\s*\/\*\*/.test(lines[k])) k--;
    if (k >= 0 && at - k < 15) start = k;
  }
  lines.splice(start, end - start + 1);
  console.log(`ลบ ${n} (${end - start + 1} บรรทัด)`);
}
writeFileSync(f, lines.join('\n'));

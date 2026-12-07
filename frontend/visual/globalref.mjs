// หาคลาสที่ "หายไปจาก template" ระหว่างย้าย แต่ styles.css (สไตล์ส่วนกลาง) ยังอ้างถึงอยู่ → ต้องคืนคลาสนั้น
//   node visual/globalref.mjs [<base-commit>]   (ดูทุกไฟล์ใน src/app ที่ต่างจาก base)
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const base = process.argv[2] ?? '30fb7fa';
const css = readFileSync('src/styles.css', 'utf8');
const globalClasses = new Set();
postcss.parse(css).walkRules((r) => {
  for (const m of r.selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) globalClasses.add(m[1]);
});
const tokensOf = (text) => {
  const t = new Set();
  for (const m of text.matchAll(/\bclass="([^"]*)"/g)) for (const x of m[1].split(/\s+/)) if (/^[a-zA-Z][\w-]*$/.test(x)) t.add(x);
  for (const m of text.matchAll(/\[class\.([\w-]+)\]/g)) t.add(m[1]);
  for (const m of text.matchAll(/'([a-zA-Z][\w -]*)'/g)) for (const x of m[1].split(/\s+/)) if (/^[a-z][\w-]*$/.test(x)) t.add(x);
  return t;
};
const files = execSync(`git diff --name-only ${base} -- src/app`, { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.ts'));
let bad = 0;
for (const f of files) {
  const rel = f.replace(/^frontend\//, '');
  let oldText;
  try { oldText = execSync(`git show ${base}:frontend/${rel}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { continue; }
  let newText;
  try { newText = readFileSync(rel, 'utf8'); } catch { continue; }
  const o = tokensOf(oldText);
  const n = tokensOf(newText);
  const lost = [...o].filter((x) => !n.has(x) && globalClasses.has(x));
  if (lost.length) { bad += lost.length; console.log(rel.replace('src/app/', ''), '→ คลาสที่ styles.css ยังอ้างแต่หายจาก template:', lost.join(' ')); }
}
console.log(bad ? `พบ ${bad} คลาส` : 'ไม่พบคลาสที่หายและมีกฎส่วนกลางอ้างถึง');

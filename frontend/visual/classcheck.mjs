// ตรวจว่าคลาสที่ใช้ใน template ของไฟล์มี CSS จริงใน build (Tailwind เงียบเมื่อชื่อคลาสผิด/ไม่มีในธีม)
//   node visual/classcheck.mjs <dist-browser-dir> <ไฟล์.ts ...>
// คลาสที่ถือว่า "ของเรา" = มี ":" หรือ "-" หรือ "[" และไม่ใช่ชื่อคลาสเดิมที่ styles.css/คอมโพเนนต์ประกาศไว้ (ตรวจจากรายการ selector ทั้ง build)
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

const [dir, ...files] = process.argv.slice(2);
const names = new Set();
const cssFiles = readdirSync(dir).filter((f) => f.endsWith('.css'));
for (const f of cssFiles) {
  postcss.parse(readFileSync(join(dir, f), 'utf8')).walkRules((r) => {
    for (const s of r.selectors) for (const m of s.replaceAll('\\', '').matchAll(/\.([^\s.,>+~:[\]()]+(?:\[[^\]]*\])?[^\s,>+~]*)/g)) names.add(m[1]);
    for (const s of r.selectors) names.add(s.replaceAll('\\', '').replace(/^\./, ''));
  });
}
// ชื่อคลาสจาก JS chunk (สไตล์คอมโพเนนต์ถูกฝังใน JS) — ใช้ตรวจคลาสเดิม
const legacy = new Set();
for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/\.([a-z][\w-]*)(?=[\s{,.:>[+~])/g)) legacy.add(m[1]);

let bad = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const tokens = new Set();
  for (const m of text.matchAll(/\bclass="([^"]*)"/g)) for (const t of m[1].split(/\s+/)) if (t && !t.includes('{')) tokens.add(t);
  for (const m of text.matchAll(/\[class\]="([^"]*)"/g)) for (const q of m[1].matchAll(/'([^']*)'/g)) for (const t of q[1].split(/\s+/)) if (t) tokens.add(t);
  for (const m of text.matchAll(/\bclass="[^"]*\{\{[^}]*\}\}[^"]*"/g)) void m;
  for (const m of text.matchAll(/'([^'\n]{3,200})'/g)) for (const t of m[1].split(/\s+/)) if (/^[a-z!:[]/.test(t) && /[-:[]/.test(t) && /^(in-|sm:|lg:|xl:|motion|hover|focus|bg-|text-|border|rounded|flex|grid|gap|p[xytblr]?-|m[xytblr]?-|size-|w-|h-|min-|max-|font-|leading|shadow|ring|opacity|z-|top|bottom|start|end|inset|translate|\[)/.test(t)) tokens.add(t);
  const missing = [...tokens].filter((t) => {
    const bare = t.replace(/!$/, '');
    if (names.has(t) || names.has(bare)) return false;
    // คลาสเดิม (ไม่ใช่ utility): ไม่มี ":" "[" และมีอยู่ในสไตล์ที่ฝังใน JS หรือเป็นคำล้วน
    if (!/[:[]/.test(t) && (legacy.has(t) || /^[a-z]+$/.test(t))) return false;
    return true;
  });
  if (missing.length) { bad += missing.length; console.log(file, 'ไม่พบ CSS:', missing.join(' ')); }
}
console.log(bad ? `พบ ${bad} คลาสที่ไม่มี CSS` : 'ทุกคลาสมี CSS');
process.exit(bad ? 1 : 0);

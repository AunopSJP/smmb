// หา member (protected/private/readonly) และ const ระดับไฟล์ ที่ชื่อปรากฏในไฟล์ครั้งเดียว (= ประกาศแต่ไม่ได้ใช้)
//   node visual/unused-members.mjs <file.ts>...
import { readFileSync } from 'node:fs';
for (const f of process.argv.slice(2)) {
  const src = readFileSync(f, 'utf8');
  const names = new Set();
  for (const m of src.matchAll(/^\s+(?:protected|private)\s+(?:readonly\s+|async\s+|static\s+)*([a-zA-Z_]\w*)\s*[=(:<]/gm)) names.add(m[1]);
  for (const m of src.matchAll(/^const\s+([a-zA-Z_]\w*)\s*[=:]/gm)) names.add(m[1]);
  const dead = [...names].filter((n) => (src.match(new RegExp(String.raw`\b${n}\b`, 'g')) || []).length === 1);
  if (dead.length) console.log(`${f}: ${dead.join(' ')}`);
}

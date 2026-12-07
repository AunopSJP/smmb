// รายการหน้าที่ต่างจาก baseline พร้อมจำนวนพิกเซลและขนาดภาพ (เรียงมากไปน้อย): node visual/diffsize.mjs <base> <new> [width...]
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PNG } from 'pngjs';
const [a, b, ...ws] = process.argv.slice(2);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.png') ? [p] : []; });
const rows = [];
let same = 0, total = 0;
for (const fa of walk(a)) {
  const rel = relative(a, fa);
  if (ws.length && !ws.some((w) => rel.replaceAll('\\', '/').includes(`/${w}/`))) continue;
  const fb = join(b, rel);
  if (!existsSync(fb)) continue;
  total++;
  const A = PNG.sync.read(readFileSync(fa)), B = PNG.sync.read(readFileSync(fb));
  if (A.width !== B.width || A.height !== B.height) { rows.push([1e9, rel, `ขนาด ${A.width}x${A.height} → ${B.width}x${B.height}`]); continue; }
  let n = 0;
  for (let i = 0; i < A.data.length; i += 4) if (A.data[i] !== B.data[i] || A.data[i + 1] !== B.data[i + 1] || A.data[i + 2] !== B.data[i + 2]) n++;
  if (n) rows.push([n, rel, `${n} px (${((100 * n) / (A.width * A.height)).toFixed(2)}%)`]); else same++;
}
rows.sort((x, y) => y[0] - x[0]);
console.log(`เหมือน ${same}/${total} · ต่าง ${rows.length}`);
for (const r of rows.slice(0, 40)) console.log(r[1].replaceAll('\\', '/').replace('th-default-light-normal/screen/', ''), r[2]);

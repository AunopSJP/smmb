// เทียบภาพรอบใหม่กับ baseline — ต้องตรงกันทุกพิกเซล (ไม่มี threshold)
//   node visual/compare.mjs <baseline> [<baseline2> ...] -- <run>
// baseline หลายชุดใช้กับหน้าที่ Chromium วาดขอบ sticky/เงาไม่นิ่งระหว่างรอบ (ต่างกัน 1–20 พิกเซลที่ขอบ):
// ภาพใหม่ผ่านเมื่อ "เหมือนทุกพิกเซลกับภาพใดภาพหนึ่งที่ build เดิมเคยวาดออกมาเอง" — ไม่ใช่การยอมให้ต่างกัน
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PNG } from 'pngjs';

const argv = process.argv.slice(2);
const sep = argv.indexOf('--');
const bases = sep < 0 ? [argv[0]] : argv.slice(0, sep);
const run = sep < 0 ? argv[1] : argv[sep + 1];
if (!bases[0] || !run) { console.error('usage: compare.mjs <baseline>... -- <run>'); process.exit(2); }

const walk = (d) => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? walk(p) : p.endsWith('.png') ? [p] : [];
});

const pixelsEqual = (ba, bb) => {
  if (ba.equals(bb)) return { same: true };
  const pa = PNG.sync.read(ba);
  const pb = PNG.sync.read(bb);
  if (pa.width !== pb.width || pa.height !== pb.height) return { same: false, note: `size ${pa.width}x${pa.height} → ${pb.width}x${pb.height}` };
  let n = 0;
  for (let i = 0; i < pa.data.length; i += 4) {
    if (pa.data[i] !== pb.data[i] || pa.data[i + 1] !== pb.data[i + 1] || pa.data[i + 2] !== pb.data[i + 2] || pa.data[i + 3] !== pb.data[i + 3]) n++;
  }
  return { same: n === 0, note: `${n} px` };
};

let same = 0;
let viaVariant = 0;
const diffs = [];
const missing = [];
for (const fa of walk(bases[0])) {
  const rel = relative(bases[0], fa);
  const fb = join(run, rel);
  if (!existsSync(fb)) { missing.push(rel); continue; }
  const img = readFileSync(fb);
  let notes = [];
  let ok = false;
  for (const [i, b] of bases.entries()) {
    const fp = join(b, rel);
    if (!existsSync(fp)) continue;
    const r = pixelsEqual(readFileSync(fp), img);
    if (r.same) { ok = true; if (i > 0) viaVariant++; break; }
    notes.push(r.note);
  }
  if (ok) same++; else diffs.push(`${rel}  ${notes.join(' | ')}`);
}
console.log(`same ${same} (via alternate baseline ${viaVariant}) · different ${diffs.length} · missing ${missing.length}`);
for (const d of diffs) console.log('DIFF', d);
for (const m of missing.slice(0, 20)) console.log('MISSING', m);
process.exit(diffs.length || missing.length ? 1 : 0);

// ลบกฎใน src/styles.css ที่อ้างคลาสซึ่งไม่ปรากฏที่ไหนเลยใน src (ts/html) — แบบระวัง: เจอคำนั้นที่ไหนก็ถือว่าใช้
//   node visual/prune-global.mjs [--dry]   (รันจากโฟลเดอร์ frontend)
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

const dry = process.argv.includes('--dry');
const walk = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? walk(p) : /\.(ts|html)$/.test(n) ? [p] : [];
});
const corpus = walk('src').map((f) => readFileSync(f, 'utf8')).join('\n');
const usedCache = new Map();
const used = (c) => {
  if (!usedCache.has(c)) usedCache.set(c, new RegExp(String.raw`(^|[^\w-])${c}([^\w-]|$)`).test(corpus));
  return usedCache.get(c);
};
// คลาสที่ระบบ/ไลบรารีใส่เอง (Leaflet, Angular) — ห้ามแตะ
const keep = (c) => /^(leaflet|ng-|cdk-)/.test(c);

const path = 'src/styles.css';
const root = postcss.parse(readFileSync(path, 'utf8'));
const removed = new Set();
root.walkRules((r) => {
  if (r.parent?.type === 'atrule' && /keyframes/.test(r.parent.name)) return;
  const kept = r.selectors.filter((s) => {
    const dead = [...s.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((m) => m[1]).filter((c) => !keep(c) && !used(c));
    dead.forEach((d) => removed.add(d));
    return dead.length === 0;
  });
  if (kept.length === 0) r.remove();
  else if (kept.length !== r.selectors.length) r.selectors = kept;
});
let again = true;
while (again) {
  again = false;
  root.walkAtRules((a) => {
    if (a.nodes && a.nodes.length === 0) {
      a.remove();
      again = true;
    }
  });
}
console.log([...removed].sort().join(' '));
if (!dry) writeFileSync(path, root.toString());

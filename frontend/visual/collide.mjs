// ชื่อ utility ของ Tailwind ที่ชนกับคลาสเดิมที่ template ใช้อยู่ (คลาสตกค้าง/คลาสความหมายที่บังเอิญชื่อเหมือน)
//   node visual/collide.mjs <dist-browser-dir>
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

const dir = process.argv[2];
const css = readFileSync(join(dir, readdirSync(dir).find((f) => /^styles-.*\.css$/.test(f))), 'utf8');
const util = new Set();
postcss.parse(css).walkAtRules('layer', (l) => {
  if (l.params === 'utilities') l.walkRules((r) => r.selectors.forEach((s) => util.add(s.replaceAll('\\', '').replace(/^\./, '').split(/[:>\s]/)[0])));
});
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [join(d, e.name)] : []));
const hits = new Map();
for (const f of walk('src/app')) {
  const t = readFileSync(f, 'utf8');
  for (const m of t.matchAll(/\bclass="([^"]*)"/g)) for (const tok of m[1].split(/\s+/)) if (/^[\w-]+$/.test(tok) && util.has(tok)) hits.set(tok, (hits.get(tok) ?? new Set()).add(f.replaceAll('\\', '/').replace('src/app/', '')));
}
for (const [k, v] of [...hits].sort()) console.log(k.padEnd(14), [...v].slice(0, 4).join(', '), v.size > 4 ? `+${v.size - 4}` : '');
console.log('utilities generated', util.size, '· colliding tokens', hits.size);

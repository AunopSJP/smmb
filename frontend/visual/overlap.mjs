// ตรวจว่า utility ที่ Tailwind สร้างชนกับชื่อคลาสเดิมไหม: node visual/overlap.mjs <dist-browser-dir>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

const dir = process.argv[2];
const css = readFileSync(join(dir, readdirSync(dir).find((f) => /^styles-.*\.css$/.test(f))), 'utf8');
const root = postcss.parse(css);
const util = new Set();
root.walkAtRules('layer', (l) => {
  if (l.params === 'utilities') l.walkRules((r) => r.selectors.forEach((s) => util.add(s.replaceAll('\\', '').replace(/^\./, ''))));
});
const legacy = new Set();
root.walkRules((r) => {
  if (r.parent?.type === 'atrule' && r.parent.params === 'utilities') return;
  for (const m of r.selector.matchAll(/\.([\w-]+)/g)) legacy.add(m[1]);
});
const bare = [...util].filter((u) => /^[\w-]+$/.test(u));
console.log('utilities', util.size, 'plain-named', bare.length);
console.log('plain:', bare.join(' '));
console.log('COLLIDE with legacy selector names:', bare.filter((b) => legacy.has(b)).join(' ') || '(none)');

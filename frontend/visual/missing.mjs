// ตรวจว่า utility ใน visual/.migrated-classes.txt ถูกสร้างครบใน CSS ที่ build จริงไหม: node visual/missing.mjs <dist-browser-dir>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

const dir = process.argv[2];
const css = readFileSync(join(dir, readdirSync(dir).find((f) => /^styles-.*\.css$/.test(f))), 'utf8');
const built = new Set();
postcss.parse(css).walkRules((r) => r.selectors.forEach((s) => built.add(s.replaceAll('\\', '').replace(/^\./, ''))));
const want = [...new Set(readFileSync('visual/.migrated-classes.txt', 'utf8').split('\n').filter(Boolean))];
const missing = want.filter((c) => !built.has(c));
console.log('wanted', want.length, 'missing', missing.length);
for (const m of missing) console.log('MISSING', m);

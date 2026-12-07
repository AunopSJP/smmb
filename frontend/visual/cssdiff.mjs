// แสดงส่วนที่เพิ่มต่อท้าย styles.css เทียบ baseline (ควรมีแต่ @layer order + utilities): node visual/cssdiff.mjs <dist-browser-dir>
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const pick = (d) => join(d, readdirSync(d).find((f) => /^styles-.*\.css$/.test(f)));
const b = readFileSync(pick('.visual/baseline-dist'), 'utf8');
const s = readFileSync(pick(process.argv[2]), 'utf8');
let i = 0;
while (i < b.length && b[i] === s[i]) i++;
console.log('baseline length', b.length, 'new length', s.length, 'identical prefix', i, i >= b.length - 1 ? '(ทั้งหมดของเดิมยังอยู่ครบ)' : '(ต่างจากเดิมที่ตำแหน่ง ' + i + ')');
const extra = s.slice(i);
console.log('ADDED:', extra.replace(/\.[\\w\-:\[\]()%.,#\/ ]+?\{/g, (m) => '\n' + m).slice(0, 2500));

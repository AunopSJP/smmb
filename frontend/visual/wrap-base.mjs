// ห่อกฎส่วนกลางที่เป็น "แท็กล้วน" (a, h1, p, button, html, body, *, ...) ใน src/styles.css เข้า @layer base
// ปลอดภัยเพราะกฎคลาสชนะกฎแท็กด้วย specificity อยู่แล้ว · ทำให้ utility (layer utilities) ทับกฎแท็กได้ตามปกติของ Tailwind
import { readFileSync, writeFileSync } from 'node:fs';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';

const css = readFileSync('src/styles.css', 'utf8');
const root = postcss.parse(css);
let wrapped = 0;
const pureTag = (selector) => {
  let ok = true;
  selectorParser((sels) => {
    sels.each((sel) => {
      sel.walk((n) => {
        if (['class', 'id', 'attribute'].includes(n.type)) ok = false;
        if (n.type === 'pseudo' && !n.value.startsWith('::') && !/^:(where|is)$/.test(n.value) && !['li'].length) ok = false;
        if (n.type === 'pseudo' && !n.value.startsWith('::') ) ok = false; // :root / :not / :hover ฯลฯ ไม่แตะ
        if (n.type === 'nesting') ok = false;
      });
    });
  }).processSync(selector);
  return ok;
};
for (const node of [...root.nodes]) {
  if (node.type !== 'rule') continue;
  if (!pureTag(node.selector)) continue;
  if (node.some((n) => n.type === 'rule')) continue; // ซ้อน (&) ไม่แตะ
  const layer = postcss.atRule({ name: 'layer', params: 'base' });
  node.replaceWith(layer);
  layer.append(node);
  node.raws.before = '\n  ';
  wrapped++;
}
writeFileSync('src/styles.css', root.toString());
console.log('wrapped tag rules:', wrapped);

// แสดงกฎ CSS ทุกตัวที่ตรงกับ element (ผ่าน CSSOM รวมกฎใน @layer/@media) : node visual/rules.mjs <role> <path> <selector> <prop> [port]
import { chromium } from '@playwright/test';

const [role, path, selector, prop, port = '4213'] = process.argv.slice(2);
const ACC = { owner: '0812345678', head: '0823456789', officer: '0834567890', admin: '0800000001' };
const web = `http://localhost:${port}`;
const b = await chromium.launch({ args: ['--disable-gpu-rasterization', '--disable-gpu-compositing'] });
const c = await b.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
await c.request.post(`${web}/api/v1/auth/signin`, { data: { phone: ACC[role], password: 'demo1234' } });
const p = await c.newPage();
await p.goto(`${web}/${path.replace(/^\//, '')}`, { waitUntil: 'networkidle' });
await p.waitForSelector(selector, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(500);
const res = await p.evaluate(([sel, pr]) => {
  const el = document.querySelector(sel);
  if (!el) return ['ไม่พบ element'];
  const out = [];
  const visit = (rules, ctx) => {
    for (const r of rules) {
      if (r.cssRules && !r.selectorText) { visit(r.cssRules, ctx + ' ' + (r.constructor.name === 'CSSLayerBlockRule' ? `@layer ${r.name}` : r.conditionText ? `@media ${r.conditionText}` : '')); continue; }
      if (r.selectorText && r.style && r.style.getPropertyValue(pr) && el.matches(r.selectorText)) out.push(`${ctx.trim()} | ${r.selectorText} { ${pr}: ${r.style.getPropertyValue(pr)} }`);
    }
  };
  for (const ss of document.styleSheets) { try { visit(ss.cssRules, ''); } catch { /* ข้ามข้ามโดเมน */ } }
  return out;
}, [selector, prop]);
console.log(res.join('\n'));
await c.request.post(`${web}/api/v1/auth/signout`).catch(() => {});
await b.close();

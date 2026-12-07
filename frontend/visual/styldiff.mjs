// เทียบสไตล์ที่คำนวณแล้วของทุก element ระหว่าง baseline (4212) กับ build ใหม่ (4213): node visual/styldiff.mjs <role> <path> [width]
import { chromium } from '@playwright/test';

const [role, path, width = '390'] = process.argv.slice(2);
const ACC = { owner: '0812345678', head: '0823456789', officer: '0834567890', admin: '0800000001' };
const PROPS = ['color', 'background-color', 'border-top-color', 'border-top-width', 'border-radius', 'margin-top', 'margin-bottom', 'padding-top', 'padding-left', 'font-size', 'font-weight', 'line-height', 'display', 'gap', 'width', 'height', 'text-decoration-color', 'opacity', 'box-shadow'];
const b = await chromium.launch({ args: ['--disable-gpu-rasterization', '--disable-gpu-compositing'] });
const out = [];
for (const web of ['http://localhost:4212', 'http://localhost:4213']) {
  const c = await b.newContext({ viewport: { width: Number(width), height: 900 }, serviceWorkers: 'block' });
  if (ACC[role]) await c.request.post(`${web}/api/v1/auth/signin`, { data: { phone: ACC[role], password: 'demo1234' } });
  const p = await c.newPage();
  await p.goto(`${web}/${path.replace(/^\//, '')}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(800);
  out.push(await p.evaluate((props) => [...document.querySelectorAll('body *')].map((e, i) => {
    const s = getComputedStyle(e);
    const id = e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
    return { i, id, v: Object.fromEntries(props.map((k) => [k, s.getPropertyValue(k)])) };
  }), PROPS));
  if (ACC[role]) await c.request.post(`${web}/api/v1/auth/signout`).catch(() => {});
  await c.close();
}
await b.close();
const [A, B] = out;
let n = 0;
console.log('elements', A.length, B.length);
for (let i = 0; i < Math.min(A.length, B.length); i++) {
  const d = PROPS.filter((k) => A[i].v[k] !== B[i].v[k]);
  if (d.length && n++ < 25) console.log(`#${i} ${B[i].id}`.slice(0, 70), d.map((k) => `${k}: ${A[i].v[k]} → ${B[i].v[k]}`).join(' | ').slice(0, 200));
}
console.log('elements with differences:', n);

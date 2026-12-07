// ดูสไตล์ที่คำนวณแล้วของ element เดียวกันบนสองเซิร์ฟเวอร์: node visual/probe.mjs <role> <path> <selector> <prop,prop...>
import { chromium } from '@playwright/test';

const [role, path, selector, props] = process.argv.slice(2);
const ACC = { owner: '0812345678', head: '0823456789', officer: '0834567890', admin: '0800000001' };
const b = await chromium.launch({ args: ['--disable-gpu-rasterization', '--disable-gpu-compositing'] });
for (const web of ['http://localhost:4212', 'http://localhost:4213']) {
  const c = await b.newContext({ viewport: { width: 390, height: 900 }, serviceWorkers: 'block' });
  await c.request.post(`${web}/api/v1/auth/signin`, { data: { phone: ACC[role], password: 'demo1234' } });
  const p = await c.newPage();
  await p.goto(web + '/' + path.replace(/^\//, ''), { waitUntil: 'networkidle' });
  const r = await p.evaluate(([sel, ps]) => {
    const e = document.querySelector(sel);
    if (!e) return 'ไม่พบ element';
    const s = getComputedStyle(e);
    return Object.fromEntries(ps.split(',').map((k) => [k, s.getPropertyValue(k)]));
  }, [selector, props]);
  console.log(web, JSON.stringify(r));
  await c.request.post(`${web}/api/v1/auth/signout`).catch(() => {});
  await c.close();
}
await b.close();

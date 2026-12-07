// เทียบสไตล์ที่คำนวณแล้วของทุก element ระหว่าง baseline (4212) กับ build ใหม่ (4213): node visual/styldiff.mjs <role> <path> [width]
import { chromium } from '@playwright/test';

const [role, path, width = '390'] = process.argv.slice(2);
const ACC = { owner: '0812345678', head: '0823456789', officer: '0834567890', admin: '0800000001' };
const PROPS = ['color', 'background-color', 'border-top-color', 'border-top-width', 'border-radius', 'margin-top', 'margin-bottom', 'padding-top', 'padding-left', 'font-size', 'font-weight', 'line-height', 'display', 'gap', 'width', 'height', 'text-decoration-color', 'opacity', 'box-shadow'];
const MODE = process.env.MODE ?? 'default', THEME = process.env.THEME ?? 'light';
const setPrefs = async (web, mode, theme) => {
  if (!ACC[role]) return;
  const c = await (await chromium.launch()).newContext();
  await c.request.post(`${web}/api/v1/auth/signin`, { data: { phone: ACC[role], password: 'demo1234' } });
  await c.request.patch(`${web}/api/v1/me`, { data: { prefs: { theme, lang: 'th', text_size: 'normal', simple_home: mode === 'easy', night_auto_dark: false, easy_mode: mode === 'easy', ui_mode: mode, muted_types: [] } } });
  await c.request.post(`${web}/api/v1/auth/signout`).catch(() => {});
  await c.browser().close();
};
await setPrefs('http://localhost:4212', MODE, THEME);
const b = await chromium.launch({ args: ['--disable-gpu-rasterization', '--disable-gpu-compositing'] });
const out = [];
for (const web of ['http://localhost:4212', 'http://localhost:4213']) {
  const c = await b.newContext({ viewport: { width: Number(width), height: 900 }, serviceWorkers: 'block' });
  if (ACC[role]) await c.request.post(`${web}/api/v1/auth/signin`, { data: { phone: ACC[role], password: 'demo1234' } });
  if (process.env.LS) await c.addInitScript((v) => localStorage.setItem('smmb.display', v), process.env.LS);
  const p = await c.newPage();
  await p.goto(`${web}/${path.replace(/^\//, '')}`, { waitUntil: 'networkidle' });
  await p.waitForTimeout(Number(process.env.SLEEP ?? 800));
  out.push(await p.evaluate((props) => [...document.querySelectorAll('body *')].map((e, i) => {
    const s = getComputedStyle(e);
    const id = e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : '');
    const path = (() => { const parts = []; for (let n = e; n && n !== document.body; n = n.parentElement) parts.push(n.tagName.toLowerCase() + ':' + [...n.parentElement.children].indexOf(n)); return parts.reverse().join('>'); })();
    return { i, path, id, v: Object.fromEntries(props.map((k) => [k, s.getPropertyValue(k)])) };
  }), PROPS));
  if (ACC[role]) await c.request.post(`${web}/api/v1/auth/signout`).catch(() => {});
  await c.close();
}
await b.close();
await setPrefs('http://localhost:4212', 'default', 'light');
const [A, B] = out;
let n = 0;
console.log('elements', A.length, B.length);
const mb = new Map(B.map((x) => [x.path, x]));
for (let i = 0; i < A.length; i++) {
  const bi = mb.get(A[i].path);
  if (!bi) { if (n++ < 25) console.log('ไม่มี element นี้ในของใหม่:', A[i].id.slice(0, 60)); continue; }
  const d = PROPS.filter((k) => A[i].v[k] !== bi.v[k] && !(k === 'border-radius' && /3\.35544e\+07px/.test(B[i].v[k]) && /^(50%|\d{3,}px)$/.test(A[i].v[k])));
  if (d.length && n++ < 25) console.log(`#${i} ${bi.id}`.slice(0, 70), d.map((k) => `${k}: ${A[i].v[k]} → ${bi.v[k]}`).join(' | ').slice(0, 200));
}
console.log('elements with differences:', n);

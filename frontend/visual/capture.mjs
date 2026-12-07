// ถ่ายภาพหน้าจอทุกหน้า/ทุกบทบาท เพื่อเทียบก่อน-หลังย้ายสไตล์ไป Tailwind (ต้องต่างกัน 0 พิกเซล)
//   node visual/capture.mjs --out .visual/base [--widths 390,768,1024,1440] [--langs th,en] [--modes default,easy]
//        [--themes light,dark] [--sizes normal,large,xlarge] [--roles owner,officer,head,admin,rider,auth]
//        [--only H03,O01] [--media screen|print] [--web http://localhost:4212]
// ต้องมี: backend e2e (node e2e/scripts/start-backend.mjs) + visual/serve.mjs ทำงานอยู่
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { PNG } from 'pngjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : def;
};
const list = (name, def) => String(arg(name, def)).split(',').filter(Boolean);

const OUT = resolve(arg('out', '.visual/run'));
const WEB = arg('web', 'http://localhost:4212');
const WIDTHS = list('widths', '390,768,1024,1440').map(Number);
const LANGS = list('langs', 'th');
const MODES = list('modes', 'default');
const THEMES = list('themes', 'light');
const SIZES = list('sizes', 'normal');
const ROLES = list('roles', 'auth,rider,owner,officer,head,admin');
const ONLY = list('only', '');
const MEDIA = arg('media', 'screen');
const HEIGHT = Number(arg('height', 900));

const ACCOUNTS = {
  admin: '0800000001',
  owner: '0812345678',
  head: '0823456789',
  officer: '0834567890',
};
const PASSWORD = 'demo1234';
const PREFIX = { owner: 'home', officer: 'officer', head: 'agency', admin: 'admin', technician: 'technician', rider: 'r', auth: 'auth' };
const FIXED_NOW = new Date('2026-12-03T10:00:00+07:00');

// รายการหน้า: อ่านจาก registry.ts (แหล่งเดียวกับ route) + หน้านอก registry
const src = readFileSync(resolve('src/app/screens/registry.ts'), 'utf8');
const screens = [];
for (const m of src.matchAll(/\bs\(\s*'([A-Z][\w-]*)',\s*'(\w+)',\s*'([^']*)'/g)) {
  screens.push({ code: m[1], area: m[2], path: m[3] });
}
const extra = [
  { code: 'E-offline', area: 'any', url: '/error/offline' },
  { code: 'E-session', area: 'any', url: '/error/session' },
  { code: 'E-notfound', area: 'any', url: '/error/not-found' },
  { code: 'S-notifications', area: 'owner', url: '/settings/notifications' },
  { code: 'S-display', area: 'owner', url: '/settings/display' },
  { code: 'S-mydata', area: 'owner', url: '/settings/my-data' },
];
const targets = [];
const skipped = [];
for (const s of screens) {
  if (s.path.includes(':')) { skipped.push({ code: s.code, why: 'param path' }); continue; }
  targets.push({ code: s.code, area: s.area, url: `/${PREFIX[s.area]}${s.path ? `/${s.path}` : ''}` });
}
targets.push(...extra);

// ไทล์แผนที่ = สีเทาคงที่ (ไม่พึ่งเครือข่าย)
const tilePng = (() => {
  const p = new PNG({ width: 256, height: 256 });
  p.data.fill(0xcc);
  for (let i = 3; i < p.data.length; i += 4) p.data[i] = 255;
  return PNG.sync.write(p);
})();

const manifest = [];
// เรนเดอร์แบบซอฟต์แวร์: ขอบเงาของแถบที่ติดขอบล่าง (เช่น D10) สั่น 1/255 ระหว่างการถ่ายเมื่อใช้ GPU → ไม่นิ่ง
const browser = await chromium.launch({ args: ['--disable-gpu-rasterization', '--disable-gpu-compositing'] });

const roleOf = (t) => (t.area === 'any' ? 'auth' : t.area);

for (const lang of LANGS) for (const mode of MODES) for (const theme of THEMES) for (const size of SIZES) {
  const combo = `${lang}-${mode}-${theme}-${size}`;
  for (const role of ROLES) {
    const mine = targets.filter((t) => roleOf(t) === role && (ONLY.length === 0 || ONLY.includes(t.code)));
    if (mine.length === 0) continue;
    if (role === 'technician') continue; // ไม่มีบัญชีช่างใน mock → แจ้งในสรุป
    // ห้ามมีสองโปรเซสใช้บัญชีเดียวกันพร้อมกัน (ออกจากระบบของอีกฝั่งจะเตะ session ของเรา) → ล็อกต่อบัญชี
    const lockFile = join(dirname(OUT), `.lock-${role}`);
    if (ACCOUNTS[role]) {
      if (existsSync(lockFile)) {
        const pid = Number(readFileSync(lockFile, 'utf8'));
        let alive = false;
        try { process.kill(pid, 0); alive = pid !== process.pid; } catch { alive = false; }
        if (alive) { console.error(`LOCKED ${role} by pid ${pid} — ข้าม`); continue; }
      }
      mkdirSync(dirname(lockFile), { recursive: true });
      writeFileSync(lockFile, String(process.pid));
    }
    const context = await browser.newContext({
      viewport: { width: WIDTHS[0], height: HEIGHT },
      deviceScaleFactor: 1,
      locale: lang === 'th' ? 'th-TH' : 'en-US',
      timezoneId: 'Asia/Bangkok',
      colorScheme: theme,
      serviceWorkers: 'block',
    });
    await context.clock.setFixedTime(FIXED_NOW);
    const saved = { theme, lang, textSize: size, simpleHome: mode === 'easy', nightAutoDark: false, mode };
    await context.addInitScript((s) => {
      try { localStorage.setItem('smmb.display', JSON.stringify(s)); } catch { /* ไม่มี storage */ }
    }, saved);
    await context.route('**/api/v1/map-tiles/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: tilePng }));
    if (ACCOUNTS[role]) {
      const res = await context.request.post(`${WEB}/api/v1/auth/signin`, { data: { phone: ACCOUNTS[role], password: PASSWORD } });
      if (!res.ok()) { console.error(`signin ${role} failed ${res.status()}`); await context.close(); continue; }
      // ล็อกอินแล้วเว็บใช้ค่าจากบัญชี (ทับ localStorage) → ตั้ง prefs ของบัญชีให้ตรงชุดที่ถ่าย
      const prefs = { theme, lang, text_size: size, simple_home: mode === 'easy', night_auto_dark: false, easy_mode: mode === 'easy', ui_mode: mode, muted_types: [] };
      const pr = await context.request.patch(`${WEB}/api/v1/me`, { data: { prefs } });
      if (!pr.ok()) console.error(`patch prefs ${role} ${pr.status()} ${await pr.text()}`);
    }
    const page = await context.newPage();
    await page.emulateMedia({ media: MEDIA, colorScheme: theme });
    for (const t of mine) {
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: HEIGHT });
        const rec = { combo, width: w, code: t.code, role, url: t.url };
        try {
          const settle = async () => {
            await page.goto(`${WEB}${t.url}`, { waitUntil: 'load' });
            await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
            await page.evaluate(() => document.fonts.ready);
            // รอจน DOM นิ่ง 400 มิลลิวินาที (เครื่องช้า/มีงานอื่นรันอยู่ หน้าจะเรนเดอร์ช้ากว่าเวลาคงที่) + รูปถอดรหัสเสร็จ
            await page.evaluate(() => new Promise((res) => {
              let t;
              const done = () => { obs.disconnect(); res(undefined); };
              const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(done, 400); });
              obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
              t = setTimeout(done, 400);
              setTimeout(done, 10000);
            }));
            await page.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? 0 : i.decode().catch(() => 0)))));
          };
          await settle();
          // session หลุดกลางทาง (ไม่ควรเกิดเมื่อมีโปรเซสเดียวต่อบัญชี) → ล็อกอินใหม่แล้วลองอีกครั้ง
          if (ACCOUNTS[role] && new URL(page.url()).pathname.startsWith('/auth/signin')) {
            await context.request.post(`${WEB}/api/v1/auth/signin`, { data: { phone: ACCOUNTS[role], password: PASSWORD } });
            rec.relogin = true;
            await settle();
          }
          const info = await page.evaluate(() => {
            const d = document.documentElement.dataset;
            return { path: location.pathname + location.search, theme: d.theme, mode: d.mode, textSize: d.textSize, lang: document.documentElement.lang };
          });
          rec.final = info;
          const file = join(OUT, combo, MEDIA, String(w), `${t.code}.png`);
          mkdirSync(dirname(file), { recursive: true });
          // ถ่ายจนได้ภาพเหมือนกัน 2 ครั้งติดกัน (กัน raster ขอบโค้งสั่น 1–4 พิกเซลที่เกิดเป็นครั้งคราว) — ไม่ใช่ threshold: ภาพที่บันทึกต้องนิ่งจริง
          // เวลา "ใช้ล่าสุด" ของเครื่องที่กำลังใช้อยู่ (S-mydata) มาจากเวลาจริงของเซิร์ฟเวอร์ → ปิดบังเฉพาะข้อความนั้น
          const mask = t.code === 'S-mydata' ? [page.getByText(/ใช้ล่าสุด|Last used/)] : [];
          const shot = () => page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide', mask, maskColor: '#ff00ff' });
          let prev = await shot();
          let tries = 0;
          for (;;) {
            const cur = await shot();
            if (cur.equals(prev)) break;
            prev = cur;
            if (++tries >= 4) { rec.unstable = true; break; }
          }
          writeFileSync(file, prev);
          rec.file = file;
        } catch (e) {
          rec.error = String(e.message ?? e).split('\n')[0];
        }
        manifest.push(rec);
      }
    }
    // ออกจากระบบทุกครั้ง: รายการ "เครื่องที่เข้าสู่ระบบ" (S-mydata) จะไม่โตขึ้นทุกรอบที่ถ่าย
    if (ACCOUNTS[role]) await context.request.post(`${WEB}/api/v1/auth/signout`).catch(() => {});
    await context.close();
    if (ACCOUNTS[role]) rmSync(lockFile, { force: true });
  }
}
await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, `manifest-${MEDIA}-${Date.now()}.json`), JSON.stringify({ skipped, manifest }, null, 1));
const bad = manifest.filter((m) => m.error);
const moved = manifest.filter((m) => m.final && !m.final.path.startsWith(m.url));
const unstable = manifest.filter((m) => m.unstable);
for (const u of unstable) console.log('UNSTABLE', u.combo, u.width, u.code);
console.log(`captured ${manifest.length - bad.length}/${manifest.length} · errors ${bad.length} · redirected ${moved.length} · skipped ${skipped.length}`);
for (const b of bad.slice(0, 20)) console.log('ERR', b.combo, b.width, b.code, b.error);

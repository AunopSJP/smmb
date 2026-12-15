#!/usr/bin/env node
// ตรวจภาพ UI จากแอปจริง (B4 · D-37 ข้อ 5)
// - ความคมชัด: ตัวอักษรเล็กเกิน (<10px) · รูปที่ถูกขยายเกิน natural size
// - ความล้น: หน้าล้นแนวนอน · องค์ประกอบยื่นออกนอกจอ (ยกเว้นกล่องที่เลื่อนได้/แผนที่)
// - ความกึ่งกลาง: แท็บลอย · หน้าแจ้งผล · empty state
// - ตรวจซ้ำในธีมมืดสำหรับหน้าหลักและ /demo/kit
// ใช้: node frontend/visual/ui-audit.mjs   (ต้อง build frontend ก่อน)
// ผลลัพธ์: reports/ui-audit-YYYY-MM-DD_HH-mm.md · exit 1 เมื่อพบปัญหา
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(FRONTEND, '..');
const DIST = resolve(FRONTEND, 'dist/smmb-web/browser');
const WEB_PORT = Number(process.env.UI_AUDIT_WEB_PORT ?? '4212');
const API_PORT = Number(process.env.UI_AUDIT_API_PORT ?? '3211');
const MOCK_DIR = process.env.UI_AUDIT_MOCK_DIR ?? '.mockdb-ui-audit';
const WEB = `http://localhost:${WEB_PORT}`;
const API = `http://localhost:${API_PORT}`;
const PASSWORD = 'demo1234';
const PAGES = [
  { path: '/auth/signin', name: 'A04 เข้าสู่ระบบ', auth: null },
  { path: '/auth/line', name: 'A01 เปิดใน LINE', auth: null },
  { path: '/auth/install', name: 'A02 ติดตั้งเป็นแอป', auth: null },
  { path: '/auth/notifications', name: 'A03 เปิดแจ้งเตือน', auth: null },
  { path: '/auth/choose', name: 'A05 เลือกประเภทผู้ใช้', auth: null },
  { path: '/auth/signup/owner', name: 'A06 สมัครเจ้าของบ้าน', auth: null },
  { path: '/auth/activate', name: 'A07 ผูกตู้', auth: null },
  { path: '/auth/activate?state=invalid', name: 'A07-b QR ไม่ถูกต้อง', auth: null },
  { path: '/auth/activate?state=taken', name: 'A07-c ตู้มีเจ้าของ', auth: null },
  { path: '/auth/activate/name?box=BX-00001', name: 'A08 ตั้งชื่อตู้', auth: null },
  { path: '/auth/activate/done?box=BX-00001', name: 'A09 พร้อมใช้งาน', auth: null },
  { path: '/auth/signup/officer', name: 'A10 สมัครเจ้าหน้าที่', auth: null },
  { path: '/auth/push-required', name: 'A12 ต้องเปิดแจ้งเตือน', auth: null },
  { path: '/auth/terms', name: 'A13 ข้อตกลง', auth: null },
  { path: '/auth/password', name: 'A14 เปลี่ยนรหัสผ่าน', auth: null },
  { path: '/auth/add/owner', name: 'A15 เพิ่มบทบาทเจ้าของบ้าน', auth: null },
  { path: '/auth/add/agency', name: 'A16 ขอเข้าหน่วยงาน', auth: null },
  { path: '/auth/signup/site-owner', name: 'A17 สมัครเจ้าของสถานที่', auth: null },
  { path: '/auth/signup/agency', name: 'L01 สมัครหน่วยงาน', auth: null },
  { path: '/site', name: 'P01 เจ้าของสถานที่', auth: '0845678901' },
  { path: '/site/new', name: 'P02 เพิ่มสถานที่', auth: '0845678901' },
  { path: '/site/s/:siteId', name: 'P03 ภาพรวมสถานที่', auth: '0845678901' },
  { path: '/site/s/:siteId/edit', name: 'P04 แก้ไขสถานที่', auth: '0845678901' },
  { path: '/site/s/:siteId/qr', name: 'P05 พิมพ์ QR', auth: '0845678901' },
  { path: '/site/s/:siteId/log', name: 'P06 บันทึกการสแกน', auth: '0845678901' },
  { path: '/site/guards', name: 'P07 ยาม', auth: '0845678901' },
  { path: '/site/settings', name: 'P08 ตั้งค่าเจ้าของสถานที่', auth: '0845678901' },
  { path: '/site/notifications', name: 'P09 แจ้งเตือนเจ้าของสถานที่', auth: '0845678901' },
  { path: '/home', name: 'H03 เจ้าของบ้าน', auth: '0812345678' },
  { path: '/home/history', name: 'H12 ประวัติเจ้าของบ้าน', auth: '0812345678' },
  { path: '/officer', name: 'O01 เจ้าหน้าที่', auth: '0834567890' },
  { path: '/officer/scan/code', name: 'O02-b พิมพ์รหัส', auth: '0834567890' },
  { path: '/officer/history', name: 'O15 ประวัติเจ้าหน้าที่', auth: '0834567890' },
  { path: '/officer/sos', name: 'O12 รายการ SOS', auth: '0834567890' },
  { path: '/officer/notifications', name: 'O14 แจ้งเตือนเจ้าหน้าที่', auth: '0834567890' },
  { path: '/officer/account', name: 'O13 ตั้งค่าเจ้าหน้าที่', auth: '0834567890' },
  { path: '/guard', name: 'G01 หน้าหลักยาม', auth: '0856789012' },
  { path: '/guard/invites', name: 'G06 คำชวนเป็นยาม', auth: '0856789012' },
  { path: '/guard/settings', name: 'G07 ตั้งค่ายาม', auth: '0856789012' },
  { path: '/agency', name: 'L01 หัวหน้า', auth: '0823456789' },
  { path: '/admin', name: 'D01 แอดมิน', auth: '0800000001', loose: true },
  { path: '/admin/tech?id=BX-00002', name: 'T01 เช็กลิสต์ติดตั้ง', auth: '0800000001' },
  { path: '/admin/tech/wifi?id=BX-00002', name: 'T02 ตั้ง Wi-Fi', auth: '0800000001' },
  { path: '/admin/tech/lights?id=BX-00002', name: 'T02-b เสียงจากตู้', auth: '0800000001' },
  { path: '/admin/tech/failed?id=BX-00002', name: 'T02-c ต่อ Wi-Fi ไม่ได้', auth: '0800000001' },
  { path: '/technician', name: 'T03 ตู้ของฉัน', auth: '0867890123' },
  { path: '/technician/box?id=BX-00002', name: 'T04 ตั้งค่าตู้หน้างาน', auth: '0867890123' },
  { path: '/technician/settings', name: 'T05 ตั้งค่าช่าง', auth: '0867890123' },
  { path: '/r', name: 'R01 ไรเดอร์', auth: null },
  { path: '/r/invalid', name: 'R03 ไรเดอร์', auth: null },
  { path: '/r/closed', name: 'R03-b ไรเดอร์', auth: null },
  { path: '/r/limited', name: 'R03-c ไรเดอร์', auth: null },
  { path: '/r/done?house=77/7&at=16:02', name: 'R04 ไรเดอร์', auth: null },
  { path: '/demo/kit', name: 'UI kit', auth: null },
  { path: '/settings/notifications', name: 'ตั้งค่าการแจ้งเตือน', auth: '0812345678' },
  { path: '/settings/display', name: 'การแสดงผล', auth: '0812345678' },
  { path: '/settings/my-data', name: 'ข้อมูลของฉัน', auth: '0812345678' },
  { path: '/error/offline', name: 'ไม่มีอินเทอร์เน็ต', auth: null },
  { path: '/error/session', name: 'หมดเวลาเข้าสู่ระบบ', auth: null },
  { path: '/error/not-found', name: 'ไม่พบหน้า', auth: null },
];
const DARK = new Set(['/auth/signin', '/auth/signup/owner', '/auth/choose', '/home', '/officer', '/officer/account', '/officer/scan/code', '/guard', '/guard/settings', '/admin/tech?id=BX-00002', '/admin/tech/wifi?id=BX-00002', '/admin/tech/lights?id=BX-00002', '/admin/tech/failed?id=BX-00002', '/technician', '/technician/box?id=BX-00002', '/technician/settings', '/demo/kit', '/r', '/r/invalid', '/r/closed', '/r/limited', '/r/done?house=77/7&at=16:02', '/settings/notifications', '/settings/display', '/settings/my-data', '/error/offline', '/error/session', '/error/not-found', '/site', '/site/new', '/site/guards', '/site/settings', '/site/notifications', '/site/s/:siteId', '/site/s/:siteId/edit', '/site/s/:siteId/qr', '/site/s/:siteId/log']);

if (!existsSync(resolve(DIST, 'index.html'))) {
  console.error('✗ ยังไม่มี frontend/dist — รัน `npm --prefix frontend run build` ก่อน');
  process.exit(2);
}

rmSync(resolve(ROOT, 'backend', MOCK_DIR), { recursive: true, force: true });
// ใช้สำเนา dist ต่อรอบ: กัน build อื่นลบ/เขียน dist ระหว่างตรวจ (serve จะไม่ตายกลางทาง)
// และเปิด devTools ใน runtime config ของสำเนาเท่านั้น ไม่แตะ dist จริง
const SNAPSHOT = mkdtempSync(join(tmpdir(), 'smmb-ui-audit-'));
cpSync(DIST, SNAPSHOT, { recursive: true });
writeFileSync(resolve(SNAPSHOT, 'config.json'), `${JSON.stringify({ apiBase: '', devTools: true }, null, 2)}\n`);
const backend = spawn(process.execPath, ['scripts/dev-mock.mjs'], {
  cwd: resolve(ROOT, 'backend'),
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env,
    PORT: String(API_PORT),
    MOCK_DB_PORT: process.env.UI_AUDIT_DB_PORT ?? '54340',
    SMMB_MOCK_DATA_DIR: MOCK_DIR,
    SMMB_DEMO_HOST: 'localhost',
    PUBLIC_BASE_URL: WEB,
    QR_ALLOWED_HOSTS: 'localhost',
    SCHEDULER: 'off',
    SKIP_PUSH_REQUIRED: '1',
    SKIP_RATE_LIMIT: '1',
    PASSKEY_ENFORCE: '0',
  },
});
const web = spawn(process.execPath, ['visual/serve.mjs', SNAPSHOT, String(WEB_PORT), String(API_PORT)], {
  cwd: FRONTEND,
  stdio: 'ignore',
});
let backendLog = '';
backend.stderr.on('data', (b) => (backendLog += String(b).slice(-2000)));

const cleanup = () => {
  for (const child of [backend, web]) {
    try {
      child.kill();
    } catch {
      // already stopped
    }
  }
  try {
    rmSync(SNAPSHOT, { recursive: true, force: true });
  } catch {
    // best effort
  }
};
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));

async function waitFor(url, ms = 120_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
      if (res.ok) return;
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`รอ ${url} ไม่ทัน — ${backendLog.slice(-500)}`);
}

async function sidFor(phone) {
  const res = await fetch(`${API}/api/v1/auth/signin`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`signin ${phone} → ${res.status} ${await res.text()}`);
  const raw = res.headers.getSetCookie?.()[0] ?? res.headers.get('set-cookie') ?? '';
  const value = raw.match(/sid=([^;]+)/)?.[1];
  if (!value) throw new Error(`signin ${phone} ไม่ได้ cookie`);
  return value;
}

/** ตรวจในหน้าเว็บ (รันใน browser) */
function auditInPage(loose) {
  const vw = document.documentElement.clientWidth;
  const issues = { horizontal: [], tiny: [], clipped: [], blurry: [], offCenter: [] };
  const label = (el) => {
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
    const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
    return `${el.tagName.toLowerCase()}${cls}${text ? ` “${text}”` : ''}`;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0;
  };
  const inScroller = (el) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (/(auto|scroll)/.test(s.overflowX)) return true;
    }
    return false;
  };
  const skip = '.leaflet-container, .tbl-wrap, [data-allow-overflow], .sr-only';
  const docOver = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (docOver > 1) issues.horizontal.push(`ทั้งหน้า ล้น ${docOver}px`);

  const nodes = document.querySelectorAll('main *, app-tab-bar *, app-page-header *, .admin-shell *, app-confirm-dialog *');
  for (const el of nodes) {
    if (!visible(el) || el.closest(skip)) continue;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    if (!loose && (r.right > vw + 1 || r.left < -1) && !inScroller(el) && s.position !== 'fixed') {
      issues.horizontal.push(`${label(el)} (${Math.round(r.left)}→${Math.round(r.right)}px)`);
    }
    const text = (el.textContent ?? '').trim();
    if (text && el.children.length === 0 && Number.parseFloat(s.fontSize) < 10) {
      issues.tiny.push(`${label(el)} (${s.fontSize})`);
    }
    if (el.matches('h1, h2, h3, button, a, strong, .tt') && s.overflow === 'hidden' && el.scrollWidth > el.clientWidth + 1) {
      issues.clipped.push(label(el));
    }
    if (el.tagName === 'IMG' && el.naturalWidth > 0 && r.width > el.naturalWidth * 1.25) {
      issues.blurry.push(`${label(el)} (${el.naturalWidth}px → ${Math.round(r.width)}px)`);
    }
  }

  for (const el of document.querySelectorAll('app-tab-bar .tabbar, app-result-view section, app-empty-state > div, .empty')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const parent = el.parentElement.getBoundingClientRect();
    const expected = el.closest('app-tab-bar') ? vw / 2 : parent.left + parent.width / 2;
    const actual = r.left + r.width / 2;
    if (Math.abs(actual - expected) > 2) issues.offCenter.push(`${label(el)} เยื้อง ${(actual - expected).toFixed(1)}px`);
  }

  for (const key of Object.keys(issues)) issues[key] = [...new Set(issues[key])].slice(0, 6);
  return issues;
}

const results = [];
let failed = 0;
try {
  await waitFor(`${API}/api/health/live`);
  await waitFor(`${WEB}/`);
  const browser = await chromium.launch();
  const cookieCache = new Map();
  const cookie = async (phone) => {
    if (!cookieCache.has(phone)) cookieCache.set(phone, await sidFor(phone));
    return cookieCache.get(phone);
  };
  /** รหัสสถานที่เดโมสำหรับหน้า P03–P06 (path ใน registry ใช้ :id) */
  const siteId = await (async () => {
    const sid = await cookie('0845678901');
    const res = await fetch(`${API}/api/v1/tour/sites`, { headers: { cookie: `sid=${sid}` } });
    if (!res.ok) throw new Error(`โหลดสถานที่เดโมไม่สำเร็จ → ${res.status}`);
    const sites = await res.json();
    if (!sites[0]?.id) throw new Error('ไม่พบสถานที่เดโมของเจ้าของสถานที่');
    return String(sites[0].id);
  })();
  const resolvePath = (p) => p.replace(':siteId', siteId);

  for (const page of PAGES) {
    const pagePath = resolvePath(page.path);
    for (const mode of ['light', ...(DARK.has(page.path) ? ['dark'] : [])]) {
      const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'th-TH', colorScheme: 'light' });
      if (page.auth) {
        const value = await cookie(page.auth);
        await ctx.addCookies([{ name: 'sid', value, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
      }
      const tab = await ctx.newPage();
      try {
        await tab.goto(`${WEB}${pagePath}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
        const landed = new URL(tab.url()).pathname;
        const expectedPath = pagePath.split('?')[0];
        if (landed !== expectedPath) throw new Error(`ถูกพาไป ${landed} (คาด ${expectedPath})`);
        if (mode === 'dark') {
          await tab.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
        }
        await tab.waitForTimeout(pagePath === '/admin' ? 1800 : 900);
        const issues = await tab.evaluate(auditInPage, page.loose === true);
        const count = Object.values(issues).reduce((n, list) => n + list.length, 0);
        if (count) failed += 1;
        results.push({ ...page, path: pagePath, mode, count, issues });
      } catch (err) {
        failed += 1;
        results.push({ ...page, mode, count: 1, issues: { error: [String(err).slice(0, 300)] } });
      } finally {
        await ctx.close();
      }
    }
  }
  await browser.close();
} finally {
  cleanup();
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
const reportDir = resolve(ROOT, 'reports');
mkdirSync(reportDir, { recursive: true });
const report = resolve(reportDir, `ui-audit-${stamp}.md`);
const lines = [
  `# UI audit — ${new Date().toISOString()}`,
  '',
  'ตรวจจากแอปจริง 375×812 · ความคมชัด (ตัวอักษร/รูป), ความล้นแนวนอน, ความกึ่งกลาง',
  '',
  '| หน้า | ธีม | ผล | รายละเอียด |',
  '|---|---|---|---|',
  ...results.map((r) => {
    const detail = Object.entries(r.issues)
      .filter(([, v]) => v.length)
      .map(([k, v]) => `${k}: ${v.join(' · ')}`)
      .join('<br>');
    return `| ${r.name} (\`${r.path}\`) | ${r.mode} | ${r.count ? '❌' : '✅'} | ${detail || '—'} |`;
  }),
  '',
  failed ? `**พบปัญหา ${failed} หน้า/ธีม**` : '**ผ่านทุกหน้า/ธีม**',
];
writeFileSync(report, `${lines.join('\n')}\n`);

for (const r of results) {
  const mark = r.count ? '❌' : '✅';
  console.log(`${mark} ${r.name} [${r.mode}]${r.count ? ` — ${r.count} จุด` : ''}`);
  for (const [k, v] of Object.entries(r.issues)) if (v.length) console.log(`   ${k}: ${v.join(' · ')}`);
}
console.log(`\n📄 Report: ${report}`);
process.exit(failed ? 1 : 0);

// เก็บภาพหน้าแอดมิน D01–D18 เทียบคู่ต้นแบบ (1440/375 × สว่าง/มืด) + สร้างรายงาน reports/admin-compare-*.md
// ใช้: node frontend/visual/admin-compare.mjs [baseUrl]
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const FRONTEND = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = resolve(FRONTEND, '..');
const base = process.argv[2] ?? 'http://localhost:4301';
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const outDir = resolve(ROOT, 'reports', `admin-compare-${stamp}`);
const protoDir = resolve(outDir, 'prototype');
mkdirSync(protoDir, { recursive: true });

const pages = [
  ['D01', 'ภาพรวม', '/admin'],
  ['D02', 'คำขอหน่วยงาน', '/admin/agencies/pending'],
  ['D03', 'ตู้', '/admin/boxes'],
  ['D04', 'รายละเอียดตู้', '/admin/boxes/detail?id=BX-00001'],
  ['D05', 'สุขภาพ QR', '/admin/qr'],
  ['D06', 'QR ปลอม', '/admin/qr/fake'],
  ['D06-b', 'QR เสีย', '/admin/qr/damaged'],
  ['D07', 'รอเจ้าของ', '/admin/qr/waiting-owner'],
  ['D07-b', 'ออก QR ใหม่', '/admin/qr/reissued'],
  ['D08', 'แก้แล้ว', '/admin/qr/fixed'],
  ['D09', 'ผู้ใช้', '/admin/users'],
  ['D10', 'ค่าตั้งค่าตู้', '/admin/config'],
  ['D11', 'Log ทั้งหมด', '/admin/history'],
  ['D12', 'แจ้งเตือน', '/admin/notifications'],
  ['D13', 'หน่วยงาน', '/admin/agencies'],
  ['D14', 'แพ็กเกจ', '/admin/plans'],
  ['D15', 'คำขอช่าง', '/admin/technician-requests'],
  ['D16', 'ระบบ', '/admin/system'],
  ['D17', 'เฟิร์มแวร์', '/admin/firmware'],
  ['D18', 'จุดตรวจ', '/admin/tour'],
];

const browser = await chromium.launch();

// 1) ภาพแอปจริง
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto(base + '/auth/signin', { waitUntil: 'networkidle' });
await page.fill('[data-testid=signin-phone]', '0800000001');
await page.fill('input[type=password]', 'demo1234');
await page.click('[data-testid=signin-submit]');
await page.waitForURL('**/admin');

const setTheme = async (theme) => {
  const current = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (current === theme) return;
  await page.locator('.avatar-btn').click();
  await page.waitForTimeout(200);
  await page.locator('.admin-sheet .theme-pick button').filter({ hasText: theme === 'dark' ? 'มืด' : 'สว่าง' }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
};

for (const theme of ['light', 'dark']) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(base + '/admin', { waitUntil: 'networkidle' });
  await setTheme(theme);
  for (const [code, name, path] of pages) {
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.goto(base + path, { waitUntil: 'networkidle' });
      await page.waitForTimeout(450);
      await page.screenshot({ path: resolve(outDir, `${code}-${width}-${theme}.png`), fullPage: true });
    }
  }
}

// 2) ภาพต้นแบบจากไฟล์ ui-direction-v1-all.html (เฉพาะหมวดแอดมิน)
const protoUrl = pathToFileURL(resolve(ROOT, 'docs/prototypes/ui-direction-v1-all.html')).href;
const pctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
const ppage = await pctx.newPage();
await ppage.goto(protoUrl, { waitUntil: 'load' });
await ppage.waitForTimeout(800);
await ppage.locator('nav.area-nav button[data-area="admin"]').click().catch(() => undefined);
await ppage.waitForTimeout(500);
const codes = await ppage.locator('#a-admin .dwrap').evaluateAll((els) => els.map((e) => e.getAttribute('data-code')));
for (const code of codes) {
  const wrap = ppage.locator(`#a-admin .dwrap[data-code="${code}"] .dframe`);
  if (!(await wrap.count())) continue;
  await wrap.first().screenshot({ path: resolve(protoDir, `${code}.png`) }).catch(() => undefined);
}

await browser.close();

// 3) รายงานเทียบคู่
const md = [
  `# ภาพเทียบหน้าแอดมิน D01–D18 กับต้นแบบ`,
  ``,
  `> เก็บ 2026-12-15 · แอปจริง 1440/375 × สว่าง/มืด · ต้นแบบจาก \`docs/prototypes/ui-direction-v1-all.html\` หมวดแอดมิน`,
  `> ภาพแอป: \`.png\` ในโฟลเดอร์นี้ · ภาพต้นแบบ: \`prototype/<code>.png\``,
  ``,
  `| รหัส | หน้า | ต้นแบบ | แอป 1440 สว่าง | แอป 375 สว่าง | แอป 1440 มืด | แอป 375 มืด |`,
  `|---|---|---|---|---|---|---|`,
  ...pages.map(([code, name]) =>
    `| ${code} | ${name} | ${existsSync(resolve(protoDir, `${code}.png`)) ? `[proto](prototype/${code}.png)` : '—'} | [light 1440](${code}-1440-light.png) | [light 375](${code}-375-light.png) | [dark 1440](${code}-1440-dark.png) | [dark 375](${code}-375-dark.png) |`,
  ),
  ``,
  `ไฟล์ภาพแอปทั้งหมด: ${readdirSync(outDir).filter((f) => f.endsWith('.png')).length} ภาพ · ภาพต้นแบบ: ${existsSync(protoDir) ? readdirSync(protoDir).length : 0} ภาพ`,
  ``,
].join('\n');
writeFileSync(resolve(outDir, 'REPORT.md'), md, 'utf8');
console.log('saved', outDir);

// ตรวจรับงานหน้าแอดมิน (Marlow) — ต้องมี dev server 4301 + backend mock 3100
import { chromium } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const base = process.argv[2] ?? 'http://localhost:4301';
const routes = [
  '/admin',
  '/admin/boxes',
  '/admin/boxes/detail?id=BX-00001',
  '/admin/users',
  '/admin/system',
  '/admin/qr',
  '/admin/plans',
  '/admin/firmware',
  '/admin/config',
  '/admin/history',
  '/admin/notifications',
  '/admin/agencies',
  '/admin/agencies/pending',
  '/admin/technician-requests',
  '/admin/tour',
  '/settings/display',
  '/settings/notifications',
];
const problems = [];
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => problems.push(`pageerror ${page.url()}: ${e.message}`));

await page.goto(base + '/auth/signin', { waitUntil: 'networkidle' });
await page.fill('[data-testid=signin-phone]', '0800000001');
await page.fill('input[type=password]', 'demo1234');
await page.click('[data-testid=signin-submit]');
await page.waitForURL('**/admin');

// 1) ทุกหน้าเรนเดอร์ + ไม่ล้นแนวนอนที่ 1440
for (const path of routes) {
  const errs = [];
  const onError = (m) => m.type() === 'error' && !m.text().includes('401') && errs.push(m.text());
  page.on('console', onError);
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const info = await page.evaluate(() => ({
    shell: !!document.querySelector('.admin-shell'),
    main: !!document.querySelector('#main-content'),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    text: (document.querySelector('#main-content')?.textContent ?? '').slice(0, 40),
  }));
  if (!path.startsWith('/settings') && !info.shell) problems.push(`${path}: no admin shell`);
  if (!path.startsWith('/settings') && !info.main) problems.push(`${path}: no main`);
  if (info.overflow > 1) problems.push(`${path}: horizontal overflow ${info.overflow}px`);
  if (/โหลด.*ไม่สำเร็จ|Cannot|ERROR/.test(info.text)) problems.push(`${path}: error text ${info.text}`);
  if (errs.length) problems.push(`${path}: console ${errs.join(' | ')}`);
  page.off('console', onError);
}

// 2) โครง/ระยะ/สี
await page.goto(base + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('.avatar-btn').click();
await page.waitForTimeout(250);
await page.locator('.admin-sheet .theme-pick button').filter({ hasText: 'สว่าง' }).click();
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
const metrics = await page.evaluate(() => {
  const cs = (s, p) => { const el = document.querySelector(s); return el ? getComputedStyle(el)[p] : null; };
  const primary = document.querySelector('.top-primary');
  const ps = primary ? getComputedStyle(primary) : null;
  return {
    rail: cs('.admin-rail', 'width'),
    side: cs('.admin-side', 'width'),
    top: cs('.admin-top', 'minHeight'),
    h1: cs('.admin-main h1', 'fontSize'),
    cardRadius: cs('.kpi', 'borderRadius'),
    font: cs('.admin-shell', 'fontFamily'),
    mode: document.documentElement.getAttribute('data-mode'),
    primaryText: primary?.textContent?.trim(),
    primaryColor: ps?.color,
    primaryBg: ps?.backgroundColor,
    sarabun: document.fonts.check('13px Sarabun'),
  };
});
if (metrics.primaryColor === metrics.primaryBg) problems.push('primary button text invisible (color == background)');
if (metrics.primaryText !== 'ลงทะเบียนตู้') problems.push('primary button label missing');
if (!metrics.sarabun) problems.push('Sarabun font not loaded');
if (metrics.mode !== 'default') problems.push('admin data-mode is not default');

// 3) ธีมมืด + คอนทราสต์สีหลัก
await page.locator('.avatar-btn').click();
await page.waitForTimeout(250);
await page.locator('.admin-sheet .theme-pick button').filter({ hasText: 'มืด' }).click();
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
const dark = await page.evaluate(() => ({
  theme: document.documentElement.getAttribute('data-theme'),
  bg: getComputedStyle(document.querySelector('.admin-content')).backgroundColor,
  text: getComputedStyle(document.querySelector('.admin-shell')).color,
  primary: getComputedStyle(document.querySelector('.top-primary')).backgroundColor,
  primaryFg: getComputedStyle(document.querySelector('.top-primary')).color,
}));
await page.locator('.avatar-btn').click();
await page.waitForTimeout(250);
await page.locator('.admin-sheet .theme-pick button').filter({ hasText: 'สว่าง' }).click();
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
if (dark.theme !== 'dark') problems.push('dark theme not applied');

// 4) Ctrl+K ค้นเมนู + Enter
await page.keyboard.press('Control+KeyK');
await page.waitForTimeout(200);
await page.locator('#admin-search').fill('ตู้');
await page.waitForTimeout(300);
if ((await page.locator('[role=listbox] [ngoption]').count()) === 0) problems.push('combobox did not show options');
await page.keyboard.press('Enter');
await page.waitForTimeout(900);
if (!page.url().includes('/admin/boxes')) problems.push(`search did not navigate: ${page.url()}`);

// 4b) กล่องลงทะเบียนตู้ 480px (CDK Dialog) + toast + QR
await page.goto(base + '/admin/boxes?new=1', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
const dlg = page.locator('app-admin-register-dialog');
if (!(await dlg.count())) problems.push('register dialog did not open from ?new=1');
else {
  const w = await dlg.evaluate((el) => Math.round(el.getBoundingClientRect().width));
  if (Math.abs(w - 480) > 1) problems.push(`register dialog width ${w} != 480`);
  await page.locator('.reg-count').fill('1');
  await page.getByRole('button', { name: 'สร้างตู้', exact: true }).click();
  await page.waitForTimeout(1200);
  if (!(await page.locator('.d-toast .d-alert-success').count())) problems.push('toast (DaisyUI alert) missing');
  const live = await page.locator('.cdk-live-announcer-element').allInnerTexts().catch(() => []);
  if (!live.some((t) => t.includes('ลงทะเบียนตู้แล้ว'))) problems.push('LiveAnnouncer did not announce toast');
  if (!(await page.locator('.reg').count())) problems.push('QR result cards missing after dialog');
}

// 4c) TanStack Table: กดหัวคอลัมน์แล้วลำดับเปลี่ยน + D18 empty state
await page.goto(base + '/admin/boxes', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
const idsBefore = await page.locator('.list a.row strong.mono').allInnerTexts();
await page.locator('.list-head .th').filter({ hasText: 'ตู้' }).click();
await page.waitForTimeout(300);
const idsAfter = await page.locator('.list a.row strong.mono').allInnerTexts();
if (idsBefore.join() === idsAfter.join()) problems.push('TanStack sort on D03 did not change order');
await page.goto(base + '/admin/users', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
if (!(await page.locator('.list-head.ucols .th').count())) problems.push('TanStack headers missing on D09');
await page.goto(base + '/admin/history', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.locator('.list-head.lcols .th').filter({ hasText: 'รายละเอียด' }).click();
await page.waitForTimeout(300);
if (!(await page.locator('.list-head.lcols .arrow').filter({ hasText: '▲' }).count())) problems.push('TanStack time sort did not toggle on D11');
await page.goto(base + '/admin/tour', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
if (!(await page.getByText('ไม่มีคำขอเปิดใช้ค้างอยู่').count())) problems.push('D18 empty-state card missing');

// 5) ลิ้นชัก 375 + ชีต + focus trap
await page.setViewportSize({ width: 375, height: 812 });
await page.goto(base + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
for (const width of [375, 768, 1024, 1440]) {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  for (const path of ['/admin', '/admin/boxes']) {
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(350);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (over > 1) problems.push(`${path}@${width}: horizontal overflow ${over}px`);
  }
}
await page.setViewportSize({ width: 375, height: 812 });
await page.goto(base + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(400);
await page.locator('.menu-toggle').click();
await page.waitForTimeout(300);
const drawer = await page.evaluate(() => {
  const d = document.querySelector('.admin-drawer');
  const a = d?.querySelector('.side-nav a');
  return {
    exists: !!d,
    role: d?.getAttribute('role'),
    linkColor: a ? getComputedStyle(a).color : null,
    linkH: a ? getComputedStyle(a).height : null,
    close: !!d?.querySelector('.drawer-close'),
  };
});
if (!drawer.exists || drawer.role !== 'dialog' || !drawer.close) problems.push('drawer missing/incomplete');
await page.keyboard.press('Escape');
await page.waitForTimeout(250);
await page.locator('.admin-top .icon-btn').nth(1).click();
await page.waitForTimeout(500);
if (!(await page.locator('.admin-sheet').count())) problems.push('notification sheet did not open');
await page.keyboard.press('Escape');
await page.waitForTimeout(250);
if (await page.locator('.admin-sheet').count()) problems.push('notification sheet did not close with Esc');

// 6) axe (2 หน้า × 2 ธีม × 2 ความกว้าง)
const setTheme = async (label) => {
  await page.locator('.avatar-btn').click();
  await page.waitForTimeout(250);
  await page.locator('.admin-sheet .theme-pick button').filter({ hasText: label }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
};
const axe = [];
for (const path of ['/admin', '/admin/boxes']) {
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    for (const theme of ['สว่าง', 'มืด']) {
      await setTheme(theme);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      for (const v of r.violations) {
        if (v.impact === 'serious' || v.impact === 'critical') {
          axe.push(`${path} ${width} ${theme}: ${v.id} (${v.nodes.length})`);
        }
      }
    }
  }
}
await setTheme('สว่าง');

// 7) บทบาทอื่นยังทำงาน
const ownerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const owner = await ownerCtx.newPage();
await owner.goto(base + '/auth/signin', { waitUntil: 'networkidle' });
await owner.fill('[data-testid=signin-phone]', '0812345678');
await owner.fill('input[type=password]', 'demo1234');
await owner.click('[data-testid=signin-submit]');
await owner.waitForTimeout(1500);
const ownerOk = owner.url().includes('/home');
if (!ownerOk) problems.push(`owner login failed: ${owner.url()}`);

console.log('metrics', JSON.stringify(metrics));
console.log('dark', JSON.stringify(dark));
console.log('drawer', JSON.stringify(drawer));
console.log('axe serious/critical', axe.length ? axe.join('; ') : 'none');
console.log('problems', problems.length ? problems.join('\n') : 'none');
await browser.close();
process.exit(problems.length || axe.length ? 1 : 0);

// ตรวจหน้าตาแอดมิน (Marlow) + เก็บภาพหลักฐาน — ต้องมี dev server + backend mock
// node visual/admin-marlow-check.mjs [baseUrl]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:4301';
const out = '.visual/marlow';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const errors = [];
const login = async (page, phone) => {
  await page.goto(base + '/auth/signin', { waitUntil: 'networkidle' });
  await page.fill('[data-testid=signin-phone]', phone);
  await page.fill('input[type=password]', 'demo1234');
  await page.click('[data-testid=signin-submit]');
};

// ── แอดมิน เดสก์ท็อป ──
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
await login(page, '0800000001');
await page.waitForURL('**/admin', { timeout: 20000 });
await page.goto(base + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.screenshot({ path: `${out}/final-d01-1440.png`, fullPage: true });

const stats = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const cs = (s, p) => {
    const el = q(s);
    return el ? getComputedStyle(el)[p] : null;
  };
  return {
    crumb: q('.crumb')?.textContent?.replace(/\s+/g, ' ').trim(),
    h1: cs('.admin-main h1', 'fontSize'),
    card: cs('.kpi', 'borderRadius'),
    sidebar: cs('.admin-side', 'width'),
    rail: cs('.admin-rail', 'width'),
    top: cs('.admin-top', 'minHeight'),
    font: getComputedStyle(q('.admin-shell')).fontFamily,
    mode: document.documentElement.getAttribute('data-mode'),
    theme: document.documentElement.getAttribute('data-theme'),
  };
});
console.log('desktop', JSON.stringify(stats));

// ธีมมืด (ปุ่มอยู่ในชีตโปรไฟล์ตามต้นแบบ)
const pickTheme = async (label) => {
  await page.locator('.avatar-btn').click();
  await page.waitForTimeout(250);
  await page.locator('.admin-sheet .theme-pick button').filter({ hasText: label }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
};
await pickTheme('มืด');
await page.screenshot({ path: `${out}/final-d01-dark-1440.png`, fullPage: true });
const dark = await page.evaluate(() => ({
  theme: document.documentElement.getAttribute('data-theme'),
  bg: getComputedStyle(document.querySelector('.admin-content')).backgroundColor,
  text: getComputedStyle(document.querySelector('.admin-shell')).color,
}));
console.log('dark', JSON.stringify(dark));
await pickTheme('สว่าง');

// D03
await page.goto(base + '/admin/boxes', { waitUntil: 'networkidle' });
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/final-d03-1440.png`, fullPage: true });

// ── มือถือ 375 ──
await page.setViewportSize({ width: 375, height: 812 });
await page.goto(base + '/admin', { waitUntil: 'networkidle' });
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/final-d01-375.png`, fullPage: true });
await page.locator('.menu-toggle').click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/final-drawer-375.png` });
console.log('drawer', await page.locator('.admin-drawer').count(), 'trap', await page.locator('.admin-drawer').getAttribute('role'));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ชีตแจ้งเตือน
await page.locator('.admin-top .icon-btn').nth(1).click();
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/final-sheet-375.png` });
console.log('sheet', await page.locator('.admin-sheet').count());
await page.keyboard.press('Escape');

// ── ตรวจว่าบทบาทอื่นยังปกติ (เจ้าของบ้าน) ──
const owner = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const op = await owner.newPage();
op.on('pageerror', (e) => errors.push(`owner pageerror: ${e.message}`));
await login(op, '0812345678');
await op.waitForTimeout(2500);
await op.screenshot({ path: `${out}/final-owner-1440.png`, fullPage: true });
console.log('owner url', op.url(), 'sidebar', await op.locator('.side').count());

console.log('errors:', errors.length ? errors.join('\n') : 'none');
await browser.close();

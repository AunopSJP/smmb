// ถ่ายภาพหน้าแอดมินเพื่อตรวจหน้าตา (ใช้กับ dev server ที่รันอยู่)
// node visual/admin-shot.mjs [baseUrl] [outDir]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:4200';
const out = process.argv[3] ?? '.visual/marlow';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));

await page.goto(base + '/auth/signin', { waitUntil: 'networkidle' });
await page.fill('[data-testid=signin-phone]', '0800000001');
await page.fill('input[type=password]', 'demo1234');
await page.click('[data-testid=signin-submit]');
await page.waitForURL('**/admin', { timeout: 20000 });
await page.waitForTimeout(1200);

const pages = [
  ['d01', '/admin'],
  ['d03', '/admin/boxes'],
  ['d09', '/admin/users'],
  ['d16', '/admin/system'],
  ['d05', '/admin/qr'],
  ['d14', '/admin/plans'],
];
const widths = [1440, 1024, 768, 375];
for (const [name, path] of pages) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
  }
}
console.log('errors:', errors.length ? errors.join('\n') : 'none');
const shell = await page.locator('.admin-shell').count();
console.log('admin-shell:', shell, 'url:', page.url());
console.log('html dir:', await page.evaluate(() => document.documentElement.getAttribute('data-theme')));
await browser.close();

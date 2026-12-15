// สแกน a11y (axe-core · WCAG 2.2 AA) ทุกบทบาท × จอ × โหมด × ธีม กับเว็บที่รันอยู่ + backend จำลอง (dev:mock)
//   node visual/axe-scan.mjs [baseUrl]   (ค่าเริ่มต้น http://localhost:4200)
// ล้ม (exit 1) เมื่อพบ serious / critical · minor/moderate พิมพ์เป็นข้อมูล
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:4200';
const PASSWORD = 'demo1234';
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const WIDTHS = [390, 768, 1024, 1440];
const MODES = ['default', 'easy'];
const THEMES = ['light', 'dark'];

const ROLES = [
  { name: 'public', phone: null, paths: ['/auth/signin', '/auth/signup/owner', '/auth/signup/officer', '/auth/notifications', '/r', '/r/invalid'] },
  { name: 'owner', phone: '0812345678', paths: ['/home', '/home/history', '/home/settings', '/home/notifications', '/home/agencies', '/settings/display', '/settings/notifications', '/settings/my-data'] },
  { name: 'officer', phone: '0834567890', paths: ['/officer', '/officer/history', '/officer/account', '/officer/sos', '/officer/notifications', '/officer/check/not-system', '/officer/check/denied?reason=window&start=08:00&end=08:30', '/officer/check/badge-failed'] },
  { name: 'head', phone: '0823456789', paths: ['/agency', '/agency/members', '/agency/zones', '/agency/history', '/agency/profile', '/agency/settings', '/agency/notifications'] },
  { name: 'admin', phone: '0800000001', paths: ['/admin', '/admin/boxes', '/admin/boxes/detail?id=BX-00001', '/admin/qr', '/admin/users', '/admin/system', '/admin/firmware', '/admin/config', '/admin/history', '/admin/agencies', '/admin/plans', '/admin/technician-requests', '/admin/tech?id=BX-00002', '/admin/tech/wifi?id=BX-00002', '/admin/tech/lights?id=BX-00002', '/admin/tech/failed?id=BX-00002'] },
  { name: 'technician', phone: '0867890123', paths: ['/technician', '/technician/box?id=BX-00002', '/technician/settings'] },
];

const browser = await chromium.launch();
const blocking = [];
const info = new Map();
let views = 0;

for (const role of ROLES) {
  for (const theme of THEMES) {
    for (const mode of MODES) {
      const ctx = await browser.newContext({ locale: 'th-TH' });
      await ctx.addInitScript(
        ([t, m]) => localStorage.setItem('smmb.display', JSON.stringify({ theme: t, lang: 'th', textSize: 'normal', simpleHome: false, mode: m, easyMode: m === 'easy' })),
        [theme, mode],
      );
      const page = await ctx.newPage();
      if (role.phone) {
        await page.goto(BASE + '/auth/signin');
        const st = await page.evaluate(
          async ([phone, password]) =>
            (await fetch('/api/v1/auth/signin', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'include', body: JSON.stringify({ phone, password }) })).status,
          [role.phone, PASSWORD],
        );
        if (st !== 200) throw new Error(`ล็อกอิน ${role.name} ไม่ได้ (${st})`);
      }
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 });
        for (const path of role.paths) {
          await page.goto(BASE + path);
          await page.waitForLoadState('networkidle').catch(() => undefined);
          await page.waitForTimeout(300);
          // สูงพอให้แถบล่าง (sticky) ไม่บังเนื้อหา — ไม่งั้น target-size รายงานผิด
          await page.setViewportSize({ width: w, height: 4000 });
          const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
          await page.setViewportSize({ width: w, height: 900 });
          views++;
          for (const v of violations) {
            const key = `${role.name} ${path} · ${v.id}`;
            const where = `${w}/${mode}/${theme}`;
            if (v.impact === 'serious' || v.impact === 'critical') blocking.push(`[${v.impact}] ${key} @${where} — ${v.nodes[0]?.target.join(' ')} — ${v.nodes[0]?.failureSummary?.split('\n')[1]?.trim() ?? ''}`);
            else info.set(key, `[${v.impact}] ${key}`);
          }
        }
      }
      await ctx.close();
    }
  }
}
await browser.close();
console.log(`สแกน ${views} มุมมอง`);
if (info.size) console.log(`\nข้อมูล (minor/moderate ${info.size} ชนิด):\n` + [...info.values()].join('\n'));
if (blocking.length) {
  console.log(`\nต้องแก้ (serious/critical ${blocking.length}):\n` + blocking.join('\n'));
  process.exit(1);
}
console.log('\nไม่พบ serious/critical');

import { expect, test, type Page } from '@playwright/test';
import { DEMO, signIn } from './helpers/stack';

/**
 * PR2 — ล็อกพฤติกรรมหน้าเว็บของ owner/officer/head (D-37)
 * ตรวจว่าทุกหน้าหลักเปิดได้และมีหัวเรื่อง โดยไม่ผูกกับข้อความ/หน้าตาที่จะเปลี่ยนในรอบรี UI
 */
async function expectPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page).not.toHaveURL(/\/error\//);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('app-page-header')).toBeVisible();
}

test.describe('owner pages', () => {
  test('เปิดได้ทุกหน้าหลักของเจ้าของบ้าน', async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO.password, /\/home$/);
    for (const path of [
      '/home',
      '/home/history',
      '/home/settings',
      '/home/settings/display',
      '/home/settings/plan',
      '/home/settings/wifi',
      '/home/settings/technician',
      '/home/notifications',
      '/home/agencies',
    ]) {
      await expectPage(page, path);
    }
  });
});

test.describe('officer pages', () => {
  test('เปิดได้ทุกหน้าหลักของเจ้าหน้าที่', async ({ page }) => {
    await signIn(page, DEMO.officer, DEMO.password, /\/officer$/);
    for (const path of ['/officer', '/officer/history', '/officer/sos', '/officer/account', '/officer/account/display', '/officer/notifications']) {
      await expectPage(page, path);
    }
  });
});

test.describe('head pages', () => {
  test('เปิดได้ทุกหน้าหลักของหัวหน้าหน่วยงาน', async ({ page }) => {
    await signIn(page, DEMO.head, DEMO.password, /\/agency$/);
    for (const path of [
      '/agency',
      '/agency/members',
      '/agency/zones',
      '/agency/history',
      '/agency/profile',
      '/agency/settings',
      '/agency/notifications',
    ]) {
      await expectPage(page, path);
    }
  });
});

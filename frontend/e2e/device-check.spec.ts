import { expect, test } from '@playwright/test';
import { signIn } from './helpers/stack';

// หน้าตรวจความพร้อมเครื่อง (D-29 · W-11 · R1-E12)
test.use({
  userAgent:
    'Mozilla/5.0 (Linux; Android 13; Redmi Note 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  permissions: ['geolocation'],
  geolocation: { latitude: 13.7563, longitude: 100.5018 },
});

test('หน้าตรวจความพร้อมเครื่องแสดง 5 ส่วน + คำแนะนำยี่ห้อ และตรวจ GPS ได้', async ({ page }) => {
  await signIn(page, '0812345678', 'demo1234', /\/home/);
  await page.goto('/settings/device-check');

  await expect(page.getByText('ความพร้อมของเครื่องนี้')).toBeVisible();
  await expect(page.getByText('1) การแจ้งเตือน')).toBeVisible();
  await expect(page.getByText('2) กล้อง')).toBeVisible();
  await expect(page.getByText('3) ตำแหน่ง (GPS)')).toBeVisible();
  await expect(page.getByText('4) ติดตั้งเป็นแอป')).toBeVisible();
  await expect(page.getByText('5) ประหยัดแบตเตอรี่')).toBeVisible();
  await expect(page.getByText('Xiaomi / Redmi / POCO')).toBeVisible();
  await expect(page.getByText(/Autostart/)).toBeVisible();

  await page.getByRole('button', { name: 'ตรวจตำแหน่ง' }).click();
  await expect(page.getByText(/ความแม่น/)).toBeVisible({ timeout: 20_000 });
});

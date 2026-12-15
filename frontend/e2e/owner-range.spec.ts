import { expect, test } from '@playwright/test';
import { DEMO, signIn } from './helpers/stack';

/** H12-e: เลือกช่วงวันที่จากหน้าประวัติ (ปฏิทินเต็มจอ) แล้วกลับมาที่ประวัติพร้อมตัวกรองใหม่ */
test('ประวัติ: เปิดหน้าปฏิทินเลือกช่วงวันที่ เลือกวันนี้ แล้วกลับมาที่ประวัติ', async ({ page }) => {
  await signIn(page, DEMO.owner, DEMO.password, /\/home$/);
  await page.goto('/home/history');
  await page.locator('button.range-row').click();
  await expect(page).toHaveURL(/\/home\/history\/range$/);
  await expect(page.getByRole('heading', { name: 'เลือกช่วงวันที่' })).toBeVisible();
  await page.getByRole('button', { name: 'วันนี้', exact: true }).click();
  await page.getByRole('button', { name: 'ตกลง', exact: true }).click();
  await expect(page).toHaveURL(/\/home\/history$/);
  await expect(page.locator('button.range-row')).toContainText('วันนี้');
});

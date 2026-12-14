import { expect, request, test, type Page } from '@playwright/test';
import { API, newPhone } from './helpers/stack';

/** C4b — แอดมิน D18: คำขอเปิดใช้แพ็กเกจจุดตรวจ + คิวขอลืมรหัส */

async function loginAdmin(page: Page): Promise<void> {
  await page.goto('/auth/signin');
  await page.getByTestId('signin-phone').fill('0800000001');
  await page.getByTestId('password-input').fill('demo1234');
  await page.getByTestId('signin-submit').click();
  await page.waitForURL(/\/admin/);
}

async function pendingOwner(name: string): Promise<{ phone: string; name: string }> {
  const phone = newPhone();
  const ctx = await request.newContext({ baseURL: API });
  const terms = (await (await ctx.get('/api/v1/terms/current?scope=tour')).json()).version as string;
  const res = await ctx.post('/api/v1/tour/owner-signup', {
    data: { name, phone, password: 'owner1234', site_name: `${name} site`, terms_version: terms },
  });
  expect(res.ok()).toBeTruthy();
  await ctx.dispose();
  return { phone, name };
}

async function newGuard(name: string): Promise<{ phone: string; name: string }> {
  const owner = await request.newContext({ baseURL: API });
  await owner.post('/api/v1/auth/signin', { data: { phone: '0845678901', password: 'demo1234' } });
  const sites = (await (await owner.get('/api/v1/tour/sites')).json()) as { id: string }[];
  const phone = newPhone();
  const invite = (await (
    await owner.post('/api/v1/tour/guards', { data: { name, phone } })
  ).json()) as { url: string };
  const token = invite.url.split('/g/')[1]!;
  const terms = (await (await owner.get('/api/v1/terms/current?scope=tour')).json()).version as string;
  const accepted = await owner.post(`/api/v1/tour/invites/${token}/signup`, {
    data: { name, password: 'guard1234', terms_version: terms },
  });
  expect(accepted.ok()).toBeTruthy();
  await owner.dispose();
  return { phone, name };
}

test('D18: อนุมัติ/ปฏิเสธคำขอเปิดใช้ และรีเซ็ตรหัสจากคิว', async ({ page }) => {
  const approved = await pendingOwner('เจ้าของ อนุมัติ C4b');
  const rejected = await pendingOwner('เจ้าของ ปฏิเสธ C4b');
  const reset = await newGuard('ยาม รีเซ็ต C4b');

  await loginAdmin(page);
  await page.goto('/admin/tour');
  await expect(page.getByRole('heading', { name: 'คำขอแพ็กเกจจุดตรวจ' })).toBeVisible();

  // อนุมัติ
  const approveCard = page.locator('.card').filter({ hasText: approved.name });
  await expect(approveCard).toBeVisible();
  await approveCard.getByRole('button', { name: 'อนุมัติ' }).click();
  await expect(page.getByText(approved.name)).toHaveCount(0);

  // ปฏิเสธ (ต้องใส่เหตุผล)
  await page.reload();
  const rejectCard = page.locator('.card').filter({ hasText: rejected.name });
  await expect(rejectCard).toBeVisible();
  page.once('dialog', (d) => void d.accept('ข้อมูลสถานที่ไม่ครบ'));
  await rejectCard.getByRole('button', { name: 'ปฏิเสธ' }).click();
  await expect(page.getByText(rejected.name)).toHaveCount(0);

  // คิวขอลืมรหัส → รีเซ็ต แสดงรหัสชั่วคราวครั้งเดียว
  const ctx = await request.newContext({ baseURL: API });
  const asked = await ctx.post('/api/v1/tour/reset-request', { data: { phone: reset.phone } });
  expect(asked.ok()).toBeTruthy();
  await ctx.dispose();

  await page.reload();
  await page.getByRole('tab', { name: /ขอลืมรหัส/ }).click();
  const resetCard = page.locator('.card').filter({ hasText: reset.name });
  await expect(resetCard).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await resetCard.getByRole('button', { name: 'รีเซ็ตรหัส' }).click();
  await expect(page.getByText('รหัสชั่วคราว (แสดงครั้งเดียว)')).toBeVisible();
  await expect(page.locator('.info-box .mono')).toHaveText(/^[A-Z0-9]{10}$/);

  // E14b: รายงานนำร่องโหลดได้และแสดง 5 ตัวชี้วัด
  await page.getByRole('tab', { name: 'รายงานนำร่อง' }).click();
  await expect(page.getByText('สแกนผ่านครั้งแรก')).toBeVisible();
  await expect(page.getByText('Uptime', { exact: true })).toBeVisible();
  await expect(page.getByText('เปิดสรุป ≥4 วัน/สัปดาห์')).toBeVisible();
});

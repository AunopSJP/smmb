import { expect, request, test } from '@playwright/test';
import { API, adminApi, newPhone } from './helpers/stack';

const OWNER = { phone: '0812345678', password: 'demo1234' };
const FREE2 = 'free2';

const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

async function login(page: import('@playwright/test').Page, phone = OWNER.phone, password = OWNER.password) {
  await page.goto('/auth/signin');
  await page.getByLabel('เบอร์โทรศัพท์').fill(phone);
  await page.getByLabel('รหัสผ่าน').fill(password);
  await page.getByTestId('signin-submit').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/auth/signin'));
}

/** เจ้าของบ้าน: เปลี่ยนแพ็กฟรีทันที + ขอแพ็กเสียเงินด้วยสลิป (แอดมินอนุมัติผ่าน API) */
test('เจ้าของเปลี่ยนแพ็กฟรี และขอแพ็กเสียเงินด้วยสลิปได้', async ({ page }) => {
  const admin = await adminApi();
  await admin.post('/api/v1/admin/plans', { data: { code: FREE2, name_th: 'ฟรีสอง', name_en: 'Free two' } });
  await admin.patch(`/api/v1/admin/plans/${FREE2}`, {
    data: { is_self_serve: true, price_amount: 0, billing_period: null, features: { history_days: 7, family_members: 0 } },
  });
  // ให้แพ็ก plus พร้อมขาย + ตั้งบัญชีรับโอน
  await admin.patch('/api/v1/admin/plans/plus', {
    data: { is_self_serve: true, price_amount: 199, billing_period: 'month', features: { history_days: 365, family_members: 5 } },
  });
  await admin.put('/api/v1/admin/settings/payment-info', {
    data: { bank: 'Test Bank', account_no: '123-4-56789-0', account_name: 'SMMB', promptpay: '0812345678', note: 'โอนแล้วแนบสลิป' },
  });

  await login(page);
  await page.goto('/home/settings/plan');
  await expect(page.getByText('แพ็กที่ใช้อยู่')).toBeVisible();
  await expect(page.getByText('ฟรีสอง')).toBeVisible();

  // เปลี่ยนแพ็กฟรีทันที
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'ใช้แพ็กนี้' }).first().click();
  await expect(page.getByText('เปลี่ยนแพ็กเกจแล้ว')).toBeVisible();

  // ขอแพ็กเสียเงิน → เห็นวิธีโอน → แนบสลิป
  await page.getByRole('button', { name: 'ขอเปลี่ยนแพ็กนี้' }).first().click();
  await expect(page.getByRole('heading', { name: 'ชำระโดยโอนเงิน' })).toBeVisible();
  await expect(page.getByText('Test Bank')).toBeVisible();
  await page.locator('input[type=file]').setInputFiles({ name: 'slip.jpg', mimeType: 'image/jpeg', buffer: jpeg() });
  await expect(page.getByText('แนบสลิปแล้ว — รอแอดมินตรวจ').first()).toBeVisible();

  // แอดมินอนุมัติผ่าน API (หน้าคิวมี e2e แยก) แล้วรีโหลดเห็นแพ็กใหม่
  const queue = (await (await admin.get('/api/v1/admin/plan-requests?status=pending_review')).json()) as { id: string }[];
  expect(queue.length).toBeGreaterThan(0);
  await admin.post(`/api/v1/admin/plan-requests/${queue[0]!.id}/approve`, { data: {} });
  await page.reload();
  await expect(page.getByText('พลัส (จำลอง)').first()).toBeVisible();

  const api = await request.newContext({ baseURL: API });
  await api.post('/api/v1/auth/signin', { data: OWNER });
  const me = (await (await api.get('/api/v1/me/plan')).json()) as { code: string; ends_at: string | null };
  expect(me.code).toBe('plus');
  expect(me.ends_at).toBeTruthy();
  await api.dispose();
  await admin.dispose();
});

/** แอดมิน D14: เห็นสลิปรอตรวจ เปิดดู และอนุมัติจากหน้าเว็บ */
test('แอดมินเห็นสลิปใน D14 และอนุมัติได้', async ({ page }) => {
  // ใช้เจ้าของใหม่ต่อเทสต์ — ไม่พึ่งสถานะแพ็กของบัญชีเดโม (กัน 409 เมื่อรันซ้ำ/รันทั้งไฟล์)
  const admin = await adminApi();
  await admin.patch('/api/v1/admin/plans/plus', {
    data: { is_self_serve: true, price_amount: 199, billing_period: 'month', features: { history_days: 365, family_members: 5 } },
  });
  await admin.put('/api/v1/admin/settings/payment-info', {
    data: { bank: 'Test Bank', account_no: '123-4-56789-0', account_name: 'SMMB', promptpay: '0812345678' },
  });
  await admin.dispose();

  const name = 'เจ้าของ สลิป D14';
  const ownerApi = await request.newContext({ baseURL: API });
  const terms = (await (await ownerApi.get('/api/v1/terms/current')).json()).version as string;
  const signup = await ownerApi.post('/api/v1/auth/signup/owner', {
    data: { name, phone: newPhone(), password: 'pass1234', house_no: '6/6', terms_version: terms },
  });
  expect(signup.ok()).toBeTruthy();
  const createRes = await ownerApi.post('/api/v1/me/plan-requests', { data: { plan_code: 'plus' } });
  expect(createRes.ok()).toBeTruthy();
  const created = (await createRes.json()) as { request: { id: string } };
  const slipRes = await ownerApi.post(`/api/v1/me/plan-requests/${created.request.id}/slip`, {
    headers: { 'Content-Type': 'image/jpeg' },
    data: jpeg(),
  });
  expect(slipRes.ok()).toBeTruthy();
  await ownerApi.dispose();

  const adminApiCtx = await adminApi();
  const queue = (await (await adminApiCtx.get('/api/v1/admin/plan-requests?status=pending_review')).json()) as { id: string }[];
  expect(queue.length).toBeGreaterThan(0);
  await adminApiCtx.dispose();

  await login(page, '0800000001', 'demo1234');
  await page.goto('/admin/plans');
  const row = page.locator('.row').filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(page.getByRole('heading', { name: /สลิปรอตรวจ/ })).toBeVisible();

  page.once('dialog', (d) => void d.accept());
  await row.getByRole('button', { name: 'อนุมัติ' }).click();
  await expect(page.getByText('อนุมัติและเปลี่ยนแพ็กแล้ว')).toBeVisible();
  await expect(row).toHaveCount(0);
});

/** D14: ปฏิเสธสลิปพร้อมเหตุผล → คิวหายและคำขอเป็น rejected */
test('D14: แอดมินปฏิเสธสลิปพร้อมเหตุผลได้', async ({ page }) => {
  const admin = await adminApi();
  await admin.patch('/api/v1/admin/plans/plus', {
    data: { is_self_serve: true, price_amount: 199, billing_period: 'month', features: { history_days: 365, family_members: 5 } },
  });
  await admin.put('/api/v1/admin/settings/payment-info', {
    data: { bank: 'Test Bank', account_no: '123-4-56789-0', account_name: 'SMMB' },
  });
  await admin.dispose();

  const name = 'เจ้าของ สลิป C4b';
  const ctx = await request.newContext({ baseURL: API });
  const terms = (await (await ctx.get('/api/v1/terms/current')).json()).version as string;
  const signup = await ctx.post('/api/v1/auth/signup/owner', {
    data: { name, phone: newPhone(), password: 'pass1234', house_no: '8/8', terms_version: terms },
  });
  expect(signup.ok()).toBeTruthy();
  const created = (await (await ctx.post('/api/v1/me/plan-requests', { data: { plan_code: 'plus' } })).json()) as {
    request: { id: string };
  };
  const slip = await ctx.post(`/api/v1/me/plan-requests/${created.request.id}/slip`, {
    headers: { 'Content-Type': 'image/jpeg' },
    data: jpeg(),
  });
  expect(slip.ok()).toBeTruthy();
  await ctx.dispose();

  await login(page, '0800000001', 'demo1234');
  await page.goto('/admin/plans');
  const row = page.locator('.row').filter({ hasText: name });
  await expect(row).toBeVisible();
  page.once('dialog', (d) => void d.accept('สลิปไม่ชัด'));
  await row.getByRole('button', { name: 'ปฏิเสธ' }).click();
  await expect(page.getByText('ปฏิเสธคำขอแล้ว')).toBeVisible();
  await expect(page.locator('.row').filter({ hasText: name })).toHaveCount(0);

  const check = await adminApi();
  const rejected = (await (await check.get('/api/v1/admin/plan-requests?status=rejected')).json()) as { id: string }[];
  expect(rejected.some((r) => r.id === created.request.id)).toBe(true);
  await check.dispose();
});

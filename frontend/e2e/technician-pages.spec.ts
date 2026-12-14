import { expect, test } from '@playwright/test';
import { adminApi, newPhone, registerBox, signIn } from './helpers/stack';

/** PR2 — ล็อกหน้าเว็บของช่าง (T03/T04) · สร้างบัญชีช่างจริงผ่าน API แล้วเปลี่ยนรหัสตามบังคับ */
test('technician pages: T03/T04 เปิดได้หลังเปลี่ยนรหัสครั้งแรก', async ({ page }) => {
  const admin = await adminApi();
  const box = await registerBox(admin);
  const phone = newPhone();
  const created = await admin.post('/api/v1/admin/technicians', { data: { name: 'ช่าง e2e', phone } });
  expect(created.ok()).toBeTruthy();
  const tech = (await created.json()) as { id: string; temp_password: string };
  const assigned = await admin.put(`/api/v1/admin/boxes/${box.id}/technician`, { data: { user_id: tech.id } });
  expect(assigned.ok()).toBeTruthy();
  await admin.dispose();

  // ล็อกอินครั้งแรกด้วยรหัสชั่วคราว → ถูกบังคับเปลี่ยนรหัส (A14)
  await page.goto('/auth/signin');
  await page.getByTestId('signin-phone').fill(phone);
  await page.getByTestId('password-input').fill(tech.temp_password);
  await page.getByTestId('signin-submit').click();
  await expect(page).toHaveURL(/\/auth\/password/);

  // เปลี่ยนรหัสผ่าน API ด้วย session ของหน้าเว็บ แล้วล็อกอินใหม่
  const changed = await page.request.post('/api/v1/auth/change-password', {
    data: { current_password: tech.temp_password, new_password: 'tech1234' },
  });
  expect(changed.ok()).toBeTruthy();
  // บัญชีใหม่ยังไม่ยอมรับข้อตกลงกลาง → ล็อกอินใหม่แล้วยอมรับก่อน ไม่งั้นถูกพาไป A13
  await signIn(page, phone, 'tech1234', /\/auth\/terms/);
  const terms = (await (await page.request.get('/api/v1/terms/current')).json()) as { version: string };
  const accepted = await page.request.post('/api/v1/me/terms', { data: { terms_version: terms.version } });
  expect(accepted.ok()).toBeTruthy();

  await page.goto('/technician');
  await expect(page).toHaveURL(/\/technician$/);
  for (const path of ['/technician', `/technician/box?id=${box.id}`]) {
    await page.goto(path);
    await expect(page).not.toHaveURL(/\/error\//);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('app-page-header')).toBeVisible();
  }
});

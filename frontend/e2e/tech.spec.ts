import { expect, test, type Page } from '@playwright/test';
import { DEMO, adminApi, newPhone, registerBox, signIn } from './helpers/stack';

/** สร้างบัญชีช่างจริง + มอบหมายตู้ แล้วล็อกอินจนผ่านบังคับเปลี่ยนรหัส/ข้อตกลง */
async function signInAsNewTechnician(page: Page): Promise<{ boxId: string }> {
  const admin = await adminApi();
  const box = await registerBox(admin);
  const phone = newPhone();
  const created = await admin.post('/api/v1/admin/technicians', { data: { name: 'ช่าง e2e', phone } });
  expect(created.ok()).toBeTruthy();
  const tech = (await created.json()) as { id: string; temp_password: string };
  expect((await admin.put(`/api/v1/admin/boxes/${box.id}/technician`, { data: { user_id: tech.id } })).ok()).toBeTruthy();
  await admin.dispose();

  await page.goto('/auth/signin');
  await page.getByTestId('signin-phone').fill(phone);
  await page.getByTestId('password-input').fill(tech.temp_password);
  await page.getByTestId('signin-submit').click();
  await expect(page).toHaveURL(/\/auth\/password/);
  expect(
    (
      await page.request.post('/api/v1/auth/change-password', {
        data: { current_password: tech.temp_password, new_password: 'tech1234' },
      })
    ).ok(),
  ).toBeTruthy();
  await signIn(page, phone, 'tech1234', /\/auth\/terms/);
  const terms = (await (await page.request.get('/api/v1/terms/current')).json()) as { version: string };
  expect((await page.request.post('/api/v1/me/terms', { data: { terms_version: terms.version } })).ok()).toBeTruthy();
  return { boxId: box.id };
}

test('technician T03/T04/T05: มือถือใหม่ + แท็บตั้งค่า + ข้อมูลตู้', async ({ page }) => {
  const { boxId } = await signInAsNewTechnician(page);

  await page.goto('/technician');
  await expect(page).toHaveTitle(/ตู้ที่ได้รับมอบหมาย/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ตู้ของฉัน');
  await expect(page.getByTestId('tech-expiry')).toContainText('สิทธิ์ช่างหมดอายุใน');
  await expect(page.getByTestId(`tech-box-${boxId}`)).toBeVisible();
  await expect(page.getByTestId(`tech-box-${boxId}`)).toContainText('รอติดตั้ง');
  await expect(page.locator('app-tab-bar a.tab')).toHaveCount(2);
  await expect(page.locator('app-tab-bar a', { hasText: 'ตู้ของฉัน' })).toBeVisible();
  await expect(page.locator('app-tab-bar a', { hasText: 'ตั้งค่า' })).toBeVisible();

  // T03 → T04
  await page.getByTestId(`tech-box-${boxId}`).click();
  await expect(page).toHaveURL(new RegExp(`/technician/box\\?id=${boxId}`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(boxId);
  await expect(page.getByTestId('tech-box-status')).toContainText('ไม่ออนไลน์');
  await expect(page.getByTestId('tech-box-fw')).toHaveText('—');
  await expect(page.getByRole('button', { name: 'ตั้ง Wi-Fi' })).toBeVisible();
  await page.getByTestId('tech-wifi-toggle').click();
  await expect(page.locator('#tech-wifi-panel')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ทดสอบปลุกตู้ + กล้อง' })).toBeVisible();
  await expect(page.getByTestId('tech-handover')).toBeVisible();
  await page.getByTestId('tech-handover').locator('summary').click();
  await expect(page.getByTestId('tech-handover')).toContainText('QR เปิดใช้ตู้');

  // T05 ตั้งค่าช่าง
  await page.goto('/technician/settings');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ตั้งค่า');
  await expect(page.getByRole('link', { name: 'การแสดงผล' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'เปลี่ยนรหัสผ่าน' })).toBeVisible();
  await expect(page.getByTestId('tech-settings-signout')).toBeVisible();
  await expect(page.locator('app-tab-bar a.tab')).toHaveCount(2);
});

test('admin tech T01/T02/T02-b/T02-c: หน้าจอมือถือ ไม่มีกรอบ Marlow + เช็กลิสต์/ตั้ง Wi-Fi/เสียง/ผิดพลาด', async ({ page }) => {
  const admin = await adminApi();
  const box = await registerBox(admin);
  await admin.dispose();

  await signIn(page, DEMO.admin, DEMO.password, /\/admin/);

  // T01 — เลือกตู้ก่อน แล้วเปิดเช็กลิสต์ของตู้จริง
  await page.goto('/admin/tech');
  await expect(page.locator('app-admin-shell')).toHaveCount(0);
  await expect(page.locator('.tech-ui')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('เช็กลิสต์ติดตั้ง');
  await page.goto(`/admin/tech?id=${box.id}`);
  await expect(page.locator('app-admin-shell')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(box.id);
  await expect(page.locator('[data-testid="tech-checklist"] > li')).toHaveCount(6);
  await expect(page.getByTestId('tech-checklist')).toContainText('ลงทะเบียนตู้');
  await expect(page.getByTestId('tech-test-toggle')).toBeVisible();
  await expect(page.getByTestId('tech-scan-toggle')).toBeVisible();
  await expect(page.getByTestId('tech-sound-link')).toContainText('ฟังเสียงปี๊บที่ตู้');
  await page.getByTestId('tech-wifi-toggle').click();
  await expect(page.getByTestId('tech-wifi-panel')).toBeVisible();
  await expect(page.getByTestId('tech-wifi-panel').getByRole('link', { name: /ดูหน้าตาหน้าตั้งค่าในตู้/ })).toBeVisible();

  // T02 — ตัวอย่างหน้าตั้ง Wi-Fi: ปุ่มตา + ปุ่มเชื่อมต่อปิดจนกรอกรหัส
  await page.goto(`/admin/tech/wifi?id=${box.id}`);
  await expect(page.locator('app-admin-shell')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ตั้ง Wi-Fi');
  await expect(page.locator('.notice')).toContainText('MAILBOX-');
  const pass = page.getByTestId('tech-wifi-password');
  await expect(pass).toHaveAttribute('type', 'password');
  await page.getByTestId('tech-wifi-eye').click();
  await expect(pass).toHaveAttribute('type', 'text');
  await expect(page.getByTestId('tech-wifi-eye')).toHaveAttribute('aria-label', 'ซ่อนรหัสผ่าน');
  await expect(page.getByTestId('tech-wifi-connect')).toBeDisabled();
  await pass.fill('secret123');
  await expect(page.getByTestId('tech-wifi-connect')).toBeEnabled();

  // T02-b — เสียงจากตู้ (เปลี่ยนชื่อจาก "ดูไฟที่ตู้")
  await page.goto(`/admin/tech/lights?id=${box.id}`);
  await expect(page.locator('app-admin-shell')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('เสียงจากตู้');
  await expect(page.locator('[data-testid="tech-tones"] > li')).toHaveCount(5);
  await expect(page.getByTestId('tech-tones')).toContainText('ติ๊ด 3');
  await expect(page.getByTestId('tech-tones')).toContainText('เข้าโหมดตั้ง Wi-Fi');

  // T02-c — หน้าผิดพลาดแบบเต็มจอ + ปุ่มลองใหม่ไป T02
  await page.goto(`/admin/tech/failed?id=${box.id}&from=D04`);
  await expect(page.locator('app-admin-shell')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('ตู้ต่อ Wi-Fi ไม่ได้');
  await expect(page.locator('.tech-checks > li')).toHaveCount(3);
  await expect(page.getByTestId('tech-wifi-retry')).toHaveAttribute('href', `/admin/tech/wifi?id=${box.id}&from=D04`);
});

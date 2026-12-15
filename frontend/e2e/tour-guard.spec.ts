import { expect, request, test, type Page } from '@playwright/test';
import { API, newPhone } from './helpers/stack';

/** C3 — ยาม G01–G07 + ลิงก์ /p/:token และ /g/:token */

const OWNER = { phone: '0845678901', password: 'demo1234' };
const GUARD = { phone: '0856789012', password: 'demo1234' };

async function signInGuard(page: Page): Promise<void> {
  await page.goto('/auth/signin');
  await page.getByTestId('signin-phone').fill(GUARD.phone);
  await page.getByTestId('password-input').fill(GUARD.password);
  await page.getByTestId('signin-submit').click();
  await page.waitForURL(/\/guard$/);
}

/** QR ของจุดแรกในสถานที่เดโม — มีทั้งรหัสพิมพ์และ token สำหรับลิงก์ /p */
async function firstQr() {
  const api = await request.newContext({ baseURL: API });
  await api.post('/api/v1/auth/signin', { data: OWNER });
  const sites = (await (await api.get('/api/v1/tour/sites')).json()) as { id: string }[];
  const site = sites[0]!;
  const sheet = (await (await api.get(`/api/v1/tour/sites/${site.id}/qr-sheet`)).json()) as {
    checkpoints: { id: string; name: string; print_code: string; url: string }[];
  };
  const detail = (await (await api.get(`/api/v1/tour/sites/${site.id}`)).json()) as {
    checkpoints: { id: string; lat: number; lng: number }[];
  };
  const first = sheet.checkpoints[0]!;
  const point = detail.checkpoints.find((c) => c.id === first.id)!;
  await api.dispose();
  return { token: first.url.split('/p/')[1]!, code: first.print_code, lat: point.lat, lng: point.lng };
}

test('G01/G04/G06/G07: หน้าหลักยาม เข้า-ออกเวร แผนที่จุดตรวจ คำชวน และตั้งค่า', async ({ page }) => {
  await signInGuard(page);
  await expect(page.getByTestId('guard-hero')).toBeVisible();
  await expect(page.getByTestId('guard-scan-link')).toBeVisible();
  await expect(page.getByText('คลังสินค้าบางนา (จำลอง)').first()).toBeVisible();
  await expect(page.getByTestId('guard-pending')).toBeVisible();
  await expect(page.getByTestId('guard-home-nav').first()).toHaveAttribute('href', /google\.com\/maps/);

  // เข้าเวร/ออกเวร (D-40)
  await page.getByRole('button', { name: 'เข้าเวร', exact: true }).click();
  await expect(page.getByTestId('on-shift')).toBeVisible();
  await page.getByRole('button', { name: 'ออกเวร' }).click();
  await expect(page.getByTestId('on-shift')).toHaveCount(0);

  // G04 จุดตรวจของสถานที่ + แผนที่ + ปุ่มนำทาง
  await page.getByTestId('guard-site-link').click();
  await expect(page).toHaveURL(/\/guard\/site\/[0-9a-f-]+$/);
  await expect(page.locator('.tour-map')).toBeVisible();
  await expect(page.getByTestId('guard-checkpoints')).toBeVisible();
  await expect(page.getByTestId('guard-nav').first()).toHaveAttribute('href', /google\.com\/maps/);
  await expect(page.getByTestId('guard-site-scan')).toBeVisible();

  // G06 ยังไม่มีคำชวน
  await page.goto('/guard/invites');
  await expect(page.getByRole('heading', { name: 'คำชวนเป็นยาม' })).toBeVisible();
  await expect(page.getByText('ไม่มีคำชวน')).toBeVisible();

  // G07 ตั้งค่า
  await page.goto('/guard/settings');
  await expect(page.getByRole('heading', { name: 'ตั้งค่า' })).toBeVisible();
  await expect(page.getByTestId('guard-settings-notifications')).toBeVisible();
  await expect(page.getByTestId('guard-settings-invites')).toBeVisible();
  await expect(page.getByTestId('guard-settings-data')).toBeVisible();
  await expect(page.getByTestId('guard-settings-display')).toBeVisible();
  await expect(page.getByText('สถานที่ที่สังกัด')).toBeVisible();
  await expect(page.getByTestId('guard-owners')).toContainText('คลังสินค้าบางนา (จำลอง)');
  await expect(page.getByText('ลืมรหัสผ่าน')).toBeVisible();
});

test('G02/G03/G05: ลิงก์ /p/:token พาไปสแกน → ผ่าน → แจ้งปัญหาจุดนี้', async ({ page, context }) => {
  const qr = await firstQr();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: qr.lat, longitude: qr.lng, accuracy: 8 });
  await signInGuard(page);

  // /p/<token> → /guard/scan?qr=… แล้วส่งผลเอง
  await page.goto(`/p/${qr.token}`);
  await expect(page).toHaveURL(/\/guard\/result$/);
  await expect(page.getByRole('heading', { name: 'ผ่าน' })).toBeVisible();
  await expect(page.getByText('สถานที่นี้เหลือ')).toBeVisible();

  // G05 แจ้งปัญหาจากผลสแกน
  const report = page.getByRole('link', { name: 'พบปัญหาที่จุดนี้' });
  await expect(report).toBeVisible();
  await report.click();
  await expect(page).toHaveURL(/\/guard\/issue\/[0-9a-f-]+$/);
  await page.getByLabel(/รายละเอียด/).fill('จุดนี้มองไม่เห็นป้าย QR');
  await page.getByRole('button', { name: 'ส่ง', exact: true }).click();
  await expect(page.getByText('ส่งเรื่องให้เจ้าของสถานที่แล้ว')).toBeVisible();
});

test('G02: กล้องใช้ไม่ได้ → พิมพ์รหัสใต้ QR → ผ่าน', async ({ page, context }) => {
  const qr = await firstQr();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: qr.lat, longitude: qr.lng, accuracy: 8 });
  await signInGuard(page);

  await page.goto('/guard/scan');
  // เบราว์เซอร์ทดสอบไม่มีกล้อง → เปิดช่องพิมพ์รหัสให้อัตโนมัติ
  const input = page.getByTestId('guard-code-input');
  await expect(input).toBeVisible();
  await expect(page.getByText('เปิดกล้องไม่ได้ — พิมพ์รหัสแทน')).toBeVisible();
  await input.fill(qr.code);
  await page.getByTestId('guard-code-submit').click();
  await expect(page).toHaveURL(/\/guard\/result$/);
  await expect(page.getByRole('heading', { name: 'ผ่าน' })).toBeVisible();
  await expect(page.getByTestId('guard-result')).toBeVisible();
});

test('G03: สแกนผิดจุด/QR ไม่ถูกต้อง แสดงผลตาม reason และปุ่มลองใหม่', async ({ page, context }) => {
  const qr = await firstQr();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: qr.lat + 0.02, longitude: qr.lng + 0.02, accuracy: 8 });
  await signInGuard(page);

  await page.goto(`/p/${qr.token}`);
  await expect(page).toHaveURL(/\/guard\/result$/);
  await expect(page.getByTestId('guard-result')).toBeVisible();
  await expect(page.getByRole('heading', { name: /อยู่นอกพื้นที่สถานที่|อยู่ไกลจากจุดตรวจ/ })).toBeVisible();
  await expect(page.getByText('บันทึกการสแกนนี้แล้ว แต่ยังไม่นับว่าตรวจ')).toBeVisible();
  await expect(page.getByTestId('guard-retry')).toBeVisible();

  // QR token ผิดรูปแบบ/ไม่พบ → BAD_QR แต่ยังบันทึก log และให้ลองใหม่
  await page.goto('/p/AAAAAAAAAAAAAAAA');
  await expect(page).toHaveURL(/\/guard\/result$/);
  await expect(page.getByRole('heading', { name: 'QR ไม่ถูกต้อง' })).toBeVisible();
  await expect(page.getByTestId('guard-retry')).toBeVisible();
  await expect(page.getByTestId('guard-back-home')).toHaveCount(0);
});

test('/g/:token: เปิดลิงก์คำชวนก่อนล็อกอิน → สมัครเป็นยาม → เข้าหน้าหลักได้', async ({ page }) => {
  const owner = await request.newContext({ baseURL: API });
  await owner.post('/api/v1/auth/signin', { data: OWNER });
  const phone = newPhone();
  const made = (await (
    await owner.post('/api/v1/tour/guards', { data: { name: 'ยามใหม่ C3', phone } })
  ).json()) as { url: string };
  await owner.dispose();

  await page.goto(made.url);
  await expect(page.getByRole('heading', { name: 'คุณได้รับเชิญเป็นยาม' })).toBeVisible();
  await expect(page.getByText('ยามใหม่ C3 ·')).toBeVisible();
  await expect(page.getByText('เจ้าของเห็นชื่อและเบอร์ของคุณ')).toBeVisible();
  await page.getByTestId('invite-start').click();
  await page.getByTestId('invite-name').fill('ยามใหม่ C3');
  await page.getByTestId('invite-password').fill('guard1234');
  await page.getByLabel('ยอมรับข้อตกลงแพ็กเกจ').check();
  await page.getByTestId('invite-signup').click();
  await expect(page).toHaveURL(/\/auth\/terms\?.*update=1/);
  await page.getByRole('button', { name: 'ยอมรับ' }).click();
  await page.waitForURL(/\/guard$/);
  await expect(page.getByTestId('guard-scan-link')).toBeVisible();
  // รับคำชวนแล้วแต่เจ้าของยังไม่ได้มอบสถานที่ให้ → แสดงสถานะว่างตามจริง
  await expect(page.getByText('ยังไม่ได้รับมอบหมายสถานที่')).toBeVisible();
});

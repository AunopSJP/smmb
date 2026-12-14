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
  await expect(page.getByRole('heading', { name: 'หน้าหลัก' })).toBeVisible();
  await expect(page.getByRole('link', { name: /แตะเพื่อสแกน QR/ })).toBeVisible();
  await expect(page.getByText('คลังสินค้าบางนา (จำลอง)')).toBeVisible();

  // เข้าเวร/ออกเวร (D-40)
  await page.getByRole('button', { name: 'เข้าเวร', exact: true }).click();
  await expect(page.getByTestId('on-shift')).toBeVisible();
  await page.getByRole('button', { name: 'ออกเวร' }).click();
  await expect(page.getByTestId('on-shift')).toHaveCount(0);

  // G04 จุดตรวจของสถานที่ + แผนที่ + ปุ่มนำทาง
  await page.getByRole('link', { name: /คลังสินค้าบางนา/ }).click();
  await expect(page).toHaveURL(/\/guard\/site\/[0-9a-f-]+$/);
  await expect(page.locator('.tour-map')).toBeVisible();
  await expect(page.getByRole('link', { name: 'นำทาง' }).first()).toHaveAttribute('href', /google\.com\/maps/);

  // G06 ยังไม่มีคำชวน
  await page.goto('/guard/invites');
  await expect(page.getByRole('heading', { name: 'คำชวนเป็นยาม' })).toBeVisible();
  await expect(page.getByText('ไม่มีคำชวน')).toBeVisible();

  // G07 ตั้งค่า
  await page.goto('/guard/settings');
  await expect(page.getByRole('heading', { name: 'ตั้งค่า' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'การแจ้งเตือน' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'ข้อมูลของฉัน' })).toBeVisible();
  await expect(page.getByText('สถานที่ที่สังกัด')).toBeVisible();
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

test('/g/:token: เปิดลิงก์คำชวนก่อนล็อกอิน → สมัครเป็นยาม → เข้าหน้าหลักได้', async ({ page }) => {
  const owner = await request.newContext({ baseURL: API });
  await owner.post('/api/v1/auth/signin', { data: OWNER });
  const phone = newPhone();
  const made = (await (
    await owner.post('/api/v1/tour/guards', { data: { name: 'ยามใหม่ C3', phone } })
  ).json()) as { url: string };
  await owner.dispose();

  await page.goto(made.url);
  await expect(page.getByRole('heading', { name: 'คำชวนเป็นยาม' })).toBeVisible();
  await expect(page.getByText('คำชวนจาก')).toBeVisible();
  await page.getByLabel('ชื่อ', { exact: true }).fill('ยามใหม่ C3');
  await page.getByLabel(/ตั้งรหัสผ่าน/).fill('guard1234');
  await page.getByLabel('ยอมรับข้อตกลงแพ็กเกจ').check();
  await page.getByRole('button', { name: 'สมัครและรับคำชวน' }).click();
  await expect(page).toHaveURL(/\/auth\/terms\?.*update=1/);
  await page.getByRole('button', { name: 'ยอมรับ' }).click();
  await page.waitForURL(/\/guard$/);
  await expect(page.getByRole('link', { name: /แตะเพื่อสแกน QR/ })).toBeVisible();
  // รับคำชวนแล้วแต่เจ้าของยังไม่ได้มอบสถานที่ให้ → แสดงสถานะว่างตามจริง
  await expect(page.getByText('ยังไม่ได้รับมอบหมายสถานที่')).toBeVisible();
});

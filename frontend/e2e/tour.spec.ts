import { expect, request, test } from '@playwright/test';
import { API } from './helpers/stack';

const OWNER = { phone: '0845678901', password: 'demo1234' };
const GUARD = { phone: '0856789012', password: 'demo1234' };

async function tourQrSheet() {
  const api = await request.newContext({ baseURL: API });
  await api.post('/api/v1/auth/signin', { data: OWNER });
  const sites = (await (await api.get('/api/v1/tour/sites')).json()) as { id: string; name: string; center: { lat: number; lng: number } }[];
  const site = sites[0]!;
  const sheet = (await (await api.get(`/api/v1/tour/sites/${site.id}/qr-sheet`)).json()) as {
    checkpoints: { id: string; name: string; print_code: string }[];
  };
  const detail = (await (await api.get(`/api/v1/tour/sites/${site.id}`)).json()) as {
    checkpoints: { id: string; lat: number; lng: number }[];
  };
  const point = detail.checkpoints.find((c) => c.id === sheet.checkpoints[0]!.id)!;
  await api.dispose();
  return { site, code: sheet.checkpoints[0]!.print_code, lat: point.lat, lng: point.lng };
}

/** เจ้าของสถานที่: ล็อกอิน → รายการสถานที่ → ภาพรวม+แผนที่ → พิมพ์ QR → หน้ายาม */
test('เจ้าของสถานที่เห็นสถานที่ แผนที่ และพิมพ์ QR ได้', async ({ page }) => {
  await page.goto('/auth/signin');
  await page.getByLabel('เบอร์โทรศัพท์').fill(OWNER.phone);
  await page.getByLabel('รหัสผ่าน').fill(OWNER.password);
  await page.getByTestId('signin-submit').click();

  await expect(page).toHaveURL(/\/site$/);
  await expect(page.getByText('คลังสินค้าบางนา (จำลอง)')).toBeVisible();

  await page.getByText('คลังสินค้าบางนา (จำลอง)').click();
  await expect(page).toHaveURL(/\/site\/s\/[0-9a-f-]+$/);
  await expect(page.getByText('จุดตรวจ', { exact: true })).toBeVisible();
  // แผนที่ Leaflet ถูกสร้าง (tile อาจโหลดช้า — เช็ก container)
  await expect(page.locator('.tour-map')).toBeVisible();

  await page.getByRole('link', { name: 'พิมพ์ QR' }).click();
  await expect(page).toHaveURL(/\/site\/s\/[0-9a-f-]+\/qr$/);
  await expect(page.getByText(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/).first()).toBeVisible();

  await page.goto('/site/guards');
  await expect(page.getByText('0856789012')).toBeVisible();
});

/** ยาม: ล็อกอิน → สแกนด้วยรหัส (จำลองพิกัด) → หน้าผลผ่าน */
test('ยามสแกนจุดตรวจด้วยรหัสแล้วเห็นผลผ่าน', async ({ page, context }) => {
  const qr = await tourQrSheet();
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: qr.lat, longitude: qr.lng, accuracy: 8 });

  await page.goto('/auth/signin');
  await page.getByLabel('เบอร์โทรศัพท์').fill(GUARD.phone);
  await page.getByLabel('รหัสผ่าน').fill(GUARD.password);
  await page.getByTestId('signin-submit').click();

  await expect(page).toHaveURL(/\/guard$/);
  await expect(page.getByRole('link', { name: /แตะเพื่อสแกน QR/ })).toBeVisible();
  await page.getByRole('link', { name: /แตะเพื่อสแกน QR/ }).click();

  await page.getByLabel('พิมพ์รหัสใต้ QR').fill(qr.code);
  await page.getByRole('button', { name: 'ส่งผลการสแกน' }).click();
  await expect(page).toHaveURL(/\/guard\/result$/);
  await expect(page.getByRole('heading', { name: 'ผ่าน' })).toBeVisible();
  await expect(page.getByText('สถานที่นี้เหลือ')).toBeVisible();
});

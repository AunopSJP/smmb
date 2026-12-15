import { expect, test, type Page } from '@playwright/test';
import { adminApi, newPhone } from './helpers/stack';

/** C2 — เจ้าของสถานที่ P00–P09 (ยึดข้อความ/ปุ่ม/URL ที่ผู้ใช้เห็น) */

const OWNER = { phone: '0845678901', password: 'demo1234' };
const PASSWORD = 'pass1234';

async function signInOwner(page: Page): Promise<void> {
  await page.goto('/auth/signin');
  await page.getByTestId('signin-phone').fill(OWNER.phone);
  await page.getByTestId('password-input').fill(OWNER.password);
  await page.getByTestId('signin-submit').click();
  await page.waitForURL(/\/site$/);
}

/** สมัครเจ้าของสถานที่ผ่าน API (pending) แล้วอนุมัติผ่านแอดมินถ้าขอ */
async function newSiteOwner(page: Page, approve: boolean): Promise<{ id: string; phone: string; password: string }> {
  const phone = newPhone();
  const terms = (await (await page.request.get('/api/v1/terms/current?scope=tour')).json()).version as string;
  const signup = await page.request.post('/api/v1/tour/owner-signup', {
    data: { name: 'เจ้าของ ทดสอบ P02', phone, password: PASSWORD, site_name: 'สถานที่ทดสอบ', terms_version: terms },
  });
  expect(signup.ok(), `owner-signup ${signup.status()} ${await signup.text()}`).toBeTruthy();
  if (approve) {
    const admin = await adminApi();
    const list = (await (await admin.get('/api/v1/admin/tour/owner-requests')).json()) as { id: string; phone: string }[];
    const req = list.find((r) => r.phone === phone);
    if (!req) throw new Error('owner request not found');
    await admin.post(`/api/v1/admin/tour/owner-requests/${req.id}/decide`, { data: { approve: true } });
    await admin.dispose();
  }
  const login = await page.request.post('/api/v1/auth/signin', { data: { phone, password: PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const body = (await login.json()) as { data?: { id?: string; terms_update_required?: boolean } };
  if (body.data?.terms_update_required) {
    const global = (await (await page.request.get('/api/v1/terms/current')).json()).version as string;
    const accepted = await page.request.post('/api/v1/me/terms', { data: { terms_version: global } });
    expect(accepted.ok()).toBeTruthy();
  }
  return { id: body.data?.id ?? '', phone, password: PASSWORD };
}

/** มอบแพ็กจุดตรวจ Pro ผ่านแอดมิน (D-20 · R1-F3) */
async function makePro(userId: string): Promise<void> {
  const admin = await adminApi();
  const res = await admin.put(`/api/v1/admin/users/${userId}/plan`, { data: { plan_code: 'tour_pro' } });
  expect(res.ok(), `set plan ${res.status()} ${await res.text()}`).toBeTruthy();
  await admin.dispose();
}

test('P00 รออนุมัติ: บอกสถานะและไม่ให้เข้าใช้งานก่อนอนุมัติ', async ({ page }) => {
  await newSiteOwner(page, false);
  await page.goto('/site/pending');
  await expect(page.getByText('รอแอดมินอนุมัติ')).toBeVisible();
  await expect(page.getByTestId('site-pending')).toBeVisible();
  await expect(page.getByTestId('site-contact-admin')).toBeVisible();
  await expect(page.getByRole('link', { name: 'เริ่มใช้งาน' })).toHaveCount(0);
});

test('P01–P09: อนุมัติ → สร้างสถานที่ → ภาพรวม/แก้ไข/QR/บันทึก/ยาม/ตั้งค่า/แจ้งเตือน', async ({ page }) => {
  await newSiteOwner(page, true);

  // P01 ว่าง → P02 สร้างสถานที่
  await page.goto('/site');
  await expect(page.getByRole('heading', { name: 'สถานที่' })).toBeVisible();
  await page.getByRole('link', { name: 'เพิ่มสถานที่' }).click();
  await expect(page).toHaveURL(/\/site\/new$/);
  await page.getByLabel('ชื่อสถานที่').fill('คลังทดสอบ C2');
  await page.getByLabel('ละติจูด').fill('13.7563');
  await page.getByLabel('ลองจิจูด').fill('100.5018');
  await page.getByLabel('รัศมีขอบเขต (เมตร)').fill('400');
  await page.getByRole('button', { name: 'สร้างสถานที่' }).click();

  // P03 ภาพรวม
  await expect(page).toHaveURL(/\/site\/s\/[0-9a-f-]+$/);
  const siteUrl = page.url();
  const siteId = siteUrl.match(/\/site\/s\/([0-9a-f-]+)$/)![1]!;
  await expect(page.getByText('คลังทดสอบ C2')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'จุดตรวจ' })).toBeVisible();
  await expect(page.getByTestId('site-detail-hero')).toBeVisible();
  await expect(page.getByTestId('site-edit-link')).toBeVisible();

  // P04 แก้ไข: ครบ 4 แท็บ
  await page.getByTestId('site-edit-link').click();
  await expect(page.getByRole('heading', { name: 'แก้ไขสถานที่' })).toBeVisible();
  for (const tab of ['ข้อมูล', 'จุดตรวจ', 'รอบตรวจ', 'ยาม']) await expect(page.getByRole('tab', { name: tab })).toBeVisible();

  // เพิ่มจุดตรวจผ่าน API (หน้านี้ต้องมี QR ให้พิมพ์)
  const cp = await page.request.post(`/api/v1/tour/sites/${siteId}/checkpoints`, {
    data: { name: 'ประตูหน้า C2', lat: 13.7565, lng: 100.5018 },
  });
  expect(cp.ok()).toBeTruthy();

  // P05 พิมพ์ QR
  await page.goto(`/site/s/${siteId}/qr`);
  await expect(page.getByRole('heading', { name: 'พิมพ์ QR' })).toBeVisible();
  await expect(page.getByTestId('qr-print-sheet')).toBeVisible();
  await expect(page.getByText('ประตูหน้า C2')).toBeVisible();
  await expect(page.getByText(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/).first()).toBeVisible();

  // P06 บันทึก: 3 แท็บ
  await page.goto(`/site/s/${siteId}/log`);
  await expect(page.getByRole('heading', { name: 'บันทึก' })).toBeVisible();
  for (const tab of ['ปัญหา', 'รอบ', 'การสแกน']) await expect(page.getByRole('tab', { name: tab })).toBeVisible();

  // P07 ยาม: ฟอร์มสร้างลิงก์คำชวน
  await page.goto('/site/guards');
  await expect(page.getByRole('heading', { name: 'ยาม' })).toBeVisible();
  await expect(page.getByText('เพิ่มยาม (ส่งลิงก์คำชวน 7 วัน)')).toBeVisible();
  await page.getByTestId('guard-invite-toggle').click();
  await expect(page.getByTestId('guard-invite-form')).toBeVisible();

  // P08 ตั้งค่า → P09 แจ้งเตือน
  await page.goto('/site/settings');
  await expect(page.getByRole('heading', { name: 'ตั้งค่า' })).toBeVisible();
  await expect(page.getByTestId('site-notify-settings')).toBeVisible();
  await expect(page.getByRole('link', { name: 'ข้อมูลของฉัน' })).toBeVisible();
  await page.goto('/site/notifications');
  await expect(page.getByRole('heading', { name: 'แจ้งเตือน' })).toBeVisible();
});

test('สถานที่เดโม: แผนที่ จุดตรวจ และเบอร์ยามที่ผูกไว้แสดงครบ', async ({ page }) => {
  await signInOwner(page);
  await expect(page.getByText('คลังสินค้าบางนา (จำลอง)')).toBeVisible();
  await page.getByText('คลังสินค้าบางนา (จำลอง)').click();
  await expect(page).toHaveURL(/\/site\/s\/[0-9a-f-]+$/);
  await expect(page.getByRole('heading', { name: 'จุดตรวจ' })).toBeVisible();
  await expect(page.locator('.tour-map')).toBeVisible();
  await page.getByRole('link', { name: 'พิมพ์ QR' }).click();
  await expect(page.getByText(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/).first()).toBeVisible();
  await page.goto('/site/guards');
  await expect(page.getByText('0856789012')).toBeVisible();
});

test('P04 รอบตรวจ: แพ็กฟรีล็อกที่ 1 เส้นทาง (R1-E2)', async ({ page }) => {
  await newSiteOwner(page, true);
  await page.goto('/site');
  await page.getByRole('link', { name: 'เพิ่มสถานที่' }).click();
  await page.getByLabel('ชื่อสถานที่').fill('คลังฟรี E2');
  await page.getByLabel('ละติจูด').fill('13.7563');
  await page.getByLabel('ลองจิจูด').fill('100.5018');
  await page.getByLabel('รัศมีขอบเขต (เมตร)').fill('300');
  await page.getByRole('button', { name: 'สร้างสถานที่' }).click();
  await expect(page).toHaveURL(/\/site\/s\/[0-9a-f-]+/);
  await page.getByTestId('site-edit-link').click();
  await page.getByRole('tab', { name: 'รอบตรวจ' }).click();
  await expect(page.getByTestId('route-editor')).toBeVisible();
  await expect(page.getByTestId('route-save-single')).toBeVisible();
  await expect(page.getByTestId('route-locked')).toBeVisible();
  await expect(page.getByTestId('route-split')).toHaveCount(0);
});

test('P04 รอบตรวจ: แยกหลายเส้นทาง + เทมเพลต + เลือกจุด + พรีวิว + เตือนจุดตกหล่น (R1-E2)', async ({ page }) => {
  const owner = await newSiteOwner(page, true);
  await makePro(owner.id);

  await page.goto('/site');
  await page.getByRole('link', { name: 'เพิ่มสถานที่' }).click();
  await page.getByLabel('ชื่อสถานที่').fill('คลังหลายเส้นทาง E2');
  await page.getByLabel('ละติจูด').fill('13.7563');
  await page.getByLabel('ลองจิจูด').fill('100.5018');
  await page.getByLabel('รัศมีขอบเขต (เมตร)').fill('300');
  await page.getByRole('button', { name: 'สร้างสถานที่' }).click();
  await expect(page).toHaveURL(/\/site\/s\/[0-9a-f-]+/);
  const siteId = page.url().match(/\/site\/s\/([0-9a-f-]+)/)![1]!;

  for (const [name, lat] of [
    ['ประตูหน้า E2', 13.7565],
    ['ประตูหลัง E2', 13.7567],
  ] as const) {
    const cp = await page.request.post(`/api/v1/tour/sites/${siteId}/checkpoints`, { data: { name, lat, lng: 100.5018 } });
    expect(cp.ok(), `checkpoint ${cp.status()}`).toBeTruthy();
  }

  await page.getByTestId('site-edit-link').click();
  await page.getByRole('tab', { name: 'รอบตรวจ' }).click();

  // เส้นทางเดียว → ปุ่มแยกเส้นทาง
  await expect(page.getByTestId('route-split')).toBeVisible();
  await page.getByTestId('route-split').click();
  await expect(page.getByTestId('route-list')).toBeVisible();
  await expect(page.getByTestId('route-card')).toHaveCount(1);

  // เพิ่มเส้นทาง + ใช้เทมเพลตกลางคืน + เลือกจุดแค่จุดเดียว
  await page.getByTestId('route-add').click();
  await expect(page.getByTestId('route-new')).toBeVisible();
  await page.getByTestId('route-name').fill('กลางคืน');
  await page.getByTestId('route-template-night').click();
  const points = page.getByTestId('route-points');
  await points.getByRole('checkbox').nth(1).uncheck();

  // พรีวิวจำนวนสแกนของวันนี้ต้องขึ้น
  await expect(page.getByTestId('route-preview')).toBeVisible();
  await expect(page.getByTestId('route-preview')).toContainText('วันนี้ต้องสแกนรวม');

  await page.getByTestId('route-save').click();
  await expect(page.getByTestId('route-card')).toHaveCount(2);
  await expect(page.getByText('กลางคืน')).toBeVisible();

  // แก้เส้นทางหลักให้ไม่มีจุด → จุดที่เหลือตกหล่นและต้องมีคำเตือน
  await page.getByTestId('route-card').first().getByRole('button', { name: 'แก้ไข' }).click();
  await page.getByTestId('route-edit').getByRole('button', { name: 'ไม่เลือกเลย' }).click();
  await page.getByTestId('route-save').click();
  await expect(page.getByTestId('route-orphans')).toBeVisible();
  await expect(page.getByTestId('route-orphans')).toContainText('จุดที่ยังไม่อยู่ในเส้นทางไหน');

  // เพิ่มจุดกลับเข้าเส้นทางหลัก → คำเตือนหาย
  await page.getByRole('button', { name: 'เพิ่มเข้าเส้นทางหลัก' }).click();
  await expect(page.getByTestId('route-orphans')).toHaveCount(0);
});

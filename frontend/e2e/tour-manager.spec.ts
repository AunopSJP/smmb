import { expect, request, test } from '@playwright/test';
import { API, newPhone } from './helpers/stack';

/** C4 — ผู้ดูแลสถานที่ M01–M02 + ลิงก์ /mi/:token (D-34: ดูได้อย่างเดียว) */

const OWNER = { phone: '0845678901', password: 'demo1234' };

async function managerInvite() {
  const owner = await request.newContext({ baseURL: API });
  await owner.post('/api/v1/auth/signin', { data: OWNER });
  const sites = (await (await owner.get('/api/v1/tour/sites')).json()) as { id: string; name: string }[];
  const site = sites[0]!;
  const phone = newPhone();
  const made = (await (
    await owner.post(`/api/v1/tour/sites/${site.id}/managers`, { data: { name: 'ผู้ดูแล C4', phone } })
  ).json()) as { url: string };
  await owner.dispose();
  return { ...made, site, phone };
}

test('/mi/:token: เปิดก่อนล็อกอิน → สมัครผู้ดูแล → ยอมรับข้อตกลงกลาง → M01/M02 ดูได้อย่างเดียว', async ({ page }) => {
  const invite = await managerInvite();

  await page.goto(invite.url);
  await expect(page.getByRole('heading', { name: 'คำชวนผู้ดูแลสถานที่' })).toBeVisible();
  await expect(page.getByText('คำชวนจาก')).toBeVisible();
  await expect(page.getByText(invite.site.name).first()).toBeVisible();
  await expect(page.getByText('ผู้ดูแลดูภาพรวม/แผนที่/บันทึกได้ แต่แก้ไขไม่ได้')).toBeVisible();

  await page.getByLabel('ชื่อ', { exact: true }).fill('ผู้ดูแล C4');
  await page.getByLabel(/ตั้งรหัสผ่าน/).fill('manager1234');
  await page.getByLabel('ยอมรับข้อตกลงแพ็กเกจ').check();
  await page.getByRole('button', { name: 'สมัครและรับคำชวน' }).click();

  // บัญชีใหม่ → ข้อตกลงกลางก่อน แล้วกลับหน้าผู้ดูแล
  await expect(page).toHaveURL(/\/auth\/terms\?.*update=1/);
  await page.getByRole('button', { name: 'ยอมรับ' }).click();
  await page.waitForURL(/\/manager$/);

  // M01 สถานที่ที่ดูแล
  await expect(page.getByRole('heading', { name: 'สถานที่ที่ดูแล' })).toBeVisible();
  await expect(page.getByText(invite.site.name)).toBeVisible();
  await expect(page.getByText(/ตรวจแล้ว \d+\/\d+/)).toBeVisible();

  // M02 ภาพรวม: แผนที่ + จุดตรวจ + แท็บบันทึก + ไม่มีปุ่มแก้ไข
  await page.locator('a[href^="/manager/s/"]').first().click();
  await expect(page).toHaveURL(/\/manager\/s\/[0-9a-f-]+$/);
  await expect(page.locator('.tour-map')).toBeVisible();
  await expect(page.getByText('จุดตรวจ', { exact: true })).toBeVisible();
  for (const tab of ['รอบ', 'การสแกน', 'ปัญหา']) await expect(page.getByRole('button', { name: tab, exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'แก้ไข' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'พิมพ์ QR' })).toHaveCount(0);
});

test('/mi/:token ที่ไม่ถูกต้องบอกว่าไม่พบคำชวน', async ({ page }) => {
  await page.goto('/mi/THIS-TOKEN-DOES-NOT-EXIST');
  await expect(page.getByRole('heading', { name: 'คำชวนผู้ดูแลสถานที่' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('ไม่พบคำชวนนี้');
});

import { expect, test } from '@playwright/test';
import { DEMO, newPhone, signIn } from './helpers/stack';

/** กันบั๊กที่เคยแก้ใน FLOW_AND_GAPS 3.2-c — ทุกข้อทดสอบที่ 375x812 แบบผู้ใช้จริง */

test('เปิดลิงก์ตรงตอนยังไม่ล็อกอินต้องไม่เสีย ?next=', async ({ page }) => {
  // หน้าสมัครต้องเปิดได้ ไม่ถูกเด้งไป signin
  await page.goto('/auth/choose');
  await expect(page.getByText('เลือกอย่างเดียวที่ตรงกับคุณ')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/auth/choose');

  // หน้าที่ต้องล็อกอิน → signin พร้อม next ชี้หน้าเดิม (ไม่ใช่ "/")
  await page.goto('/home/history');
  await page.waitForURL(/\/auth\/signin/);
  expect(new URL(page.url()).searchParams.get('next')).toBe('/home/history');
});

const rgb = (s: string): [number, number, number] => {
  const m = s.match(/\d+(\.\d+)?/g)!.map(Number);
  return [m[0]!, m[1]!, m[2]!];
};

test('ช่องบังคับที่ว่างต้องมีขอบสีเตือนหลังกดถัดไป', async ({ page }) => {
  await page.goto('/auth/signup/owner');
  const name = page.getByLabel('ชื่อ - นามสกุล');
  const phone = page.getByLabel('เบอร์โทรศัพท์');
  // ดีไซน์ใหม่ใช้ box-shadow วงแหวนสีเตือน (ไม่ใช่ border) — getByLabel คืน input ตรง ๆ
  const ring = (l: typeof name) => l.evaluate((el) => getComputedStyle(el).boxShadow);

  const before = await ring(name);
  await phone.fill('0911111111'); // ช่องนี้กรอกแล้ว ใช้เทียบกับขอบปกติ
  await page.getByRole('button', { name: 'ถัดไป' }).click();

  // วงแหวนเปลี่ยนสีแบบมี transition — รอให้สีนิ่งก่อนวัด (เดิมวัดทันที สุ่มล้มเมื่อเครื่องช้า)
  await expect(async () => {
    const after = await ring(name);
    expect(after).not.toBe(before);
    const bad = rgb(after);
    expect(bad[0]).toBeGreaterThan(bad[1] + 40); // เป็นโทนแดง/เตือน
    expect(bad[0]).toBeGreaterThan(bad[2] + 40);
  }).toPass({ timeout: 3_000 });
  expect(await name.evaluate((el) => el.closest('label')?.classList.contains('invalid') ?? false)).toBe(true);
  expect(await ring(phone)).toBe(before); // ช่องที่ครบแล้วต้องไม่ขึ้นเตือน
  await expect(page.locator('#signup-error, [role=alert]').first()).toBeVisible();
});

test('ปุ่มหลักของฟอร์มกดครั้งเดียวติด แม้เพิ่งพิมพ์ช่องสุดท้าย', async ({ page }) => {
  await page.goto('/auth/signup/owner');
  await page.getByLabel('ชื่อ - นามสกุล').fill('ทดสอบ กดครั้งเดียว');
  await page.getByLabel('เบอร์โทรศัพท์').fill(newPhone());
  const pw = page.getByLabel('รหัสผ่าน');
  await pw.click();
  await pw.pressSequentially('pass1234'); // โฟกัสค้างที่ช่องสุดท้าย แล้วแตะปุ่มทันที

  const btn = page.getByRole('button', { name: 'ถัดไป' });
  await btn.scrollIntoViewIfNeeded();
  const b = (await btn.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); // คลิกจริงที่พิกัดเดิมครั้งเดียว ไม่ retry
  await expect(page.getByText('ขั้น 2 จาก 4')).toBeVisible({ timeout: 3_000 });
});

// B2: แท็บล่างลอยหดเหลือไอคอนเมื่อเลื่อนหน้า แล้วกลับมาเต็มเมื่อเลื่อนขึ้น
test('แท็บล่างหดเมื่อเลื่อน และกลับมาเต็มเมื่อเลื่อนขึ้น', async ({ page }) => {
  await signIn(page, DEMO.owner, DEMO.password, /\/home$/);
  const bar = page.locator('app-tab-bar .tabbar');
  const head = page.locator('app-page-header .page-head');
  await expect(bar).toBeVisible();
  await expect(bar).not.toHaveClass(/min/);
  // B2: หัวเรื่องใหญ่บนหน้าหลัก — รอ font/layout นิ่งก่อนวัด (CI บางเครื่องวัดตอน CSS ยังไม่ settle)
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // B2: มีหัวเรื่องระดับ h1 ของหน้าหลัก (ขนาดตัวอักษรตรวจด้วย ui-audit/ภาพเทียบ ไม่วัดในเทสต์นี้)
  // หลังปรับหน้าตาตามต้นแบบ หัวเรื่องหน้าหลักเปลี่ยนเป็น "ตู้หน้าบ้าน" (ยังคง h1 เดียว)
  await expect(page.getByRole('heading', { level: 1, name: /ตู้หน้าบ้าน|หน้าหลัก/ })).toBeVisible();
  // หน้าเดโมสั้นเท่าจอ — ต่อความสูง body ให้เลื่อนได้ เพื่อทดสอบพฤติกรรม scroll โดยไม่ผูกกับข้อมูลจริง
  await page.evaluate(() => {
    document.body.style.minBlockSize = '1600px';
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(50);

  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(bar).toHaveClass(/min/);
  await expect(head).toHaveClass(/scrolled/);

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar).not.toHaveClass(/min/);
  await expect(head).not.toHaveClass(/scrolled/);
});

import { expect, test } from '@playwright/test';
import { newPhone, signIn } from './helpers/stack';

/**
 * C1 — ล็อกพฤติกรรมหน้าเริ่มใช้งาน/ล็อกอิน (A01–A05, A12–A14, A17)
 * และหน้าร่วม /settings/* · /error/* ก่อนรี UI (D-37)
 * เทสต์ยึดข้อความ/ปุ่มที่ผู้ใช้เห็น + ปลายทางหลังกด (ไม่ยึดโครง HTML)
 */

const PASSWORD = 'pass1234';

test.describe('A01–A03 หน้าเริ่มใช้งาน', () => {
  test('A01 เปิดใน LINE บอกให้เปิด Safari/Chrome และคัดลอกลิงก์ได้', async ({ page }) => {
    await page.goto('/auth/line');
    await expect(page.getByRole('heading', { name: 'โปรดเปิดในเบราว์เซอร์' })).toBeVisible();
    const open = page.getByRole('link', { name: 'เปิดใน Safari / Chrome' });
    await expect(open).toHaveAttribute('href', /openExternalBrowser=1/);
    await page.getByRole('button', { name: 'คัดลอกลิงก์' }).click();
    // ข้อความ toast ถูกประกาศซ้ำผ่าน CDK LiveAnnouncer (ซ่อนจากตา) — ตรวจเฉพาะกล่อง toast ที่ผู้ใช้เห็น
    await expect(page.locator('app-toast').getByText('คัดลอกลิงก์แล้ว — วางใน Safari / Chrome')).toBeVisible();
  });

  test('A02 ติดตั้งเป็นแอป มี 3 ขั้น และไปต่อที่ล็อกอิน', async ({ page }) => {
    await page.goto('/auth/install');
    await expect(page.getByRole('heading', { name: 'ติดตั้งเป็นแอป' })).toBeVisible();
    await expect(page.locator('ol.how li')).toHaveCount(3);
    await page.getByRole('link', { name: 'ทำแล้ว ไปต่อ' }).click();
    await expect(page).toHaveURL(/\/auth\/signin$/);
  });

  test('A03 เปิดแจ้งเตือน: ข้ามไปก่อนได้ และย้ำว่าเจ้าหน้าที่ต้องเปิด', async ({ page }) => {
    await page.goto('/auth/notifications');
    await expect(page.getByRole('heading', { name: 'เปิดการแจ้งเตือน' })).toBeVisible();
    await expect(page.getByText('เจ้าหน้าที่ต้องเปิดไว้ จึงจะได้รับ SOS')).toBeVisible();
    await page.getByRole('link', { name: 'ข้ามไปก่อน' }).click();
    await expect(page).toHaveURL(/\/auth\/signin$/);
  });
});

test.describe('A04–A05 ล็อกอินและเลือกประเภทบัญชี', () => {
  test('A04 ตรวจช่องว่าง รหัสผิด และล็อกอินจริงได้', async ({ page }) => {
    await page.goto('/auth/signin');
    await page.getByTestId('signin-submit').click();
    await expect(page.getByRole('alert')).toContainText('กรอกเบอร์โทรและรหัสผ่านก่อน');

    await page.getByTestId('signin-phone').fill('0812345678');
    await page.getByTestId('password-input').fill('wrongpass');
    await page.getByTestId('signin-submit').click();
    await expect(page.getByRole('alert')).toContainText('เบอร์โทรศัพท์หรือรหัสผ่านไม่ถูกต้อง');

    await page.getByTestId('password-input').fill('demo1234');
    await page.getByTestId('signin-submit').click();
    await page.waitForURL(/\/home$/);
    await expect(page.getByText('เจ้าของบ้าน').first()).toBeVisible();
  });

  test('A04 มีทางไปสมัคร (A05) และลืมรหัสผ่านบอกวิธีรีเซ็ต', async ({ page }) => {
    await page.goto('/auth/signin');
    await page.getByRole('button', { name: 'ลืมรหัสผ่าน?' }).click();
    await expect(page.getByText('ติดต่อผู้ดูแลระบบ')).toBeVisible();
    await expect(page.getByText('ขอให้หัวหน้าหน่วยงานรีเซ็ตรหัสให้')).toBeVisible();
    await page.getByRole('link', { name: 'สมัครสมาชิก' }).click();
    await expect(page).toHaveURL(/\/auth\/choose$/);
  });

  test('A05 เลือกเจ้าของบ้าน/เจ้าหน้าที่/หัวหน้าหน่วยงาน และกลับไปล็อกอินได้', async ({ page }) => {
    await page.goto('/auth/choose');
    await expect(page.getByRole('heading', { name: 'สมัครเป็นใคร' })).toBeVisible();
    await expect(page.getByRole('link', { name: /เจ้าของบ้าน/ })).toHaveAttribute('href', '/auth/signup/owner');
    await expect(page.getByRole('link', { name: /เจ้าหน้าที่/ })).toHaveAttribute('href', '/auth/signup/officer');
    await expect(page.getByRole('link', { name: /หัวหน้าหน่วยงาน/ })).toHaveAttribute('href', '/auth/signup/agency');
    await page.getByRole('link', { name: 'เข้าสู่ระบบ' }).click();
    await expect(page).toHaveURL(/\/auth\/signin$/);
  });
});

test.describe('A12–A14 หน้าแจ้งเตือน/ข้อตกลง/รหัสผ่าน', () => {
  test('A12 ต้องเปิดแจ้งเตือน: ดูวิธีและออกจากระบบได้', async ({ page }) => {
    await page.goto('/auth/push-required');
    await expect(page.getByRole('heading', { name: 'ต้องเปิดแจ้งเตือนก่อน' })).toBeVisible();
    await page.getByRole('button', { name: 'ดูวิธีเปิดในตั้งค่า' }).click();
    await expect(page.getByText('ตั้งค่า → การแจ้งเตือน → Smart Mailbox')).toBeVisible();
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(page).toHaveURL(/\/auth\/signin$/);
  });

  test('A13 ข้อตกลงมี SOS/191 และยอมรับได้', async ({ page }) => {
    await page.goto('/auth/terms');
    await expect(page.getByRole('button', { name: 'ยอมรับ' })).toBeVisible();
    await expect(page.getByText(/191/).first()).toBeVisible();
    await expect(page.getByText(/SOS/).first()).toBeVisible();
  });

  test('A14 เปลี่ยนรหัส: เตือนช่องว่าง/รหัสเดิมซ้ำ แล้วเปลี่ยนจริงและล็อกอินด้วยรหัสใหม่', async ({ page }) => {
    // บัญชีใหม่ชั่วคราว เพื่อไม่แตะบัญชีเดโม
    const phone = newPhone();
    const terms = (await (await page.request.get('/api/v1/terms/current')).json()).version as string;
    await page.request.post('/api/v1/auth/signup/owner', {
      data: { name: 'ทดสอบ เปลี่ยนรหัส', phone, password: PASSWORD, house_no: '9/9', terms_version: terms },
    });

    await page.goto('/auth/password');
    await page.getByRole('button', { name: 'บันทึก' }).click();
    await expect(page.getByRole('alert').first()).toContainText('กรอกรหัสผ่านปัจจุบัน');

    const fields = page.locator('app-password-field input');
    await fields.nth(0).fill(PASSWORD);
    await fields.nth(1).fill(PASSWORD);
    await fields.nth(2).fill(PASSWORD);
    await page.getByRole('button', { name: 'บันทึก' }).click();
    await expect(page.getByRole('alert').first()).toContainText('ใช้รหัสเดิมไม่ได้');

    await fields.nth(1).fill('newpass1234');
    await fields.nth(2).fill('newpass1234');
    await page.getByRole('button', { name: 'บันทึก' }).click();
    await page.waitForURL(/\/auth\/signin$/);

    await page.getByTestId('signin-phone').fill(phone);
    await page.getByTestId('password-input').fill('newpass1234');
    await page.getByTestId('signin-submit').click();
    await page.waitForURL(/\/home$/);
  });
});

test('A17 สมัครเจ้าของสถานที่: ต้องยอมรับข้อตกลงก่อน แล้วไปหน้ารออนุมัติ', async ({ page }) => {
  await page.goto('/auth/signup/site-owner');
  await expect(page.getByRole('heading', { name: 'สมัครเจ้าของสถานที่' })).toBeVisible();
  const submit = page.getByRole('button', { name: 'สมัคร' });
  await expect(submit).toBeDisabled();
  await page.getByLabel('ชื่อ - นามสกุล').fill('เจ้าของ สถานที่');
  await page.getByLabel('เบอร์โทร').fill(newPhone());
  await page.getByLabel(/รหัสผ่าน/).fill(PASSWORD);
  await page.getByLabel('ยอมรับข้อตกลงแพ็กเกจ').check();
  await expect(submit).toBeEnabled();
  await submit.click();
  // บัญชีใหม่ยังไม่เคยยอมรับข้อตกลงกลาง → อ่าน/ยอมรับก่อน แล้วกลับมาหน้ารออนุมัติ
  await expect(page).toHaveURL(/\/auth\/terms\?.*update=1/);
  await page.getByRole('button', { name: 'ยอมรับ' }).click();
  await expect(page).toHaveURL(/\/site\/pending$/);
});

test.describe('หน้าร่วม /settings/*', () => {
  test('การแจ้งเตือน → ตรวจความพร้อมเครื่อง', async ({ page }) => {
    await signIn(page, '0812345678', 'demo1234', /\/home$/);
    await page.goto('/settings/notifications');
    await expect(page.getByRole('heading', { name: 'ตั้งค่าการแจ้งเตือน' })).toBeVisible();
    await page.getByRole('link', { name: /ตรวจความพร้อมเครื่อง/ }).click();
    await expect(page).toHaveURL(/\/settings\/device-check$/);
    await expect(page.getByRole('heading', { name: 'ความพร้อมของเครื่องนี้' })).toBeVisible();
    await expect(page.getByText('1) การแจ้งเตือน')).toBeVisible();
  });

  test('การแจ้งเตือน: สลับสวิตช์รับเรื่องแล้วกลับคืน + กดตรวจแจ้งเตือน (ละเอียด)', async ({ page }) => {
    await signIn(page, '0812345678', 'demo1234', /\/home$/);
    await page.goto('/settings/notifications');
    await expect(page.getByRole('heading', { name: 'ตั้งค่าการแจ้งเตือน' })).toBeVisible();

    // สวิตช์แถว "เจ้าหน้าที่มาตรวจ" — เปิดอยู่เป็นค่าเริ่มต้น → ปิด → เปิดคืน (ไม่ทิ้งค่าที่เปลี่ยนไว้ให้หน้าอื่น)
    const inspected = page.getByRole('switch', { name: 'เจ้าหน้าที่มาตรวจ', exact: true });
    await expect(inspected).toBeVisible();
    await expect(inspected).toBeChecked();
    await page.getByTestId('notif-row-inspected').click();
    await expect(inspected).not.toBeChecked();
    await page.getByTestId('notif-row-inspected').click();
    await expect(inspected).toBeChecked();

    // แถวความปลอดภัยปิดไม่ได้เสมอ
    await expect(page.getByRole('switch', { name: /SOS และตู้มีปัญหา/ })).toBeDisabled();

    // ตรวจแจ้งเตือน (ละเอียด) → ผลการตรวจปรากฏใต้การ์ดเครื่องนี้
    await page.getByTestId('notif-diagnose').click();
    await expect(page.locator('app-push-status').getByText('ผลการตรวจ')).toBeVisible();
  });

  test('การแสดงผล: เปลี่ยนธีมมืดมีผลทันที แล้วกลับเป็นสว่าง', async ({ page }) => {
    await signIn(page, '0812345678', 'demo1234', /\/home$/);
    await page.goto('/settings/display');
    await expect(page.getByRole('heading', { name: 'การแสดงผล' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ธีม' })).toBeVisible();
    await page.getByRole('button', { name: 'มืด', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'สว่าง', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: 'ตามเครื่อง', exact: true }).click();
    // แบบการใช้งาน/ภาษา ยังเลือกได้ในหน้าเดียวกัน
    await page.getByTestId('display-mode-easy').click();
    await expect(page.getByTestId('display-mode-easy')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('display-mode-default').click();
    await expect(page.getByTestId('display-mode-default')).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.getByTestId('display-lang-en')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('display-lang-th').click();
  });

  test('ข้อมูลของฉัน: เห็นเครื่องที่เข้าสู่ระบบและทางกลับ', async ({ page }) => {
    await signIn(page, '0812345678', 'demo1234', /\/home$/);
    await page.goto('/settings/my-data');
    await expect(page.getByRole('heading', { name: 'ข้อมูลของฉัน' })).toBeVisible();
    await expect(page.getByText('เครื่องที่เข้าสู่ระบบ')).toBeVisible();
    await expect(page.getByTestId('mydata-export')).toBeVisible();
    await expect(page.getByTestId('mydata-delete')).toBeVisible();
    await page.getByRole('link', { name: 'ตั้งค่า', exact: true }).click();
    await expect(page).toHaveURL(/\/home\/settings$/);
  });

  test('ข้อมูลของฉัน: เปิดแถวขอลบบัญชีแล้วเห็นขั้นตอน preview + ปิดกลับได้', async ({ page }) => {
    await signIn(page, '0812345678', 'demo1234', /\/home$/);
    await page.goto('/settings/my-data');
    const panel = page.getByTestId('my-data-delete-panel');
    await expect(panel).toBeHidden();
    await page.getByTestId('mydata-delete').click();
    await expect(panel).toBeVisible();
    await expect(panel.getByText('ขั้น 1 จาก 3')).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'ลบบัญชีของฉัน' })).toBeVisible();
    // ต้องเห็นผล preview จริง (มีอะไรจะถูกลบ หรือเหตุขวาง) ไม่ค้างที่ loading
    await expect(
      panel.getByText('ตอนนี้ลบไม่ได้', { exact: true }).or(panel.getByText('จะถูกลบ', { exact: true })),
    ).toBeVisible();
    await panel.getByRole('button', { name: 'ปิด', exact: true }).click();
    await expect(panel).toBeHidden();
  });
});

test.describe('หน้า /error/*', () => {
  test('error/offline แสดงสถานะเชื่อมต่อไม่ได้ พร้อมปุ่มลองใหม่', async ({ page }) => {
    await page.goto('/error/offline');
    await expect(page.getByRole('heading', { name: /ไม่มีอินเทอร์เน็ต|เชื่อมต่อระบบไม่ได้/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'ลองอีกครั้ง' })).toBeVisible();
  });

  test('error/session พาไปล็อกอินใหม่', async ({ page }) => {
    await page.goto('/error/session');
    await expect(page.getByRole('heading', { name: 'เข้าสู่ระบบอีกครั้ง' })).toBeVisible();
    await page.getByRole('link', { name: 'เข้าสู่ระบบ', exact: true }).click();
    await expect(page).toHaveURL(/\/auth\/signin/);
  });

  test('error/not-found มีทางกลับหน้าแรก', async ({ page }) => {
    await page.goto('/error/not-found');
    await expect(page.getByRole('heading', { name: 'ไม่พบหน้านี้' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'กลับหน้าหลัก' })).toBeVisible();
  });
});

import { expect, request, test, type Page } from '@playwright/test';
import { DEMO, newPhone, signIn } from './helpers/stack';

/**
 * ล็อกพฤติกรรมหน้าหัวหน้าหน่วยงาน (L04–L11) ตามต้นแบบ ui-direction-v1
 * ใช้ข้อมูลจำลองจาก backend/scripts/dev-mock.mjs (DEMO.head · มีคำขอรออนุมัติ 1 คน · ถูกปิดสิทธิ์ 1 คน)
 */
async function headLogin(page: Page): Promise<void> {
  await signIn(page, DEMO.head, DEMO.password, /\/agency$/);
}

test.describe('head — ภาพรวมวันนี้ (L04)', () => {
  test('แสดง hero + ตัวเลข + รายการโซน และสลับขอบเขตได้', async ({ page }) => {
    await headLogin(page);
    await expect(page.getByRole('heading', { level: 1, name: 'ภาพรวมวันนี้' })).toBeVisible();
    await expect(page.getByTestId('head-hero')).toContainText('ตรวจแล้ว');
    await expect(page.getByTestId('head-kpi-sos')).toContainText('SOS เปิดอยู่');
    await expect(page.getByTestId('head-kpi-offline')).toContainText('ตู้ไม่ออนไลน์');
    await expect(page.getByTestId('head-zone-row').first()).toBeVisible();
    await expect(page.getByTestId('head-scan')).toBeVisible();

    // segfull: สลับ โซนของฉัน / ทุกโซน (ส่ง ?zone=mine|all ไป API จริง)
    const mine = page.getByTestId('head-scope-mine');
    const all = page.getByTestId('head-scope-all');
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    await mine.click();
    await expect(mine).toHaveAttribute('aria-pressed', 'true');
    await all.click();
    await expect(all).toHaveAttribute('aria-pressed', 'true');
    // หลังโหลด: hero แสดงจำนวนบ้านจริง ("ตรวจแล้ว N จาก M หลัง") ไม่ใช่ [object Object]
    await expect(page.getByTestId('head-hero')).not.toContainText('[object Object]');
    await expect(page.getByTestId('head-hero')).toContainText('จาก');
  });
});

test.describe('head — สมาชิก (L05 / L05-b)', () => {
  test('แท็บ ใช้งาน / รออนุมัติ / ปิดสิทธิ์ + อนุมัติคำขอ + รายละเอียดสมาชิก', async ({ page }) => {
    await headLogin(page);
    await page.goto('/agency/members');
    await expect(page.getByRole('heading', { level: 1, name: 'สมาชิก' })).toBeVisible();
    await expect(page.getByTestId('members-tab-active')).toBeVisible();
    await expect(page.getByTestId('members-tab-pending')).toBeVisible();
    await expect(page.getByTestId('members-tab-disabled')).toBeVisible();

    // แท็บรออนุมัติ → มีคำขอจาก seed + ปุ่มอนุมัติ/ปฏิเสธ/โทร
    await page.getByTestId('members-tab-pending').click();
    await expect(page.getByText('ส.ต.ท. รออนุมัติ')).toBeVisible();
    const approve = page.getByTestId('member-approve').first();
    await expect(approve).toBeVisible();
    await expect(page.getByTestId('member-reject').first()).toBeVisible();

    // แท็บปิดสิทธิ์ → เห็นรายการ
    await page.getByTestId('members-tab-disabled').click();
    await expect(page.getByText('ด.ต. ปิดสิทธิ์')).toBeVisible();

    // กลับแท็บใช้งาน → เปิดรายละเอียดสมาชิก (คนที่ไม่ใช่ตัวเอง)
    await page.getByTestId('members-tab-active').click();
    const rows = page.getByTestId('member-row');
    await expect(rows.first()).toBeVisible();
    await rows.first().click();
    await expect(page).toHaveURL(/\/agency\/members\/manage\?id=/);
    await expect(page.getByTestId('member-head-toggle')).toBeVisible();
    await expect(page.getByTestId('member-reset')).toBeVisible();
    await expect(page.getByTestId('member-disable')).toBeVisible();
    await expect(page.getByRole('link', { name: /^โทร|^Call/ }).first()).toBeVisible();
  });
});

test.describe('head — โซน (L06 / L07)', () => {
  test('รายการโซน + สร้างโซนใหม่ + บันทึกผ่านปุ่มด้านขวาบน', async ({ page }) => {
    await headLogin(page);
    await page.goto('/agency/zones');
    await expect(page.getByRole('heading', { level: 1, name: 'โซน' })).toBeVisible();
    await expect(page.getByTestId('zone-row').first()).toBeVisible();
    await expect(page.getByTestId('zones-scope-mine')).toBeVisible();
    await expect(page.getByTestId('zones-create')).toBeVisible();

    // สร้างโซนใหม่
    await page.getByTestId('zones-create').click();
    await expect(page).toHaveURL(/\/agency\/zones\/edit\?zone=new/);
    const zoneName = `โซนทดสอบ ${Date.now() % 100000}`;
    await page.getByTestId('zone-name').fill(zoneName);
    const create = page.getByRole('button', { name: 'สร้างโซน' });
    await expect(create).toBeEnabled();
    await create.click();
    await expect(page).toHaveURL(/\/agency\/zones\/edit\?zone=[0-9a-f-]{8,}/);
    await expect(page.getByRole('heading', { level: 1, name: zoneName })).toBeVisible();

    // แท็บ خانه/เจ้าหน้าที่มี segfull เป็นแท็บ
    await expect(page.getByRole('tab', { name: /บ้าน/ })).toBeVisible();
    await page.getByRole('tab', { name: /เจ้าหน้าที่/ }).click();
    await expect(page.getByRole('button', { name: 'เสร็จ' })).toBeVisible();

    // กลับหน้ารายการโซนและเห็นโซนที่สร้าง
    await page.goto('/agency/zones');
    await expect(page.getByText(zoneName)).toBeVisible();
  });
});

test.describe('head — สมัครหน่วยงาน (L02 / L02-b / L03)', () => {
  test('รออนุมัติ → ไม่อนุมัติเห็นเหตุผล → อนุมัติแล้วเห็นรหัสกลุ่ม', async ({ page }) => {
    await page.goto('/auth/signin');
    const base = new URL(page.url()).origin;
    const anon = await request.newContext({ baseURL: base });
    const terms = (await (await anon.get('/api/v1/terms/current')).json()) as { data?: { version: string }; version?: string };
    const termsVersion = terms.data?.version ?? terms.version!;

    const admin = await request.newContext({ baseURL: base });
    await admin.post('/api/v1/auth/signin', { data: { phone: DEMO.admin, password: DEMO.password } });

    // สมัครหน่วยงานใหม่ → ยังรออนุมัติ (L02)
    const p1 = newPhone();
    const s1 = await anon.post('/api/v1/auth/signup/agency', {
      data: {
        agency: { name: `สภ.หน้า ${p1}`, type: 'police', contact: 'สถานี 02-111-2222' },
        head: { name: 'หัวหน้า ทดสอบ', phone: p1, password: 'pass1234' },
        terms_version: termsVersion,
      },
    });
    expect(s1.status()).toBe(201);
    const a1 = (await s1.json()) as { agency: { id: string } };
    await signIn(page, p1, 'pass1234', /\/agency/);
    await expect(page.getByRole('heading', { level: 1, name: 'ส่งคำขอสมัครหน่วยงานแล้ว' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'ตรวจสถานะอีกครั้ง' })).toBeVisible();

    // แอดมินไม่อนุมัติ → กดตรวจสถานะ → L02-b แสดงเหตุผล
    await admin.post(`/api/v1/admin/agencies/${a1.agency.id}/reject`, { data: { reason: 'ข้อมูลไม่ครบ' } });
    await page.getByRole('button', { name: 'ตรวจสถานะอีกครั้ง' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'คำขอไม่ผ่านการอนุมัติ' })).toBeVisible();
    await expect(page.getByText('ข้อมูลไม่ครบ')).toBeVisible();
    await page.getByRole('button', { name: 'ออกจากระบบ' }).click();
    await expect(page).toHaveURL(/\/auth\/signin/);

    // สมัครอีกหน่วยงาน → แอดมินอนุมัติ → กดตรวจสถานะ → L03 รหัสกลุ่ม
    const p2 = newPhone();
    const s2 = await anon.post('/api/v1/auth/signup/agency', {
      data: {
        agency: { name: `สภ.ผ่าน ${p2}`, type: 'police', contact: 'สถานี 02-111-2222' },
        head: { name: 'หัวหน้า ผ่าน', phone: p2, password: 'pass1234' },
        terms_version: termsVersion,
      },
    });
    expect(s2.status()).toBe(201);
    const a2 = (await s2.json()) as { agency: { id: string } };
    await admin.post(`/api/v1/admin/agencies/${a2.agency.id}/approve`, { data: {} });
    await signIn(page, p2, 'pass1234', /\/agency/);
    // อนุมัติแล้วล็อกอินใหม่มีสิทธิ์ head เต็ม → เปิดหน้ารอตรวจแล้วกดตรวจสถานะเพื่อไป L03
    await page.goto('/agency/setup/pending');
    await page.getByRole('button', { name: 'ตรวจสถานะอีกครั้ง' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'หน่วยงานพร้อมใช้งาน' })).toBeVisible();
    await expect(page.getByTestId('group-code')).toHaveText(/[A-Z0-9]{4}-[A-Z0-9]{4}/);
    await expect(page.getByRole('link', { name: 'ไปหน้าภาพรวม' })).toBeVisible();
    await anon.dispose();
    await admin.dispose();
  });
});

test.describe('head — Log / แจ้งเตือน / ข้อมูลหน่วยงาน / ตั้งค่า', () => {
  test('L08 Log การตรวจ: หัวเรื่อง + ตัวกรอง + ทุกโซน', async ({ page }) => {
    await headLogin(page);
    await page.goto('/agency/history');
    await expect(page.getByRole('heading', { level: 1, name: 'Log การตรวจ' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'วันนี้' })).toBeVisible();
    await page.getByRole('button', { name: 'วันนี้' }).click();
    await expect(page.getByRole('button', { name: 'วันนี้' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'ทั้งหมด', exact: true }).click();
    await expect(page.getByRole('button', { name: 'ทั้งหมด', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('L09 แจ้งเตือน: หัวเรื่อง + ทางตั้งค่าการแจ้งเตือน', async ({ page }) => {
    await headLogin(page);
    await page.goto('/agency/notifications');
    await expect(page.getByRole('heading', { level: 1, name: 'แจ้งเตือน' })).toBeVisible();
    await expect(page.getByRole('link', { name: /ตั้งค่าการแจ้งเตือน/ })).toBeVisible();
  });

  test('L10 ข้อมูลหน่วยงาน: ฟอร์ม + ปุ่มบันทึก + กลับไปหน้าตั้งค่า', async ({ page }) => {
    await headLogin(page);
    await page.goto('/agency/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'ข้อมูลหน่วยงาน' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'บันทึก' })).toBeVisible();
    await expect(page.locator('.ios-group').first()).toContainText('ชื่อหน่วยงาน');
    await expect(page.locator('.ios-group').first()).toContainText('สภ.เมือง (จำลอง)');
    await expect(page.locator('.ios-group').first()).toContainText('ประเภท');
    await expect(page.getByLabel(/ช่องทางติดต่อ/)).toBeVisible();
    // ปุ่มย้อนกลับไปหน้าตั้งค่า (L11)
    await expect(page.getByRole('link', { name: 'ย้อนกลับ' })).toHaveAttribute('href', '/agency/settings');
  });

  test('L11 ตั้งค่า: กลุ่มเมนูใหม่ + แผ่นรหัสกลุ่ม (คัดลอก/สร้างใหม่) + ออกจากระบบ', async ({ page }) => {
    await headLogin(page);
    await page.goto('/agency/settings');
    await expect(page.getByRole('heading', { level: 1, name: 'ตั้งค่า' })).toBeVisible();
    await expect(page.getByRole('link', { name: /ข้อมูลหน่วยงาน/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Log การตรวจ/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /แบบการใช้งาน/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /ออกจากระบบ/ })).toBeVisible();

    // เปิดแผ่นรหัสกลุ่ม
    await page.getByTestId('settings-group-code').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('group-code')).toContainText('PX7K-2MQ9');
    await expect(dialog.getByRole('button', { name: /คัดลอก/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /สร้างรหัสใหม่/ })).toBeVisible();
    await dialog.getByRole('button', { name: 'ปิด' }).click();
    await expect(dialog).toHaveCount(0);
  });
});

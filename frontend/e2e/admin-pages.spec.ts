import { expect, test } from '@playwright/test';
import { DEMO, signIn } from './helpers/stack';

/**
 * ระยะ 0 (D-37) — ล็อกพฤติกรรมหน้าจอแอดมิน D01–D18 ด้วย Playwright ก่อน/หลังปรับหน้าตาตาม ui-direction-v1
 * ทุก assertion อิง data-testid เพื่อไม่ผูกกับข้อความที่อาจถูกแปล/ปรับถ้อยคำ
 */
const loginAdmin = async (page: import('@playwright/test').Page): Promise<void> => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, DEMO.admin, DEMO.password, /\/admin/);
  await expect(page.getByTestId('admin-rail')).toBeVisible();
};

test.describe('แอดมิน D01–D18 — โครงหน้าและเมนู', () => {
  test('shell: rail 5 ปุ่ม · เมนู 2 กลุ่ม 12 รายการ · ธีมอยู่ในชีตโปรไฟล์', async ({ page }) => {
    await loginAdmin(page);
    await expect(page.locator('[data-testid^="admin-rail-"]')).toHaveCount(5);
    await expect(page.getByTestId('admin-nav-group-daily')).toHaveText('งานประจำวัน');
    await expect(page.getByTestId('admin-nav-group-system')).toHaveText('ระบบ');
    await expect(page.locator('[data-testid^="admin-nav-D"]')).toHaveCount(12);
    // ไม่มีเมนูย่อย/ตัวกรอง/แบตต่ำหลงเหลือในเมนูข้าง
    await expect(page.locator('.side-nav .sub')).toHaveCount(0);
    await expect(page.getByTestId('admin-nav-group-daily').locator('..').getByText('แบตต่ำ')).toHaveCount(0);
    // สลับธีมผ่านชีตโปรไฟล์ (ไม่ใช่ปุ่มบนแถบไอคอน)
    await expect(page.locator('.admin-rail').getByRole('button', { name: 'มืด' })).toHaveCount(0);
    await page.getByTestId('admin-profile').click();
    await expect(page.getByTestId('admin-sheet')).toBeVisible();
    await page.getByTestId('admin-theme-dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('admin-theme-light').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('admin-sheet')).toHaveCount(0);
  });

  test('ค้นหาเมนู Ctrl+K ยังทำงาน', async ({ page }) => {
    await loginAdmin(page);
    await page.keyboard.press('Control+KeyK');
    await page.getByTestId('admin-search').fill('ตู้');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/admin\/boxes/);
  });

  test('D01 ภาพรวม: KPI 7 ใบ · ตู้ที่ต้องดู · รอดำเนินการ', async ({ page }) => {
    await loginAdmin(page);
    await expect(page.getByTestId('admin-d01')).toBeVisible();
    for (const key of ['boxes', 'offline', 'inspections', 'sos', 'qr', 'requests', 'slips']) {
      await expect(page.getByTestId(`admin-kpi-${key}`)).toBeVisible();
    }
    await expect(page.getByTestId('admin-attention')).toBeVisible();
    await expect(page.getByTestId('admin-pending')).toBeVisible();
    await page.getByTestId('admin-kpi-boxes').click();
    await expect(page).toHaveURL(/\/admin\/boxes/);
  });

  test('D16 ระบบ: กระเบื้อง 9 ใบ และกดไปหน้าปลายทางได้', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/system');
    await expect(page.getByTestId('admin-d16')).toBeVisible();
    await expect(page.locator('.mw-tile[data-testid^="admin-hub-"]')).toHaveCount(9);
    for (const code of ['D05', 'D15', 'D13', 'D17', 'D10', 'D14', 'D11', 'D12', 'D18']) {
      await expect(page.getByTestId(`admin-hub-${code}`)).toBeVisible();
    }
    await page.getByTestId('admin-hub-D05').click();
    await expect(page).toHaveURL(/\/admin\/qr/);
  });

  test('D03 ตู้: คอลัมน์/ตัวกรอง/ค้นหา/แถวตู้', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/boxes');
    await expect(page.getByTestId('admin-d03')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'ตู้', exact: true })).toBeVisible();
    for (const f of ['all', 'online', 'offline', 'sleeping', 'unbound']) {
      await expect(page.getByTestId(`admin-boxes-filter-${f}`)).toBeVisible();
    }
    await expect(page.getByTestId('admin-boxes-search')).toBeVisible();
    await expect(page.getByTestId('admin-boxes-list')).toBeVisible();
    await expect(page.getByTestId('admin-box-row-BX-00001')).toBeVisible();
    await page.getByTestId('admin-boxes-filter-offline').click();
    await expect(page.getByTestId('admin-boxes-filter-offline')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('admin-boxes-filter-unbound').click();
    await expect(page.getByTestId('admin-boxes-filter-unbound')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('admin-box-row-BX-00002')).toBeVisible();
    await page.getByTestId('admin-boxes-register').click();
    await expect(page.locator('app-admin-register-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('D04 รายละเอียดตู้: หัวเรื่อง + ปุ่มงานหลัก + แท็บ', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/boxes/detail?id=BX-00001');
    await expect(page.getByTestId('admin-d04')).toBeVisible();
    await expect(page.getByTestId('admin-box-title')).toHaveText('BX-00001');
    await expect(page.getByTestId('admin-box-secret')).toBeVisible();
    await expect(page.getByTestId('admin-box-checklist')).toBeVisible();
    await expect(page.getByTestId('admin-box-test')).toBeVisible();
    await expect(page.getByTestId('admin-d04-overview')).toBeVisible();
    await expect(page.getByTestId('admin-d04-qr')).toBeVisible();
    await page.getByTestId('admin-box-test').click();
    await expect(page.getByTestId('admin-box-tab-test')).toHaveAttribute('aria-selected', 'true');
  });

  test('D05 สุขภาพ QR: หัวเรื่อง ตัวกรอง และรายการ', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/qr');
    await expect(page.getByTestId('admin-d05')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'สุขภาพ QR' })).toBeVisible();
    await expect(page.getByTestId('admin-qr-search')).toBeVisible();
    for (const h of ['maybe_fake', 'damaged', 'suspicious', 'expiring']) {
      await expect(page.getByTestId(`admin-qr-filter-${h}`)).toBeVisible();
    }
  });

  test('D09 ผู้ใช้ / D13 หน่วยงาน / D02 คำขอหน่วยงาน', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/users');
    await expect(page.getByTestId('admin-d09')).toBeVisible();
    await expect(page.getByTestId('admin-users-search')).toBeVisible();
    await expect(page.getByTestId('admin-users-filter-owner')).toBeVisible();
    await expect(page.locator('[data-testid^="admin-user-row-"]').first()).toBeVisible();

    await page.goto('/admin/agencies');
    await expect(page.getByTestId('admin-d13')).toBeVisible();
    for (const f of ['pending', 'approved', 'suspended', 'rejected']) {
      await expect(page.getByTestId(`admin-agencies-filter-${f}`)).toBeVisible();
    }

    await page.goto('/admin/agencies/pending');
    await expect(page.getByTestId('admin-d02')).toBeVisible();
  });

  test('D10 ค่าตั้งค่าตู้: ค่ากลางหลับลึก + ช่องทางติดต่อผู้ดูแล', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/config');
    await expect(page.getByTestId('admin-d10')).toBeVisible();
    await expect(page.getByTestId('admin-d10-contact')).toBeVisible();
    const save = page.getByTestId('admin-d10-save');
    await expect(save).toBeDisabled();
    const on = page.getByTestId('admin-d10-sleep-on');
    const wasOn = (await on.getAttribute('aria-pressed')) === 'true';
    await page.getByTestId(wasOn ? 'admin-d10-sleep-off' : 'admin-d10-sleep-on').click();
    await expect(save).toBeEnabled();
    await page.getByTestId(wasOn ? 'admin-d10-sleep-on' : 'admin-d10-sleep-off').click();
    await expect(save).toBeDisabled();
  });

  test('D11 Log ทั้งหมด / D12 แจ้งเตือน', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/history');
    await expect(page.getByTestId('admin-d11')).toBeVisible();
    await expect(page.getByTestId('admin-logs-list')).toBeVisible();
    await expect(page.getByTestId('admin-logs-type-scan')).toBeVisible();
    await page.goto('/admin/notifications');
    await expect(page.getByTestId('admin-d12')).toBeVisible();
  });

  test('D14 แพ็กเกจ: 2 คอลัมน์ (รายการแพ็ก + บัญชี/สลิป) + เพิ่มแพ็ก', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/plans');
    await expect(page.getByTestId('admin-d14')).toBeVisible();
    await expect(page.getByTestId('admin-d14-plans')).toBeVisible();
    await expect(page.getByTestId('admin-d14-plan-free')).toBeVisible();
    await expect(page.getByTestId('admin-d14-slips')).toBeVisible();
    await expect(page.getByTestId('admin-d14-payment-account')).toBeVisible();
    await expect(page.getByRole('heading', { name: /สลิปรอตรวจ/ })).toBeVisible();
    await page.getByTestId('admin-d14-add').click();
    await expect(page.getByTestId('admin-d14-add-form')).toBeVisible();
    await page.getByTestId('admin-d14-add-form').getByRole('button', { name: 'ยกเลิก' }).click();
    await expect(page.getByTestId('admin-d14-add-form')).toHaveCount(0);
  });

  test('D15 คำขอช่าง: ตาราง + ตัวกรองสถานะ', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/technician-requests');
    await expect(page.getByTestId('admin-d15')).toBeVisible();
    await expect(page.getByTestId('admin-d15-table')).toBeVisible();
    for (const f of ['open', 'scheduled', 'done', 'cancelled']) {
      await expect(page.getByTestId(`admin-d15-filter-${f}`)).toBeVisible();
    }
  });

  test('D17 เฟิร์มแวร์: 2 คอลัมน์ รุ่น + อัปเดตอยู่/อัปโหลด', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/firmware');
    await expect(page.getByTestId('admin-d17')).toBeVisible();
    await expect(page.getByTestId('admin-d17-versions')).toBeVisible();
    await expect(page.getByTestId('admin-d17-progress')).toBeVisible();
    await expect(page.getByTestId('admin-d17-upload')).toBeVisible();
  });

  test('D18 คำขอแพ็กเกจจุดตรวจ: 2 คอลัมน์คำขอ + สถานที่ที่ใช้งาน และแท็บเดิมครบ', async ({ page }) => {
    await loginAdmin(page);
    await page.goto('/admin/tour');
    await expect(page.getByTestId('admin-d18')).toBeVisible();
    await expect(page.getByTestId('admin-d18-sites')).toBeVisible();
    for (const tab of ['owners', 'reset', 'disputes', 'pilot']) {
      await expect(page.getByTestId(`admin-d18-tab-${tab}`)).toBeVisible();
    }
    await page.getByTestId('admin-d18-tab-reset').click();
    await expect(page.getByTestId('admin-d18-tab-reset')).toHaveAttribute('aria-selected', 'true');
  });

  test('D06/D06-b/D07/D07-b/D08: หน้าเคส QR เดียวรองรับทุกสถานะ (ไม่พบเคสก็ยังมีกรอบหน้า)', async ({ page }) => {
    await loginAdmin(page);
    for (const path of ['/admin/qr/fake', '/admin/qr/damaged', '/admin/qr/waiting-owner', '/admin/qr/reissued', '/admin/qr/fixed']) {
      await page.goto(path);
      await expect(page.getByTestId('admin-qr-case')).toBeVisible();
    }
  });

  test('มือถือ 375: ลิ้นชักเมนูเปิดได้ และทุกหน้าหลักไม่ล้นแนวนอน', async ({ page }) => {
    await loginAdmin(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/admin');
    await expect(page.getByTestId('admin-d01')).toBeVisible();
    await page.getByTestId('admin-menu-toggle').click();
    await expect(page.locator('.admin-drawer')).toBeVisible();
    await expect(page.locator('.admin-drawer [data-testid="admin-nav"]')).toBeVisible();
    await page.keyboard.press('Escape');
    for (const path of ['/admin', '/admin/boxes', '/admin/system', '/admin/plans', '/admin/firmware', '/admin/tour']) {
      await page.goto(path);
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} overflow`).toBeLessThanOrEqual(1);
    }
  });
});

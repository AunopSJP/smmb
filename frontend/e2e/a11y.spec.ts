import AxeBuilder from '@axe-core/playwright';
import { expect, request, test, type Page } from '@playwright/test';
import { API, DEMO, newPhone, signIn } from './helpers/stack';

/**
 * ตรวจการเข้าถึง (accessibility) ด้วย axe-core ตามมาตรฐาน WCAG 2.2 ระดับ AA
 * - ล้มเมื่อพบปัญหาระดับ serious / critical (ปัญหา minor / moderate ถูกพิมพ์ไว้ในรายงานเฉยๆ)
 * - รันที่จอมือถือ 375px ตาม playwright.config (ผู้ใช้หลักใช้มือถือ)
 */

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BLOCKING = new Set(['serious', 'critical']);

/** สแกนหน้าปัจจุบัน แล้วสรุปผลเป็นข้อความอ่านง่าย · คืนเฉพาะรายการที่ต้องแก้ */
async function scan(page: Page, label: string): Promise<string[]> {
  // รอให้หน้าวาดเสร็จและไม่มีงานโหลดค้าง ก่อนสแกน
  await page.waitForLoadState('networkidle');
  // ขยายความสูงจอชั่วคราว ให้แถบเมนูล่าง (sticky) อยู่ใต้เนื้อหาทั้งหมด
  // ไม่งั้น axe รายงาน "target-size: partially obscured" กับรายการที่ถูกแถบเมนูบังชั่วคราวตอนยังไม่เลื่อน (ผู้ใช้เลื่อนหนีได้ ไม่ใช่บั๊กจริง)
  const original = page.viewportSize();
  await page.setViewportSize({ width: original?.width ?? 375, height: 4000 });
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  if (original) await page.setViewportSize(original);

  const lines = violations.map(
    (v) => `[${v.impact}] ${v.id} (${v.nodes.length} จุด) — ${v.help}\n    เช่น ${v.nodes[0]?.target.join(' ')}`,
  );
  if (lines.length) console.log(`\n== a11y: ${label} ==\n${lines.join('\n')}`);

  return violations.filter((v) => BLOCKING.has(v.impact ?? '')).map((v) => `${label}: ${v.id} (${v.nodes.length} จุด)`);
}

test.describe('a11y — หน้าที่ไม่ต้องล็อกอิน', () => {
  for (const path of ['/auth/signin', '/auth/signup/owner']) {
    test(`ไม่มีปัญหาร้ายแรง: ${path}`, async ({ page }) => {
      await page.goto(path);
      expect(await scan(page, path)).toEqual([]);
    });
  }

  // B3: หน้าตัวอย่างชิ้นส่วนกลาง (devTools) — ต้องใช้งานได้และไม่มีปัญหาร้ายแรง
  test('UI kit: เปิดแผ่นยืนยันได้ และไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await page.goto('/demo/kit');
    await expect(page.getByRole('heading', { name: 'UI kit' })).toBeVisible();
    await expect(page.getByText('กลุ่มรายการ iOS')).toBeVisible();
    await page.getByRole('button', { name: 'เปิดแผ่นยืนยัน' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('button', { name: 'ยกเลิก' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    expect(await scan(page, '/demo/kit')).toEqual([]);
    // B3: ตัวอย่างต้องอ่านได้ทั้ง 2 ธีม
    await page.getByRole('button', { name: 'มืด', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await scan(page, '/demo/kit dark')).toEqual([]);
  });
});

/** หน้าหลักของแต่ละบทบาท · ใช้บัญชีตัวอย่างจาก seed (DEMO) */
const ROLES = [
  { name: 'เจ้าของบ้าน', phone: DEMO.owner, url: /\/home$/ },
  { name: 'เจ้าหน้าที่', phone: DEMO.officer, url: /\/officer/ },
  { name: 'หัวหน้า', phone: DEMO.head, url: /\/agency/ },
  { name: 'แอดมิน', phone: DEMO.admin, url: /\/admin/ },
];

test.describe('a11y — หน้าหลักแต่ละบทบาท', () => {
  for (const role of ROLES) {
    test(`ไม่มีปัญหาร้ายแรง: ${role.name}`, async ({ page }) => {
      await signIn(page, role.phone, DEMO.password, role.url);
      expect(await scan(page, `${role.name} ${new URL(page.url()).pathname}`)).toEqual([]);
    });
  }

  // B1: ธีมมืดต้องไม่มีตัวหนังสือจม (contrast ต่ำ) — ตรวจหน้าหลักเจ้าของบ้านซึ่งใช้โทเคนกลาง
  test('ธีมมืด: หน้าหลักเจ้าของบ้านไม่มีข้อความ contrast ต่ำ', async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO.password, /\/home$/);
    // ตั้งธีมมืดตรงที่ <html> หลังล็อกอิน (prefs จาก server อาจเขียนทับค่าที่จำไว้)
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await scan(page, 'เจ้าของบ้าน ธีมมืด')).toEqual([]);
  });

  // D2: หน้าร่วม /settings/* และ /error/* ต้องไม่มีปัญหาร้ายแรง
  test('หน้าร่วม: settings และ error ไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await signIn(page, DEMO.owner, DEMO.password, /\/home$/);
    for (const path of ['/settings/notifications', '/settings/display', '/settings/my-data']) {
      await page.goto(path);
      expect(await scan(page, path)).toEqual([]);
    }
    for (const path of ['/error/offline', '/error/session', '/error/not-found']) {
      await page.goto(path);
      expect(await scan(page, path)).toEqual([]);
    }
  });

  // D3: หน้าเจ้าของสถานที่ P01/P03/P04/P05/P06/P08
  test('เจ้าของสถานที่: หน้าสถานที่หลักไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await signIn(page, '0845678901', 'demo1234', /\/site$/);
    expect(await scan(page, '/site')).toEqual([]);
    await page.locator('a[href^="/site/s/"]').first().click();
    await page.waitForURL(/\/site\/s\/[0-9a-f-]+$/);
    const id = page.url().match(/\/site\/s\/([0-9a-f-]+)$/)![1]!;
    expect(await scan(page, 'P03')).toEqual([]);
    for (const [path, label] of [
      [`/site/s/${id}/edit`, 'P04'],
      [`/site/s/${id}/qr`, 'P05'],
      [`/site/s/${id}/log`, 'P06'],
      ['/site/guards', 'P07'],
      ['/site/settings', 'P08'],
    ] as const) {
      await page.goto(path);
      expect(await scan(page, label)).toEqual([]);
    }
    // E2: แท็บ "รอบตรวจ" (ตัวแก้เส้นทาง/ตารางรอบ) ต้องไม่มีปัญหาร้ายแรง
    await page.goto(`/site/s/${id}/edit`);
    await page.getByRole('tab', { name: 'รอบตรวจ' }).click();
    await expect(page.getByTestId('route-editor')).toBeVisible();
    expect(await scan(page, 'P04 รอบตรวจ')).toEqual([]);
  });

  // D4: หน้ายาม G01/G04/G06/G07 + ลิงก์คำชวน
  test('ยาม: หน้าหลัก/จุดตรวจ/คำชวน/ตั้งค่า และ /g ไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await signIn(page, '0856789012', DEMO.password, /\/guard$/);
    expect(await scan(page, 'G01')).toEqual([]);
    await page.locator('a[href^="/guard/site/"]').first().click();
    await page.waitForURL(/\/guard\/site\/[0-9a-f-]+$/);
    expect(await scan(page, 'G04')).toEqual([]);
    await page.goto('/guard/invites');
    expect(await scan(page, 'G06')).toEqual([]);
    await page.goto('/guard/settings');
    expect(await scan(page, 'G07')).toEqual([]);

    const owner = await request.newContext({ baseURL: API });
    await owner.post('/api/v1/auth/signin', { data: { phone: '0845678901', password: 'demo1234' } });
    const invite = (await (
      await owner.post('/api/v1/tour/guards', { data: { name: 'ยาม a11y', phone: newPhone() } })
    ).json()) as { url: string };
    await owner.dispose();
    await page.goto(invite.url);
    expect(await scan(page, '/g')).toEqual([]);
  });

  // D5: D18 คำขอจุดตรวจ + D14 คิวสลิป
  test('แอดมิน: D18/D14 ไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await signIn(page, DEMO.admin, DEMO.password, /\/admin/);
    await page.goto('/admin/tour');
    expect(await scan(page, 'D18')).toEqual([]);
    await page.goto('/admin/plans');
    expect(await scan(page, 'D14')).toEqual([]);
  });

  // R2 head: หน้าหลัก/สมาชิก/โซน/Log/แจ้งเตือน/ข้อมูลหน่วยงาน/ตั้งค่า + L05-b/L07-b/L07-c
  test('หัวหน้า: หน้าหลักและหน้าย่อยไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await signIn(page, DEMO.head, DEMO.password, /\/agency$/);
    expect(await scan(page, 'L04')).toEqual([]);
    for (const [path, label] of [
      ['/agency/members', 'L05'],
      ['/agency/zones', 'L06'],
      ['/agency/history', 'L08'],
      ['/agency/notifications', 'L09'],
      ['/agency/profile', 'L10'],
      ['/agency/settings', 'L11'],
    ] as const) {
      await page.goto(path);
      expect(await scan(page, label)).toEqual([]);
    }
    // รายละเอียดสมาชิก (L05-b) — เริ่มที่แท็บใช้งาน (seed มีคำขอรออนุมัติจึงเริ่มที่แท็บรออนุมัติ)
    await page.goto('/agency/members');
    await page.getByTestId('members-tab-active').click();
    await page.getByTestId('member-row').first().click();
    await page.waitForURL(/\/agency\/members\/manage/);
    expect(await scan(page, 'L05-b')).toEqual([]);
    // แก้โซน (L07) — เปิดโซนแรก
    await page.goto('/agency/zones');
    await page.getByTestId('zone-row').first().click();
    await page.waitForURL(/\/agency\/zones\/edit/);
    expect(await scan(page, 'L07')).toEqual([]);
    await page.getByRole('tab', { name: /บ้าน/ }).click();
    expect(await scan(page, 'L07-b')).toEqual([]);
    await page.getByRole('tab', { name: /เจ้าหน้าที่/ }).click();
    expect(await scan(page, 'L07-c')).toEqual([]);
  });

  // R2 officer: หน้าหลัก/หน้าย่อย/ธีมมืด ตามต้นแบบใหม่ ui-direction-v1
  test('เจ้าหน้าที่: หน้าหลักและหน้าย่อยไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await signIn(page, DEMO.officer, DEMO.password, /\/officer/);
    expect(await scan(page, 'O01')).toEqual([]);
    const house = page.locator('[data-testid^="officer-house-"]').first();
    if (await house.count()) {
      await house.click();
      await page.waitForURL(/\/officer\/box\//);
      expect(await scan(page, 'O16')).toEqual([]);
    }
    for (const [path, label] of [
      ['/officer/scan/code', 'O02-b'],
      ['/officer/history', 'O15'],
      ['/officer/sos', 'O12'],
      ['/officer/notifications', 'O14'],
      ['/officer/account', 'O13'],
      ['/officer/account/display', 'O13-b'],
    ] as const) {
      await page.goto(path);
      expect(await scan(page, label)).toEqual([]);
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.goto('/officer');
    expect(await scan(page, 'เจ้าหน้าที่ ธีมมืด O01')).toEqual([]);
  });

  // R2 head: ธีมมืดของหน้าหลักหัวหน้า (โทเคน --ui-* ต้องไม่มีตัวหนังสือจม)
  test('หัวหน้า ธีมมืด: หน้าหลักไม่มีข้อความ contrast ต่ำ', async ({ page }) => {
    await signIn(page, DEMO.head, DEMO.password, /\/agency$/);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await scan(page, 'หัวหน้า ธีมมืด L04')).toEqual([]);
    await page.goto('/agency/settings');
    expect(await scan(page, 'หัวหน้า ธีมมืด L11')).toEqual([]);
  });

  // R2 tech: งานช่างหน้างาน (T01–T02-c) + ช่างติดตั้ง (T03–T05) ทั้งธีมสว่าง/มืด
  test('ช่าง/งานช่าง: หน้าจอ tech ไม่มีปัญหาร้ายแรง', async ({ page }) => {
    await signIn(page, DEMO.admin, DEMO.password, /\/admin/);
    for (const [path, label] of [
      ['/admin/tech?id=BX-00002', 'T01'],
      ['/admin/tech/wifi?id=BX-00002', 'T02'],
      ['/admin/tech/lights?id=BX-00002', 'T02-b'],
      ['/admin/tech/failed?id=BX-00002', 'T02-c'],
    ] as const) {
      await page.goto(path);
      expect(await scan(page, label)).toEqual([]);
    }
    // บัญชีช่างตัวอย่าง (seed dev-mock) — ออกจากระบบแอดมินแล้วล็อกอินใหม่
    await page.request.post('/api/v1/auth/signout');
    await signIn(page, '0867890123', DEMO.password, /\/technician$/);
    for (const [path, label] of [
      ['/technician', 'T03'],
      ['/technician/box?id=BX-00002', 'T04'],
      ['/technician/settings', 'T05'],
    ] as const) {
      await page.goto(path);
      expect(await scan(page, label)).toEqual([]);
    }
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.goto('/technician');
    expect(await scan(page, 'T03 ธีมมืด')).toEqual([]);
    await page.goto('/technician/box?id=BX-00002');
    expect(await scan(page, 'T04 ธีมมืด')).toEqual([]);
  });
});

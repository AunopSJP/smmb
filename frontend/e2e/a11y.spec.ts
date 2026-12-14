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
});

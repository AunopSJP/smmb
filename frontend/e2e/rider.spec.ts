import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { adminApi, registerBox, signupOwnerWithBox, type TestBox } from './helpers/stack';

type EventItem = { type?: string; message?: string };

const deliveryEvents = async (api: Awaited<ReturnType<typeof signupOwnerWithBox>>['api'], box: TestBox): Promise<EventItem[]> => {
  const res = await api.get(`/api/v1/boxes/${box.id}/events?type=delivered&per_page=100`);
  const body = (await res.json()) as { data?: EventItem[]; items?: EventItem[] };
  return body.data ?? body.items ?? [];
};

const delivered = async (api: Awaited<ReturnType<typeof signupOwnerWithBox>>['api'], box: TestBox): Promise<number> =>
  (await deliveryEvents(api, box)).length;

/** เส้น c: ไรเดอร์ (ไม่ล็อกอิน) เปิดลิงก์ QR → ส่งของ → สำเร็จ · ใช้ตั๋วซ้ำไม่ได้ · เกิน 5 ครั้ง/ชม. ถูกจำกัด */
test('ไรเดอร์ส่งของสำเร็จ ตั๋วใช้ซ้ำไม่ได้ และส่งเกิน 5 ครั้ง/ชม. ถูกจำกัด', async ({ page, request }) => {
  const owner = await signupOwnerWithBox(await adminApi());
  const path = new URL(owner.box.frontUrl).pathname;
  expect(path).toMatch(/^\/b\//);

  // ส่งครั้งที่ 1 — จับ request ที่ยิงตอนกดปุ่ม เพื่อเอาตั๋วไปลองใช้ซ้ำ
  await page.goto(path);
  await expect(page.getByTestId('rider-deliver-title')).toContainText('บ้านเลขที่');
  await expect(page.getByTestId('rider-deliver-title')).toContainText('77/7');
  await expect(page.getByTestId('rider-deliver-box')).toContainText(owner.box.id);
  await page.getByTestId('rider-deliver-message').fill('ฝากของไว้ในตู้แล้วครับ');
  const post = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/public/') && r.postData() !== null);
  await page.getByTestId('rider-deliver-submit').click();
  const used = await post;
  expect(JSON.parse(used.postData()!)['message']).toBe('ฝากของไว้ในตู้แล้วครับ');
  await expect(page.getByTestId('rider-done-title')).toHaveText('แจ้งเจ้าของบ้านแล้ว');
  expect(await delivered(owner.api, owner.box)).toBe(1);
  expect((await deliveryEvents(owner.api, owner.box))[0]?.message).toBe('ฝากของไว้ในตู้แล้วครับ');

  // เปิดหน้าสำเร็จ/ย้อนกลับ/รีโหลดแล้วต้องไม่นับซ้ำ
  await page.reload();
  expect(await delivered(owner.api, owner.box)).toBe(1);

  // ยิงตั๋วใบเดิมซ้ำ → ถูกปฏิเสธ และยังนับ 1
  const replay = await request.post(used.url(), { data: JSON.parse(used.postData()!) });
  expect(replay.ok()).toBe(false);
  expect([404, 409, 410]).toContain(replay.status());
  expect(await delivered(owner.api, owner.box)).toBe(1);

  // ส่งต่อจนครบ 5 แล้วครั้งที่ 6 ต้องเห็นหน้าจำกัด
  for (let i = 2; i <= 5; i++) {
    await page.goto(path);
    await page.getByTestId('rider-deliver-submit').click();
    await expect(page.getByTestId('rider-done-title')).toHaveText('แจ้งเจ้าของบ้านแล้ว');
  }
  expect(await delivered(owner.api, owner.box)).toBe(5);

  await page.goto(path);
  await page.getByTestId('rider-deliver-submit').click();
  await expect(page.getByTestId('rider-limited-title')).toContainText('แจ้งที่ตู้นี้ครบ 5 ครั้งในชั่วโมงนี้แล้ว');
  await expect(page.getByTestId('rider-limited-retry')).toContainText('ลองใหม่ได้อีกครั้งเวลา');
  await expect(page.getByTestId('rider-limited-retry')).toContainText(/\d{2}:\d{2}/);
  expect(await delivered(owner.api, owner.box)).toBe(5);
});

/** R01: พิมพ์รหัสใต้ QR ด้วยแป้นบนจอ → ส่งของสำเร็จ · รหัสผิด → R03 (ข้อความรหัส) · QR ผิด → R03 (ข้อความ QR) */
test('ไรเดอร์พิมพ์รหัสใต้ QR และหน้าข้อผิดพลาด R03/R03-b', async ({ page }) => {
  const admin = await adminApi();
  const owner = await signupOwnerWithBox(admin);

  // R01 — พิมพ์รหัสจริงผ่านแป้นบนจอ
  await page.goto('/r');
  await expect(page.getByTestId('rider-code-title')).toHaveText('แจ้งส่งของ');
  const code = owner.box.front.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  expect(code).toHaveLength(8);
  for (const ch of code) await page.getByTestId(`rider-key-${ch}`).click();
  await expect(page.getByTestId('rider-code-slot-7')).toHaveText(code[7]!);
  await page.getByTestId('rider-code-submit').click();
  await expect(page.getByTestId('rider-deliver-title')).toContainText('บ้านเลขที่');
  await expect(page.getByTestId('rider-deliver-submit')).toBeVisible();

  // รหัสผิด → R03 แบบมาจากการพิมพ์รหัส
  await page.goto('/r');
  for (const ch of 'AAAA') await page.getByTestId(`rider-key-${ch}`).click();
  for (const ch of 'AAAA') await page.getByTestId(`rider-key-${ch}`).click();
  await page.getByTestId('rider-code-submit').click();
  await expect(page.getByTestId('rider-invalid-title')).toHaveText('รหัสนี้ไม่ใช่ของระบบ');
  await page.getByTestId('rider-invalid-type-code').click();
  await expect(page.getByTestId('rider-code-title')).toBeVisible();

  // QR ผิด → R03 แบบมาจาก QR
  await page.goto('/b/BX00001-1-AAAAAA');
  await expect(page.getByTestId('rider-invalid-title')).toHaveText('QR นี้ไม่ใช่ของระบบ');
  await expect(page.getByTestId('rider-invalid-type-code')).toBeVisible();

  // ตู้ที่ยังไม่มีเจ้าของ → R03-b ตามข้อความต้นแบบ
  const unowned = await registerBox(admin);
  await page.goto(new URL(unowned.frontUrl).pathname);
  await expect(page.getByTestId('rider-closed-title')).toHaveText('ตู้นี้ปิดรับแจ้งชั่วคราว');
  await expect(page.getByText('ฝากของตามปกติได้ แต่ระบบจะไม่แจ้งเจ้าของบ้าน')).toBeVisible();
  // ปิดแท็บได้ถ้าเบราว์เซอร์อนุญาต · ถ้าปิดไม่ได้ต้องกลับ R01 (ไม่ค้างหน้าเดิม)
  const navigated = page.waitForURL(/\/r\/?$/, { timeout: 3000 }).then(() => true).catch(() => false);
  await page.getByTestId('rider-closed-close').click();
  await navigated;
  if (!page.isClosed()) await expect(page.getByTestId('rider-code-title')).toBeVisible();
});

/** a11y: axe-core WCAG 2.2 AA tags — 6 หน้าจอไรเดอร์ × ธีมสว่าง/มืด ต้องไม่มี serious/critical */
test('a11y: หน้าไรเดอร์ R01–R04 ไม่มีปัญหาร้ายแรง', async ({ page }) => {
  const owner = await signupOwnerWithBox(await adminApi());
  const screens = [
    { path: '/r', wait: '[data-testid="rider-code-title"]' },
    { path: new URL(owner.box.frontUrl).pathname, wait: '[data-testid="rider-deliver-title"]' },
    { path: '/r/invalid?from=qr', wait: '[data-testid="rider-invalid-title"]' },
    { path: '/r/closed', wait: '[data-testid="rider-closed-title"]' },
    { path: '/r/limited?at=2026-12-15T10:00:00.000Z', wait: '[data-testid="rider-limited-title"]' },
    { path: '/r/done?house=110/55&at=16:02', wait: '[data-testid="rider-done-title"]' },
  ];
  const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
  for (const theme of ['light', 'dark'] as const) {
    for (const s of screens) {
      await page.goto(s.path);
      await page.waitForSelector(s.wait, { timeout: 30_000 });
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      await page.waitForLoadState('networkidle');
      const { violations } = await new AxeBuilder({ page }).withTags(tags).analyze();
      const blocking = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} (${v.nodes.length})`);
      expect(blocking, `${s.path} ${theme}`).toEqual([]);
    }
  }
});

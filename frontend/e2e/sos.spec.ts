import { expect, test } from '@playwright/test';
import { DEMO, signIn } from './helpers/stack';

/** เส้น d: SOS ด้วยสอง browser context — เจ้าของ (บ้านเดโม) กด → เจ้าหน้าที่รับ → ปิดเรื่อง */
test('SOS: เจ้าของกด เจ้าหน้าที่เห็นและรับ เจ้าของเห็นชื่อ+เบอร์ แล้วปิดเรื่อง เบอร์ต้องหาย', async ({ browser }) => {
  const ownerCtx = await browser.newContext();
  const officerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  const officer = await officerCtx.newPage();
  await signIn(owner, DEMO.owner, DEMO.password, /\/home$/);
  await signIn(officer, DEMO.officer, DEMO.password, /\/officer$/);

  // เจ้าของกดค้าง 3 วินาที
  const sos = owner.getByTestId('sos-hold');
  await sos.scrollIntoViewIfNeeded();
  const box = (await sos.boundingBox())!;
  await owner.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await owner.mouse.down();
  await owner.waitForTimeout(3300);
  await owner.mouse.up();
  await expect(owner).toHaveURL(/\/home\/sos/);
  await expect(owner.getByText('ยังไม่มีคนรับ').first()).toBeVisible();

  // เจ้าหน้าที่เห็นในรายการ SOS แล้วรับเรื่อง
  await officer.goto('/officer/sos');
  await expect(officer.getByText('SOS ใหม่ รอรับเรื่อง')).toBeVisible({ timeout: 20_000 });
  await officer.getByText('บ้านเลขที่ 99/9').first().click();
  await officer.getByRole('button', { name: 'รับเรื่อง', exact: true }).click();
  await expect(officer.getByText('คุณรับเรื่องแล้ว')).toBeVisible();

  // เจ้าของเห็นชื่อ+เบอร์เจ้าหน้าที่ (poll ทุกวินาที)
  await expect(owner.getByText('มีเจ้าหน้าที่รับแล้ว')).toBeVisible({ timeout: 20_000 });
  await expect(owner.getByText(DEMO.officer).first()).toBeVisible();
  await expect(owner.getByText('ส.ต.ต. สมชาย').first()).toBeVisible();

  // เจ้าหน้าที่ปิดเรื่อง
  await officer.getByRole('link', { name: /ถึงแล้ว ปิดเรื่อง/ }).click();
  await officer.getByRole('button', { name: /ปิดเรื่อง|ยืนยัน|บันทึก/ }).last().click();

  // เจ้าของเห็นว่าปิดแล้ว และเบอร์ต้องไม่เหลือในหน้า
  await expect(owner.getByText('ปิดเรื่องแล้ว').first()).toBeVisible({ timeout: 20_000 });
  expect(await owner.locator('body').innerText()).not.toContain(DEMO.officer);
  expect(await owner.content()).not.toContain(`tel:${DEMO.officer}`);

  await ownerCtx.close();
  await officerCtx.close();
});

/** เส้นคืนเรื่อง (issue #11): รับแล้วไปไม่ได้ → คืนเรื่อง (อธิบายผลใต้ปุ่ม ไม่ต้องยืนยัน) → เจ้าของได้ปุ่มโทร 191/1669 */
test('SOS คืนเรื่อง: กลับเป็นรอคนรับทันที เจ้าของได้ปุ่มโทร 191/1669', async ({ browser }) => {
  const ownerCtx = await browser.newContext();
  const officerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  const officer = await officerCtx.newPage();
  await signIn(owner, DEMO.owner, DEMO.password, /\/home$/);
  await signIn(officer, DEMO.officer, DEMO.password, /\/officer$/);

  const sos = owner.getByTestId('sos-hold');
  await sos.scrollIntoViewIfNeeded();
  const box = (await sos.boundingBox())!;
  await owner.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await owner.mouse.down();
  await owner.waitForTimeout(3300);
  await owner.mouse.up();
  await expect(owner).toHaveURL(/\/home\/sos/);

  await officer.goto('/officer/sos');
  await expect(officer.getByText('SOS ใหม่ รอรับเรื่อง')).toBeVisible({ timeout: 20_000 });
  await officer.getByText('บ้านเลขที่ 99/9').first().click();
  await officer.getByRole('button', { name: 'รับเรื่อง', exact: true }).click();
  await expect(officer.getByText('คุณรับเรื่องแล้ว')).toBeVisible();
  await expect(owner.getByText('มีเจ้าหน้าที่รับแล้ว')).toBeVisible({ timeout: 20_000 });

  // ปุ่มคืนเรื่องอธิบายผลไว้แล้ว (ไม่ใช่การปิดเหตุ) และไม่ถามยืนยัน
  await expect(officer.getByText('คืนเรื่อง = เหตุจะกลับไปรอให้เจ้าหน้าที่คนอื่นรับ ไม่ใช่การปิดเหตุ')).toBeVisible();
  await officer.getByRole('button', { name: 'ไปไม่ได้ คืนเรื่อง' }).click();
  await expect(officer).toHaveURL(/\/officer\/sos$/);
  await expect(officer.getByText('คุณคืนแล้ว')).toBeVisible();

  await expect(owner.getByText(/เจ้าหน้าที่คืนเรื่อง/).first()).toBeVisible({ timeout: 20_000 });
  await expect(owner.locator('a[href="tel:191"]')).toBeVisible();
  await expect(owner.locator('a[href="tel:1669"]')).toBeVisible();
  expect(await owner.content()).not.toContain(`tel:${DEMO.officer}`);

  // เก็บกวาด: ยกเลิก SOS ของบ้านเดโม
  await owner.getByRole('link', { name: 'ยกเลิก SOS' }).click();
  await owner.getByRole('button', { name: 'ปลอดภัยแล้ว' }).click();
  await expect(owner).toHaveURL(/\/home$/);
  await ownerCtx.close();
  await officerCtx.close();
});

/** เปิดหน้าเหตุสองเครื่อง: อีกเครื่องรับก่อน → หน้าที่ยังเปิดอยู่ต้องเห็นสถานะใหม่และไม่มีปุ่มรับ */
test('SOS สองเครื่อง: คนอื่นรับก่อน → หน้าเดิมเปลี่ยนเป็นมีคนรับแล้วและปุ่มรับหาย', async ({ browser }) => {
  test.setTimeout(180_000); // เผื่อรอ rate limit ของการล็อกอิน (ดู signIn)
  const ownerCtx = await browser.newContext();
  const officerCtx = await browser.newContext();
  const otherCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  const officer = await officerCtx.newPage();
  const other = await otherCtx.newPage();
  await signIn(owner, DEMO.owner, DEMO.password, /\/home$/);
  await signIn(officer, DEMO.officer, DEMO.password, /\/officer$/);
  await signIn(other, DEMO.head, DEMO.password, /\/agency$/);

  // เจ้าของกดค้าง 3 วินาที
  const sos = owner.getByTestId('sos-hold');
  await sos.scrollIntoViewIfNeeded();
  const box = (await sos.boundingBox())!;
  await owner.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await owner.mouse.down();
  await owner.waitForTimeout(3300);
  await owner.mouse.up();
  await expect(owner).toHaveURL(/\/home\/sos/);

  // เครื่องแรกเปิดหน้าเหตุค้างไว้ ยังไม่กดรับ
  await officer.goto('/officer/sos');
  await expect(officer.getByText('SOS ใหม่ รอรับเรื่อง')).toBeVisible({ timeout: 20_000 });
  await officer.getByText('บ้านเลขที่ 99/9').first().click();
  await expect(officer.getByRole('button', { name: 'รับเรื่อง', exact: true })).toBeVisible();
  const caseUrl = officer.url();

  // อีกเครื่อง (หัวหน้า ซึ่งเป็นเจ้าหน้าที่ในโซนเดียวกัน) เปิดเรื่องเดียวกันแล้วรับก่อน
  await other.goto(caseUrl);
  await expect(other.getByRole('button', { name: 'รับเรื่อง', exact: true })).toBeVisible();
  await other.getByRole('button', { name: 'รับเรื่อง', exact: true }).click();
  await expect(other.getByText('คุณรับเรื่องแล้ว')).toBeVisible();

  // เครื่องแรกโหลดสถานะล่าสุดเอง → บอกว่ามีคนรับแล้ว และไม่มีปุ่มรับให้กดซ้ำ
  await expect(officer.getByText('มีคนรับเรื่องแล้ว').first()).toBeVisible({ timeout: 20_000 });
  await expect(officer.getByRole('button', { name: 'รับเรื่อง', exact: true })).toHaveCount(0);

  // เก็บกวาด: เจ้าของยกเลิก SOS ที่มีคนรับแล้ว
  await owner.getByRole('link', { name: 'ยกเลิก SOS' }).click();
  await owner.getByRole('button', { name: 'ปลอดภัยแล้ว' }).click();
  await expect(owner).toHaveURL(/\/home$/);
  await expect(other.getByText('เจ้าของบ้านยกเลิก SOS แล้ว — ไม่ต้องเข้าไป')).toBeVisible({ timeout: 20_000 });
  await expect(other.getByText('กำลังดูแล', { exact: true })).toHaveCount(0);
  await ownerCtx.close();
  await officerCtx.close();
  await otherCtx.close();
});

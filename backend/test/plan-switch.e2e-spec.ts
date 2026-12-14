import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';
import { PlanService } from '../src/plan/plan.service.js';

// เจ้าของบ้านเปลี่ยนแพ็กเอง (api.md §17) — ฟรีทันที · แพ็กเสียเงินโอน+สลิป+แอดมินอนุมัติ · หมดอายุกลับฟรี
describe('Plan switch / payment slip (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  let plans: PlanService;
  const counters = new MemoryCounterStore();
  let terms: string;
  const run = String(Date.now()).slice(-6);
  let seq = 10;
  const http = () => request(app.getHttpServer());
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  const phone = () => `06${run}${seq++}`;
  const FREE = `free${run}`;
  const PLUS = `plus${run}`;
  const PRO = `pro${run}`;
  const TOUR_PLUS = `tourplus${run}`;
  interface Acct { id: string; cookie: string }
  let admin: Acct;
  let tourTerms: string;

  const signupOwner = async (): Promise<Acct> => {
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'เจ้าของแพ็ก', phone: phone(), password: 'password123', house_no: '9/9', terms_version: terms })
      .expect(201);
    return { id: res.body.id as string, cookie: cookieOf(res) };
  };

  const makePlan = async (code: string, price: number, period: 'month' | 'year' | null, historyDays: number, product: 'box' | 'tour' = 'box') => {
    await http().post('/api/v1/admin/plans').set('Cookie', admin.cookie).send({ code, name_th: code, name_en: code, product }).expect(201);
    await http()
      .patch(`/api/v1/admin/plans/${code}`)
      .set('Cookie', admin.cookie)
      .send({ is_self_serve: true, price_amount: price, billing_period: period, features: { history_days: historyDays, family_members: 0 } })
      .expect(200);
  };

  /** เจ้าของสถานที่ล้วน ๆ (สมัครเอง → แอดมินอนุมัติ) — ไม่มีบทบาท owner */
  const siteOwnerOnly = async (): Promise<Acct> => {
    const p = phone();
    await http()
      .post('/api/v1/tour/owner-signup')
      .send({ name: 'Site owner', phone: p, password: 'owner12345', site_name: 'Site A', terms_version: tourTerms })
      .expect(201);
    const list = await http().get('/api/v1/admin/tour/owner-requests').set('Cookie', admin.cookie).expect(200);
    const req = list.body.find((r: { phone: string }) => r.phone === p);
    expect(req).toBeTruthy();
    await http().post(`/api/v1/admin/tour/owner-requests/${req.id}/decide`).set('Cookie', admin.cookie).send({ approve: true }).expect(200);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password: 'owner12345' }).expect(200);
    const cookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: terms }).expect(200);
    return { id: login.body.data.id as string, cookie };
  };

  /** เจ้าของบ้านเดิม (มีแพ็กตู้) ขอเป็นเจ้าของสถานที่ด้วย → ได้แพ็กจุดตรวจฟรีเพิ่ม */
  const addSiteOwnerRole = async (owner: Acct): Promise<void> => {
    await http()
      .post('/api/v1/tour/me/owner-request')
      .set('Cookie', owner.cookie)
      .send({ site_name: 'Site A', terms_version: tourTerms })
      .expect(201);
    const list = await http().get('/api/v1/admin/tour/owner-requests').set('Cookie', admin.cookie).expect(200);
    const req = list.body.find((r: { user_id: string }) => r.user_id === owner.id);
    expect(req).toBeTruthy();
    await http().post(`/api/v1/admin/tour/owner-requests/${req.id}/decide`).set('Cookie', admin.cookie).send({ approve: true }).expect(200);
  };

  const slip = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(COUNTER_STORE)
      .useValue(counters)
      .compile();
    app = mod.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    pool = app.get(PG_POOL);
    plans = app.get(PlanService);
    terms = (await http().get('/api/v1/terms/current').expect(200)).body.version;
    tourTerms = (await http().get('/api/v1/terms/current?scope=tour').expect(200)).body.version;
    admin = await signupOwner();
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [admin.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, 'admin')`, [admin.id]);
    await http()
      .put('/api/v1/admin/settings/payment-info')
      .set('Cookie', admin.cookie)
      .send({ bank: 'Test Bank', account_no: '123-4-56789-0', account_name: 'SMMB', promptpay: '0812345678', note: 'โอนแล้วแนบสลิป' })
      .expect(200);
    await makePlan(FREE, 0, null, 7);
    await makePlan(PLUS, 199, 'month', 365);
    await makePlan(PRO, 499, 'month', 365);
    await makePlan(TOUR_PLUS, 99, 'month', 365, 'tour');
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('lists only self-serve plans and switches free immediately', async () => {
    const owner = await signupOwner();
    const options = await http().get('/api/v1/me/plan/options').set('Cookie', owner.cookie).expect(200);
    expect(options.body.current.code).toBe('free');
    expect(options.body.data.map((p: { code: string }) => p.code)).toEqual(expect.arrayContaining(['free', FREE, PLUS, PRO]));
    expect(options.body.data.every((p: { is_current: boolean }) => typeof p.is_current === 'boolean')).toBe(true);

    // แพ็กที่ยังไม่เปิด self-serve ต้องไม่โผล่
    await http().patch(`/api/v1/admin/plans/${FREE}`).set('Cookie', admin.cookie).send({ is_self_serve: false }).expect(200);
    const hidden = await http().get('/api/v1/me/plan/options').set('Cookie', owner.cookie).expect(200);
    expect(hidden.body.data.map((p: { code: string }) => p.code)).not.toContain(FREE);
    await http().patch(`/api/v1/admin/plans/${FREE}`).set('Cookie', admin.cookie).send({ is_self_serve: true }).expect(200);

    const me1 = await http().put('/api/v1/me/plan').set('Cookie', owner.cookie).send({ plan_code: FREE }).expect(200);
    expect(me1.body.code).toBe(FREE);
    expect(me1.body.billing_period).toBeNull();

    // แพ็กเดิมซ้ำ → 409
    const dup = await http().put('/api/v1/me/plan').set('Cookie', owner.cookie).send({ plan_code: FREE }).expect(409);
    expect(dup.body.code).toBe('PLAN_ALREADY_ACTIVE');

    // แพ็กเสียเงินผ่าน PUT → 409 PAYMENT_REQUIRED
    const paid = await http().put('/api/v1/me/plan').set('Cookie', owner.cookie).send({ plan_code: PLUS }).expect(409);
    expect(paid.body.code).toBe('PAYMENT_REQUIRED');
  });

  it('paid plan: request → slip → admin approve, with renewal and privacy', async () => {
    const owner = await signupOwner();
    const req = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: PLUS }).expect(201);
    expect(req.body.request.status).toBe('pending_payment');
    expect(req.body.payment.bank).toBe('Test Bank');
    const requestId = req.body.request.id as string;

    const dup = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: PLUS }).expect(409);
    expect(dup.body.code).toBe('PLAN_REQUEST_PENDING');

    const bad = await http()
      .post(`/api/v1/me/plan-requests/${requestId}/slip`)
      .set('Cookie', owner.cookie)
      .set('Content-Type', 'text/plain')
      .send(Buffer.from('not an image'))
      .expect(400);
    expect(bad.body.code).toBe('SLIP_INVALID');

    const uploaded = await http()
      .post(`/api/v1/me/plan-requests/${requestId}/slip`)
      .set('Cookie', owner.cookie)
      .set('Content-Type', 'image/jpeg')
      .send(slip())
      .expect(200);
    expect(uploaded.body.status).toBe('pending_review');
    expect(uploaded.body.has_slip).toBe(true);

    // เจ้าของคนอื่นเปิดสลิปไม่ได้
    const other = await signupOwner();
    await http().get(`/api/v1/me/plan-requests/${requestId}/slip`).set('Cookie', other.cookie).expect(404);

    const queue = await http().get('/api/v1/admin/plan-requests?status=pending_review').set('Cookie', admin.cookie).expect(200);
    expect(queue.body.some((r: { id: string }) => r.id === requestId)).toBe(true);
    await http().get(`/api/v1/admin/plan-requests/${requestId}/slip`).set('Cookie', admin.cookie).expect(200);
    await http().post(`/api/v1/admin/plan-requests/${requestId}/approve`).set('Cookie', admin.cookie).send({}).expect(200);

    const active = await http().get('/api/v1/me/plan').set('Cookie', owner.cookie).expect(200);
    expect(active.body.code).toBe(PLUS);
    expect(active.body.price_amount).toBe(199);
    expect(active.body.ends_at).toBeTruthy();
    const firstEnd = active.body.ends_at as string;

    // ต่ออายุ: คำขอใหม่ก่อนหมด → อนุมัติแล้วเริ่มต่อจากวันเดิม ไม่ทับช่วง
    const renew = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: PLUS }).expect(201);
    const renewId = renew.body.request.id as string;
    await http().post(`/api/v1/me/plan-requests/${renewId}/slip`).set('Cookie', owner.cookie).set('Content-Type', 'image/jpeg').send(slip()).expect(200);
    await http().post(`/api/v1/admin/plan-requests/${renewId}/approve`).set('Cookie', admin.cookie).send({}).expect(200);
    const renewed = await http().get('/api/v1/me/plan').set('Cookie', owner.cookie).expect(200);
    expect(renewed.body.code).toBe(PLUS);
    const latest = await pool.query<{ start_date: Date; end_date: Date }>(
      `SELECT start_date, end_date FROM app.user_plan_tb
       WHERE user_id = $1 AND plan_code = $2 ORDER BY start_date DESC LIMIT 1`,
      [owner.id, PLUS],
    );
    expect(latest.rows[0].start_date.toISOString()).toBe(firstEnd);
    expect(latest.rows[0].end_date.getTime()).toBeGreaterThan(new Date(firstEnd).getTime());
  });

  it('rejects a request with a reason and leaves the plan unchanged', async () => {
    const owner = await signupOwner();
    const req = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: PRO }).expect(201);
    const id = req.body.request.id as string;
    await http().post(`/api/v1/me/plan-requests/${id}/slip`).set('Cookie', owner.cookie).set('Content-Type', 'image/jpeg').send(slip()).expect(200);
    await http().post(`/api/v1/admin/plan-requests/${id}/reject`).set('Cookie', admin.cookie).send({ reason: 'สลิปไม่ชัด' }).expect(200);
    const me = await http().get('/api/v1/me/plan').set('Cookie', owner.cookie).expect(200);
    expect(me.body.code).toBe('free');
    const requests = await http().get('/api/v1/me/plan-requests').set('Cookie', owner.cookie).expect(200);
    expect(requests.body[0].status).toBe('rejected');
    expect(requests.body[0].reason).toBe('สลิปไม่ชัด');
  });

  it('expires a paid plan back to the default free plan and notifies once', async () => {
    const owner = await signupOwner();
    const req = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: PLUS }).expect(201);
    const id = req.body.request.id as string;
    await http().post(`/api/v1/me/plan-requests/${id}/slip`).set('Cookie', owner.cookie).set('Content-Type', 'image/jpeg').send(slip()).expect(200);
    await http().post(`/api/v1/admin/plan-requests/${id}/approve`).set('Cookie', admin.cookie).send({}).expect(200);

    await pool.query(
      `UPDATE app.user_plan_tb SET start_date = now() - interval '2 months', end_date = now() - interval '1 minute'
       WHERE user_id = $1 AND plan_code = $2 AND end_date IS NOT NULL`,
      [owner.id, PLUS],
    );
    const reverted = await plans.revertExpired(new Date());
    expect(reverted).toBeGreaterThanOrEqual(1);
    const me = await http().get('/api/v1/me/plan').set('Cookie', owner.cookie).expect(200);
    expect(me.body.code).toBe('free');

    const notices = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.notification_tb WHERE user_id = $1 AND type = 'plan_expired'`,
      [owner.id],
    );
    expect(Number(notices.rows[0].n)).toBe(1);
    await plans.revertExpired(new Date());
    const again = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.notification_tb WHERE user_id = $1 AND type = 'plan_expired'`,
      [owner.id],
    );
    expect(Number(again.rows[0].n)).toBe(1);
  });

  it('holds a box plan and a tour plan side by side (per product)', async () => {
    const owner = await signupOwner(); // ได้แพ็กตู้ฟรีตอนสมัคร
    await addSiteOwnerRole(owner); // อนุมัติเป็นเจ้าของสถานที่ → ได้แพ็กจุดตรวจฟรีเพิ่ม

    const box = await http().get('/api/v1/me/plan?product=box').set('Cookie', owner.cookie).expect(200);
    expect(box.body).toMatchObject({ code: 'free', product: 'box' });
    const tour = await http().get('/api/v1/me/plan?product=tour').set('Cookie', owner.cookie).expect(200);
    expect(tour.body).toMatchObject({ code: 'tour_free', product: 'tour' });

    // สองแถว active พร้อมกันได้ เพราะ exclusion นับต่อ (user, product)
    const rows = await pool.query<{ product: string; plan_code: string }>(
      `SELECT product, plan_code FROM app.user_plan_tb
       WHERE user_id = $1 AND tstzrange(start_date, end_date) @> now() ORDER BY product`,
      [owner.id],
    );
    expect(rows.rows).toEqual([
      { product: 'box', plan_code: 'free' },
      { product: 'tour', plan_code: 'tour_free' },
    ]);
  });

  it('plan selection and requests stay inside their product', async () => {
    const owner = await signupOwner();
    await addSiteOwnerRole(owner);

    // ผู้ที่ไม่มีบทบาทของผลิตภัณฑ์นั้น → 404 ตามกฎข้อ 9
    const plain = await signupOwner();
    await http().get('/api/v1/me/plan/options?product=tour').set('Cookie', plain.cookie).expect(404);
    const onlySite = await siteOwnerOnly();
    await http().get('/api/v1/me/plan/options?product=box').set('Cookie', onlySite.cookie).expect(404);
    const siteOptions = await http().get('/api/v1/me/plan/options?product=tour').set('Cookie', onlySite.cookie).expect(200);
    expect(siteOptions.body.current).toMatchObject({ code: 'tour_free', product: 'tour' });
    expect(siteOptions.body.data.every((p: { product: string }) => p.product === 'tour')).toBe(true);

    // คำขอค้างได้ผลิตภัณฑ์ละ 1 → สร้างพร้อมกันได้
    const boxReq = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: PLUS }).expect(201);
    const tourReq = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: TOUR_PLUS }).expect(201);
    expect(boxReq.body.request.product).toBe('box');
    expect(tourReq.body.request.product).toBe('tour');
    const dupTour = await http().post('/api/v1/me/plan-requests').set('Cookie', owner.cookie).send({ plan_code: TOUR_PLUS }).expect(409);
    expect(dupTour.body.code).toBe('PLAN_REQUEST_PENDING');

    // อนุมัติเฉพาะคำขอ tour → แพ็กตู้ยังเป็น free
    const tourId = tourReq.body.request.id as string;
    await http().post(`/api/v1/me/plan-requests/${tourId}/slip`).set('Cookie', owner.cookie).set('Content-Type', 'image/jpeg').send(slip()).expect(200);
    await http().post(`/api/v1/admin/plan-requests/${tourId}/approve`).set('Cookie', admin.cookie).send({}).expect(200);
    expect((await http().get('/api/v1/me/plan?product=tour').set('Cookie', owner.cookie).expect(200)).body.code).toBe(TOUR_PLUS);
    expect((await http().get('/api/v1/me/plan?product=box').set('Cookie', owner.cookie).expect(200)).body.code).toBe('free');

    // รายการคำขอกรองตามผลิตภัณฑ์ได้
    const tourList = await http().get('/api/v1/me/plan-requests?product=tour').set('Cookie', owner.cookie).expect(200);
    expect(tourList.body.length).toBeGreaterThan(0);
    expect(tourList.body.every((r: { product: string }) => r.product === 'tour')).toBe(true);
    const boxList = await http().get('/api/v1/me/plan-requests?product=box').set('Cookie', owner.cookie).expect(200);
    expect(boxList.body.map((r: { id: string }) => r.id)).toContain(boxReq.body.request.id);
  });
});

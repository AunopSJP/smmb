import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// เพดานแพ็กจุดตรวจ + ฟีเจอร์ Pro (D-05 · D-06 · D-14 · R1-F2) — บังคับที่ server
describe('Guard tour plan limits (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 10;
  const phone = () => `06${run}${seq++}`;
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  let globalTerms: string;
  let tourTerms: string;
  let admin: { id: string; cookie: string };

  const signupOwner = async () => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'limit user', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, cookie: cookieOf(res) };
  };
  const makeAdmin = async () => {
    const u = await signupOwner();
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [u.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1,'admin')`, [u.id]);
    return u;
  };
  const siteOwner = async (): Promise<{ id: string; cookie: string }> => {
    const p = phone();
    await http()
      .post('/api/v1/tour/owner-signup')
      .send({ name: 'Site owner', phone: p, password: 'owner12345', site_name: 'Site A', terms_version: tourTerms })
      .expect(201);
    const list = await http().get('/api/v1/admin/tour/owner-requests').set('Cookie', admin.cookie).expect(200);
    const req = list.body.find((r: { phone: string }) => r.phone === p);
    await http().post(`/api/v1/admin/tour/owner-requests/${req.id}/decide`).set('Cookie', admin.cookie).send({ approve: true }).expect(200);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password: 'owner12345' }).expect(200);
    const cookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: globalTerms }).expect(200);
    return { id: login.body.data.id as string, cookie };
  };
  const createSite = (owner: { cookie: string }, name = 'Warehouse') =>
    http()
      .post('/api/v1/tour/sites')
      .set('Cookie', owner.cookie)
      .send({ name, lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' });

  /** อัปเกรดเป็น Pro ด้วยข้อมูลจริงใน DB (แพ็ก active + features ตาม D-14) */
  const makePro = async (ownerId: string) => {
    const code = `tourpro${run}${seq++}`;
    await pool.query(
      `INSERT INTO app.plan_tb (plan_code, name_th, name_en, product, features, is_active)
       VALUES ($1,'จุดตรวจ Pro','Patrol Pro','tour',$2,true)`,
      [code, JSON.stringify({ sites: 10, checkpoints: 200, guards: 0, routes: 0, history_days: 365, owner_viewer: true, daily_digest: true })],
    );
    await pool.query(`UPDATE app.user_plan_tb SET plan_code = $2 WHERE user_id = $1 AND product = 'tour' AND tstzrange(start_date, end_date) @> now()`, [
      ownerId,
      code,
    ]);
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(COUNTER_STORE)
      .useValue(counters)
      .compile();
    app = mod.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    pool = app.get(PG_POOL);
    globalTerms = (await http().get('/api/v1/terms/current').expect(200)).body.version;
    tourTerms = (await http().get('/api/v1/terms/current?scope=tour').expect(200)).body.version;
    admin = await makeAdmin();
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('free plan: 1 site, 30 checkpoints, 1 route, 5 guards; plan info reports Pro features locked', async () => {
    const owner = await siteOwner();
    const plan = await http().get('/api/v1/tour/my/plan').set('Cookie', owner.cookie).expect(200);
    expect(plan.body.limits).toMatchObject({ sites: 1, checkpoints: 30, guards: 5, routes: 1, history_days: 30 });
    expect(plan.body.locked).toContain('owner_viewer');

    const first = await createSite(owner).expect(201);
    const second = await createSite(owner, 'Second').expect(409);
    expect(second.body.code).toBe('PLAN_LIMIT_SITES');

    // 30 จุดเต็ม → เพิ่มอีกไม่ได้
    for (let i = 0; i < 30; i++) {
      await pool.query(
        `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, lat, lng, radius_m) VALUES ($1,$2,13.7565,100.5018,30)`,
        [first.body.id, `จุด ${i}`],
      );
    }
    const overPoint = await http()
      .post(`/api/v1/tour/sites/${first.body.id}/checkpoints`)
      .set('Cookie', owner.cookie)
      .send({ name: 'เกิน', lat: 13.7565, lng: 100.5018 })
      .expect(409);
    expect(overPoint.body.code).toBe('PLAN_LIMIT_CHECKPOINTS');

    // default route มีอยู่แล้ว 1 เส้นทาง → สร้างเพิ่มไม่ได้
    const overRoute = await http()
      .post(`/api/v1/tour/sites/${first.body.id}/routes`)
      .set('Cookie', owner.cookie)
      .send({ name: 'กลางคืน', days: [0, 1, 2, 3, 4, 5, 6], every_h: 2, from: '18:00', to: '24:00' })
      .expect(409);
    expect(overRoute.body.code).toBe('PLAN_LIMIT_ROUTES');

    // ยาม: เชิญได้ 5 → ครั้งที่ 6 ถูกปฏิเสธ
    for (let i = 0; i < 5; i++) {
      await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name: `ยาม ${i}`, phone: phone() }).expect(201);
    }
    const overGuard = await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name: 'ยามเกิน', phone: phone() }).expect(409);
    expect(overGuard.body.code).toBe('PLAN_LIMIT_GUARDS');
  });

  it('history depth follows the plan (30 days free → 365 days Pro)', async () => {
    const owner = await siteOwner();
    const site = (await createSite(owner, 'History site').expect(201)).body.id as string;
    await pool.query(
      `INSERT INTO app.tour_round_tb (tour_site_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids, scan_count)
       VALUES ($1, now() - interval '40 days', now() - interval '40 days' + interval '30 minutes', 1, 1, '{}', 1)`,
      [site],
    );
    await pool.query(
      `INSERT INTO app.tour_round_tb (tour_site_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids, scan_count)
       VALUES ($1, now() - interval '1 hour', now() - interval '30 minutes', 1, 0, '{}', 1)`,
      [site],
    );

    const free = await http().get(`/api/v1/tour/sites/${site}/logs?tab=rounds`).set('Cookie', owner.cookie).expect(200);
    expect(free.body.data).toHaveLength(1);
    await makePro(owner.id);
    const pro = await http().get(`/api/v1/tour/sites/${site}/logs?tab=rounds`).set('Cookie', owner.cookie).expect(200);
    expect(pro.body.data).toHaveLength(2);
  });

  it('Pro plan lifts limits and unlocks features', async () => {
    const owner = await siteOwner();
    const site = (await createSite(owner, 'Site one').expect(201)).body.id as string;
    await makePro(owner.id);

    const plan = await http().get('/api/v1/tour/my/plan').set('Cookie', owner.cookie).expect(200);
    expect(plan.body.limits).toMatchObject({ sites: 10, checkpoints: 200, guards: 0, routes: 0, history_days: 365 });
    expect(plan.body.locked).not.toContain('owner_viewer');

    await createSite(owner, 'Site two').expect(201);
    await http()
      .post(`/api/v1/tour/sites/${site}/routes`)
      .set('Cookie', owner.cookie)
      .send({ name: 'กลางคืน', days: [0, 1, 2, 3, 4, 5, 6], every_h: 2, from: '18:00', to: '24:00' })
      .expect(201);
  });
});

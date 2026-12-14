import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';
import { TourDigestService } from '../src/tour/tour-digest.service.js';

// แจ้งว่าเข้าระบบไม่ได้ (D-35 · R1-E11) — public + rate limit · คิวแอดมิน + แจ้งผู้ดูแล · หมายเหตุในสรุปเช้า
describe('Guard tour login help (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  let digest: TourDigestService;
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

  const signupOwner = async (): Promise<{ id: string; phone: string; cookie: string }> => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'login help user', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, phone: p, cookie: cookieOf(res) };
  };
  const makeAdmin = async (): Promise<{ id: string; cookie: string }> => {
    const u = await signupOwner();
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [u.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1,'admin')`, [u.id]);
    return u;
  };
  const siteOwner = async (adminAcct: { cookie: string }): Promise<{ id: string; cookie: string }> => {
    const p = phone();
    await http()
      .post('/api/v1/tour/owner-signup')
      .send({ name: 'Site owner', phone: p, password: 'owner12345', site_name: 'Site A', terms_version: tourTerms })
      .expect(201);
    const list = await http().get('/api/v1/admin/tour/owner-requests').set('Cookie', adminAcct.cookie).expect(200);
    const req = list.body.find((r: { phone: string }) => r.phone === p);
    await http().post(`/api/v1/admin/tour/owner-requests/${req.id}/decide`).set('Cookie', adminAcct.cookie).send({ approve: true }).expect(200);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password: 'owner12345' }).expect(200);
    const cookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: globalTerms }).expect(200);
    return { id: login.body.data.id as string, cookie };
  };
  const createSite = async (owner: { cookie: string }) =>
    (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Warehouse', lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' })
        .expect(201)
    ).body.id as string;
  const inviteGuard = async (owner: { cookie: string }, siteId: string, name: string) => {
    const p = phone();
    const inv = (await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name, phone: p }).expect(201)).body;
    const token = String(inv.url).split('/g/')[1];
    await http()
      .post(`/api/v1/tour/invites/${token}/signup`)
      .send({ name, password: 'guard12345', terms_version: tourTerms })
      .expect(201);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password: 'guard12345' }).expect(200);
    await http().post('/api/v1/me/terms').set('Cookie', cookieOf(login)).send({ terms_version: globalTerms }).expect(200);
    const gl = await http().get('/api/v1/tour/guards').set('Cookie', owner.cookie).expect(200);
    const guard = gl.body.guards.find((g: { phone: string }) => g.phone === p);
    await http().put(`/api/v1/tour/sites/${siteId}/guards`).set('Cookie', owner.cookie).send({ guard_ids: [guard.id] }).expect(200);
    return { id: login.body.data.id as string, phone: p };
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
    digest = app.get(TourDigestService);
    globalTerms = (await http().get('/api/v1/terms/current').expect(200)).body.version;
    tourTerms = (await http().get('/api/v1/terms/current?scope=tour').expect(200)).body.version;
    admin = await makeAdmin();
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('reports a sign-in problem without login (admin + site manager queue) and shows it in the digest', async () => {
    const owner = await siteOwner(admin);
    const site = await createSite(owner);
    const guard = await inviteGuard(owner, site, 'ยามดึก');
    const manager = await signupOwner();
    await pool.query(
      `INSERT INTO app.tour_site_manager_tb (tour_site_id, manager_user_id, owner_user_id, status, decided_date)
       VALUES ($1,$2,$3,'active',now())`,
      [site, manager.id, owner.id],
    );

    const help = await http().post('/api/v1/tour/login-help').send({ phone: guard.phone, site_id: site }).expect(200);
    expect(help.body).toEqual({ ok: true });

    const row = await pool.query<{ kind: string; reason: string; tour_site_id: string; status: string }>(
      `SELECT kind, reason, tour_site_id, status FROM app.tour_reset_request_tb WHERE user_id = $1 ORDER BY created_date DESC LIMIT 1`,
      [guard.id],
    );
    expect(row.rows[0]).toMatchObject({ kind: 'login_help', reason: 'cannot_sign_in', tour_site_id: site, status: 'pending' });

    // แอดมินและผู้ดูแลสถานที่ได้รับแจ้ง
    const notified = async (userId: string) =>
      (
        await pool.query<{ n: string }>(
          `SELECT count(*) AS n FROM app.notification_tb WHERE user_id = $1 AND type = 'tour_reset_request' AND data->>'kind' = 'login_help'`,
          [userId],
        )
      ).rows[0].n;
    expect(Number(await notified(admin.id))).toBeGreaterThanOrEqual(1);
    expect(Number(await notified(manager.id))).toBe(1);

    // คิว D18 แสดงชนิด/เหตุผล/สถานที่
    const queue = await http().get('/api/v1/admin/tour/reset-requests').set('Cookie', admin.cookie).expect(200);
    const mine = (queue.body as { user_id: string; kind: string; site: { id: string } | null }[]).find((r) => r.user_id === guard.id)!;
    expect(mine).toMatchObject({ kind: 'login_help', site: { id: site } });

    // แจ้งซ้ำ → ไม่เพิ่มแถว
    await http().post('/api/v1/tour/login-help').send({ phone: guard.phone, site_id: site }).expect(200);
    const dup = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.tour_reset_request_tb WHERE user_id = $1 AND status = 'pending'`,
      [guard.id],
    );
    expect(Number(dup.rows[0].n)).toBe(1);

    // หมายเหตุในสรุปเช้า (ต้องมีรอบก่อนจึงจะมี summary)
    await pool.query(
      `INSERT INTO app.tour_round_tb (tour_site_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids, scan_count)
       VALUES ($1, now() - interval '2 hours', now() - interval '1 hour', 1, 1, '{}', 1)`,
      [site],
    );
    const summary = await digest.summary(owner.id);
    const siteSummary = summary.sites.find((s) => s.id === site);
    expect(siteSummary?.login_help).toBeGreaterThanOrEqual(1);
    expect(summary.attention).toBeGreaterThanOrEqual(1);
  });

  it('does not reveal whether a phone exists', async () => {
    const before = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM app.tour_reset_request_tb`);
    await http().post('/api/v1/tour/login-help').send({ phone: phone(), site_id: undefined }).expect(200);
    const after = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM app.tour_reset_request_tb`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it('rate limits the public endpoint (5 per 10 minutes)', async () => {
    for (let i = 0; i < 5; i++) {
      await http().post('/api/v1/tour/login-help').send({ phone: phone() }).expect(200);
    }
    const limited = await http().post('/api/v1/tour/login-help').send({ phone: phone() }).expect(429);
    expect(limited.body.code).toBe('RATE_LIMITED');
  });
});

import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// D09 · แอดมินตั้ง/ถอนแพ็กจุดตรวจ Pro ให้นำร่อง + audit log (D-14 · R1-F3)
describe('Admin sets tour Pro plan (e2e)', () => {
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

  const signupOwner = async (): Promise<{ id: string; phone: string; cookie: string }> => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'plan user', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, phone: p, cookie: cookieOf(res) };
  };
  const makeAdmin = async (): Promise<{ id: string; cookie: string }> => {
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

  it('admin assigns tour_pro, sees it on the user, audit is written; revoke returns to free', async () => {
    const owner = await siteOwner();
    const before = await http().get('/api/v1/tour/my/plan').set('Cookie', owner.cookie).expect(200);
    expect(before.body).toMatchObject({ plan_code: 'tour_free', limits: { sites: 1, history_days: 30 } });

    // D09 เห็นแพ็กจุดตรวจปัจจุบันของบัญชี
    const detail = await http().get(`/api/v1/admin/users/${owner.id}`).set('Cookie', admin.cookie).expect(200);
    expect(detail.body.tour_plan?.code).toBe('tour_free');
    expect(detail.body.plan).toBeNull(); // ไม่มีแพ็กตู้

    const set = await http()
      .put(`/api/v1/admin/users/${owner.id}/plan`)
      .set('Cookie', admin.cookie)
      .send({ plan_code: 'tour_pro', note: 'นำร่อง CEO' })
      .expect(200);
    expect(set.body.some((r: { product: string; plan_code: string }) => r.product === 'tour' && r.plan_code === 'tour_pro')).toBe(true);

    const after = await http().get('/api/v1/tour/my/plan').set('Cookie', owner.cookie).expect(200);
    expect(after.body).toMatchObject({ plan_code: 'tour_pro', limits: { sites: 10, checkpoints: 200, guards: 0, routes: 0, history_days: 365 } });
    expect(after.body.locked).not.toContain('owner_viewer');

    // audit log
    const audit = await pool.query<{ action: string; detail: { plan_code: string; product: string } }>(
      `SELECT action, detail FROM app.admin_audit_log_tb
       WHERE actor_user_id = $1 AND subject_kind = 'user' AND subject_id = $2 AND action = 'user.plan.set'
       ORDER BY created_date DESC LIMIT 1`,
      [admin.id, owner.id],
    );
    expect(audit.rows[0]).toMatchObject({ action: 'user.plan.set', detail: { plan_code: 'tour_pro', product: 'tour' } });

    // ถอน Pro → กลับฟรี (มีผลทันทีกับเพดาน)
    await http().put(`/api/v1/admin/users/${owner.id}/plan`).set('Cookie', admin.cookie).send({ plan_code: 'tour_free' }).expect(200);
    const reverted = await http().get('/api/v1/tour/my/plan').set('Cookie', owner.cookie).expect(200);
    expect(reverted.body).toMatchObject({ plan_code: 'tour_free', limits: { sites: 1 } });
  });

  it('refuses to attach a tour plan to an account without the site_owner role', async () => {
    const plain = await signupOwner();
    const res = await http()
      .put(`/api/v1/admin/users/${plain.id}/plan`)
      .set('Cookie', admin.cookie)
      .send({ plan_code: 'tour_pro' })
      .expect(400);
    expect(res.body.code).toBe('NOT_OWNER');
  });
});

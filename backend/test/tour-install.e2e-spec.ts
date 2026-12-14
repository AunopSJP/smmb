import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// โหมดเดินติดตั้ง (D-22 · R1-E10) — QR เปล่า · ผู้ติดตั้งชั่วคราว · ผูกจุดด้วยพิกัดเฉลี่ย
describe('Guard tour install mode (e2e)', () => {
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
      .send({ name: 'install owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, phone: p, cookie: cookieOf(res) };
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
  const createSite = async (owner: { cookie: string }) =>
    (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Warehouse', lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' })
        .expect(201)
    ).body.id as string;

  const inviteGuard = async (owner: { cookie: string }, siteId: string, name: string, password = 'guard12345') => {
    const p = phone();
    const inv = (await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name, phone: p }).expect(201)).body;
    const token = String(inv.url).split('/g/')[1];
    await http()
      .post(`/api/v1/tour/invites/${token}/signup`)
      .send({ name, password, terms_version: tourTerms })
      .expect(201);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password }).expect(200);
    const cookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: globalTerms }).expect(200);
    const gl = await http().get('/api/v1/tour/guards').set('Cookie', owner.cookie).expect(200);
    const guard = gl.body.guards.find((g: { phone: string }) => g.phone === p);
    await http().put(`/api/v1/tour/sites/${siteId}/guards`).set('Cookie', owner.cookie).send({ guard_ids: [guard.id] }).expect(200);
    return { id: login.body.data.id as string, phone: p, cookie };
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
    admin = await signupOwner();
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [admin.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, 'admin')`, [admin.id]);
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('prints blank QR; guard scan before binding is BAD_QR; owner binds with averaged coordinates', async () => {
    const owner = await siteOwner();
    const site = await createSite(owner);
    const guard = await inviteGuard(owner, site, 'ยามติดตั้ง');

    const created = await http().post(`/api/v1/tour/sites/${site}/blank-qr`).set('Cookie', owner.cookie).send({ count: 2 }).expect(201);
    expect(created.body.data).toHaveLength(2);
    expect(created.body.data[0].print_code).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    const blank = created.body.data[0];

    // ยามสแกน QR เปล่า → BAD_QR (ยังไม่ผูก)
    const before = await http().post('/api/v1/tour/scan').set('Cookie', guard.cookie).send({ code: blank.print_code }).expect(201);
    expect(before.body).toMatchObject({ result: 'fail', reason: 'BAD_QR' });

    // เจ้าของผูกจุดด้วยพิกัดเฉลี่ย
    const bound = await http()
      .post('/api/v1/tour/install/bind')
      .set('Cookie', owner.cookie)
      .send({
        code: blank.print_code,
        name: 'ประตูใหญ่',
        samples: [
          { lat: 13.7565, lng: 100.5018, accuracy: 10 },
          { lat: 13.7566, lng: 100.502, accuracy: 20 },
          { lat: 13.7564, lng: 100.5016, accuracy: 30 },
        ],
      })
      .expect(201);
    expect(bound.body.lat).toBeCloseTo(13.7565, 4);
    expect(bound.body.lng).toBeCloseTo(100.5018, 4);
    expect(bound.body.accuracy_m).toBeCloseTo(20, 5);

    const cp = await pool.query<{ lat: number; lng: number; install_accuracy_m: number; is_indoor: boolean }>(
      `SELECT lat, lng, install_accuracy_m, is_indoor FROM app.tour_checkpoint_tb WHERE tour_checkpoint_id = $1`,
      [bound.body.checkpoint_id],
    );
    expect(cp.rows[0]).toMatchObject({ install_accuracy_m: 20, is_indoor: false });

    // ผูกแล้ว ยามสแกนได้ผ่าน
    const after = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guard.cookie)
      .send({ code: blank.print_code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(after.body).toMatchObject({ result: 'pass' });

    // หน้าสรุปการติดตั้ง
    const summary = await http().get(`/api/v1/tour/install/sites/${site}`).set('Cookie', owner.cookie).expect(200);
    expect(summary.body).toMatchObject({ points: 1, points_without_qr: 0, avg_accuracy_m: 20 });
    expect(summary.body.blank_qrs).toHaveLength(1);
  });

  it('a granted installer can bind; revoking or expiry closes access', async () => {
    const owner = await siteOwner();
    const site = await createSite(owner);
    const installer = await inviteGuard(owner, site, 'หัวหน้ายาม');

    const blank = (await http().post(`/api/v1/tour/sites/${site}/blank-qr`).set('Cookie', owner.cookie).send({ count: 2 })).body.data as {
      print_code: string;
    }[];

    const grant = await http()
      .post(`/api/v1/tour/sites/${site}/installers`)
      .set('Cookie', owner.cookie)
      .send({ phone: installer.phone, days: 1 })
      .expect(201);
    expect(grant.body.user_id).toBe(installer.id);

    const grants = await http().get('/api/v1/tour/install/grants').set('Cookie', installer.cookie).expect(200);
    expect(grants.body.data.some((g: { site_id: string; owner: boolean }) => g.site_id === site && g.owner === false)).toBe(true);

    const bound = await http()
      .post('/api/v1/tour/install/bind')
      .set('Cookie', installer.cookie)
      .send({ code: blank[0].print_code, name: 'จุด A', lat: 13.7565, lng: 100.5018, accuracy: 15, is_indoor: true })
      .expect(201);
    expect(bound.body.checkpoint_id).toBeTruthy();

    // ยกเลิกสิทธิ์ → ผูกเพิ่มไม่ได้
    await http().delete(`/api/v1/tour/sites/${site}/installers/${grant.body.id}`).set('Cookie', owner.cookie).expect(200);
    expect((await http().get('/api/v1/tour/install/grants').set('Cookie', installer.cookie).expect(200)).body.data).toEqual([]);
    await http()
      .post('/api/v1/tour/install/bind')
      .set('Cookie', installer.cookie)
      .send({ code: blank[1].print_code, name: 'จุด B', lat: 13.7565, lng: 100.5018 })
      .expect(404);

    // หมดอายุเอง → หายจากรายการ
    const grant2 = await http()
      .post(`/api/v1/tour/sites/${site}/installers`)
      .set('Cookie', owner.cookie)
      .send({ phone: installer.phone, days: 1 })
      .expect(201);
    await pool.query(
      `UPDATE app.tour_installer_grant_tb SET created_date = now() - interval '2 days', expires_date = now() - interval '1 minute'
       WHERE tour_installer_grant_id = $1`,
      [grant2.body.id],
    );
    expect((await http().get('/api/v1/tour/install/grants').set('Cookie', installer.cookie).expect(200)).body.data).toEqual([]);
  });

  it('rejects binding outside the site boundary', async () => {
    const owner = await siteOwner();
    const site = await createSite(owner);
    const blank = (await http().post(`/api/v1/tour/sites/${site}/blank-qr`).set('Cookie', owner.cookie).send({ count: 1 })).body.data[0];
    const bad = await http()
      .post('/api/v1/tour/install/bind')
      .set('Cookie', owner.cookie)
      .send({ code: blank.print_code, name: 'ไกล', lat: 13.9, lng: 100.9 })
      .expect(409);
    expect(bad.body.code).toBe('CHECKPOINT_OUTSIDE_SITE');
  });
});

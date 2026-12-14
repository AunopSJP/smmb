import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// จุดในอาคาร + ธงผิดปกติ (D-18 · R1-E3) — บน Postgres จริง
describe('Guard tour indoor checkpoints & anomaly flag (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 60;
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
      .send({ name: 'indoor owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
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

  const addPoint = async (
    owner: { cookie: string },
    siteId: string,
    body: { name: string; lat: number; lng: number; radius_m?: number; is_indoor?: boolean },
  ) =>
    (await http().post(`/api/v1/tour/sites/${siteId}/checkpoints`).set('Cookie', owner.cookie).send(body).expect(201)).body.id as string;

  const inviteGuard = async (owner: { cookie: string }, siteId: string): Promise<{ cookie: string }> => {
    const p = phone();
    const inv = (await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name: 'Guard', phone: p }).expect(201)).body;
    const token = String(inv.url).split('/g/')[1];
    await http()
      .post(`/api/v1/tour/invites/${token}/signup`)
      .send({ name: 'Guard', password: 'guard12345', terms_version: tourTerms })
      .expect(201);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password: 'guard12345' }).expect(200);
    const cookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: globalTerms }).expect(200);
    const gl = await http().get('/api/v1/tour/guards').set('Cookie', owner.cookie).expect(200);
    const guard = gl.body.guards.find((g: { phone: string }) => g.phone === p);
    await http().put(`/api/v1/tour/sites/${siteId}/guards`).set('Cookie', owner.cookie).send({ guard_ids: [guard.id] }).expect(200);
    return { cookie };
  };

  const qrSheet = async (owner: { cookie: string }, siteId: string) =>
    (await http().get(`/api/v1/tour/sites/${siteId}/qr-sheet`).set('Cookie', owner.cookie).expect(200)).body
      .checkpoints as { id: string; print_code: string }[];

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

  it('indoor point passes without coordinates as pass_no_gps and counts as done', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const indoorId = await addPoint(owner, siteId, { name: 'ห้องเซิร์ฟเวอร์', lat: 13.7565, lng: 100.5018, is_indoor: true });
    const outdoorId = await addPoint(owner, siteId, { name: 'ประตู', lat: 13.7566, lng: 100.5019, radius_m: 30 });

    // เจ้าของเห็นธง "จุดในอาคาร"
    const detail = await http().get(`/api/v1/tour/sites/${siteId}`).set('Cookie', owner.cookie).expect(200);
    expect(detail.body.checkpoints.find((c: { id: string }) => c.id === indoorId).is_indoor).toBe(true);
    expect(detail.body.checkpoints.find((c: { id: string }) => c.id === outdoorId).is_indoor).toBe(false);

    const guard = await inviteGuard(owner, siteId);
    const codes = await qrSheet(owner, siteId);
    const codeOf = (id: string) => codes.find((c) => c.id === id)!.print_code;

    const indoor = await http().post('/api/v1/tour/scan').set('Cookie', guard.cookie).send({ code: codeOf(indoorId) }).expect(201);
    expect(indoor.body).toMatchObject({ result: 'pass_no_gps', reason: null, progress: { done: 1, total: 2 }, anomaly_flag: false });
    expect(indoor.body.distance_site_m).toBeNull();

    // จุดปกติไม่มีพิกัดยังไม่ผ่าน
    const outdoor = await http().post('/api/v1/tour/scan').set('Cookie', guard.cookie).send({ code: codeOf(outdoorId) }).expect(201);
    expect(outdoor.body).toMatchObject({ result: 'fail', reason: 'NO_LOCATION' });

    // ซ้ำในรอบของจุดในอาคาร → pass_no_gps + REPEAT (นับเป็นผ่านแล้ว)
    const repeat = await http().post('/api/v1/tour/scan').set('Cookie', guard.cookie).send({ code: codeOf(indoorId) }).expect(201);
    expect(repeat.body).toMatchObject({ result: 'pass_no_gps', reason: 'REPEAT' });

    // ประวัติของเจ้าของเห็นผลแบบไม่มีพิกัดยืนยัน
    const logs = await http().get(`/api/v1/tour/sites/${siteId}/logs?tab=scans`).set('Cookie', owner.cookie).expect(200);
    expect(logs.body.data[0]).toMatchObject({ result: 'pass_no_gps', anomaly_flag: false });
  });

  it('flags a suspicious jump between two far points scanned within seconds', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    // ~170 ม. ระหว่างสองจุด (ทั้งคู่อยู่ในรัศมีสถานที่ 300 ม.)
    const a = await addPoint(owner, siteId, { name: 'A', lat: 13.7565, lng: 100.5018, radius_m: 30 });
    const b = await addPoint(owner, siteId, { name: 'B', lat: 13.7580, lng: 100.5018, radius_m: 30 });

    const guard = await inviteGuard(owner, siteId);
    const codes = await qrSheet(owner, siteId);
    const codeOf = (id: string) => codes.find((c) => c.id === id)!.print_code;

    const first = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guard.cookie)
      .send({ code: codeOf(a), lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(first.body).toMatchObject({ result: 'pass', anomaly_flag: false });

    const second = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guard.cookie)
      .send({ code: codeOf(b), lat: 13.7580, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(second.body).toMatchObject({ result: 'pass', anomaly_flag: true });

    // ธงถูกบันทึกใน log (เจ้าของเห็นในประวัติ)
    const logs = await http().get(`/api/v1/tour/sites/${siteId}/logs?tab=scans`).set('Cookie', owner.cookie).expect(200);
    const flagged = logs.body.data.filter((r: { anomaly_flag: boolean }) => r.anomaly_flag);
    expect(flagged).toHaveLength(1);
  });
});

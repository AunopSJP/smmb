import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// เครื่องกลางของจุดตรวจ (D-19 · R1-E4) — แตะชื่อยาม + รหัส · session 12 ชม.
describe('Guard tour shared device (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 80;
  const phone = () => `06${run}${seq++}`;
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  const cookieHeader = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!;
  let globalTerms: string;
  let tourTerms: string;
  let admin: { id: string; cookie: string };
  const DEVICE_PREFIX = `test-device-${run}`;
  let DEVICE = '';
  const pickDevice = (tag: string) => (DEVICE = `${DEVICE_PREFIX}-${tag}`);

  const signupOwner = async (): Promise<{ id: string; phone: string; cookie: string }> => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'device owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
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

  const addPoint = async (owner: { cookie: string }, siteId: string, name: string) =>
    (
      await http()
        .post(`/api/v1/tour/sites/${siteId}/checkpoints`)
        .set('Cookie', owner.cookie)
        .send({ name, lat: 13.7565, lng: 100.5018, radius_m: 30 })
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
    await http().post('/api/v1/me/terms').set('Cookie', cookieOf(login)).send({ terms_version: globalTerms }).expect(200);
    const gl = await http().get('/api/v1/tour/guards').set('Cookie', owner.cookie).expect(200);
    const guard = gl.body.guards.find((g: { phone: string }) => g.phone === p);
    return { id: login.body.data.id as string, guardId: guard.id as string, name, password };
  };

  const assignGuards = async (owner: { cookie: string }, siteId: string, guardIds: string[]) => {
    await http().put(`/api/v1/tour/sites/${siteId}/guards`).set('Cookie', owner.cookie).send({ guard_ids: guardIds }).expect(200);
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

  it('owner enables + binds a device; guards appear by name; shared login is a 12h session', async () => {
    pickDevice('a');
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const g1 = await inviteGuard(owner, siteId, 'ยามหนึ่ง');
    const g2 = await inviteGuard(owner, siteId, 'ยามสอง');
    await assignGuards(owner, siteId, [g1.guardId, g2.guardId]);

    // ยังไม่ผูกเครื่อง → context 404
    await http().get('/api/v1/tour/shared-device/context').set('X-Device-Id', DEVICE).expect(404);

    // เปิดเครื่องกลาง + ผูกเครื่องนี้
    const toggle = await http()
      .put(`/api/v1/tour/sites/${siteId}/shared-device`)
      .set('Cookie', owner.cookie)
      .send({ enabled: true })
      .expect(200);
    expect(toggle.body).toMatchObject({ ok: true, enabled: true });
    const bind = await http()
      .post(`/api/v1/tour/sites/${siteId}/shared-device/bind`)
      .set('Cookie', owner.cookie)
      .set('X-Device-Id', DEVICE)
      .send({ label: 'แท็บเล็ตหน้าประตู' })
      .expect(201);
    expect(bind.body.id).toBeTruthy();

    const devices = await http().get(`/api/v1/tour/sites/${siteId}/shared-device`).set('Cookie', owner.cookie).expect(200);
    expect(devices.body.enabled).toBe(true);
    expect(devices.body.devices).toHaveLength(1);
    expect(devices.body.devices[0].label).toBe('แท็บเล็ตหน้าประตู');

    // หน้า login เครื่องกลางเห็นชื่อยาม (ไม่เห็นเบอร์)
    const ctx = await http().get('/api/v1/tour/shared-device/context').set('X-Device-Id', DEVICE).expect(200);
    expect(ctx.body.site.id).toBe(siteId);
    expect(ctx.body.guards.map((g: { id: string }) => g.id).sort()).toEqual([g1.id, g2.id].sort());
    expect(Object.keys(ctx.body.guards[0]).sort()).toEqual(['id', 'name']);

    // ต้องมี X-Device-Id
    const noDevice = await http().post('/api/v1/tour/shared-device/signin').send({ guard_user_id: g1.id, password: g1.password }).expect(400);
    expect(noDevice.body.code).toBe('DEVICE_ID_REQUIRED');
    // รหัสผิด
    const bad = await http()
      .post('/api/v1/tour/shared-device/signin')
      .set('X-Device-Id', DEVICE)
      .send({ guard_user_id: g1.id, password: 'wrong-pass' })
      .expect(401);
    expect(bad.body.code).toBe('INVALID_CREDENTIALS');

    const login = await http()
      .post('/api/v1/tour/shared-device/signin')
      .set('X-Device-Id', DEVICE)
      .send({ guard_user_id: g1.id, password: g1.password })
      .expect(200);
    expect(login.body).toMatchObject({ ok: true, data: { id: g1.id, shared_device: true } });
    const cookie = cookieOf(login);
    expect(cookieHeader(login)).toContain('Max-Age=43200');

    // session 12 ชม. · shared_device = true
    const sess = await pool.query<{ shared_device: boolean; hours: string }>(
      `SELECT shared_device, extract(epoch FROM (expire_date - now())) / 3600 AS hours
       FROM app.session_tb WHERE user_id = $1 AND revoked_date IS NULL ORDER BY created_date DESC LIMIT 1`,
      [g1.id],
    );
    expect(sess.rows[0].shared_device).toBe(true);
    expect(Number(sess.rows[0].hours)).toBeGreaterThan(11.5);
    expect(Number(sess.rows[0].hours)).toBeLessThan(12.5);

    // สแกนได้และลงชื่อยามคนนี้
    const cp = await addPoint(owner, siteId, 'Gate');
    const sheet = await http().get(`/api/v1/tour/sites/${siteId}/qr-sheet`).set('Cookie', owner.cookie).expect(200);
    const code = sheet.body.checkpoints.find((c: { id: string }) => c.id === cp).print_code;
    await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', cookie)
      .send({ code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    const scan = await pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.tour_scan_log_tb WHERE tour_site_id = $1 ORDER BY created_date DESC LIMIT 1`,
      [siteId],
    );
    expect(scan.rows[0].user_id).toBe(g1.id);
  });

  it('switches users on the same device and ends the shared session after 12h idle', async () => {
    pickDevice('b');
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const g1 = await inviteGuard(owner, siteId, 'ยาม ก');
    const g2 = await inviteGuard(owner, siteId, 'ยาม ข');
    await assignGuards(owner, siteId, [g1.guardId, g2.guardId]);
    await http().put(`/api/v1/tour/sites/${siteId}/shared-device`).set('Cookie', owner.cookie).send({ enabled: true }).expect(200);
    await http().post(`/api/v1/tour/sites/${siteId}/shared-device/bind`).set('Cookie', owner.cookie).set('X-Device-Id', DEVICE).send({}).expect(201);

    const first = await http()
      .post('/api/v1/tour/shared-device/signin')
      .set('X-Device-Id', DEVICE)
      .send({ guard_user_id: g1.id, password: g1.password })
      .expect(200);
    // "เปลี่ยนผู้ใช้" = ออกจากระบบเครื่องกลางแล้วล็อกอินคนถัดไป
    await http().post('/api/v1/auth/signout').set('Cookie', cookieOf(first)).expect(200);
    const second = await http()
      .post('/api/v1/tour/shared-device/signin')
      .set('X-Device-Id', DEVICE)
      .send({ guard_user_id: g2.id, password: g2.password })
      .expect(200);
    expect(second.body.data.id).toBe(g2.id);

    // ผ่านไปเกิน 12 ชม. (จำลอง) → session ใช้ไม่ได้
    await pool.query(
      `UPDATE app.session_tb SET last_seen_date = now() - interval '13 hours', expire_date = now() - interval '1 minute'
       WHERE user_id = $1 AND revoked_date IS NULL`,
      [g2.id],
    );
    const expired = await http().get('/api/v1/auth/verify').set('Cookie', cookieOf(second)).expect(401);
    expect(expired.body.code).toBe('SESSION_EXPIRED');
  });

  it('disabling shared device unbinds devices and closes the login shortcut', async () => {
    pickDevice('c');
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const g = await inviteGuard(owner, siteId, 'ยาม ค');
    await assignGuards(owner, siteId, [g.guardId]);

    // ผูกก่อนเปิด → 409
    const early = await http()
      .post(`/api/v1/tour/sites/${siteId}/shared-device/bind`)
      .set('Cookie', owner.cookie)
      .set('X-Device-Id', DEVICE)
      .send({})
      .expect(409);
    expect(early.body.code).toBe('SHARED_DEVICE_DISABLED');

    await http().put(`/api/v1/tour/sites/${siteId}/shared-device`).set('Cookie', owner.cookie).send({ enabled: true }).expect(200);
    await http().post(`/api/v1/tour/sites/${siteId}/shared-device/bind`).set('Cookie', owner.cookie).set('X-Device-Id', DEVICE).send({}).expect(201);
    await http().get('/api/v1/tour/shared-device/context').set('X-Device-Id', DEVICE).expect(200);

    await http().put(`/api/v1/tour/sites/${siteId}/shared-device`).set('Cookie', owner.cookie).send({ enabled: false }).expect(200);
    await http().get('/api/v1/tour/shared-device/context').set('X-Device-Id', DEVICE).expect(404);
    const list = await http().get(`/api/v1/tour/sites/${siteId}/shared-device`).set('Cookie', owner.cookie).expect(200);
    expect(list.body.devices).toEqual([]);
  });

  it('ending a shift revokes only the shared-device session', async () => {
    pickDevice('d');
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const g = await inviteGuard(owner, siteId, 'ยาม ง');
    await assignGuards(owner, siteId, [g.guardId]);
    await http().put(`/api/v1/tour/sites/${siteId}/shared-device`).set('Cookie', owner.cookie).send({ enabled: true }).expect(200);
    await http().post(`/api/v1/tour/sites/${siteId}/shared-device/bind`).set('Cookie', owner.cookie).set('X-Device-Id', DEVICE).send({}).expect(201);

    // มือถือส่วนตัวของยาม (คนละ session)
    const personal = await http().post('/api/v1/auth/signin').send({ phone: (await pool.query<{ phone: string }>(
      `SELECT phone FROM app.user_tb WHERE user_id = $1`, [g.id],
    )).rows[0].phone, password: g.password }).expect(200);

    const shared = await http()
      .post('/api/v1/tour/shared-device/signin')
      .set('X-Device-Id', DEVICE)
      .send({ guard_user_id: g.id, password: g.password })
      .expect(200);
    const sharedCookie = cookieOf(shared);

    await http().post('/api/v1/tour/my/shift/start').set('Cookie', sharedCookie).send({ site_id: siteId }).expect(201);
    await http().post('/api/v1/tour/my/shift/end').set('Cookie', sharedCookie).expect(200);

    // session เครื่องกลางถูกตัดทันที · มือถือส่วนตัวยังใช้ได้
    await http().get('/api/v1/auth/verify').set('Cookie', sharedCookie).expect(401);
    await http().get('/api/v1/auth/verify').set('Cookie', cookieOf(personal)).expect(200);
  });
});

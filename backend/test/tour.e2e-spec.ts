import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// แพ็กเกจจุดตรวจ (api.md §16) — สมัคร/อนุมัติ · ลิงก์คำชวน · ตัดสินการสแกน · ความเป็นส่วนตัว · ลบบัญชี
describe('Guard tour (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  let globalTerms: string;
  let tourTerms: string;
  const run = String(Date.now()).slice(-6);
  let seq = 10;
  const http = () => request(app.getHttpServer());
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  const phone = () => `06${run}${seq++}`;
  interface Acct { id: string; phone: string; cookie: string }

  const signupOwner = async (): Promise<Acct> => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'เจ้าของ', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, phone: p, cookie: cookieOf(res) };
  };
  let admin: Acct;

  /** เจ้าของสถานที่: สมัครเอง → แอดมินอนุมัติ → ล็อกอิน → ยอมรับข้อตกลงกลาง */
  const siteOwner = async (): Promise<Acct> => {
    const p = phone();
    await http()
      .post('/api/v1/tour/owner-signup')
      .send({ name: 'Site owner', phone: p, password: 'owner12345', site_name: 'Site A', terms_version: tourTerms })
      .expect(201);
    const list = await http().get('/api/v1/admin/tour/owner-requests').set('Cookie', admin.cookie).expect(200);
    const req = list.body.find((r: { phone: string }) => r.phone === p);
    expect(req).toBeTruthy();
    await http()
      .post(`/api/v1/admin/tour/owner-requests/${req.id}/decide`)
      .set('Cookie', admin.cookie)
      .send({ approve: true })
      .expect(200);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password: 'owner12345' }).expect(200);
    const cookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: globalTerms }).expect(200);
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

  it('site owner signs up, waits for approval, then sees an empty site list', async () => {
    const owner = await siteOwner();
    const me = await http().get('/api/v1/me').set('Cookie', owner.cookie).expect(200);
    expect(me.body.roles).toContain('site_owner');
    expect(me.body.terms_tour_required).toBe(false);
    const sites = await http().get('/api/v1/tour/sites').set('Cookie', owner.cookie).expect(200);
    expect(sites.body).toEqual([]);
    const req = await http().get('/api/v1/tour/me/owner-request').set('Cookie', owner.cookie).expect(200);
    expect(req.body).toMatchObject({ status: 'approved', site_name: 'Site A' });
    expect(req.body.created_at).toBeTruthy();
  });

  it('invite link → guard sets a password → owner assigns a site → scan pass / repeat / outside', async () => {
    const owner = await siteOwner();
    const site = (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Warehouse', lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' })
        .expect(201)
    ).body;
    const cp = (
      await http()
        .post(`/api/v1/tour/sites/${site.id}/checkpoints`)
        .set('Cookie', owner.cookie)
        .send({ name: 'Gate', lat: 13.7565, lng: 100.5018, radius_m: 30 })
        .expect(201)
    ).body;
    const sheet = await http().get(`/api/v1/tour/sites/${site.id}/qr-sheet`).set('Cookie', owner.cookie).expect(200);
    const qr = sheet.body.checkpoints.find((c: { id: string }) => c.id === cp.id);

    const guardPhone = phone();
    const inv = await http()
      .post('/api/v1/tour/guards')
      .set('Cookie', owner.cookie)
      .send({ name: 'Guard One', phone: guardPhone })
      .expect(201);
    expect(inv.body.kind).toBe('link');
    const token = String(inv.body.url).split('/g/')[1];
    const info = await http().get(`/api/v1/tour/invites/${token}`).expect(200);
    expect(info.body.owner_name).toBeTruthy();
    expect(info.body.phone_masked).not.toContain(guardPhone);

    await http()
      .post(`/api/v1/tour/invites/${token}/signup`)
      .send({ name: 'Guard One', password: 'guard12345', terms_version: tourTerms })
      .expect(201);
    const login = await http().post('/api/v1/auth/signin').send({ phone: guardPhone, password: 'guard12345' }).expect(200);
    const guardCookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', guardCookie).send({ terms_version: globalTerms }).expect(200);

    // ก่อนมอบหมายสถานที่ → ยามยังไม่เห็น
    expect((await http().get('/api/v1/tour/my/sites').set('Cookie', guardCookie).expect(200)).body).toEqual([]);

    const gl = await http().get('/api/v1/tour/guards').set('Cookie', owner.cookie).expect(200);
    const guard = gl.body.guards.find((g: { phone: string }) => g.phone === guardPhone);
    expect(guard).toBeTruthy();
    await http()
      .put(`/api/v1/tour/sites/${site.id}/guards`)
      .set('Cookie', owner.cookie)
      .send({ guard_ids: [guard.id] })
      .expect(200);
    const mine = await http().get('/api/v1/tour/my/sites').set('Cookie', guardCookie).expect(200);
    expect(mine.body.map((s: { id: string }) => s.id)).toEqual([site.id]);
    expect(mine.body[0].owner_name).toBeTruthy();
    expect(mine.body[0].pending_checkpoints).toEqual([
      { id: cp.id, name: 'Gate', lat: 13.7565, lng: 100.5018, status: 'todo' },
    ]);
    const owners = await http().get('/api/v1/tour/my/owners').set('Cookie', guardCookie).expect(200);
    expect(owners.body[0].sites).toEqual([{ id: site.id, name: 'Warehouse' }]);

    const pass = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guardCookie)
      .send({ code: qr.print_code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(pass.body).toMatchObject({ result: 'pass', reason: null, progress: { done: 1, total: 1 } });
    expect(pass.body).toHaveProperty('next_round');
    const detail = await http().get(`/api/v1/tour/my/sites/${site.id}`).set('Cookie', guardCookie).expect(200);
    expect(detail.body.owner_name).toBeTruthy();
    expect(detail.body.checkpoints[0].last_scan_at).toBeTruthy();
    const afterPass = await http().get('/api/v1/tour/my/sites').set('Cookie', guardCookie).expect(200);
    expect(afterPass.body[0].pending_checkpoints).toEqual([]);

    const repeat = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guardCookie)
      .send({ code: qr.print_code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(repeat.body).toMatchObject({ result: 'pass', reason: 'REPEAT' });

    const far = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guardCookie)
      .send({ code: qr.print_code, lat: 13.9, lng: 100.9, accuracy: 10 })
      .expect(201);
    expect(far.body).toMatchObject({ result: 'fail', reason: 'OUT_OF_SITE' });
    expect(far.body.site_name).toBeTruthy();

    // ไม่ใช่ยามของสถานที่นี้ → ไม่บอกชื่อสถานที่/จุด
    const stranger = await siteOwner();
    const notMine = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', stranger.cookie)
      .send({ code: qr.print_code, lat: 13.7565, lng: 100.5018, accuracy: 8 });
    // เจ้าของสถานที่ไม่มีบทบาท guard → 404 จาก RequireRole
    expect([403, 404]).toContain(notMine.status);
  });

  it('reports a problem and owner gets it without guard coordinates', async () => {
    const owner = await siteOwner();
    const site = (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Site B', lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' })
        .expect(201)
    ).body;
    const cp = (
      await http()
        .post(`/api/v1/tour/sites/${site.id}/checkpoints`)
        .set('Cookie', owner.cookie)
        .send({ name: 'Gate', lat: 13.7565, lng: 100.5018, radius_m: 30 })
        .expect(201)
    ).body;
    const qr = (await http().get(`/api/v1/tour/sites/${site.id}/qr-sheet`).set('Cookie', owner.cookie).expect(200)).body.checkpoints.find(
      (c: { id: string }) => c.id === cp.id,
    );
    const guardPhone = phone();
    const inv = (
      await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name: 'Guard Two', phone: guardPhone }).expect(201)
    ).body;
    const token = String(inv.url).split('/g/')[1];
    await http()
      .post(`/api/v1/tour/invites/${token}/signup`)
      .send({ name: 'Guard Two', password: 'guard12345', terms_version: tourTerms })
      .expect(201);
    const login = await http().post('/api/v1/auth/signin').send({ phone: guardPhone, password: 'guard12345' }).expect(200);
    const guardCookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', guardCookie).send({ terms_version: globalTerms }).expect(200);
    const gl = await http().get('/api/v1/tour/guards').set('Cookie', owner.cookie).expect(200);
    const guard = gl.body.guards.find((g: { phone: string }) => g.phone === guardPhone);
    await http().put(`/api/v1/tour/sites/${site.id}/guards`).set('Cookie', owner.cookie).send({ guard_ids: [guard.id] }).expect(200);

    const scan = (
      await http()
        .post('/api/v1/tour/scan')
        .set('Cookie', guardCookie)
        .send({ code: qr.print_code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
        .expect(201)
    ).body;
    await http()
      .post(`/api/v1/tour/scans/${scan.id}/issue`)
      .set('Cookie', guardCookie)
      .send({ note: 'ประตูชำรุด' })
      .expect(201);

    const issues = await http().get(`/api/v1/tour/sites/${site.id}/logs?tab=issues`).set('Cookie', owner.cookie).expect(200);
    expect(issues.body.data).toHaveLength(1);
    expect(issues.body.data[0].note).toBe('ประตูชำรุด');
    for (const key of ['lat', 'lng', 'accuracy', 'accuracy_m']) expect(issues.body.data[0]).not.toHaveProperty(key);

    const scans = await http().get(`/api/v1/tour/sites/${site.id}/logs?tab=scans`).set('Cookie', owner.cookie).expect(200);
    for (const key of ['lat', 'lng', 'accuracy', 'accuracy_m']) expect(scans.body.data[0]).not.toHaveProperty(key);
    expect(scans.body.data[0].distance_point_m).toBeTypeOf('number');

    const preview = await http().get('/api/v1/me/delete-preview').set('Cookie', owner.cookie).expect(200);
    expect(preview.body.blockers.map((b: { code: string }) => b.code)).toContain('TOUR_SITES');
  });

  it('rejects a stale QR and keeps an append-only scan log', async () => {
    const owner = await siteOwner();
    const site = (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Site C', lat: 13.7563, lng: 100.5018, radius_m: 300 })
        .expect(201)
    ).body;
    const cp = (
      await http()
        .post(`/api/v1/tour/sites/${site.id}/checkpoints`)
        .set('Cookie', owner.cookie)
        .send({ name: 'Gate', lat: 13.7565, lng: 100.5018, radius_m: 30 })
        .expect(201)
    ).body;
    const oldQr = (await http().get(`/api/v1/tour/sites/${site.id}/qr-sheet`).set('Cookie', owner.cookie).expect(200)).body.checkpoints.find(
      (c: { id: string }) => c.id === cp.id,
    );
    await http().post(`/api/v1/tour/checkpoints/${cp.id}/reissue`).set('Cookie', owner.cookie).expect(201);

    const guardPhone = phone();
    const inv = (
      await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name: 'Guard Three', phone: guardPhone }).expect(201)
    ).body;
    const token = String(inv.url).split('/g/')[1];
    await http()
      .post(`/api/v1/tour/invites/${token}/signup`)
      .send({ name: 'Guard Three', password: 'guard12345', terms_version: tourTerms })
      .expect(201);
    const login = await http().post('/api/v1/auth/signin').send({ phone: guardPhone, password: 'guard12345' }).expect(200);
    const guardCookie = cookieOf(login);
    await http().post('/api/v1/me/terms').set('Cookie', guardCookie).send({ terms_version: globalTerms }).expect(200);
    const gl = await http().get('/api/v1/tour/guards').set('Cookie', owner.cookie).expect(200);
    const guard = gl.body.guards.find((g: { phone: string }) => g.phone === guardPhone);
    await http().put(`/api/v1/tour/sites/${site.id}/guards`).set('Cookie', owner.cookie).send({ guard_ids: [guard.id] }).expect(200);

    const stale = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guardCookie)
      .send({ qr_text: `/p/${oldQr.url.split('/p/')[1]}`, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(stale.body).toMatchObject({ result: 'fail', reason: 'OLD_QR' });

    await expect(pool.query(`UPDATE app.tour_scan_log_tb SET result = 'pass'`)).rejects.toThrow(/append-only/);
  });

  it('D-11: a guard invite can carry an agency group code and joins that agency as pending', async () => {
    const group = await pool.query<{ group_code: string }>(
      `SELECT group_code FROM app.agency_tb WHERE status = 'approved' AND group_code IS NOT NULL LIMIT 1`,
    );
    expect(group.rows[0]).toBeTruthy();
    const owner = await siteOwner();
    const guardPhone = phone();
    const inv = await http()
      .post('/api/v1/tour/guards')
      .set('Cookie', owner.cookie)
      .send({ name: 'Guard D11', phone: guardPhone, group_code: group.rows[0].group_code })
      .expect(201);
    const token = String(inv.body.url).split('/g/')[1];
    await http().post(`/api/v1/tour/invites/${token}/signup`).send({ name: 'Guard D11', password: 'guard12345', terms_version: tourTerms }).expect(201);
    const member = await pool.query<{ status: string }>(
      `SELECT m.status FROM app.agency_member_tb m JOIN app.user_tb u ON u.user_id = m.user_id WHERE u.phone = $1`,
      [guardPhone],
    );
    expect(member.rows[0]?.status).toBe('pending');
  });
});

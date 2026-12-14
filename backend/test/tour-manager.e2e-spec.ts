import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// ผู้ดูแลสถานที่ (D-34 · R1-E6) — ลิงก์คำชวนแบบยาม · ดูได้อย่างเดียว · เห็นเฉพาะสถานที่ของตัวเอง
describe('Guard tour site manager (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 20;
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
      .send({ name: 'manager owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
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

  const createSite = async (owner: { cookie: string }, name = 'Warehouse') =>
    (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name, lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' })
        .expect(201)
    ).body.id as string;

  const inviteManager = async (owner: { cookie: string }, siteId: string, name: string, invitePhone: string) =>
    (await http().post(`/api/v1/tour/sites/${siteId}/managers`).set('Cookie', owner.cookie).send({ name, phone: invitePhone }).expect(201))
      .body as { id: string; kind: string; url: string; expires_at: string };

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

  it('invite link → new account → manager sees only their site, read-only, no raw scan coordinates', async () => {
    const owner = await siteOwner();
    const siteA = await createSite(owner, 'Site A');
    const other = await siteOwner();
    const siteB = await createSite(other, 'Site B');
    const managerPhone = phone();
    const inv = await inviteManager(owner, siteA, 'ผู้จัดการ A', managerPhone);
    expect(inv.kind).toBe('link');
    const token = inv.url.split('/mi/')[1];

    const info = await http().get(`/api/v1/tour/manager-invites/${token}`).expect(200);
    expect(info.body).toMatchObject({ site_name: 'Site A', manager_name: 'ผู้จัดการ A', status: 'pending', existing_account: false });
    expect(info.body.phone_masked).not.toContain(managerPhone);

    await http()
      .post(`/api/v1/tour/manager-invites/${token}/signup`)
      .send({ name: 'ผู้จัดการ A', password: 'manager12345', terms_version: tourTerms })
      .expect(201);
    const login = await http().post('/api/v1/auth/signin').send({ phone: managerPhone, password: 'manager12345' }).expect(200);
    const cookie = cookieOf(login);
    expect(login.body.data.roles).toContain('tour_manager');
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: globalTerms }).expect(200);

    const sites = await http().get('/api/v1/tour/my/managed-sites').set('Cookie', cookie).expect(200);
    expect(sites.body.map((s: { id: string }) => s.id)).toEqual([siteA]);

    const detail = await http().get(`/api/v1/tour/my/managed-sites/${siteA}`).set('Cookie', cookie).expect(200);
    expect(detail.body.site.id).toBe(siteA);
    expect(Array.isArray(detail.body.checkpoints)).toBe(true);

    // อ่านบันทึกได้ แต่ไม่มีพิกัดดิบของการสแกน
    const logs = await http().get(`/api/v1/tour/my/managed-sites/${siteA}/logs?tab=scans`).set('Cookie', cookie).expect(200);
    for (const row of logs.body.data) {
      expect(row).not.toHaveProperty('lat');
      expect(row).not.toHaveProperty('lng');
      expect(row).not.toHaveProperty('accuracy');
    }

    // สถานที่ของคนอื่น → 404
    await http().get(`/api/v1/tour/my/managed-sites/${siteB}`).set('Cookie', cookie).expect(404);
    await http().get(`/api/v1/tour/my/managed-sites/${siteB}/logs?tab=rounds`).set('Cookie', cookie).expect(404);

    // แก้ไขไม่ได้ (route ของเจ้าของไม่ผ่าน) — 1 คน/สถานที่
    const write = await http()
      .post(`/api/v1/tour/sites/${siteA}/checkpoints`)
      .set('Cookie', cookie)
      .send({ name: 'x', lat: 13.7565, lng: 100.5018 });
    expect([403, 404]).toContain(write.status);
    await http()
      .post(`/api/v1/tour/sites/${siteA}/managers`)
      .set('Cookie', owner.cookie)
      .send({ name: 'คนที่สอง', phone: phone() })
      .expect(409);

    const ownerList = await http().get(`/api/v1/tour/sites/${siteA}/managers`).set('Cookie', owner.cookie).expect(200);
    expect(ownerList.body.managers).toHaveLength(1);
    expect(ownerList.body.managers[0].name).toBe('ผู้จัดการ A');
  });

  it('an existing account accepts the invite; another phone cannot', async () => {
    const owner = await siteOwner();
    const site = await createSite(owner);
    const existing = await signupOwner();
    const inv = await inviteManager(owner, site, 'ผู้ดูแลเดิม', existing.phone);
    const token = inv.url.split('/mi/')[1];

    expect((await http().get(`/api/v1/tour/manager-invites/${token}`).expect(200)).body.existing_account).toBe(true);

    const stranger = await signupOwner();
    const mismatch = await http()
      .post(`/api/v1/tour/manager-invites/${token}/accept`)
      .set('Cookie', stranger.cookie)
      .send({ terms_version: tourTerms })
      .expect(403);
    expect(mismatch.body.code).toBe('PHONE_MISMATCH');

    await http()
      .post(`/api/v1/tour/manager-invites/${token}/accept`)
      .set('Cookie', existing.cookie)
      .send({ terms_version: tourTerms })
      .expect(200);
    const me = await http().get('/api/v1/me').set('Cookie', existing.cookie).expect(200);
    expect(me.body.roles).toContain('tour_manager');
    const sites = await http().get('/api/v1/tour/my/managed-sites').set('Cookie', existing.cookie).expect(200);
    expect(sites.body.map((s: { id: string }) => s.id)).toEqual([site]);
  });

  it('keeps per-site notification settings (defaults + update)', async () => {
    const owner = await siteOwner();
    const site = await createSite(owner);
    const defaults = await http().get(`/api/v1/tour/sites/${site}/notify-settings`).set('Cookie', owner.cookie).expect(200);
    expect(defaults.body).toMatchObject({
      urgent_to_manager: true,
      owner_daily_digest: true,
      owner_urgent_after_consecutive_missed: 2,
      quiet_from: '22:00',
      quiet_to: '06:00',
      digest_time: '07:00',
      digest_enabled: true,
    });

    const updated = await http()
      .put(`/api/v1/tour/sites/${site}/notify-settings`)
      .set('Cookie', owner.cookie)
      .send({ urgent_to_manager: false, owner_urgent_after_consecutive_missed: 3 })
      .expect(200);
    expect(updated.body).toMatchObject({ urgent_to_manager: false, owner_daily_digest: true, owner_urgent_after_consecutive_missed: 3 });
    expect(
      (await http().get(`/api/v1/tour/sites/${site}/notify-settings`).set('Cookie', owner.cookie).expect(200)).body,
    ).toMatchObject({ urgent_to_manager: false, owner_daily_digest: true, owner_urgent_after_consecutive_missed: 3 });
  });
});

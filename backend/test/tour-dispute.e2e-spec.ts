import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// โต้แย้งจุดพลาด + บันทึกการเปิดสรุปเช้า (D-41 · R1-E14a)
describe('Guard tour disputes (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  let globalTerms: string;
  let tourTerms: string;
  const run = String(Date.now()).slice(-6);
  let seq = 40;
  const http = () => request(app.getHttpServer());
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  const phone = () => `08${run}${seq++}`;
  let admin: { id: string; cookie: string };

  const signupOwner = async (): Promise<{ id: string; phone: string; cookie: string }> => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, phone: p, cookie: cookieOf(res) };
  };

  const siteOwner = async (): Promise<{ id: string; cookie: string }> => {
    const p = phone();
    await http()
      .post('/api/v1/tour/owner-signup')
      .send({ name: 'Site owner', phone: p, password: 'owner12345', site_name: 'Site', terms_version: tourTerms })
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

  const addPoint = async (owner: { cookie: string }, siteId: string) =>
    (
      await http()
        .post(`/api/v1/tour/sites/${siteId}/checkpoints`)
        .set('Cookie', owner.cookie)
        .send({ name: 'Gate', lat: 13.7565, lng: 100.5018, radius_m: 30 })
        .expect(201)
    ).body.id as string;

  /** ใส่รอบที่จบแล้วโดยตรง (ย้อนหลัง) — หลีกเลี่ยงการรอรอบจริง */
  const insertRound = async (siteId: string, missed: string[], endedHoursAgo: number): Promise<string> => {
    const { rows } = await pool.query<{ tour_round_id: string }>(
      `INSERT INTO app.tour_round_tb (tour_site_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids)
       VALUES ($1, now() - make_interval(hours => $3) - interval '1 hour', now() - make_interval(hours => $3), $4, 0, $2::uuid[])
       RETURNING tour_round_id`,
      [siteId, missed, endedHoursAgo, missed.length],
    );
    return String(rows[0].tour_round_id);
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

  it('owner disputes a missed round, owner decides once, and logs show it', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const cp = await addPoint(owner, siteId);
    const roundId = await insertRound(siteId, [cp], 2);

    const created = await http()
      .post(`/api/v1/tour/rounds/${roundId}/disputes`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'ยามเดินไปแล้วแต่สแกนไม่ติด' })
      .expect(201);
    expect(created.body).toMatchObject({ status: 'open', round_id: roundId });

    // คนเดิมยื่นซ้ำไม่ได้
    const dup = await http()
      .post(`/api/v1/tour/rounds/${roundId}/disputes`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'ยื่นซ้ำ' })
      .expect(409);
    expect(dup.body.code).toBe('DISPUTE_EXISTS');

    // เจ้าของอีกคนตัดสินไม่ได้
    const stranger = await siteOwner();
    await http()
      .post(`/api/v1/tour/disputes/${created.body.id}/resolve`)
      .set('Cookie', stranger.cookie)
      .send({ status: 'accepted' })
      .expect(404);

    const resolved = await http()
      .post(`/api/v1/tour/disputes/${created.body.id}/resolve`)
      .set('Cookie', owner.cookie)
      .send({ status: 'accepted', note: 'ตรวจกล้องแล้วเดินจริง' })
      .expect(200);
    expect(resolved.body).toMatchObject({ status: 'accepted', resolution_note: 'ตรวจกล้องแล้วเดินจริง' });

    const again = await http()
      .post(`/api/v1/tour/disputes/${created.body.id}/resolve`)
      .set('Cookie', owner.cookie)
      .send({ status: 'rejected' })
      .expect(409);
    expect(again.body.code).toBe('DISPUTE_CLOSED');

    const logs = await http().get(`/api/v1/tour/sites/${siteId}/logs?tab=rounds`).set('Cookie', owner.cookie).expect(200);
    expect(logs.body.data[0].disputes[0]).toMatchObject({ id: created.body.id, status: 'accepted' });

    const adminList = await http().get('/api/v1/admin/tour/disputes').set('Cookie', admin.cookie).expect(200);
    expect(adminList.body.data.some((d: { id: string }) => d.id === created.body.id)).toBe(true);
  });

  it('rejects disputes after 7 days or for rounds with no missed points', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const cp = await addPoint(owner, siteId);
    const oldRound = await insertRound(siteId, [cp], 24 * 8);
    const late = await http()
      .post(`/api/v1/tour/rounds/${oldRound}/disputes`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'ช้าเกินเจ็ดวัน' })
      .expect(400);
    expect(late.body.code).toBe('DISPUTE_WINDOW_CLOSED');

    const cleanRound = await insertRound(siteId, [], 1);
    const none = await http()
      .post(`/api/v1/tour/rounds/${cleanRound}/disputes`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'ไม่มีจุดพลาดจะโต้แย้ง' })
      .expect(400);
    expect(none.body.code).toBe('NO_MISSED_POINTS');
  });

  it('admin pilot report shows first-pass, confirmed misses, digest weeks, and external uptime', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const cp1 = await addPoint(owner, siteId);
    const cp2 = await addPoint(owner, siteId);
    const roundId = await insertRound(siteId, [cp1], 2);
    const dispute = await http()
      .post(`/api/v1/tour/rounds/${roundId}/disputes`)
      .set('Cookie', owner.cookie)
      .send({ reason: 'เดินจริงแต่สแกนไม่ติด' })
      .expect(201);
    await http()
      .post(`/api/v1/tour/disputes/${dispute.body.id}/resolve`)
      .set('Cookie', owner.cookie)
      .send({ status: 'accepted' })
      .expect(200);

    // สแกนครั้งแรกของ cp1 = fail แล้ว pass → ไม่นับผ่านครั้งแรก · cp2 = pass → นับ 1
    const roundStart = new Date(Date.now() - 3 * 3600_000);
    const log = (checkpointId: string, result: string, at: Date) =>
      pool.query(
        `INSERT INTO app.tour_scan_log_tb (user_id, tour_site_id, tour_checkpoint_id, method, result, round_start_date, created_date)
         VALUES ($1, $2, $3, 'code', $4, $5, $6)`,
        [owner.id, siteId, checkpointId, result, roundStart, at],
      );
    await log(cp1, 'fail', new Date(roundStart.getTime() + 1000));
    await log(cp1, 'pass', new Date(roundStart.getTime() + 2000));
    await log(cp2, 'pass', new Date(roundStart.getTime() + 3000));

    // เปิดสรุป 3 วันก่อน + วันนี้ผ่าน API → 4 วันในสัปดาห์ล่าสุด
    for (let i = 1; i <= 3; i++) {
      await pool.query(
        `INSERT INTO app.tour_digest_open_tb (user_id, digest_date)
         VALUES ($1, (now() AT TIME ZONE 'Asia/Bangkok')::date - $2::int)
         ON CONFLICT DO NOTHING`,
        [owner.id, i],
      );
    }
    await http().get('/api/v1/tour/digest').set('Cookie', owner.cookie).expect(200);

    const report = await http().get('/api/v1/admin/tour/pilot?days=28').set('Cookie', admin.cookie).expect(200);
    const site = report.body.sites.find((s: { site_id: string }) => s.site_id === siteId);
    expect(site).toBeTruthy();
    expect(site).toMatchObject({
      first_attempts: 2,
      first_passes: 1,
      first_pass_pct: 50,
      missed_points: 1,
      confirmed_points: 1,
      confirmed_pct: 100,
      digest_ok_weeks: 1,
      digest_ok: false,
    });
    expect(site.digest_days_by_week[0]).toBe(4);
    expect(report.body.uptime).toEqual({ source: 'uptime_robot', value: null });
    expect(report.body.thresholds.urgent_seconds).toBe(60);
  });

  it('links a box to a tour site and unlinks when the site is deleted (D-07)', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const linked = await http()
      .put('/api/v1/admin/boxes/BX-00001/site')
      .set('Cookie', admin.cookie)
      .send({ site_id: siteId })
      .expect(200);
    expect(linked.body.site_id).toBe(siteId);

    const detail = await http().get('/api/v1/admin/boxes/BX-00001').set('Cookie', admin.cookie).expect(200);
    expect(detail.body.site_id).toBe(siteId);

    const missing = await http()
      .put('/api/v1/admin/boxes/BX-00001/site')
      .set('Cookie', admin.cookie)
      .send({ site_id: '00000000-0000-4000-8000-000000000000' })
      .expect(404);
    expect(missing.body.code).toBe('NOT_FOUND');

    await http().delete(`/api/v1/tour/sites/${siteId}`).set('Cookie', owner.cookie).expect(200);
    const after = await http().get('/api/v1/admin/boxes/BX-00001').set('Cookie', admin.cookie).expect(200);
    expect(after.body.site_id).toBeNull();
  });

  it('records digest opens once per user per day', async () => {
    const owner = await siteOwner();
    await createSite(owner);
    await http().get('/api/v1/tour/digest').set('Cookie', owner.cookie).expect(200);
    await http().get('/api/v1/tour/digest').set('Cookie', owner.cookie).expect(200);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.tour_digest_open_tb WHERE user_id = $1`,
      [owner.id],
    );
    expect(rows[0].n).toBe(1);
  });
});

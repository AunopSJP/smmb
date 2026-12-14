import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';
import { TourRoundService } from '../src/tour/tour-round.service.js';
import { roundsAround, type RoundSchedule } from '../src/tour/rounds.js';

// เส้นทางตรวจ (D-17 · D-17a · R1-E1) — หลายเส้นทางต่อสถานที่ · สแกนนับทุกเส้นทาง · ปิดรอบต่อเส้นทาง
describe('Guard tour routes (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  let rounds: TourRoundService;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 40;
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
      .send({ name: 'routes owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, phone: p, cookie: cookieOf(res) };
  };

  /** เจ้าของสถานที่: สมัครเอง → แอดมินอนุมัติ → ล็อกอิน */
  const siteOwner = async (): Promise<{ id: string; cookie: string }> => {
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
    await http().post('/api/v1/me/terms').set('Cookie', cookie).send({ terms_version: globalTerms }).expect(200);
    return { id: login.body.data.id as string, cookie };
  };

  const createSite = async (owner: { cookie: string }, everyH = 1) =>
    (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Warehouse', lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: everyH, from: '00:00', to: '24:00' })
        .expect(201)
    ).body.id as string;

  /** อัปเกรดเป็น Pro (routes ไม่จำกัด) — ฟรีได้ 1 เส้นทางตาม D-14 */
  const makePro = async (ownerId: string) => {
    const code = `tourpro${run}${seq++}`;
    await pool.query(
      `INSERT INTO app.plan_tb (plan_code, name_th, name_en, product, features, is_active)
       VALUES ($1,'Pro','Pro','tour',$2,true)`,
      [code, JSON.stringify({ sites: 10, checkpoints: 200, guards: 0, routes: 0, history_days: 365 })],
    );
    await pool.query(`UPDATE app.user_plan_tb SET plan_code = $2 WHERE user_id = $1 AND product = 'tour' AND tstzrange(start_date, end_date) @> now()`, [
      ownerId,
      code,
    ]);
  };

  const addPoint = async (owner: { cookie: string }, siteId: string, name: string, lat = 13.7565, lng = 100.5018) =>
    (
      await http()
        .post(`/api/v1/tour/sites/${siteId}/checkpoints`)
        .set('Cookie', owner.cookie)
        .send({ name, lat, lng, radius_m: 30 })
        .expect(201)
    ).body.id as string;

  const routesOf = async (owner: { cookie: string }, siteId: string): Promise<{
    id: string;
    name: string;
    is_default: boolean;
    schedule: { days: number[]; every_h: number; from: string; to: string };
    checkpoint_ids: string[];
    checkpoint_count: number;
  }[]> => (await http().get(`/api/v1/tour/sites/${siteId}/routes`).set('Cookie', owner.cookie).expect(200)).body.data;

  const inviteGuard = async (owner: { cookie: string }, siteId: string): Promise<{ cookie: string }> => {
    const p = phone();
    const inv = (
      await http().post('/api/v1/tour/guards').set('Cookie', owner.cookie).send({ name: 'Guard', phone: p }).expect(201)
    ).body;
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

  const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

  /** รอบล่าสุดที่จบแล้วของวันนี้ (ทุก 30 นาที) + `now` ที่ยังอยู่ในหน้าต่างแจ้งเตือน */
  const latestRound = () => {
    const now = new Date();
    const local = new Date(now.getTime() + 7 * 3600_000);
    const minuteOfDay = local.getUTCHours() * 60 + local.getUTCMinutes();
    const endMin = Math.floor(minuteOfDay / 30) * 30;
    const startMin = (endMin - 30 + 1440) % 1440;
    const schedule: RoundSchedule = {
      days: [0, 1, 2, 3, 4, 5, 6],
      every_min: 30,
      from: hhmm(startMin),
      to: endMin === 0 ? '00:00' : hhmm(endMin),
    };
    const window = roundsAround(schedule, now, 1, 0)
      .filter((r) => r.end.getTime() <= now.getTime())
      .at(-1)!;
    return { schedule, window, controlledNow: new Date(window.end.getTime() + 60_000) };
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
    rounds = app.get(TourRoundService);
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

  it('new site gets a default route "ทุกจุด"; new checkpoints join it and schedule stays in sync', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner, 1);
    const routes = await routesOf(owner, siteId);
    expect(routes).toHaveLength(1);
    expect(routes[0]).toMatchObject({ name: 'ทุกจุด', is_default: true, checkpoint_count: 0 });
    expect(routes[0].schedule.every_h).toBe(1);

    const a = await addPoint(owner, siteId, 'Gate');
    const b = await addPoint(owner, siteId, 'Yard');
    const after = await routesOf(owner, siteId);
    expect(after[0].checkpoint_ids.sort()).toEqual([a, b].sort());

    // หน้าจอเดิมแก้ตารางรอบที่สถานที่ → เส้นทางหลักต้องตามไปด้วย
    await http().patch(`/api/v1/tour/sites/${siteId}`).set('Cookie', owner.cookie).send({ every_h: 2 }).expect(200);
    expect((await routesOf(owner, siteId))[0].schedule.every_h).toBe(2);
  });

  it('custom routes: subset of points, can move points, default cannot be deleted', async () => {
    const owner = await siteOwner();
    await makePro(owner.id);
    const siteId = await createSite(owner);
    const a = await addPoint(owner, siteId, 'Gate');
    const b = await addPoint(owner, siteId, 'Yard');

    const created = await http()
      .post(`/api/v1/tour/sites/${siteId}/routes`)
      .set('Cookie', owner.cookie)
      .send({ name: 'กลางคืน', days: [0, 1, 2, 3, 4, 5, 6], every_h: 2, from: '18:00', to: '24:00', checkpoint_ids: [a] })
      .expect(201);
    const routeId = created.body.id as string;

    let routes = await routesOf(owner, siteId);
    expect(routes).toHaveLength(2);
    const night = routes.find((r) => r.id === routeId)!;
    expect(night).toMatchObject({ name: 'กลางคืน', is_default: false, checkpoint_ids: [a] });

    await http()
      .patch(`/api/v1/tour/routes/${routeId}`)
      .set('Cookie', owner.cookie)
      .send({ checkpoint_ids: [b], every_h: 1 })
      .expect(200);
    routes = await routesOf(owner, siteId);
    expect(routes.find((r) => r.id === routeId)!.checkpoint_ids).toEqual([b]);

    const def = routes.find((r) => r.is_default)!.id;
    const delDefault = await http().delete(`/api/v1/tour/routes/${def}`).set('Cookie', owner.cookie).expect(409);
    expect(delDefault.body.code).toBe('ROUTE_DEFAULT_REQUIRED');
    await http().delete(`/api/v1/tour/routes/${routeId}`).set('Cookie', owner.cookie).expect(200);
    expect(await routesOf(owner, siteId)).toHaveLength(1);

    // จุดของสถานที่อื่นใส่เส้นทางนี้ไม่ได้
    const other = await siteOwner();
    const otherSite = await createSite(other);
    const foreign = await addPoint(other, otherSite, 'อื่น');
    const bad = await http()
      .post(`/api/v1/tour/sites/${siteId}/routes`)
      .set('Cookie', owner.cookie)
      .send({ name: 'ผิด', checkpoint_ids: [foreign] })
      .expect(400);
    expect(bad.body.code).toBe('ROUTE_POINT_INVALID');
  });

  it('scan is accepted when the point is in any route that is in round; point only in a future route → OUTSIDE_ROUND', async () => {
    const owner = await siteOwner();
    await makePro(owner.id);
    const siteId = await createSite(owner);
    const gate = await addPoint(owner, siteId, 'Gate');
    const tomorrowOnly = await addPoint(owner, siteId, 'Tomorrow');

    // ย้ายจุด "Tomorrow" ออกจากเส้นทางหลัก → อยู่เฉพาะเส้นทางที่ตรวจวันพรุ่งนี้
    const def = (await routesOf(owner, siteId)).find((r) => r.is_default)!;
    const today = new Date(Date.now() + 7 * 3600_000).getUTCDay();
    await http()
      .patch(`/api/v1/tour/routes/${def.id}`)
      .set('Cookie', owner.cookie)
      .send({ checkpoint_ids: [gate] })
      .expect(200);
    await http()
      .post(`/api/v1/tour/sites/${siteId}/routes`)
      .set('Cookie', owner.cookie)
      .send({
        name: 'พรุ่งนี้',
        days: [(today + 1) % 7],
        every_h: 1,
        from: '00:00',
        to: '24:00',
        checkpoint_ids: [tomorrowOnly],
      })
      .expect(201);

    const guard = await inviteGuard(owner, siteId);
    const sheet = await http().get(`/api/v1/tour/sites/${siteId}/qr-sheet`).set('Cookie', owner.cookie).expect(200);
    const qrOf = (id: string) => sheet.body.checkpoints.find((c: { id: string }) => c.id === id);

    const gateScan = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guard.cookie)
      .send({ code: qrOf(gate).print_code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(gateScan.body.result).toBe('pass');

    const future = await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', guard.cookie)
      .send({ code: qrOf(tomorrowOnly).print_code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);
    expect(future.body).toMatchObject({ result: 'fail', reason: 'OUTSIDE_ROUND' });
  });

  it('closeRounds records one round per route with its own points, and stays idempotent', async () => {
    const owner = await signupOwner();
    const { schedule, window, controlledNow } = latestRound();
    const changedAt = new Date(window.start.getTime() - 3600_000);
    const site = await pool.query<{ tour_site_id: string }>(
      `INSERT INTO app.tour_site_tb
         (owner_user_id, name, center_lat, center_lng, radius_m, round_days, round_every_min, round_from, round_to,
          schedule_changed_date, created_date)
       VALUES ($1,'routes close site',13.7563,100.5018,300,$2,$3,$4,$5,$6,$7) RETURNING tour_site_id`,
      [owner.id, schedule.days, schedule.every_min, schedule.from, schedule.to, changedAt, window.start],
    );
    const siteId = site.rows[0].tour_site_id;
    const pts: string[] = [];
    for (const name of ['Gate', 'Yard']) {
      const cp = await pool.query<{ tour_checkpoint_id: string }>(
        `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, lat, lng, radius_m, created_date)
         VALUES ($1,$2,13.7565,100.5018,30,$3) RETURNING tour_checkpoint_id`,
        [siteId, name, window.start],
      );
      pts.push(cp.rows[0].tour_checkpoint_id);
    }
    // เส้นทางกำหนดเอง 1 เส้นทาง (มีเฉพาะจุดแรก) — เส้นทาง "ทุกจุด" ให้ระบบสร้างเองตอนปิดรอบ
    const custom = await pool.query<{ tour_route_id: string }>(
      `INSERT INTO app.tour_route_tb
         (tour_site_id, name, round_days, round_every_min, round_from, round_to, schedule_changed_date, is_default)
       VALUES ($1,'กลางคืน',$2,$3,$4,$5,$6,false) RETURNING tour_route_id`,
      [siteId, schedule.days, schedule.every_min, schedule.from, schedule.to, changedAt],
    );
    await pool.query(
      `INSERT INTO app.tour_route_checkpoint_tb (tour_route_id, tour_checkpoint_id) VALUES ($1,$2)`,
      [custom.rows[0].tour_route_id, pts[0]],
    );
    // สแกนผ่านจุดแรกในรอบ
    await pool.query(
      `INSERT INTO app.tour_scan_log_tb
         (user_id, tour_site_id, tour_checkpoint_id, method, raw, lat, lng, accuracy_m, result, reason, round_start_date, created_date)
       VALUES ($1,$2,$3,'code','TEST',13.7565,100.5018,8,'pass',NULL,$4,$5)`,
      [owner.id, siteId, pts[0], window.start, new Date(window.start.getTime() + 60_000)],
    );

    const inserted = await rounds.closeRounds(controlledNow);
    expect(inserted).toBeGreaterThanOrEqual(2);

    const rows = await pool.query<{ tour_route_id: string; total: number; done: number; missed_checkpoint_ids: string[]; is_default: boolean }>(
      `SELECT r.tour_route_id, r.total, r.done, r.missed_checkpoint_ids, rt.is_default
       FROM app.tour_round_tb r JOIN app.tour_route_tb rt ON rt.tour_route_id = r.tour_route_id
       WHERE r.tour_site_id = $1 AND r.round_start_date = $2 ORDER BY rt.is_default DESC`,
      [siteId, window.start],
    );
    expect(rows.rows).toHaveLength(2);
    const def = rows.rows.find((r) => r.is_default)!;
    const night = rows.rows.find((r) => !r.is_default)!;
    expect(def).toMatchObject({ total: 2, done: 1 });
    expect(def.missed_checkpoint_ids).toEqual([pts[1]]);
    expect(night).toMatchObject({ total: 1, done: 1 });
    expect(night.missed_checkpoint_ids).toEqual([]);

    // แจ้งเตือนเฉพาะเส้นทางหลัก → 1 ครั้ง (ระดับการแจ้งใหม่ = R1-E7)
    const notices = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.notification_tb WHERE user_id = $1 AND type = 'tour_missed'`,
      [owner.id],
    );
    expect(Number(notices.rows[0].n)).toBe(1);

    // เรียกซ้ำ → ไม่เพิ่มรอบ/แจ้งซ้ำ
    await rounds.closeRounds(controlledNow);
    const again = await pool.query(`SELECT 1 FROM app.tour_round_tb WHERE tour_site_id = $1`, [siteId]);
    expect(again.rowCount).toBe(2);
  });
});

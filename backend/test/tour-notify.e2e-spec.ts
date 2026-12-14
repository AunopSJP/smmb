import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';
import { TourDigestService } from '../src/tour/tour-digest.service.js';
import { TourRoundService } from '../src/tour/tour-round.service.js';
import { roundsAround, type RoundSchedule } from '../src/tour/rounds.js';

// ระดับแจ้งเตือนจุดตรวจ + สรุปเช้า (D-21 · D-39 · R1-E7/E8)
describe('Guard tour notification levels & digest (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  let rounds: TourRoundService;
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
      .send({ name: 'notify owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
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

  const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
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

  const makeSite = async (ownerId: string, name: string, schedule: RoundSchedule, windowStart: Date, points: string[], withRoute = false) => {
    const { rows } = await pool.query<{ tour_site_id: string }>(
      `INSERT INTO app.tour_site_tb
         (owner_user_id, name, center_lat, center_lng, radius_m, round_days, round_every_min, round_from, round_to,
          schedule_changed_date, created_date)
       VALUES ($1,$2,13.7563,100.5018,300,$3,$4,$5,$6,$7,$8) RETURNING tour_site_id`,
      [ownerId, name, schedule.days, schedule.every_min, schedule.from, schedule.to, new Date(windowStart.getTime() - 3600_000), windowStart],
    );
    const siteId = rows[0].tour_site_id;
    const pointIds: string[] = [];
    for (const pname of points) {
      const cp = await pool.query<{ tour_checkpoint_id: string }>(
        `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, lat, lng, radius_m, created_date)
         VALUES ($1,$2,13.7565,100.5018,30,$3) RETURNING tour_checkpoint_id`,
        [siteId, pname, windowStart],
      );
      pointIds.push(cp.rows[0].tour_checkpoint_id);
    }
    let routeId: string | null = null;
    if (withRoute) {
      const route = await pool.query<{ tour_route_id: string }>(
        `INSERT INTO app.tour_route_tb
           (tour_site_id, name, round_days, round_every_min, round_from, round_to, schedule_changed_date, is_default)
         VALUES ($1,'ทุกจุด',$2,$3,$4,$5,$6,true) RETURNING tour_route_id`,
        [siteId, schedule.days, schedule.every_min, schedule.from, schedule.to, new Date(windowStart.getTime() - 3600_000)],
      );
      routeId = route.rows[0].tour_route_id;
      for (const cpId of pointIds) {
        await pool.query(`INSERT INTO app.tour_route_checkpoint_tb (tour_route_id, tour_checkpoint_id) VALUES ($1,$2)`, [routeId, cpId]);
      }
    }
    return { siteId, pointIds, routeId };
  };

  const addManager = async (siteId: string, ownerId: string, managerId: string) => {
    await pool.query(
      `INSERT INTO app.tour_site_manager_tb (tour_site_id, manager_user_id, owner_user_id, status, decided_date)
       VALUES ($1,$2,$3,'active',now())`,
      [siteId, managerId, ownerId],
    );
  };

  const notificationsFor = async (userId: string, type: string, siteName: string) =>
    (
      await pool.query<{ urgent: string | null; zero: string | null; missed: string | null }>(
        `SELECT data->>'urgent' AS urgent, data->>'zero_scan' AS zero, data->>'missed_count' AS missed
         FROM app.notification_tb
         WHERE user_id = $1 AND type = $2 AND data->>'site_name' = $3
         ORDER BY created_date`,
        [userId, type, siteName],
      )
    ).rows;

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
    digest = app.get(TourDigestService);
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

  it('missed round = in-app only; round with no scans at all = urgent to managers, owner after enough consecutive rounds', async () => {
    const owner = await signupOwner();
    const manager = await signupOwner();
    const { schedule, window, controlledNow } = latestRound();

    const a = await makeSite(owner.id, 'Site A zero', schedule, window.start, ['Gate']);
    await addManager(a.siteId, owner.id, manager.id);

    // Site B: มีรอบก่อนหน้าที่ไม่มีการสแกนด้วย → เจ้าของถึงเกณฑ์ "พลาดติดกัน 2 รอบ"
    const b = await makeSite(owner.id, 'Site B consecutive', schedule, window.start, ['Gate'], true);
    await pool.query(
      `INSERT INTO app.tour_round_tb
         (tour_site_id, tour_route_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids, scan_count)
       VALUES ($1,$2,$3,$4,1,0,'{}',0)`,
      [b.siteId, b.routeId, new Date(window.start.getTime() - 30 * 60_000), new Date(window.start.getTime() - 1000)],
    );

    // Site C: มีสแกน (แต่พลาดบางจุด) → ในแอปเท่านั้น ไม่ด่วน
    const c = await makeSite(owner.id, 'Site C partial', schedule, window.start, ['Gate', 'Yard']);
    await addManager(c.siteId, owner.id, manager.id);
    await pool.query(
      `INSERT INTO app.tour_scan_log_tb
         (user_id, tour_site_id, tour_checkpoint_id, method, raw, lat, lng, accuracy_m, result, reason, round_start_date, created_date)
       VALUES ($1,$2,$3,'code','TEST',13.7565,100.5018,8,'pass',NULL,$4,$5)`,
      [owner.id, c.siteId, c.pointIds[0], window.start, new Date(window.start.getTime() + 60_000)],
    );

    await rounds.closeRounds(controlledNow);

    // A: รอบแรกที่ไม่มีการสแกน → เจ้าของได้ในแอป (urgent=false) · ผู้ดูแลได้ด่วน
    const aOwner = await notificationsFor(owner.id, 'tour_missed', 'Site A zero');
    expect(aOwner).toHaveLength(1);
    expect(aOwner[0]).toMatchObject({ urgent: 'false', zero: 'true' });
    const aManager = await notificationsFor(manager.id, 'tour_missed', 'Site A zero');
    expect(aManager).toHaveLength(1);
    expect(aManager[0]).toMatchObject({ urgent: 'true', zero: 'true' });

    // B: พลาดติดกัน 2 รอบ → เจ้าของได้ด่วน (ไม่ซ้ำในแอป)
    const bOwner = await notificationsFor(owner.id, 'tour_missed', 'Site B consecutive');
    expect(bOwner).toHaveLength(1);
    expect(bOwner[0]).toMatchObject({ urgent: 'true', zero: 'true' });

    // C: มีสแกนแต่พลาดจุด → ในแอปเท่านั้น (urgent=false, zero=false) · ผู้ดูแลก็ในแอป
    const cOwner = await notificationsFor(owner.id, 'tour_missed', 'Site C partial');
    expect(cOwner).toHaveLength(1);
    expect(cOwner[0]).toMatchObject({ urgent: 'false', zero: 'false', missed: '1' });
    const cManager = await notificationsFor(manager.id, 'tour_missed', 'Site C partial');
    expect(cManager).toHaveLength(1);
    expect(cManager[0]).toMatchObject({ urgent: 'false' });
  });

  it('morning digest is sent once per recipient per day and skips sites without rounds', async () => {
    const owner = await signupOwner();
    const manager = await signupOwner();
    const now = new Date();
    const withRounds = await makeSite(owner.id, 'Digest site', { days: [0, 1, 2, 3, 4, 5, 6], every_min: 120, from: '00:00', to: '24:00' }, now, ['Gate']);
    const noRounds = await makeSite(owner.id, 'Quiet site', { days: [0, 1, 2, 3, 4, 5, 6], every_min: 120, from: '00:00', to: '24:00' }, now, ['Gate']);
    await addManager(withRounds.siteId, owner.id, manager.id);
    await pool.query(
      `INSERT INTO app.tour_site_notify_tb (tour_site_id, digest_time, quiet_from, quiet_to, digest_enabled)
       VALUES ($1,'00:00','00:00','00:00',true), ($2,'00:00','00:00','00:00',true)`,
      [withRounds.siteId, noRounds.siteId],
    );
    await pool.query(
      `INSERT INTO app.tour_round_tb
         (tour_site_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids, scan_count)
       VALUES ($1,$2,$3,2,2,'{}',2)`,
      [withRounds.siteId, new Date(now.getTime() - 2 * 3600_000), new Date(now.getTime() - 3600_000)],
    );

    await digest.run(now);
    const countFor = async (userId: string) =>
      (
        await pool.query<{ n: string; data: { sites?: string[]; line?: string } }>(
          `SELECT count(*) OVER () AS n, data FROM app.notification_tb
           WHERE user_id = $1 AND type = 'tour_digest' ORDER BY created_date DESC LIMIT 1`,
          [userId],
        )
      ).rows[0];
    const ownerRow = await countFor(owner.id);
    expect(Number(ownerRow.n)).toBeGreaterThanOrEqual(1);
    expect(ownerRow.data.sites).toContain('Digest site');
    expect(ownerRow.data.sites).not.toContain('Quiet site');
    expect(ownerRow.data.line).toContain('Digest site 100%');
    const managerRow = await countFor(manager.id);
    expect(Number(managerRow.n)).toBe(1);

    // รันซ้ำวันเดิม → ไม่เพิ่ม
    await digest.run(now);
    expect(Number((await countFor(owner.id)).n)).toBe(Number(ownerRow.n));
    expect(Number((await countFor(manager.id)).n)).toBe(1);
  });

  it('site notification settings keep quiet hours and digest time', async () => {
    const owner = await siteOwner();
    const site = (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Settings site', lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' })
        .expect(201)
    ).body.id;
    const updated = await http()
      .put(`/api/v1/tour/sites/${site}/notify-settings`)
      .set('Cookie', owner.cookie)
      .send({ quiet_from: '21:30', quiet_to: '05:30', digest_time: '06:45', digest_enabled: false })
      .expect(200);
    expect(updated.body).toMatchObject({ quiet_from: '21:30', quiet_to: '05:30', digest_time: '06:45', digest_enabled: false });
    expect((await http().get(`/api/v1/tour/sites/${site}/notify-settings`).set('Cookie', owner.cookie).expect(200)).body).toMatchObject({
      quiet_from: '21:30',
      quiet_to: '05:30',
      digest_time: '06:45',
      digest_enabled: false,
    });
  });
});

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

// ช่วงลองใช้ต่อสถานที่ (D-33 · R1-E9) — งดด่วน/สรุปถึงเจ้าของ · ทีมแอดมินดูผลแทน · หมดเอง/เปิดจริงด้วยมือ
describe('Guard tour trial period (e2e)', () => {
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

  const signupUser = async (): Promise<{ id: string; phone: string; cookie: string }> => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'trial owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, phone: p, cookie: cookieOf(res) };
  };
  const makeAdmin = async (): Promise<{ id: string; cookie: string }> => {
    const u = await signupUser();
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [u.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1,'admin')`, [u.id]);
    return u;
  };
  const siteOwner = async (): Promise<{ id: string; cookie: string }> => {
    const admin = await makeAdmin();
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

  const makeSite = async (
    ownerId: string,
    name: string,
    schedule: RoundSchedule,
    windowStart: Date,
    trialUntil: Date | null = null,
  ) => {
    const { rows } = await pool.query<{ tour_site_id: string }>(
      `INSERT INTO app.tour_site_tb
         (owner_user_id, name, center_lat, center_lng, radius_m, round_days, round_every_min, round_from, round_to,
          schedule_changed_date, created_date, trial_until)
       VALUES ($1,$2,13.7563,100.5018,300,$3,$4,$5,$6,$7,$8,$9) RETURNING tour_site_id`,
      [ownerId, name, schedule.days, schedule.every_min, schedule.from, schedule.to, new Date(windowStart.getTime() - 3600_000), windowStart, trialUntil],
    );
    const siteId = rows[0].tour_site_id;
    await pool.query(
      `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, lat, lng, radius_m, created_date)
       VALUES ($1,'Gate',13.7565,100.5018,30,$2)`,
      [siteId, windowStart],
    );
    return siteId;
  };
  const addManager = async (siteId: string, ownerId: string, managerId: string) => {
    await pool.query(
      `INSERT INTO app.tour_site_manager_tb (tour_site_id, manager_user_id, owner_user_id, status, decided_date)
       VALUES ($1,$2,$3,'active',now())`,
      [siteId, managerId, ownerId],
    );
  };
  const setSettings = async (siteId: string, threshold: number, digestTime = '00:00') => {
    await pool.query(
      `INSERT INTO app.tour_site_notify_tb
         (tour_site_id, owner_urgent_after_consecutive_missed, digest_time, quiet_from, quiet_to, digest_enabled)
       VALUES ($1,$2,$3,'00:00','00:00',true)`,
      [siteId, threshold, digestTime],
    );
  };
  const notificationsFor = async (userId: string, type: string, siteName: string) =>
    (
      await pool.query<{ urgent: string | null; trial: string | null }>(
        `SELECT data->>'urgent' AS urgent, data->>'trial' AS trial
         FROM app.notification_tb WHERE user_id = $1 AND type = $2 AND data->>'site_name' = $3 ORDER BY created_date`,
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
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('owner/admin can start and end the trial; site JSON reflects it', async () => {
    const owner = await siteOwner();
    const admin = await makeAdmin();
    const site = (
      await http()
        .post('/api/v1/tour/sites')
        .set('Cookie', owner.cookie)
        .send({ name: 'Trial site', lat: 13.7563, lng: 100.5018, radius_m: 300, every_h: 1, from: '00:00', to: '24:00' })
        .expect(201)
    ).body.id;

    const started = await http().put(`/api/v1/tour/sites/${site}/trial`).set('Cookie', owner.cookie).send({ days: 3 }).expect(200);
    expect(new Date(started.body.trial_until).getTime()).toBeGreaterThan(Date.now() + 2.9 * 86400_000);
    expect((await http().get(`/api/v1/tour/sites/${site}`).set('Cookie', owner.cookie).expect(200)).body.site).toMatchObject({ trial_active: true });

    // แอดมินเปิดใช้งานจริงให้ได้
    const ended = await http().put(`/api/v1/admin/tour/sites/${site}/trial`).send({ days: 0 }).set('Cookie', admin.cookie).expect(200);
    expect(ended.body.trial_until).toBeNull();
    expect((await http().get(`/api/v1/tour/sites/${site}`).set('Cookie', owner.cookie).expect(200)).body.site).toMatchObject({
      trial_active: false,
      trial_until: null,
    });
  });

  it('during trial the owner gets in-app only, admins get urgent instead; after expiry the owner gets urgent again', async () => {
    const owner = await signupUser();
    const manager = await signupUser();
    const admin = await makeAdmin();
    const { schedule, window, controlledNow } = latestRound();

    const trialSite = await makeSite(owner.id, 'Trial zero', schedule, window.start, new Date(Date.now() + 2 * 86400_000));
    await addManager(trialSite, owner.id, manager.id);

    // สถานที่ที่ช่วงลองใช้หมดแล้ว + เกณฑ์เจ้าของ 1 รอบ (อิงเวลาของรอบที่ปิด ไม่ใช่เวลาจริง)
    const normalSite = await makeSite(owner.id, 'After trial zero', schedule, window.start, new Date(controlledNow.getTime() - 60_000));
    await setSettings(normalSite, 1);

    await rounds.closeRounds(controlledNow);

    const ownerTrial = await notificationsFor(owner.id, 'tour_missed', 'Trial zero');
    expect(ownerTrial).toHaveLength(1);
    expect(ownerTrial[0].urgent).toBe('false');
    const managerTrial = await notificationsFor(manager.id, 'tour_missed', 'Trial zero');
    expect(managerTrial.some((n) => n.urgent === 'true')).toBe(true);
    const adminTrial = await notificationsFor(admin.id, 'tour_missed', 'Trial zero');
    expect(adminTrial).toHaveLength(1);
    expect(adminTrial[0]).toMatchObject({ urgent: 'true', trial: 'true' });

    // หมดช่วงลองใช้แล้ว → เจ้าของได้ด่วนตามเกณฑ์ปกติ
    const ownerNormal = await notificationsFor(owner.id, 'tour_missed', 'After trial zero');
    expect(ownerNormal).toHaveLength(1);
    expect(ownerNormal[0].urgent).toBe('true');
  });

  it('trial suppresses the owner morning digest (admins receive it); after expiry the owner gets it', async () => {
    const owner = await signupUser();
    const admin = await makeAdmin();
    const now = new Date();
    const schedule: RoundSchedule = { days: [0, 1, 2, 3, 4, 5, 6], every_min: 120, from: '00:00', to: '24:00' };
    const site = await makeSite(owner.id, 'Digest trial', schedule, now, new Date(Date.now() + 2 * 86400_000));
    await setSettings(site, 2, '00:00');
    await pool.query(
      `INSERT INTO app.tour_round_tb
         (tour_site_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids, scan_count)
       VALUES ($1,$2,$3,2,2,'{}',2)`,
      [site, new Date(now.getTime() - 2 * 3600_000), new Date(now.getTime() - 3600_000)],
    );

    const digestRows = async (userId: string) =>
      (
        await pool.query<{ n: string; data: { sites?: string[] } }>(
          `SELECT count(*) OVER () AS n, data FROM app.notification_tb
           WHERE user_id = $1 AND type = 'tour_digest' ORDER BY created_date DESC LIMIT 1`,
          [userId],
        )
      ).rows;

    await digest.run(now);
    expect(await digestRows(owner.id)).toHaveLength(0);
    const adminRow = (await digestRows(admin.id))[0];
    expect(adminRow.data.sites).toContain('Digest trial');

    // เปิดใช้งานจริง + ล้างวันสรุปล่าสุด → เจ้าของได้สรุปตามปกติ
    await pool.query(`UPDATE app.tour_site_tb SET trial_until = now() - interval '1 minute' WHERE tour_site_id = $1`, [site]);
    await pool.query(`UPDATE app.tour_site_notify_tb SET digest_last_date = NULL WHERE tour_site_id = $1`, [site]);
    await digest.run(now);
    const ownerRow = (await digestRows(owner.id))[0];
    expect(ownerRow.data.sites).toContain('Digest trial');
  });
});

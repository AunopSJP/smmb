import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';
import { TourRoundService } from '../src/tour/tour-round.service.js';
import { TourShiftService } from '../src/tour/tour-shift.service.js';
import { roundsAround, type RoundSchedule } from '../src/tour/rounds.js';

// เข้าเวร/ออกเวร (D-40 · R1-E5) — สแกนครั้งแรกเริ่มเวร · ลืมออกปิดเองหลังรอบสุดท้าย · รอบพลาดเห็นชื่อยาม
describe('Guard tour shifts (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  let rounds: TourRoundService;
  let shifts: TourShiftService;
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
      .send({ name: 'shift owner', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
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

  const addPoint = async (owner: { cookie: string }, siteId: string, name = 'Gate') =>
    (
      await http()
        .post(`/api/v1/tour/sites/${siteId}/checkpoints`)
        .set('Cookie', owner.cookie)
        .send({ name, lat: 13.7565, lng: 100.5018, radius_m: 30 })
        .expect(201)
    ).body.id as string;

  const inviteGuard = async (owner: { cookie: string }, name: string, password = 'guard12345') => {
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
    return { id: login.body.data.id as string, guardId: guard.id as string, cookie };
  };

  const assignGuards = (owner: { cookie: string }, siteId: string, guardIds: string[]) =>
    http().put(`/api/v1/tour/sites/${siteId}/guards`).set('Cookie', owner.cookie).send({ guard_ids: guardIds }).expect(200);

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
    shifts = app.get(TourShiftService);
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

  it('starts and ends a shift manually; one open shift per guard; unassigned site → 404', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const g = await inviteGuard(owner, 'ยามเวร');
    await assignGuards(owner, siteId, [g.guardId]);

    expect((await http().get('/api/v1/tour/my/shift').set('Cookie', g.cookie).expect(200)).body).toEqual({ shift: null });

    const started = await http().post('/api/v1/tour/my/shift/start').set('Cookie', g.cookie).send({}).expect(201);
    expect(started.body).toMatchObject({ site_id: siteId, start_source: 'manual' });
    const again = await http().post('/api/v1/tour/my/shift/start').set('Cookie', g.cookie).send({ site_id: siteId }).expect(201);
    expect(again.body.id).toBe(started.body.id);
    expect((await http().get(`/api/v1/tour/sites/${siteId}`).set('Cookie', owner.cookie).expect(200)).body.site.guards_on_shift).toBe(1);

    const current = await http().get('/api/v1/tour/my/shift').set('Cookie', g.cookie).expect(200);
    expect(current.body.shift.id).toBe(started.body.id);

    await http().post('/api/v1/tour/my/shift/end').set('Cookie', g.cookie).expect(200);
    expect((await http().get('/api/v1/tour/my/shift').set('Cookie', g.cookie).expect(200)).body).toEqual({ shift: null });
    expect((await http().get(`/api/v1/tour/sites/${siteId}`).set('Cookie', owner.cookie).expect(200)).body.site.guards_on_shift).toBe(0);

    // สถานที่ของเจ้าของอีกคนที่ยามไม่ได้ถูกมอบหมาย → 404
    const other = await siteOwner();
    const otherSite = await createSite(other);
    await http().post('/api/v1/tour/my/shift/start').set('Cookie', g.cookie).send({ site_id: otherSite }).expect(404);
  });

  it('the first scan starts a shift automatically on the scanned site', async () => {
    const owner = await siteOwner();
    const siteId = await createSite(owner);
    const cp = await addPoint(owner, siteId);
    const g = await inviteGuard(owner, 'ยามสแกน');
    await assignGuards(owner, siteId, [g.guardId]);
    const sheet = await http().get(`/api/v1/tour/sites/${siteId}/qr-sheet`).set('Cookie', owner.cookie).expect(200);
    const code = sheet.body.checkpoints.find((c: { id: string }) => c.id === cp).print_code;

    await http()
      .post('/api/v1/tour/scan')
      .set('Cookie', g.cookie)
      .send({ code, lat: 13.7565, lng: 100.5018, accuracy: 8 })
      .expect(201);

    const shift = (await http().get('/api/v1/tour/my/shift').set('Cookie', g.cookie).expect(200)).body.shift;
    expect(shift).toMatchObject({ site_id: siteId, start_source: 'scan' });
    const row = await pool.query<{ start_source: string }>(
      `SELECT start_source FROM app.tour_shift_tb WHERE guard_user_id = $1 AND ended_date IS NULL`,
      [g.id],
    );
    expect(row.rows[0].start_source).toBe('scan');
  });

  it('round logs show the guards who were on shift — empty means nobody was on shift', async () => {
    const owner = await siteOwner();
    const guard = await signupOwner();
    const { schedule, window, controlledNow } = latestRound();
    const changedAt = new Date(window.start.getTime() - 3600_000);
    const makeSite = async (name: string) => {
      const site = await pool.query<{ tour_site_id: string }>(
        `INSERT INTO app.tour_site_tb
           (owner_user_id, name, center_lat, center_lng, radius_m, round_days, round_every_min, round_from, round_to,
            schedule_changed_date, created_date)
         VALUES ($1,$2,13.7563,100.5018,300,$3,$4,$5,$6,$7,$8) RETURNING tour_site_id`,
        [owner.id, name, schedule.days, schedule.every_min, schedule.from, schedule.to, changedAt, window.start],
      );
      const siteId = site.rows[0].tour_site_id;
      const cp = await pool.query<{ tour_checkpoint_id: string }>(
        `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, lat, lng, radius_m, created_date)
         VALUES ($1,'Gate',13.7565,100.5018,30,$2) RETURNING tour_checkpoint_id`,
        [siteId, window.start],
      );
      return { siteId, cpId: cp.rows[0].tour_checkpoint_id };
    };
    const withShift = await makeSite('มีคนเวร');
    const noShift = await makeSite('ไม่มีคนเวร');
    // ยามเข้าเวรก่อนรอบเริ่ม แล้วสแกนผ่านในรอบ
    await pool.query(
      `INSERT INTO app.tour_shift_tb (guard_user_id, tour_site_id, started_date, start_source)
       VALUES ($1,$2,$3,'manual')`,
      [guard.id, withShift.siteId, new Date(window.start.getTime() - 10 * 60_000)],
    );
    for (const s of [withShift, noShift]) {
      await pool.query(
        `INSERT INTO app.tour_scan_log_tb
           (user_id, tour_site_id, tour_checkpoint_id, method, raw, lat, lng, accuracy_m, result, reason, round_start_date, created_date)
         VALUES ($1,$2,$3,'code','TEST',13.7565,100.5018,8,'pass',NULL,$4,$5)`,
        [guard.id, s.siteId, s.cpId, window.start, new Date(window.start.getTime() + 60_000)],
      );
    }

    await rounds.closeRounds(controlledNow);

    const logs = async (siteId: string) =>
      (await http().get(`/api/v1/tour/sites/${siteId}/logs?tab=rounds`).set('Cookie', owner.cookie).expect(200)).body
        .data as { guards_on_shift: string[] }[];
    const guardName = (
      await pool.query<{ display_name: string }>(`SELECT display_name FROM app.user_tb WHERE user_id = $1`, [guard.id])
    ).rows[0].display_name;
    expect((await logs(withShift.siteId))[0].guards_on_shift).toEqual([guardName]);
    expect((await logs(noShift.siteId))[0].guards_on_shift).toEqual([]);
  });

  it('auto-closes a forgotten shift after the last round of its start day, but not a shift started after it', async () => {
    const owner = await signupOwner();
    const guardA = await signupOwner();
    const guardB = await signupOwner();
    const thai = (h: number, min = 0) => {
      const now = new Date();
      const local = new Date(now.getTime() + 7 * 3600_000);
      return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), h, min) - 7 * 3600_000);
    };
    const site = async (name: string, from: string, to: string) => {
      const { rows } = await pool.query<{ tour_site_id: string }>(
        `INSERT INTO app.tour_site_tb
           (owner_user_id, name, center_lat, center_lng, radius_m, round_days, round_every_min, round_from, round_to,
            schedule_changed_date, created_date)
         VALUES ($1,$2,13.7563,100.5018,300,'{0,1,2,3,4,5,6}',30,$3,$4,$5,$5) RETURNING tour_site_id`,
        [owner.id, name, from, to, thai(0)],
      );
      return rows[0].tour_site_id;
    };
    const early = await site('รอบเช้า', '00:00', '01:00');
    // เวรเริ่มก่อนรอบสุดท้าย (00:10) → ต้องถูกปิดเมื่อพ้น 01:00
    await pool.query(
      `INSERT INTO app.tour_shift_tb (guard_user_id, tour_site_id, started_date, start_source)
       VALUES ($1,$2,$3,'manual')`,
      [guardA.id, early, thai(0, 10)],
    );
    // เวรเริ่มหลังรอบสุดท้าย (01:30) → ไม่ปิดอัตโนมัติ
    await pool.query(
      `INSERT INTO app.tour_shift_tb (guard_user_id, tour_site_id, started_date, start_source)
       VALUES ($1,$2,$3,'manual')`,
      [guardB.id, early, thai(1, 30)],
    );

    await shifts.autoClose(thai(2, 0));

    const rows = await pool.query<{ guard_user_id: string; ended_date: Date | null; end_source: string | null }>(
      `SELECT guard_user_id, ended_date, end_source FROM app.tour_shift_tb WHERE tour_site_id = $1`,
      [early],
    );
    const a = rows.rows.find((r) => r.guard_user_id === guardA.id)!;
    const b = rows.rows.find((r) => r.guard_user_id === guardB.id)!;
    expect(a.ended_date).not.toBeNull();
    expect(a.end_source).toBe('auto');
    expect(b.ended_date).toBeNull();
  });
});

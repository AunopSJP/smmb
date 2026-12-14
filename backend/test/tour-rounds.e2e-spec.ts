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

// scheduler ปิดรอบของแพ็กเกจจุดตรวจ (สเปก §4.4) — บน Postgres จริง
describe('Guard tour rounds scheduler (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  let rounds: TourRoundService;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 10;
  const phone = () => `06${run}${seq++}`;

  const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

  /** รอบล่าสุดที่จบแล้วของวันนี้ (ทุก 30 นาที) — คืนช่วงเวลาและ `now` ที่ทำให้รอบนั้นอยู่ในหน้าต่างแจ้งเตือน 10 นาที */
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
    const controlledNow = new Date(window.end.getTime() + 60_000);
    return { schedule, window, controlledNow };
  };

  const createUser = async (): Promise<string> => {
    const terms = (await http().get('/api/v1/terms/current').expect(200)).body.version as string;
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'scheduler owner', phone: phone(), password: 'password123', house_no: '9/9', terms_version: terms })
      .expect(201);
    return res.body.id as string;
  };

  const createSite = async (
    ownerId: string,
    schedule: RoundSchedule,
    opts: { changedAt: Date; points: { name: string; lat: number; lng: number }[]; roundStart: Date },
  ): Promise<{ siteId: string; pointIds: string[] }> => {
    const site = await pool.query<{ tour_site_id: string }>(
      `INSERT INTO app.tour_site_tb
         (owner_user_id, name, center_lat, center_lng, radius_m, round_days, round_every_min, round_from, round_to,
          schedule_changed_date, created_date)
       VALUES ($1,$2,13.7563,100.5018,300,$3,$4,$5,$6,$7,$8) RETURNING tour_site_id`,
      [ownerId, 'scheduler site', schedule.days, schedule.every_min, schedule.from, schedule.to, opts.changedAt, opts.roundStart],
    );
    const siteId = site.rows[0].tour_site_id;
    const pointIds: string[] = [];
    for (const p of opts.points) {
      const cp = await pool.query<{ tour_checkpoint_id: string }>(
        `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, lat, lng, radius_m, created_date)
         VALUES ($1,$2,$3,$4,30,$5) RETURNING tour_checkpoint_id`,
        [siteId, p.name, p.lat, p.lng, opts.roundStart],
      );
      pointIds.push(cp.rows[0].tour_checkpoint_id);
    }
    return { siteId, pointIds };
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
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('closes one round, records missed checkpoints and notifies once (idempotent)', async () => {
    const ownerId = await createUser();
    const { schedule, window, controlledNow } = latestRound();
    const changedAt = new Date(window.start.getTime() - 3600_000);
    const { siteId, pointIds } = await createSite(ownerId, schedule, {
      changedAt,
      roundStart: window.start,
      points: [
        { name: 'Gate', lat: 13.7565, lng: 100.5018 },
        { name: 'Yard', lat: 13.757, lng: 100.502 },
      ],
    });
    // ให้จุดที่ 1 ถูกสแกนผ่านในรอบ (insert ตรงเพราะ log เป็น append-only)
    await pool.query(
      `INSERT INTO app.tour_scan_log_tb
         (user_id, tour_site_id, tour_checkpoint_id, method, raw, lat, lng, accuracy_m, result, reason, round_start_date, created_date)
       VALUES ($1,$2,$3,'code','TEST',13.7565,100.5018,8,'pass',NULL,$4,$5)`,
      [ownerId, siteId, pointIds[0], window.start, new Date(window.start.getTime() + 60_000)],
    );

    const inserted = await rounds.closeRounds(controlledNow);
    expect(inserted).toBeGreaterThanOrEqual(1);

    const rows = await pool.query(
      `SELECT total, done, missed_checkpoint_ids FROM app.tour_round_tb
       WHERE tour_site_id = $1 AND round_start_date = $2`,
      [siteId, window.start],
    );
    expect(rows.rowCount).toBe(1);
    expect(rows.rows[0].total).toBe(2);
    expect(rows.rows[0].done).toBe(1);
    expect(rows.rows[0].missed_checkpoint_ids).toEqual([pointIds[1]]);

    const notices = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.notification_tb WHERE user_id = $1 AND type = 'tour_missed'`,
      [ownerId],
    );
    expect(Number(notices.rows[0].n)).toBe(1);

    // เรียกซ้ำ → ไม่เพิ่มแถว/แจ้งเตือน
    await rounds.closeRounds(controlledNow);
    const again = await pool.query(`SELECT 1 FROM app.tour_round_tb WHERE tour_site_id = $1`, [siteId]);
    expect(again.rowCount).toBe(1);
    const noticesAgain = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.notification_tb WHERE user_id = $1 AND type = 'tour_missed'`,
      [ownerId],
    );
    expect(Number(noticesAgain.rows[0].n)).toBe(1);
  });

  it('does not record a round that started before schedule_changed_date', async () => {
    const ownerId = await createUser();
    const { schedule, window, controlledNow } = latestRound();
    // แก้รอบตรวจหลังรอบเริ่มแล้ว → รอบนั้นต้องไม่ถูกบันทึก/แจ้ง
    const changedAt = new Date(window.start.getTime() + 30_000);
    const { siteId } = await createSite(ownerId, schedule, {
      changedAt,
      roundStart: window.start,
      points: [{ name: 'Gate', lat: 13.7565, lng: 100.5018 }],
    });

    await rounds.closeRounds(controlledNow);
    const rows = await pool.query(`SELECT 1 FROM app.tour_round_tb WHERE tour_site_id = $1`, [siteId]);
    expect(rows.rowCount).toBe(0);
    const notices = await pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.notification_tb WHERE user_id = $1 AND type = 'tour_missed'`,
      [ownerId],
    );
    expect(Number(notices.rows[0].n)).toBe(0);
  });
});

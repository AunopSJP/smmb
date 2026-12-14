import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// error ฝั่งผู้ใช้ (D-30 · R1-A4) — รับได้แม้ยังไม่ล็อกอิน · รวม error ซ้ำ · เห็นที่ D11
describe('Client errors (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 10;
  const phone = () => `06${run}${seq++}`;
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  let globalTerms: string;
  let admin: { id: string; cookie: string };

  const signupOwner = async () => {
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'err user', phone: phone(), password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    return { id: res.body.id as string, cookie: cookieOf(res) };
  };
  const makeAdmin = async () => {
    const u = await signupOwner();
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [u.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1,'admin')`, [u.id]);
    return u;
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
    admin = await makeAdmin();
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('accepts anonymous errors, strips query strings, and aggregates duplicates', async () => {
    const body = {
      kind: 'error',
      message: `TypeError: boom ${run} 0812345678`,
      stack: 'at run (/officer?token=secret:1:2)',
      path: '/officer?token=secret',
    };
    await http().post('/api/v1/client-errors').send(body).expect(202);
    await http().post('/api/v1/client-errors').send(body).expect(202);

    const { rows } = await pool.query<{ count: number; path: string; message: string; stack: string; source: string }>(
      `SELECT count, path, message, stack, source FROM app.client_error_tb
       WHERE kind = 'error' AND message = $1`,
      [`TypeError: boom ${run} 0xxxxxxxxx`],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ count: 2, path: '/officer', source: 'client' });
    expect(rows[0].stack).toContain('?…');
    expect(rows[0].stack).not.toContain('secret');
  });

  it('rejects malformed payloads', async () => {
    await http().post('/api/v1/client-errors').send({ kind: 'wat', message: 'x' }).expect(400);
    await http().post('/api/v1/client-errors').send({ kind: 'error' }).expect(400);
    await http().post('/api/v1/client-errors').send({ kind: 'error', message: 'x', nope: 1 }).expect(400);
  });

  it('rate limits a single client to 30 errors per minute', async () => {
    for (let i = 0; i < 30; i++) {
      await http().post('/api/v1/client-errors').send({ kind: 'rejection', message: `rate ${i}`, path: '/home' }).expect(202);
    }
    const blocked = await http().post('/api/v1/client-errors').send({ kind: 'rejection', message: 'rate over', path: '/home' }).expect(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
  });

  it('shows client errors in the admin log (D11)', async () => {
    await http().post('/api/v1/client-errors').send({ kind: 'error', message: 'log me', path: '/agency' }).expect(202);
    const res = await http().get('/api/v1/admin/logs?type=client_error').set('Cookie', admin.cookie).expect(200);
    expect(res.body.data.some((r: { type: string; result: string; details: string }) => r.type === 'client_error' && r.result === 'error' && r.details.includes('log me'))).toBe(true);
  });
});

import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createHash } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { SessionService } from '../src/auth/session.service.js';
import { newRecoveryCode, normalizeRecoveryCode } from '../src/common/codes.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// passkey + รหัสกู้คืนของแอดมิน (D-36 · R1-A6)
// ไฟล์นี้เปิด PASSKEY_ENFORCE ก่อน import AppModule (ConfigModule อ่าน env ตอน import)
process.env.PASSKEY_ENFORCE = 'on';
const { AppModule } = await import('../src/app.module.js');

describe('Admin passkey (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  let sessions: SessionService;
  const counters = new MemoryCounterStore();
  const http = () => request(app.getHttpServer());
  const run = String(Date.now()).slice(-6);
  let seq = 10;
  const phone = () => `07${run}${seq++}`;
  const cookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
  let globalTerms: string;

  /** สมัครเจ้าของบ้าน (ได้ session ปกติ) แล้วเปลี่ยนเป็นแอดมิน — passkey ยังไม่มี */
  const makeAdmin = async (): Promise<{ id: string; phone: string; cookie: string }> => {
    const p = phone();
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'Admin A6', phone: p, password: 'password123', house_no: '9/9', terms_version: globalTerms })
      .expect(201);
    const id = res.body.id as string;
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1,'admin')`, [id]);
    return { id, phone: p, cookie: cookieOf(res) };
  };

  const addDummyPasskey = async (userId: string) => {
    await pool.query(
      `INSERT INTO app.admin_passkey_tb (user_id, credential_id, public_key, counter, device_name)
       VALUES ($1, $2, $3, 0, 'test key')`,
      [userId, `cred-${userId}-${run}`, Buffer.from([1, 2, 3, 4])],
    );
  };

  const addCode = async (userId: string, kind: 'setup' | 'recovery') => {
    const code = newRecoveryCode();
    await pool.query(
      `INSERT INTO app.admin_recovery_code_tb (user_id, kind, code_hash, expires_date)
       VALUES ($1, $2, $3, CASE WHEN $2 = 'setup' THEN now() + interval '24 hours' ELSE NULL END)`,
      [userId, kind, sha256(normalizeRecoveryCode(code))],
    );
    return code;
  };

  const adminCookie = async (userId: string, verifiedAt = 'now()'): Promise<string> => {
    const { token } = await sessions.create(pool, userId, {}, { adminSession: true });
    if (verifiedAt !== 'now()') {
      await pool.query(`UPDATE app.session_tb SET passkey_verified_date = ${verifiedAt} WHERE token_hash = $1`, [
        sha256(token),
      ]);
    }
    return `sid=${token}`;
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
    sessions = app.get(SessionService);
    globalTerms = (await http().get('/api/v1/terms/current').expect(200)).body.version;
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
    delete process.env.PASSKEY_ENFORCE;
  });

  it('admin without a passkey cannot finish signing in (setup code required)', async () => {
    const admin = await makeAdmin();
    const res = await http().post('/api/v1/auth/signin').send({ phone: admin.phone, password: 'password123' }).expect(403);
    expect(res.body.code).toBe('PASSKEY_SETUP_REQUIRED');
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('password alone returns a passkey challenge and no session cookie', async () => {
    const admin = await makeAdmin();
    await addDummyPasskey(admin.id);
    const res = await http().post('/api/v1/auth/signin').send({ phone: admin.phone, password: 'password123' }).expect(200);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.body.data).toBeUndefined();
    expect(res.body.passkey.ticket).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(res.body.passkey.options.challenge).toBeTruthy();
    expect(res.body.passkey.options.allowCredentials).toHaveLength(1);

    const bad = await http().post('/api/v1/auth/passkey/signin').send({ ticket: 'x'.repeat(30), response: {} }).expect(401);
    expect(bad.body.code).toBe('PASSKEY_TICKET_INVALID');
  });

  it('setup options accept the one-time setup code only; a fake assertion is rejected', async () => {
    const admin = await makeAdmin();
    const setup = await addCode(admin.id, 'setup');

    const wrong = await http()
      .post('/api/v1/auth/passkey/setup/options')
      .send({ phone: admin.phone, password: 'password123', code: 'AAAAA-AAAAA-AAAAA-AAAAA' })
      .expect(401);
    expect(wrong.body.code).toBe('RECOVERY_CODE_INVALID');

    const options = await http()
      .post('/api/v1/auth/passkey/setup/options')
      .send({ phone: admin.phone, password: 'password123', code: setup })
      .expect(200);
    expect(options.body.options.rp.id).toBeTruthy();

    const fake = await http()
      .post('/api/v1/auth/passkey/setup')
      .send({
        ticket: options.body.ticket,
        response: { id: 'fake', rawId: 'fake', type: 'public-key', response: {}, clientExtensionResults: {} },
      })
      .expect(400);
    expect(fake.body.code).toBe('PASSKEY_VERIFY_FAILED');
  });

  it('an admin session from a password-only login is refused on /admin/*, while other roles are unchanged', async () => {
    const admin = await makeAdmin();
    // cookie นี้สร้างก่อนได้บทบาท admin → admin_session=false
    await http().get('/api/v1/admin/overview').set('Cookie', admin.cookie).expect(403).expect((r) => {
      expect(r.body.code).toBe('PASSKEY_REQUIRED');
    });
    await http().get('/api/v1/me').set('Cookie', admin.cookie).expect(200);

    // บทบาทอื่นไม่เปลี่ยน: เจ้าของบ้านล็อกอินได้ทันที
    const p = phone();
    const owner = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'Owner A6', phone: p, password: 'password123', house_no: '1/2', terms_version: globalTerms })
      .expect(201);
    expect(owner.body.id).toBeTruthy();
    expect(owner.body.passkey).toBeUndefined();
  });

  it('sensitive admin routes need a passkey confirmation within 5 minutes', async () => {
    const admin = await makeAdmin();
    const fresh = await adminCookie(admin.id);
    await http().get(`/api/v1/admin/users/${admin.id}`).set('Cookie', fresh).expect(200);

    const stale = await adminCookie(admin.id, `now() - interval '6 minutes'`);
    const denied = await http().get(`/api/v1/admin/users/${admin.id}`).set('Cookie', stale).expect(403);
    expect(denied.body.code).toBe('PASSKEY_REAUTH_REQUIRED');

    // ยืนยันใหม่ (จำลองด้วยการเลื่อนเวลา) → ผ่าน
    await pool.query(
      `UPDATE app.session_tb SET passkey_verified_date = now() WHERE token_hash = $1`,
      [sha256(stale.slice('sid='.length))],
    );
    await http().get(`/api/v1/admin/users/${admin.id}`).set('Cookie', stale).expect(200);
  });

  it('admin sessions last 12 hours and never slide', async () => {
    const admin = await makeAdmin();
    const cookie = await adminCookie(admin.id);
    const hash = sha256(cookie.slice('sid='.length));
    const read = async () =>
      (
        await pool.query<{ hours: number; last_seen: string }>(
          `SELECT round(extract(epoch FROM (expire_date - now())) / 3600)::int AS hours,
                  last_seen_date::text AS last_seen
           FROM app.session_tb WHERE token_hash = $1`,
          [hash],
        )
      ).rows[0];

    const before = await read();
    expect(before.hours).toBeGreaterThanOrEqual(11);
    expect(before.hours).toBeLessThanOrEqual(13);

    await pool.query(`UPDATE app.session_tb SET last_seen_date = now() - interval '2 hours' WHERE token_hash = $1`, [hash]);
    const seen = (await read()).last_seen;
    await http().get('/api/v1/me').set('Cookie', cookie).expect(200);
    const after = await read();
    expect(after.last_seen).toBe(seen); // ไม่ต่ออายุ (ไม่ sliding)
    expect(after.hours).toBeLessThanOrEqual(before.hours + 0.1);
  });
});

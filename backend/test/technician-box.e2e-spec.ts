import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import pg from 'pg';
import request from 'supertest';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

// ช่างติดตั้ง (api.md §10 · smmb-design.md §21) — สร้างบัญชี · มอบหมายตู้ 7 วัน · ขอบเขตข้อมูล
describe('Technician (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  let terms: string;
  const run = String(Date.now()).slice(-6);
  let seq = 10;
  const http = () => request(app.getHttpServer());
  const cookieOf = (res: request.Response) => ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  const phone = () => `06${run}${seq++}`;
  interface Acct { id: string; cookie: string }
  const signup = async (): Promise<Acct> => {
    const res = await http().post('/api/v1/auth/signup/owner').send({ name: 'เจ้าของ', phone: phone(), password: 'password123', house_no: '9/9', terms_version: terms }).expect(201);
    return { id: res.body.id as string, cookie: cookieOf(res) };
  };
  let admin: Acct;

  const newBox = async () => (await http().post('/api/v1/admin/boxes').set('Cookie', admin.cookie).send({ count: 1 }).expect(201)).body[0] as { box_id: string; qr: { slot: string; url: string }[] };
  const assign = (box: string, userId: string | null) => http().put(`/api/v1/admin/boxes/${box}/technician`).set('Cookie', admin.cookie).send({ user_id: userId });

  /** แอดมินสร้างช่าง → ช่างล็อกอิน เปลี่ยนรหัส ยอมรับข้อตกลง */
  const technician = async (): Promise<Acct> => {
    const p = phone();
    const made = (await http().post('/api/v1/admin/technicians').set('Cookie', admin.cookie).send({ name: 'ช่างหนึ่ง', phone: p }).expect(201)).body;
    expect(made.existing_account).toBe(false);
    const login = await http().post('/api/v1/auth/signin').send({ phone: p, password: made.temp_password }).expect(200);
    const cookie = cookieOf(login);
    expect((await http().get('/api/v1/technician/boxes').set('Cookie', cookie).expect(403)).body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await http().post('/api/v1/auth/change-password').set('Cookie', cookie).send({ current_password: made.temp_password, new_password: 'password456' }).expect(200);
    const next = cookieOf(await http().post('/api/v1/auth/signin').send({ phone: p, password: 'password456' }).expect(200));
    await http().post('/api/v1/me/terms').set('Cookie', next).send({ terms_version: terms }).expect((r) => expect(r.status).toBeLessThan(300));
    return { id: made.id as string, cookie: next };
  };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(COUNTER_STORE).useValue(counters).compile();
    app = mod.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    pool = app.get(PG_POOL);
    terms = (await http().get('/api/v1/terms/current').expect(200)).body.version;
    admin = await signup();
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [admin.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, 'admin')`, [admin.id]);
  });
  beforeEach(() => counters.clear());
  afterAll(async () => {
    await app.close();
  });

  it('sees only assigned boxes, with no personal data beyond the house number', async () => {
    const tech = await technician();
    const mine = await newBox();
    const other = await newBox();
    await assign(mine.box_id, tech.id).expect(200);

    const list = await http().get('/api/v1/technician/boxes').set('Cookie', tech.cookie).expect(200);
    expect(list.body.data.map((b: { id: string }) => b.id)).toEqual([mine.box_id]);
    const detail = await http().get(`/api/v1/technician/boxes/${mine.box_id}`).set('Cookie', tech.cookie).expect(200);
    expect(Object.keys(detail.body).sort()).toEqual(['activation', 'assigned_until', 'bound', 'fw', 'house_no', 'id', 'last_seen_at', 'status']);
    expect(detail.body.activation.url).toBe(mine.qr.find((q) => q.slot === 'activate')!.url);

    for (const path of ['', '/preview']) await http().get(`/api/v1/technician/boxes/${other.box_id}${path}`).set('Cookie', tech.cookie).expect(404);
    await http().post(`/api/v1/technician/boxes/${other.box_id}/device-secret`).set('Cookie', tech.cookie).expect(404);
    await http().post(`/api/v1/technician/boxes/${other.box_id}/test-jobs`).set('Cookie', tech.cookie).expect(404);
    // ไม่มีสิทธิ์แอดมิน
    await http().get(`/api/v1/admin/boxes/${mine.box_id}`).set('Cookie', tech.cookie).expect(404);
  });

  it('reveals the secret (logged as the technician) and runs test jobs only', async () => {
    const tech = await technician();
    const box = await newBox();
    await assign(box.box_id, tech.id).expect(200);
    const secret = await http().post(`/api/v1/technician/boxes/${box.box_id}/device-secret`).set('Cookie', tech.cookie).expect(200);
    expect(secret.body.device_secret).toBeTruthy();
    const log = await pool.query(`SELECT 1 FROM app.data_access_log_tb WHERE actor_user_id = $1 AND subject_id = $2 AND fields = '{device_secret}'`, [tech.id, box.box_id]);
    expect(log.rowCount).toBe(1);

    const job = (await http().post(`/api/v1/technician/boxes/${box.box_id}/test-jobs`).set('Cookie', tech.cookie).expect(201)).body;
    await http().get(`/api/v1/technician/boxes/${box.box_id}/test-jobs/${job.id}`).set('Cookie', tech.cookie).expect(200);
    await pool.query(`UPDATE app.box_job_tb SET type = 'inspect' WHERE box_job_id = $1`, [job.id]);
    await http().get(`/api/v1/technician/boxes/${box.box_id}/test-jobs/${job.id}`).set('Cookie', tech.cookie).expect(404);
  });

  it('access ends after 7 days, on removal, on reassignment and when the role is removed', async () => {
    const a = await technician();
    const b = await technician();
    const box = await newBox();
    const get = (t: Acct) => http().get(`/api/v1/technician/boxes/${box.box_id}`).set('Cookie', t.cookie);

    const res = await assign(box.box_id, a.id).expect(200);
    const days = (Date.parse(res.body.technician.expires_at) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7.01);

    await pool.query(`UPDATE app.box_tb SET technician_expire_date = now() - interval '1 second' WHERE box_id = $1`, [box.box_id]);
    await get(a).expect(404);

    await assign(box.box_id, a.id).expect(200);
    await assign(box.box_id, b.id).expect(200);
    await get(a).expect(404);
    await get(b).expect(200);

    await assign(box.box_id, null).expect(200);
    await get(b).expect(404);

    await assign(box.box_id, b.id).expect(200);
    await http().delete(`/api/v1/admin/users/${b.id}/roles/technician`).set('Cookie', admin.cookie).expect((r) => expect(r.status).toBeLessThan(300));
    expect((await pool.query(`SELECT technician_user_id FROM app.box_tb WHERE box_id = $1`, [box.box_id])).rows[0].technician_user_id).toBeNull();
    await get(b).expect(404);
  });

  it('an existing account only gains the role; admins and non-technicians are refused; activation QR hides once bound', async () => {
    const owner = await signup();
    const { rows } = await pool.query<{ phone: string }>(`SELECT phone FROM app.user_tb WHERE user_id = $1`, [owner.id]);
    const box = await newBox();
    expect((await assign(box.box_id, owner.id).expect(400)).body.code).toBe('TECHNICIAN_INVALID');
    const made = await http().post('/api/v1/admin/technicians').set('Cookie', admin.cookie).send({ name: 'ชื่อใหม่', phone: rows[0].phone }).expect(201);
    expect(made.body).toEqual({ id: owner.id, existing_account: true, temp_password: null });

    const adminPhone = (await pool.query<{ phone: string }>(`SELECT phone FROM app.user_tb WHERE user_id = $1`, [admin.id])).rows[0].phone;
    expect((await http().post('/api/v1/admin/technicians').set('Cookie', admin.cookie).send({ name: 'x', phone: adminPhone }).expect(403)).body.code).toBe('ADMIN_ROLE_EXCLUSIVE');

    await assign(box.box_id, owner.id).expect(200);
    await http().post('/api/v1/boxes/activate').set('Cookie', owner.cookie).send({ qr_text: box.qr.find((q) => q.slot === 'activate')!.url }).expect(200);
    const detail = await http().get(`/api/v1/technician/boxes/${box.box_id}`).set('Cookie', owner.cookie).expect(200);
    expect(detail.body).toMatchObject({ bound: true, house_no: '9/9', activation: null });
  });
});

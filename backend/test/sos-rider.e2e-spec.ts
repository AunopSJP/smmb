import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import pg from 'pg';
import request from 'supertest';
import { SHORT_WINDOW, allDayWindows } from './all-day-zone.js';
import { acceptPendingHouses } from './zone-consent.js';
import { COMPLETE_HOUSE } from './complete-house.js';
import { configureApp } from '../src/app-setup.js';
import { AppModule } from '../src/app.module.js';
import { PG_POOL } from '../src/db/db.module.js';
import { PUSH_SENDER, type PushSender } from '../src/push/push.sender.js';
import { SosService } from '../src/sos/sos.service.js';
import { COUNTER_STORE, MemoryCounterStore } from '../src/rate-limit/rate-limit.store.js';

class SilentSender implements PushSender {
  readonly enabled = true;
  readonly publicKey = 'k';
  async send() {}
}

interface Registered {
  box_id: string;
  device_secret: string;
  qr: { slot: 1 | 2 | 'activate'; url: string; print_code: string }[];
}

// ไรเดอร์ (api.md §5) + SOS (api.md §7) + หน้าหลักเจ้าของบ้าน (api.md §4.2–4.3)
describe('Rider + SOS + owner home (e2e)', () => {
  let app: NestExpressApplication;
  let pool: pg.Pool;
  const counters = new MemoryCounterStore();
  let terms: string;
  const run = String(Date.now()).slice(-6);
  let seq = 0;
  const phone = () => `04${run.slice(-5)}${String(seq++).padStart(3, '0')}`;
  const PW = 'password123';

  const http = () => request(app.getHttpServer());
  const sid = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('sid='))!.split(';')[0];
  const as = (cookie: string) => ({
    get: (url: string) => http().get(url).set('Cookie', cookie),
    post: (url: string, body: object = {}) => http().post(url).set('Cookie', cookie).send(body),
    put: (url: string, body: object = {}) => http().put(url).set('Cookie', cookie).send(body),
  });
  const enablePush = (cookie: string) =>
    as(cookie)
      .post('/api/v1/me/push/subscriptions', { endpoint: `https://fcm.googleapis.com/fcm/send/sr-${run}-${seq++}`, keys: { p256dh: 'p', auth: 'a' } })
      .expect(201);
  const token = (b: Registered, slot: 1 | 2 = 1) => b.qr.find((q) => q.slot === slot)!.url.split('/b/')[1];

  let admin: { id: string; cookie: string };

  const owner = async (house = '9/1') => {
    const o = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'สมศรี', phone: phone(), password: PW, house_no: house, terms_version: terms })
      .expect(201);
    return { id: o.body.id as string, cookie: sid(o), phone: o.body.phone as string };
  };
  const boundBox = async (house = '9/1') => {
    const [b] = (await as(admin.cookie).post('/api/v1/admin/boxes', { count: 1 }).expect(201)).body as Registered[];
    const o = await owner(house);
    await as(o.cookie).post('/api/v1/boxes/activate', { qr_text: b.qr[2].url }).expect(200);
    await http().patch(`/api/v1/boxes/${b.box_id}`).set('Cookie', o.cookie).send(COMPLETE_HOUSE).expect(200);
    return { b, owner: o };
  };
  /** หน่วยงาน + หัวหน้า (ไม่อยู่ในโซน) + เจ้าหน้าที่ในโซนที่มีบ้านนี้ */
  const agencyCovering = async (boxId: string | null) => {
    const res = await http()
      .post('/api/v1/auth/signup/agency')
      .send({ agency: { name: `หน่วย ${run}-${seq++}`, type: 'guard', contact: 'ป้อม 02-000-0000' }, head: { name: 'หัวหน้า', phone: phone(), password: PW }, terms_version: terms })
      .expect(201);
    const code = (await as(admin.cookie).post(`/api/v1/admin/agencies/${res.body.agency.id}/approve`).expect(200)).body.group_code;
    const head = { id: res.body.id as string, cookie: sid(res) };
    await enablePush(head.cookie);
    const o = await http()
      .post('/api/v1/auth/signup/officer')
      .send({ name: `ส.ต.ต. ${seq}`, phone: phone(), password: PW, group_code: code, terms_version: terms })
      .expect(201);
    const officer = { id: o.body.id as string, cookie: sid(o) };
    await as(head.cookie).post(`/api/v1/agency/members/${officer.id}/approve`).expect(200);
    await enablePush(officer.cookie);
    if (boxId) {
      const z = (await as(head.cookie).post('/api/v1/agency/zones', { name: `z${seq++}`, windows: SHORT_WINDOW }).expect(201)).body;
      await allDayWindows(pool, z.id);
      await as(head.cookie).put(`/api/v1/agency/zones/${z.id}/houses`, { box_ids: [boxId] }).expect(200);
      await acceptPendingHouses(pool);
      await as(head.cookie).put(`/api/v1/agency/zones/${z.id}/officers`, { user_ids: [officer.id] }).expect(200);
    }
    return { head, officer, name: res.body.agency.name as string };
  };
  const notified = async (userId: string, type: string) =>
    (await pool.query(`SELECT data FROM app.notification_tb WHERE user_id = $1 AND type = $2 ORDER BY created_date`, [userId, type])).rows;
  const ageStage = (id: string) =>
    pool.query(`UPDATE app.sos_case_tb SET stage_changed_date = now() - interval '31 seconds' WHERE sos_case_id = $1`, [id]);

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(COUNTER_STORE)
      .useValue(counters)
      .overrideProvider(PUSH_SENDER)
      .useValue(new SilentSender())
      .compile();
    app = mod.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    pool = app.get(PG_POOL);
    terms = (await http().get('/api/v1/terms/current').expect(200)).body.version;
    const res = await http()
      .post('/api/v1/auth/signup/owner')
      .send({ name: 'แอดมิน', phone: phone(), password: PW, house_no: '1', terms_version: terms })
      .expect(201);
    await pool.query(`DELETE FROM app.user_role_tb WHERE user_id = $1`, [res.body.id]);
    await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, 'admin')`, [res.body.id]);
    admin = { id: res.body.id, cookie: sid(res) };
  });

  beforeEach(() => counters.clear());
  afterAll(async () => app.close());

  describe('rider', () => {
    it('scan → deliver → owner notified and sees it in history; a ticket works once', async () => {
      const { b, owner: o } = await boundBox('12/7');
      const scan = await http().get(`/api/v1/public/qr/${token(b)}`).expect(200);
      expect(scan.body).toMatchObject({ house_no: '12/7', box_code: b.box_id, box_status: 'active', delivery_ticket: expect.stringMatching(/^SMMB-T1\./) });
      expect(JSON.stringify(scan.body)).not.toMatch(/สมศรี|phone|owner/);

      await http()
        .post('/api/v1/public/deliveries')
        .send({ delivery_ticket: scan.body.delivery_ticket, message: '  วางไว้ในตู้แล้วครับ  ' })
        .expect(201);
      expect((await http().post('/api/v1/public/deliveries').send({ delivery_ticket: scan.body.delivery_ticket }).expect(410)).body.code).toBe('TICKET_EXPIRED');
      expect(await notified(o.id, 'delivered')).toHaveLength(1);

      const home = (await as(o.cookie).get(`/api/v1/boxes/${b.box_id}`).expect(200)).body;
      expect(home.latest_events[0]).toMatchObject({ type: 'delivered', method: 'scan', qr_slot: 1, message: 'วางไว้ในตู้แล้วครับ' });
      expect(home.coverage).toEqual({ has_officer: false, agency_names: [] });
      const other = await owner();
      await as(other.cookie).get(`/api/v1/boxes/${b.box_id}`).expect(404);
    });

    it('typing the code works (any case/dashes); wrong codes and forged tickets are refused', async () => {
      const { b } = await boundBox();
      const code = b.qr[1].print_code.toLowerCase();
      const r = await http().get(`/api/v1/public/codes/${code}`).expect(200);
      await http().post('/api/v1/public/deliveries').send({ delivery_ticket: r.body.delivery_ticket }).expect(201);
      expect((await http().get('/api/v1/public/codes/AAAA-AAAA').expect(404)).body.code).toBe('QR_INVALID');
      await http().get('/api/v1/public/qr/BX00001-1-AAAAAA').expect(404);
      const forged = r.body.delivery_ticket.slice(0, -3) + 'AAA';
      await http().post('/api/v1/public/deliveries').send({ delivery_ticket: forged }).expect(410);
    });

    it('5 deliveries an hour per mailbox, then DELIVERY_LIMIT', async () => {
      const { b } = await boundBox();
      for (let i = 0; i < 5; i++) {
        const t = (await http().get(`/api/v1/public/qr/${token(b)}`).expect(200)).body.delivery_ticket;
        await http().post('/api/v1/public/deliveries').send({ delivery_ticket: t }).expect(201);
      }
      const t = (await http().get(`/api/v1/public/qr/${token(b)}`).expect(200)).body.delivery_ticket;
      const limited = await http().post('/api/v1/public/deliveries').send({ delivery_ticket: t }).expect(429);
      expect(limited.body.code).toBe('DELIVERY_LIMIT');
      expect(typeof limited.body.retry_at).toBe('string');
      expect(new Date(limited.body.retry_at as string).getTime()).toBeGreaterThan(Date.now());
      // ข้อความถึงเจ้าของยาวเกินเพดานถูกปฏิเสธ
      const tooLong = await http().post('/api/v1/public/deliveries').send({ delivery_ticket: t, message: 'x'.repeat(201) }).expect(400);
      expect(tooLong.status).toBe(400);
    });

    it('a mailbox with no owner is shown as not in service', async () => {
      const [b] = (await as(admin.cookie).post('/api/v1/admin/boxes', { count: 1 }).expect(201)).body as Registered[];
      const r = await http().get(`/api/v1/public/qr/${token(b)}`).expect(200);
      expect(r.body.box_status).toBe('service_closed');
      expect((await http().post('/api/v1/public/deliveries').send({ delivery_ticket: r.body.delivery_ticket }).expect(403)).body.code).toBe('BOX_SERVICE_CLOSED');
    });
  });

  describe('SOS', () => {
    it('a house in no zone gets SOS_NO_COVERAGE (call 191/1669) and nothing is created', async () => {
      const { b, owner: o } = await boundBox();
      const r = await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(200);
      expect(r.body).toEqual({ code: 'SOS_NO_COVERAGE', call: ['191', '1669'], admin_alerted: true });
      const alerts = await pool.query(`SELECT count(*)::int AS n FROM app.notification_tb WHERE type = 'sos_no_coverage' AND data->>'box_id' = $1`, [b.box_id]);
      expect(alerts.rows[0].n).toBeGreaterThan(0);
      expect((await pool.query(`SELECT count(*)::int AS n FROM app.sos_case_tb WHERE box_id = $1`, [b.box_id])).rows[0].n).toBe(0);
    });

    it('zone officers of every agency get it first, then whole agencies, then "call yourself"; first to accept wins', async () => {
      const { b, owner: o } = await boundBox('55/5');
      const police = await agencyCovering(b.box_id);
      const guard = await agencyCovering(b.box_id);

      const sos = (await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(201)).body;
      expect(sos).toMatchObject({ status: 'open', stage: 'zone', accepted_by: null });
      expect((await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(409)).body).toMatchObject({ code: 'SOS_ALREADY_OPEN', sos: { id: sos.id } });

      // ขั้นโซน: เจ้าหน้าที่ในโซนของทั้งสองหน่วยงาน (หัวหน้าที่ไม่อยู่ในโซนยังไม่ได้)
      expect(await notified(police.officer.id, 'sos_new')).toHaveLength(1);
      expect(await notified(guard.officer.id, 'sos_new')).toHaveLength(1);
      // เบอร์เจ้าของบ้านห้ามอยู่ในแจ้งเตือน (ส่งถึงหลายคน + ค้างในประวัติ) — เห็นได้เฉพาะในหน้าเคสตอน SOS เปิดอยู่
      for (const n of [...(await notified(police.officer.id, 'sos_new')), ...(await notified(guard.officer.id, 'sos_new'))]) {
        expect(JSON.stringify(n.data)).not.toContain(o.phone);
        expect(n.data).not.toHaveProperty('phone');
      }
      expect(await notified(police.head.id, 'sos_new')).toHaveLength(0);
      await as(police.head.cookie).get(`/api/v1/sos/${sos.id}/card`).expect(404);
      const card = (await as(guard.officer.cookie).get(`/api/v1/sos/${sos.id}/card`).expect(200)).body;
      expect(card).toMatchObject({ house_no: '55/5', owner: { name: 'สมศรี', phone: o.phone } });

      // 30 วิ → ขั้นหน่วยงาน (หัวหน้าทุกหน่วยงานได้ด้วย)
      await ageStage(sos.id);
      expect((await as(o.cookie).get(`/api/v1/sos/${sos.id}`).expect(200)).body.stage).toBe('agency');
      expect(await notified(police.head.id, 'sos_new')).toHaveLength(1);
      expect(await notified(guard.head.id, 'sos_new')).toHaveLength(1);
      expect(await notified(police.officer.id, 'sos_new')).toHaveLength(1); // ไม่แจ้งซ้ำ

      // 60 วิ → ให้เจ้าของบ้านโทร 191 เอง (ยังเปิดรอคนรับต่อ)
      await ageStage(sos.id);
      expect((await as(o.cookie).get(`/api/v1/sos/${sos.id}`).expect(200)).body).toMatchObject({ stage: 'call_yourself', status: 'open' });

      // คนแรกได้ · คนที่สองได้ 409 + ชื่อคนที่รับ
      const acc = await as(guard.officer.cookie).post(`/api/v1/sos/${sos.id}/accept`).expect(200);
      expect(acc.body).toMatchObject({ status: 'accepted', mine: true });
      const late = await as(police.head.cookie).post(`/api/v1/sos/${sos.id}/accept`).expect(409);
      expect(late.body).toMatchObject({ code: 'SOS_ALREADY_TAKEN', accepted_by: { agency_name: guard.name } });
      expect(await notified(police.officer.id, 'sos_taken')).toHaveLength(1);

      // เจ้าของบ้านเห็นเบอร์คนรับเฉพาะตอนเปิดอยู่
      const ownerView = (await as(o.cookie).get(`/api/v1/sos/${sos.id}`).expect(200)).body;
      expect(ownerView.accepted_by).toMatchObject({ agency_name: guard.name, phone: expect.stringMatching(/^0\d{9}$/) });
      expect(await notified(o.id, 'sos_accepted')).toHaveLength(1);

      await as(police.officer.cookie).post(`/api/v1/sos/${sos.id}/close`, { note: 'x' }).expect(409);
      await as(guard.officer.cookie).post(`/api/v1/sos/${sos.id}/close`, { note: 'ตรวจแล้ว ปลอดภัย' }).expect(200);
      const closed = (await as(o.cookie).get(`/api/v1/sos/${sos.id}`).expect(200)).body;
      expect(closed).toMatchObject({ status: 'closed', close_note: 'ตรวจแล้ว ปลอดภัย' });
      expect(closed.accepted_by.phone).toBeNull();
      const list = (await as(guard.officer.cookie).get('/api/v1/sos?status=closed').expect(200)).body;
      expect(list.find((c: { id: string }) => c.id === sos.id).owner).toBeNull();

      // เห็นเบอร์ข้ามบทบาท → บันทึก data access log
      const log = await pool.query(`SELECT count(*)::int AS n FROM app.data_access_log_tb WHERE fields @> ARRAY['sos:' || $1]`, [sos.id]);
      expect(log.rows[0].n).toBeGreaterThan(0);
    });

    it('cancel tells everyone; accepting after cancel is 410; strangers get 404', async () => {
      const { b, owner: o } = await boundBox();
      const ag = await agencyCovering(b.box_id);
      const stranger = await agencyCovering(null);
      const sos = (await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(201)).body;
      await as(stranger.officer.cookie).get(`/api/v1/sos/${sos.id}`).expect(404);
      await as(stranger.officer.cookie).post(`/api/v1/sos/${sos.id}/accept`).expect(404);

      await as(o.cookie).post(`/api/v1/sos/${sos.id}/cancel`, { reason: 'mistake' }).expect(200);
      expect(await notified(ag.officer.id, 'sos_cancelled')).toHaveLength(1);
      expect((await as(ag.officer.cookie).post(`/api/v1/sos/${sos.id}/accept`).expect(410)).body.code).toBe('SOS_CANCELLED');
      expect((await as(o.cookie).post(`/api/v1/sos/${sos.id}/cancel`, { reason: 'safe' }).expect(409)).body.code).toBe('SOS_CLOSED');
    });

    it('the owner never gets their own SOS, even as an officer in that zone; no zone officers → straight to agency', async () => {
      const { b, owner: o } = await boundBox();
      const ag = await agencyCovering(b.box_id);
      // เจ้าของบ้านเป็นเจ้าหน้าที่หน่วยงานเดียวกันด้วย และอยู่ในโซนนั้น
      const code = (await as(ag.head.cookie).get('/api/v1/agency').expect(200)).body.group_code;
      await as(o.cookie).post('/api/v1/me/agency/join', { group_code: code, terms_version: terms }).expect(201);
      await as(ag.head.cookie).post(`/api/v1/agency/members/${o.id}/approve`).expect(200);
      const zones = (await as(ag.head.cookie).get('/api/v1/agency/zones').expect(200)).body;
      await as(ag.head.cookie).put(`/api/v1/agency/zones/${zones[0].id}/officers`, { user_ids: [o.id] }).expect(200); // เหลือแค่เจ้าของบ้าน

      const sos = (await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(201)).body;
      expect(sos.stage).toBe('agency'); // ไม่มีเจ้าหน้าที่อื่นในโซน → ข้ามไปขั้นหน่วยงาน
      expect(await notified(o.id, 'sos_new')).toHaveLength(0);
      expect(await notified(ag.officer.id, 'sos_new')).toHaveLength(1);
      expect(await notified(ag.head.id, 'sos_new')).toHaveLength(1);
    });

    describe('repeat while nobody has accepted', () => {
      /** เวลา = จุดเริ่มรอบในฐานข้อมูล + กี่วินาที */
      const repeatAt = async (id: string, seconds: number) => {
        const { rows } = await pool.query<{ repeat_start_date: Date }>(`SELECT repeat_start_date FROM app.sos_case_tb WHERE sos_case_id = $1`, [id]);
        await app.get(SosService).repeatAll(new Date(rows[0].repeat_start_date.getTime() + seconds * 1000));
      };
      const sent = async (userId: string, sosId: string) => (await notified(userId, 'sos_new')).filter((n) => n.data.sos_id === sosId);
      const openSos = async () => {
        const { b, owner: o } = await boundBox();
        const ag = await agencyCovering(b.box_id);
        const sos = (await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(201)).body;
        return { o, ag, id: sos.id as string };
      };

      it('every minute from creation up to 10 minutes, once per minute, and escalation is unchanged', async () => {
        const { o, ag, id } = await openSos();
        await repeatAt(id, 59);
        expect(await sent(ag.officer.id, id)).toHaveLength(1);
        await repeatAt(id, 61);
        await repeatAt(id, 62); // เรียกซ้ำ (เช่นหลัง restart) ไม่ส่งซ้อน
        const first = await sent(ag.officer.id, id);
        expect(first).toHaveLength(2);
        expect(first[1].data).toMatchObject({ repeat: true });
        expect(JSON.stringify(first[1].data)).not.toContain(o.phone);
        expect(await sent(ag.head.id, id)).toHaveLength(0); // ยังไม่เลื่อนขั้น = ยังไม่อยู่ในรายชื่อผู้รับ
        expect((await as(o.cookie).get(`/api/v1/sos/${id}`).expect(200)).body.stage).toBe('zone');

        await ageStage(id);
        await as(o.cookie).get(`/api/v1/sos/${id}`).expect(200); // เลื่อนเป็นขั้นหน่วยงาน → หัวหน้าได้ครั้งแรก 1
        for (let m = 2; m <= 10; m++) await repeatAt(id, m * 60 + 1);
        expect(await sent(ag.officer.id, id)).toHaveLength(11);
        expect(await sent(ag.head.id, id)).toHaveLength(10);
        await repeatAt(id, 11 * 60 + 1);
        expect(await sent(ag.officer.id, id)).toHaveLength(11);
      });

      it('minutes missed while the server was down are not sent in a burst; nothing after the window', async () => {
        const a = await openSos();
        await repeatAt(a.id, 5 * 60 + 1);
        await repeatAt(a.id, 5 * 60 + 6);
        expect(await sent(a.ag.officer.id, a.id)).toHaveLength(2);
        const b = await openSos();
        await repeatAt(b.id, 15 * 60);
        expect(await sent(b.ag.officer.id, b.id)).toHaveLength(1);
      });

      it('stops once accepted, closed or cancelled', async () => {
        const a = await openSos();
        await as(a.ag.officer.cookie).post(`/api/v1/sos/${a.id}/accept`).expect(200);
        await repeatAt(a.id, 61);
        await as(a.ag.officer.cookie).post(`/api/v1/sos/${a.id}/close`, { note: 'ok' }).expect(200);
        await repeatAt(a.id, 121);
        expect(await sent(a.ag.officer.id, a.id)).toHaveLength(1);

        const c = await openSos();
        await as(c.o.cookie).post(`/api/v1/sos/${c.id}/cancel`, { reason: 'safe' }).expect(200);
        await repeatAt(c.id, 61);
        expect(await sent(c.ag.officer.id, c.id)).toHaveLength(1);
      });

      it('only recipients who still have access get it (leaving the zone does not remove it)', async () => {
        const { b, owner: o } = await boundBox();
        const left = await agencyCovering(b.box_id);
        const off = await agencyCovering(b.box_id);
        const sos = (await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(201)).body;
        await pool.query(`DELETE FROM app.zone_officer_tb WHERE user_id = $1`, [left.officer.id]);
        await pool.query(`UPDATE app.agency_member_tb SET status = 'disabled' WHERE user_id = $1`, [off.officer.id]);
        await repeatAt(sos.id, 61);
        expect(await sent(left.officer.id, sos.id)).toHaveLength(2);
        expect(await sent(off.officer.id, sos.id)).toHaveLength(1);

        await pool.query(`UPDATE app.user_role_tb SET status = 'disabled' WHERE user_id = $1 AND role = 'officer'`, [left.officer.id]);
        await repeatAt(sos.id, 121);
        expect(await sent(left.officer.id, sos.id)).toHaveLength(2);

        await pool.query(`UPDATE app.user_role_tb SET status = 'active' WHERE user_id = $1 AND role = 'officer'`, [left.officer.id]);
        await pool.query(`UPDATE app.user_tb SET status = 'disabled' WHERE user_id = $1`, [left.officer.id]);
        await repeatAt(sos.id, 181);
        expect(await sent(left.officer.id, sos.id)).toHaveLength(2);
      });
    });

    describe('returning an accepted case', () => {
      const returned = async (sosId: string) =>
        (await pool.query(`SELECT officer_user_id, source, created_date FROM app.sos_return_tb WHERE sos_case_id = $1 ORDER BY created_date`, [sosId])).rows;
      const sent = async (userId: string, type: string, sosId: string) => (await notified(userId, type)).filter((n) => n.data.sos_id === sosId);
      const acceptedSos = async () => {
        const { b, owner: o } = await boundBox('31/1');
        const a = await agencyCovering(b.box_id);
        const c = await agencyCovering(b.box_id);
        const id = (await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(201)).body.id as string;
        await as(a.officer.cookie).post(`/api/v1/sos/${id}/accept`).expect(200);
        return { o, a, c, id };
      };

      it('only the accepting officer can return it; it reopens, tells everyone else and the owner, and is logged', async () => {
        const { o, a, c, id } = await acceptedSos();
        const stranger = await agencyCovering(null);
        await as(stranger.officer.cookie).post(`/api/v1/sos/${id}/return`).expect(404);
        await as(o.cookie).post(`/api/v1/sos/${id}/return`).expect(404);
        expect((await as(c.officer.cookie).post(`/api/v1/sos/${id}/return`).expect(409)).body.code).toBe('SOS_NOT_YOURS');
        expect(await returned(id)).toHaveLength(0);
        // อายุขั้นเก่า: คืนแล้วต้องไม่กระโดดไปขั้นถัดไปทันที
        await ageStage(id);

        const card = (await as(a.officer.cookie).post(`/api/v1/sos/${id}/return`).expect(200)).body;
        expect(card).toMatchObject({ status: 'open', mine: false, accepted_by: null, returned_by_me: true, returned_at: expect.any(String), owner: { phone: o.phone } });
        await as(a.officer.cookie).post(`/api/v1/sos/${id}/return`).expect(200); // กดซ้ำ ไม่บันทึกซ้ำ
        expect(await returned(id)).toEqual([expect.objectContaining({ officer_user_id: a.officer.id, source: 'self' })]);

        const view = (await as(o.cookie).get(`/api/v1/sos/${id}`).expect(200)).body;
        expect(view).toMatchObject({ status: 'open', stage: 'zone', accepted_by: null, returned_at: expect.any(String) });

        expect(await sent(o.id, 'sos_returned', id)).toHaveLength(1);
        const again = (await sent(c.officer.id, 'sos_new', id)).filter((n) => n.data.returned);
        expect(again).toHaveLength(1);
        expect(JSON.stringify(again[0].data)).not.toContain(o.phone);
        expect(await sent(a.officer.id, 'sos_new', id)).toHaveLength(1); // ผู้คืนมีแค่ครั้งแรก

        // รอบส่งซ้ำ 10 นาทีเริ่มใหม่จากตอนคืน และไม่ส่งถึงผู้คืน
        const { rows } = await pool.query(`SELECT repeat_count, repeat_start_date FROM app.sos_case_tb WHERE sos_case_id = $1`, [id]);
        expect(rows[0].repeat_count).toBe(0);
        const start = rows[0].repeat_start_date as Date;
        expect(Math.abs(start.getTime() - (await returned(id))[0].created_date.getTime())).toBeLessThan(1000);
        for (let m = 1; m <= 11; m++) await app.get(SosService).repeatAll(new Date(start.getTime() + (m * 60 + 1) * 1000));
        expect(await sent(c.officer.id, 'sos_new', id)).toHaveLength(12); // แรก + คืน + ซ้ำ 10
        expect(await sent(a.officer.id, 'sos_new', id)).toHaveLength(1);

        // คนอื่นรับต่อได้ · ผู้คืนไม่เห็นเบอร์ของคนที่รับต่อ แต่เจ้าของเห็น
        await as(c.officer.cookie).post(`/api/v1/sos/${id}/accept`).expect(200);
        expect((await as(a.officer.cookie).get(`/api/v1/sos/${id}`).expect(200)).body.accepted_by.phone).toBeNull();
        expect((await as(o.cookie).get(`/api/v1/sos/${id}`).expect(200)).body).toMatchObject({
          returned_at: null,
          accepted_by: { phone: expect.stringMatching(/^0\d{9}$/) },
        });
        expect((await as(a.officer.cookie).post(`/api/v1/sos/${id}/return`).expect(409)).body.code).toBe('SOS_NOT_YOURS');
        await as(a.officer.cookie).post(`/api/v1/sos/${id}/close`, { note: 'x' }).expect(409);

        // แอดมินดูประวัติได้ (ใคร เมื่อไร คืนเองหรือระบบ)
        const logs = (await as(admin.cookie).get('/api/v1/admin/logs?type=sos_return').expect(200)).body;
        expect(logs.data[0]).toMatchObject({ type: 'sos_return', house_no: '31/1', result: 'self', actor_name: expect.any(String), created_at: expect.any(String) });
        await as(c.officer.cookie).get('/api/v1/admin/logs?type=sos_return').expect(404);

        // เพิ่มอย่างเดียว
        await expect(pool.query(`DELETE FROM app.sos_return_tb WHERE sos_case_id = $1`, [id])).rejects.toThrow();
        await expect(pool.query(`UPDATE app.sos_return_tb SET source = 'system' WHERE sos_case_id = $1`, [id])).rejects.toThrow();
      });

      it('the system can return it with the same rules; a second call does nothing', async () => {
        const { o, a, id } = await acceptedSos();
        const sos = app.get(SosService);
        expect(await sos.release(id, a.officer.id, 'system')).toBe(true);
        expect(await sos.release(id, a.officer.id, 'system')).toBe(false);
        expect(await returned(id)).toEqual([expect.objectContaining({ source: 'system' })]);
        expect(await sent(o.id, 'sos_returned', id)).toHaveLength(1);
      });

      it('a disabled member who is also a house owner cannot read the case through the old recipient row', async () => {
        const { a, id } = await acceptedSos();
        await pool.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, 'owner') ON CONFLICT DO NOTHING`, [a.officer.id]);
        await as(a.officer.cookie).get(`/api/v1/sos/${id}`).expect(200);
        await http().patch(`/api/v1/agency/members/${a.officer.id}/status`).set('Cookie', a.head.cookie).send({ is_active: false }).expect(200);
        await as(a.officer.cookie).get(`/api/v1/sos/${id}`).expect(404);
      });

      describe('automatically when the accepting officer loses access', () => {
        type Case = Awaited<ReturnType<typeof acceptedSos>>;
        const lose: [string, (x: Case) => PromiseLike<unknown>][] = [
          ['membership disabled by the head', (x) => http().patch(`/api/v1/agency/members/${x.a.officer.id}/status`).set('Cookie', x.a.head.cookie).send({ is_active: false }).expect(200)],
          ['officer role disabled by an admin', (x) => as(admin.cookie).put(`/api/v1/admin/users/${x.a.officer.id}/roles/officer`, { status: 'disabled' }).expect(200)],
          ['officer role removed by an admin', (x) => http().delete(`/api/v1/admin/users/${x.a.officer.id}/roles/officer`).set('Cookie', admin.cookie).expect(200)],
          ['account disabled by an admin', (x) => http().patch(`/api/v1/admin/users/${x.a.officer.id}`).set('Cookie', admin.cookie).send({ status: 'disabled' }).expect(200)],
          // DELETE /me ถูกกันด้วย SOS_OPEN — แถวนี้แทนกรณีลบบัญชีชนกับการกดรับ
          ['account marked deleted', (x) => pool.query(`UPDATE app.user_tb SET deleted_date = now() WHERE user_id = $1`, [x.a.officer.id])],
          ['agency suspended by an admin', async (x) => {
            const { rows } = await pool.query(`SELECT accepted_agency_id AS id FROM app.sos_case_tb WHERE sos_case_id = $1`, [x.id]);
            await as(admin.cookie).post(`/api/v1/admin/agencies/${rows[0].id}/suspend`, { reason: 'ทดสอบระงับ' }).expect(200);
          }],
        ];

        it.each(lose)('%s', async (_name, revoke) => {
          const x = await acceptedSos();
          await ageStage(x.id);
          await revoke(x);
          await app.get(SosService).releaseIneligible();
          await app.get(SosService).releaseIneligible(); // เรียกซ้ำไม่บันทึกซ้ำ

          expect(await returned(x.id)).toEqual([expect.objectContaining({ officer_user_id: x.a.officer.id, source: 'system' })]);
          expect((await as(x.o.cookie).get(`/api/v1/sos/${x.id}`).expect(200)).body).toMatchObject({
            status: 'open',
            stage: 'zone',
            accepted_by: null,
            returned_at: expect.any(String),
          });
          expect(await sent(x.o.id, 'sos_returned', x.id)).toHaveLength(1);
          expect((await sent(x.c.officer.id, 'sos_new', x.id)).filter((n) => n.data.returned)).toHaveLength(1);
          expect(await sent(x.a.officer.id, 'sos_new', x.id)).toHaveLength(1); // มีแค่ครั้งแรก
          expect(await sent(x.a.officer.id, 'sos_returned', x.id)).toHaveLength(0);
          await as(x.c.officer.cookie).post(`/api/v1/sos/${x.id}/accept`).expect(200);
          await app.get(SosService).releaseIneligible(); // คนรับใหม่ยังมีสิทธิ์ → ไม่ถูกดึง
          expect(await returned(x.id)).toHaveLength(1);
        });

        it('happens on the timer without anyone calling it', async () => {
          const x = await acceptedSos();
          await as(admin.cookie).put(`/api/v1/admin/users/${x.a.officer.id}/roles/officer`, { status: 'disabled' }).expect(200);
          await expect.poll(() => returned(x.id), { timeout: 12_000, interval: 500 }).toHaveLength(1);
        }, 20_000);

        it('not when they only leave the zone or stay silent', async () => {
          const x = await acceptedSos();
          const { rows } = await pool.query<{ zone_id: string }>(`SELECT zone_id FROM app.zone_officer_tb WHERE user_id = $1`, [x.a.officer.id]);
          await as(x.a.head.cookie).put(`/api/v1/agency/zones/${rows[0].zone_id}/officers`, { user_ids: [] }).expect(200);
          await pool.query(`UPDATE app.sos_case_tb SET accepted_date = now() - interval '1 day', stage_changed_date = now() - interval '1 day' WHERE sos_case_id = $1`, [x.id]);
          await app.get(SosService).releaseIneligible();
          expect(await returned(x.id)).toHaveLength(0);
          expect((await as(x.o.cookie).get(`/api/v1/sos/${x.id}`).expect(200)).body.status).toBe('accepted');
        });

        it('self-delete stays blocked while holding a case', async () => {
          const x = await acceptedSos();
          const res = await http().delete('/api/v1/me').set('Cookie', x.a.officer.cookie).send({ password: PW, confirm: 'DELETE' }).expect(409);
          expect(res.body.code).toBe('SOS_OPEN');
        });
      });

      it('after cancel or close there is nothing to return', async () => {
        const x = await acceptedSos();
        await as(x.o.cookie).post(`/api/v1/sos/${x.id}/cancel`, { reason: 'safe' }).expect(200);
        expect((await as(x.a.officer.cookie).post(`/api/v1/sos/${x.id}/return`).expect(410)).body.code).toBe('SOS_CANCELLED');
        const y = await acceptedSos();
        await as(y.a.officer.cookie).post(`/api/v1/sos/${y.id}/close`, { note: 'ok' }).expect(200);
        expect((await as(y.a.officer.cookie).post(`/api/v1/sos/${y.id}/return`).expect(409)).body.code).toBe('SOS_CLOSED');
        expect([...(await returned(x.id)), ...(await returned(y.id))]).toHaveLength(0);
      });

      it('return racing the owner cancel always ends cancelled, with a consistent history', async () => {
        for (let i = 0; i < 4; i++) {
          counters.clear();
          const { o, a, id } = await acceptedSos();
          const ret = () => as(a.officer.cookie).post(`/api/v1/sos/${id}/return`).then((r) => r);
          const cancel = () => as(o.cookie).post(`/api/v1/sos/${id}/cancel`, { reason: 'safe' }).then((r) => r);
          // สลับลำดับการยิง ให้มีโอกาสชนกันทั้งสองทาง
          let r: request.Response;
          let c: request.Response;
          if (i % 2) [r, c] = await Promise.all([ret(), cancel()]);
          else [c, r] = await Promise.all([cancel(), ret()]);
          expect(c.status).toBe(200);
          expect([200, 410]).toContain(r.status);
          const row = (await pool.query(`SELECT status, accepted_by FROM app.sos_case_tb WHERE sos_case_id = $1`, [id])).rows[0];
          expect(row.status).toBe('cancelled');
          const history = await returned(id);
          // คืนสำเร็จก่อน = มีประวัติและไม่มีผู้รับ · ยกเลิกก่อน = ไม่มีประวัติและผู้รับเดิมยังอยู่
          expect(history.length).toBeLessThanOrEqual(1);
          expect(row.accepted_by).toBe(history.length ? null : a.officer.id);
          if (r.status === 200) expect(history).toHaveLength(1);
        }
      });
    });

    it('the officer summary shows open SOS; the owner home shows it too', async () => {
      const { b, owner: o } = await boundBox();
      const ag = await agencyCovering(b.box_id);
      const sos = (await as(o.cookie).post('/api/v1/sos', { box_id: b.box_id }).expect(201)).body;
      const summary = (await as(ag.officer.cookie).get('/api/v1/officer/summary').expect(200)).body;
      expect(summary.open_sos.map((c: { id: string }) => c.id)).toEqual([sos.id]);
      const home = (await as(o.cookie).get(`/api/v1/boxes/${b.box_id}`).expect(200)).body;
      expect(home).toMatchObject({ open_sos: { id: sos.id, status: 'open' }, coverage: { has_officer: true, agency_names: [ag.name] } });
    });
  });
});

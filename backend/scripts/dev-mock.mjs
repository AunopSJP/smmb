#!/usr/bin/env node
// โหมด mock: รัน backend ได้ทันทีโดยไม่ต้องติดตั้ง PostgreSQL / Redis / Docker
//   npm run dev:mock            (build แล้วรันสคริปต์นี้)
//   npm run dev:mock -- --reset (ล้างข้อมูล mock แล้วเริ่มใหม่)
//
// - ฐานข้อมูล = PGlite (Postgres ตัวจริงที่ฝังในโปรแกรม) เก็บในโฟลเดอร์ backend/.mockdb/ → ปิดเปิดใหม่ข้อมูลยังอยู่
// - ใส่ข้อมูลจำลอง: แอดมิน · เจ้าของบ้าน · หน่วยงาน + หัวหน้า + เจ้าหน้าที่ · โซนตรวจทั้งวัน · ตู้ BX-00001 (ผูกแล้ว) + BX-00002 (ยังไม่ผูก)
// - เติมประวัติตรวจ/ส่งของ/SOS ให้บัญชีเดโมเฉพาะเมื่อแต่ละรายการยังไม่มี · ไม่ล้างหรือเขียนทับข้อมูลที่ผู้ใช้สร้าง
// - ไม่มี Redis ก็ทำงานได้ (rate limit ปล่อยผ่าน) · ทุกคำขอจากตู้พิมพ์ลง console
// - สร้าง VAPID key ให้เอง (.mockdb.vapid.json) · เจ้าหน้าที่ไม่ถูกบังคับเปิดแจ้งเตือน (SKIP_PUSH_REQUIRED)
// - ใช้ตอน dev / ทดสอบบอร์ดเท่านั้น — ห้ามใช้กับเซิร์ฟเวอร์จริง
import { randomUUID, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import pg from 'pg';
import webpush from 'web-push';

if (process.env.NODE_ENV === 'production') {
  console.error('dev:mock refuses to run with NODE_ENV=production');
  process.exit(1);
}

const DATA_DIR = resolve(process.env.SMMB_MOCK_DATA_DIR?.trim() || '.mockdb');
const dataDirRelative = relative(resolve('.'), DATA_DIR);
if (!dataDirRelative || dataDirRelative === '..' || dataDirRelative.startsWith(`..${sep}`) || isAbsolute(dataDirRelative)) {
  console.error('SMMB_MOCK_DATA_DIR must stay inside the backend workspace (for example .mockdb-sales-demo)');
  process.exit(1);
}
const DB_PORT = Number(process.env.MOCK_DB_PORT ?? 54329);
const PASSWORD = 'demo1234'; // ตรงกับข้อมูลจำลองของหน้าเว็บ (frontend core/mock)
const LAN_IPS = Object.values(networkInterfaces())
  .flat()
  .filter((n) => n && n.family === 'IPv4' && !n.internal)
  .map((n) => n.address);
const demoHost = process.env.SMMB_DEMO_HOST?.trim() || LAN_IPS[0] || 'localhost';
const publicUrl = new URL(process.env.PUBLIC_BASE_URL || `http://${demoHost}:4200`);
const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1']);
if (loopbackHosts.has(publicUrl.hostname) && demoHost !== 'localhost') publicUrl.hostname = demoHost;
const publicBaseUrl = publicUrl.toString().replace(/\/$/, '');
const publicHost = publicUrl.hostname;

if (process.argv.includes('--reset') && existsSync(DATA_DIR)) {
  rmSync(DATA_DIR, { recursive: true, force: true });
  console.log('mock data cleared');
}

// ค่า env ที่ขาด → ใช้ค่า dev (ของจริงต้องตั้งเองใน .env)
const defaults = {
  NODE_ENV: 'development',
  PORT: '3000',
  REDIS_URL: 'redis://127.0.0.1:6379',
  PUBLIC_BASE_URL: publicBaseUrl,
  QR_ALLOWED_HOSTS: `${publicHost},localhost`,
  BOX_MASTER_KEY: 'smmb-mock-master-key-dev-only-0000000000',
  QR_SIGNING_KEY: 'smmb-mock-qr-signing-key-dev-only-000000',
  // เครื่อง dev ไม่มี passkey จริง — ปิดการบังคับ (ของจริงเปิด; ตั้ง PASSKEY_ENFORCE=1 เพื่อลองเอง)
  PASSKEY_ENFORCE: '0',
};
for (const [k, v] of Object.entries(defaults)) if (!process.env[k]) process.env[k] = v;
process.env.DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/postgres?sslmode=disable`;
process.env.DB_POOL_MAX = '1'; // PGlite มี session เดียว → ต่อทีละ connection (transaction ไม่ปนกัน)
process.env.BOX_REQUEST_LOG = '1';
// เจ้าหน้าที่ใช้งานได้แม้ยังไม่เปิดแจ้งเตือน (มือถือทดสอบอาจยังลงเว็บแอปไม่ได้) — ของจริงยังบังคับตามเดิม
process.env.SKIP_PUSH_REQUIRED = '1';
// ไม่มี VAPID key → สร้างให้แล้วเก็บไว้ (ใช้ชุดเดิมทุกครั้ง — เปลี่ยน = เครื่องที่เปิดแจ้งเตือนไว้ต้องเปิดใหม่)
if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
  const file = resolve('.mockdb.vapid.json');
  if (!existsSync(file)) writeFileSync(file, JSON.stringify(webpush.generateVAPIDKeys()));
  const keys = JSON.parse(readFileSync(file, 'utf8'));
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  process.env.VAPID_SUBJECT ||= 'mailto:dev@example.com';
}

// 1) ฐานข้อมูลฝังในโปรแกรม + เปิดพอร์ตให้ pg ต่อเหมือน Postgres ปกติ
const db = await PGlite.create({ dataDir: DATA_DIR, extensions: { btree_gist } });
const socket = new PGLiteSocketServer({ db, port: DB_PORT, host: '127.0.0.1', maxConnections: 4 });
await socket.start();

// 2) migration + ข้อมูลจำลอง (ครั้งแรกเท่านั้น)
const { runMigrations } = await import('../dist/db/migrate.js');
await runMigrations(process.env.DATABASE_URL, resolve('sql/migrations'), () => undefined);
const { deviceSecret, frontQrToken, newActivateToken, newJobId, newPrintCode, showPrintCode } = await import('../dist/box/box-crypto.js');
const { PasswordService } = await import('../dist/auth/password.service.js');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const seeded = (await client.query(`SELECT 1 FROM app.user_tb WHERE phone = '0800000001'`)).rowCount > 0;
if (!seeded) await seed(client);
await ensureDemoHistory(client);
const boxes = (
  await client.query(`
    SELECT b.box_id, b.owner_user_id IS NOT NULL AS bound, b.house_no,
           (SELECT print_code FROM app.box_qr_code_tb q WHERE q.box_id = b.box_id AND q.slot = 'activate' AND q.status = 'active') AS activate_code
    FROM app.box_tb b ORDER BY b.box_id LIMIT 10`)
).rows;
await client.end();

// 3) บอกข้อมูลที่ต้องใช้ แล้วเปิดเซิร์ฟเวอร์
const port = process.env.PORT;
const line = '─'.repeat(78);
console.log(`\n${line}\n SMMB backend — โหมด mock (ข้อมูลอยู่ ${DATA_DIR})${seeded ? '' : ' · ใส่ข้อมูลจำลองแล้ว'}\n${line}`);
console.log(` URL ให้บอร์ด ESP32 (วงแลนเดียวกัน): ${LAN_IPS.map((ip) => `http://${ip}:${port}`).join('  ') || '(ไม่พบ IP วงแลน)'}`);
console.log(` URL เว็บและ QR สำหรับมือถือ: ${publicBaseUrl}`);
console.log(` บนเครื่องนี้: http://localhost:${port}/api/health/live`);
console.log(`\n ตู้ (เขียน box_id + device_secret ลงบอร์ด):`);
for (const b of boxes) {
  console.log(`   ${b.box_id}  ${b.bound ? `ผูกแล้ว บ้าน ${b.house_no}` : `ยังไม่ผูก · รหัสผูกตู้ ${b.activate_code ? showPrintCode(b.activate_code) : '-'}`}`);
  console.log(`     device_secret = ${deviceSecret(process.env.BOX_MASTER_KEY, b.box_id)}`);
}

/** เติมเหตุการณ์ตัวอย่างให้หน้าประวัติ/หัวหน้าหน่วย/แอดมิน โดยไม่แตะข้อมูลที่ผู้ใช้สร้างแล้ว */
async function ensureDemoHistory(c) {
  const { rows } = await c.query(
    `SELECT owner.user_id AS owner_user_id, box.box_id, box.bound_date,
            officer.user_id AS officer_user_id, z.zone_id, z.agency_id,
            qr.box_qr_code_id, qr.token
     FROM app.user_tb owner
     JOIN app.box_tb box ON box.owner_user_id = owner.user_id
     JOIN app.user_role_tb officer_role ON officer_role.role = 'officer' AND officer_role.status = 'active'
     JOIN app.user_tb officer ON officer.user_id = officer_role.user_id AND officer.deleted_date IS NULL
     JOIN app.agency_member_tb member ON member.user_id = officer.user_id AND member.status = 'active' AND member.is_head = false
     JOIN app.zone_officer_tb zone_officer ON zone_officer.user_id = officer.user_id
     JOIN app.zone_tb z ON z.zone_id = zone_officer.zone_id AND z.deleted_date IS NULL
     JOIN app.zone_box_tb zone_box ON zone_box.zone_id = z.zone_id AND zone_box.box_id = box.box_id
     JOIN app.box_qr_code_tb qr ON qr.box_id = box.box_id AND qr.slot = '1' AND qr.status = 'active'
     WHERE owner.phone = '0812345678' AND owner.deleted_date IS NULL
     ORDER BY box.box_id, z.zone_id
     LIMIT 1`,
  );
  const demo = rows[0];
  if (!demo) return;

  const existingInspection = await c.query(
    `SELECT 1 FROM app.inspection_tb
     WHERE box_id = $1 AND status = 'passed'
       AND checked_date >= coalesce($2::timestamptz, '-infinity'::timestamptz)
     LIMIT 1`,
    [demo.box_id, demo.bound_date],
  );
  if (!existingInspection.rowCount) {
    // ตรวจย้อนหลัง 4 ครั้ง (วันนี้/5/12/19 วันก่อน) → กราฟ+ประวัติดูมีชีวิต
    for (const ago of ['2 hours', '5 days', '12 days', '19 days']) {
      const jobId = newJobId();
      const { rows: jobRows } = await c.query(
        `INSERT INTO app.box_job_tb
           (box_job_id, box_id, type, created_by, max_attempts, scan_timeout_s, expire_date,
            delivered_date, ready_date, ready_flash, result, result_date, created_date)
         VALUES ($1, $2, 'inspect', $3, 3, 20, now() - $4::interval + interval '1 minute',
                 now() - $4::interval, now() - $4::interval, false, 'pass', now() - $4::interval, now() - $4::interval)
         RETURNING box_job_id`,
        [jobId, demo.box_id, demo.officer_user_id, ago],
      );
      const { rows: inspectionRows } = await c.query(
        `INSERT INTO app.inspection_tb
           (box_job_id, box_id, officer_user_id, agency_id, zone_id, box_qr_code_id, method, scan_ms,
            status, qr_condition, checked_date, created_date)
         VALUES ($1, $2, $3, $4, $5, $6, 'scan', 1200, 'passed', 'ok', now() - $7::interval, now() - $7::interval)
         RETURNING inspection_id`,
        [jobRows[0].box_job_id, demo.box_id, demo.officer_user_id, demo.agency_id, demo.zone_id, demo.box_qr_code_id, ago],
      );
      await c.query(
        `INSERT INTO app.scan_log_tb
           (actor_kind, user_id, box_id, box_qr_code_id, qr_kind, method, raw, result, scan_ms,
            attempt, box_job_id, inspection_id, created_date)
         VALUES ('officer', $1, $2, $3, 'front', 'scan', $4, 'ok', 1200, 1, $5, $6, now() - $7::interval)`,
        [demo.officer_user_id, demo.box_id, demo.box_qr_code_id, demo.token, jobRows[0].box_job_id, inspectionRows[0].inspection_id, ago],
      );
    }
  }

  const existingDelivery = await c.query(
    `SELECT 1 FROM app.delivery_tb
     WHERE box_id = $1 AND created_date >= coalesce($2::timestamptz, '-infinity'::timestamptz)
     LIMIT 1`,
    [demo.box_id, demo.bound_date],
  );
  if (!existingDelivery.rowCount) {
    const { rows: frontQr } = await c.query(`SELECT box_qr_code_id FROM app.box_qr_code_tb WHERE box_id = $1 AND slot = '1' AND status = 'active'`, [demo.box_id]);
    for (const ago of ['1 day', '6 days', '15 days']) {
      await c.query(
        `INSERT INTO app.delivery_tb (box_id, box_qr_code_id, method, ticket_id, created_date)
         VALUES ($1, $2, 'scan', $3, now() - $4::interval)`,
        [demo.box_id, frontQr[0].box_qr_code_id, `demo-${randomUUID()}`, ago],
      );
    }
  }

  const existingSos = await c.query(
    `SELECT 1 FROM app.sos_case_tb
     WHERE box_id = $1 AND status = 'closed'
       AND created_date >= coalesce($2::timestamptz, '-infinity'::timestamptz)
     LIMIT 1`,
    [demo.box_id, demo.bound_date],
  );
  if (!existingSos.rowCount) {
    const { rows: sosRows } = await c.query(
      `INSERT INTO app.sos_case_tb
         (box_id, owner_user_id, status, stage, accepted_by, accepted_agency_id,
          accepted_date, closed_date, close_note, created_date)
       VALUES ($1, $2, 'closed', 'zone', $3, $4, now() - interval '9 days', now() - interval '9 days', 'ตัวอย่างเหตุการณ์ SOS ที่ปิดงานแล้ว', now() - interval '9 days')
       RETURNING sos_case_id`,
      [demo.box_id, demo.owner_user_id, demo.officer_user_id, demo.agency_id],
    );
    await c.query(
      `INSERT INTO app.sos_recipient_tb (sos_case_id, user_id, agency_id, stage)
       VALUES ($1, $2, $3, 'zone')`,
      [sosRows[0].sos_case_id, demo.officer_user_id, demo.agency_id],
    );
  }

  // คำขอช่างที่ปิดงานแล้ว (ยังไม่ยืนยันผล) → เดโมปุ่มยืนยันของเจ้าของบ้าน
  const existingTech = await c.query(
    `SELECT 1 FROM app.technician_request_tb WHERE box_id = $1 AND owner_user_id = $2 LIMIT 1`,
    [demo.box_id, demo.owner_user_id],
  );
  if (!existingTech.rowCount) {
    await c.query(
      `INSERT INTO app.technician_request_tb
         (box_id, owner_user_id, reason, note, status, scheduled_date, admin_note, created_date)
       VALUES ($1, $2, 'repair', 'ตัวอย่างคำขอซ่อมจากเดโม', 'done',
               now() - interval '4 days', 'ช่างเข้าตรวจและเปลี่ยนอะไหล่แล้ว', now() - interval '7 days')`,
      [demo.box_id, demo.owner_user_id],
    );
  }
}
console.log(`\n บัญชีจำลอง (รหัสผ่าน ${PASSWORD}): แอดมิน 0800000001 · เจ้าของบ้าน 0812345678 · หัวหน้า 0823456789 · เจ้าหน้าที่ 0834567890`);
console.log(` ทดสอบปลุกตู้: ล็อกอินแอดมิน → ตู้ → เลือกตู้ → "ทดสอบปลุกตู้ + กล้อง" · ติดตั้งตู้ใหม่: เมนู "งานช่าง (ติดตั้ง)"`);
console.log(` ไม่มีบอร์ด: npm run box:sim -- live --url http://localhost:${port} --box BX-00001 --secret <device_secret>`);
console.log(`   (ทำตัวเหมือนบอร์ด: boot → ถือ long-poll · งานทดสอบผ่านเอง · งานตรวจให้วางข้อความ QR ประจำตัวจากปุ่มในหน้า O06)`);
console.log(`${line}\n`);

const stop = async () => {
  await socket.stop().catch(() => undefined);
  await db.close().catch(() => undefined);
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

await import('../dist/main.js');

// ── ข้อมูลจำลอง ─────────────────────────────────────────────────────────
async function seed(c) {
  const hash = await new PasswordService().hash(PASSWORD);
  const q = (sql, params) => c.query(sql, params);
  await q('BEGIN');
  try {
    const terms = (await q(`SELECT terms_version FROM app.terms_tb WHERE published_date <= now() AND scope = 'global' ORDER BY published_date DESC LIMIT 1`)).rows[0]
      ?.terms_version;
    // แพ็กเสียเงินตัวอย่างสำหรับทดสอบการเปลี่ยนแพ็ก (dev เท่านั้น)
    await q(
      `INSERT INTO app.plan_tb
         (plan_code, name_th, name_en, features, price_note, is_default, sort_order, is_self_serve, price_amount, billing_period)
       VALUES ('plus', 'พลัส (จำลอง)', 'Plus (demo)', '{"history_days":365,"family_members":5}', '199 บาท/เดือน (จำลอง)', false, 1, true, 199, 'month')
       ON CONFLICT (plan_code) DO NOTHING`,
    );
    const user = async (phone, name, houseNo, role) => {
      const id = (
        await q(`INSERT INTO app.user_tb (phone, name, display_name, house_no, password_hash) VALUES ($1, $2, $2, $3, $4) RETURNING user_id`, [
          phone,
          name,
          houseNo,
          hash,
        ])
      ).rows[0].user_id;
      await q(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, $2)`, [id, role]);
      if (terms) await q(`INSERT INTO app.terms_acceptance_tb (user_id, terms_version) VALUES ($1, $2)`, [id, terms]);
      return id;
    };

    const admin = await user('0800000001', 'แอดมิน (จำลอง)', null, 'admin');
    const owner = await user('0812345678', 'สมศรี ใจดี', '99/9', 'owner');
    await q(`INSERT INTO app.user_plan_tb (user_id, plan_code) VALUES ($1, 'free')`, [owner]);
    const head = await user('0823456789', 'ร.ต.อ. หัวหน้า', null, 'officer');
    const officer = await user('0834567890', 'ส.ต.ต. สมชาย', null, 'officer');
    const technician = await user('0867890123', 'ช่างติดตั้ง (จำลอง)', null, 'technician');

    const agency = (
      await q(
        `INSERT INTO app.agency_tb (name, type, status, group_code, contact, approved_by, approved_date)
         VALUES ('สภ.เมือง (จำลอง)', 'police', 'approved', 'PX7K2MQ9', 'สถานี 02-111-2222', $1, now()) RETURNING agency_id`,
        [admin],
      )
    ).rows[0].agency_id;
    await q(`INSERT INTO app.agency_member_tb (agency_id, user_id, is_head, status, decided_by, decided_date) VALUES ($1, $2, true, 'active', $3, now())`, [
      agency,
      head,
      admin,
    ]);
    await q(`INSERT INTO app.agency_member_tb (agency_id, user_id, status, decided_by, decided_date) VALUES ($1, $2, 'active', $3, now())`, [
      agency,
      officer,
      head,
    ]);
    // บัญชีตัวอย่างหน้าสมาชิก (L05): คำขอรออนุมัติ + สมาชิกที่ถูกปิดสิทธิ์
    const pendingOfficer = await user('0834567891', 'ส.ต.ท. รออนุมัติ', null, 'officer');
    const disabledOfficer = await user('0834567892', 'ด.ต. ปิดสิทธิ์', null, 'officer');
    await q(`INSERT INTO app.agency_member_tb (agency_id, user_id, status) VALUES ($1, $2, 'pending')`, [agency, pendingOfficer]);
    await q(`INSERT INTO app.agency_member_tb (agency_id, user_id, status, decided_by, decided_date) VALUES ($1, $2, 'disabled', $3, now())`, [
      agency,
      disabledOfficer,
      head,
    ]);
    // โซนตรวจทั้งวัน → บอร์ดถือ long-poll ได้ตลอดเวลาที่ทดสอบ
    const zone = (await q(`INSERT INTO app.zone_tb (agency_id, name) VALUES ($1, 'สาย 1 (ทั้งวัน)') RETURNING zone_id`, [agency])).rows[0].zone_id;
    await q(`INSERT INTO app.zone_window_tb (zone_id, start_time, end_time) VALUES ($1, '00:00', '23:59')`, [zone]);
    await q(`INSERT INTO app.zone_officer_tb (zone_id, user_id) VALUES ($1, $2), ($1, $3)`, [zone, head, officer]);

    const box = async (bound) => {
      const id = (await q(`INSERT INTO app.box_tb (registered_by) VALUES ($1) RETURNING box_id`, [admin])).rows[0].box_id;
      for (const slot of ['1', '2']) {
        await q(`INSERT INTO app.box_qr_code_tb (box_id, slot, token, print_code) VALUES ($1, $2, $3, $4)`, [
          id,
          slot,
          frontQrToken(process.env.QR_SIGNING_KEY, id, slot, 1),
          newPrintCode(),
        ]);
      }
      await q(`INSERT INTO app.box_qr_code_tb (box_id, slot, token, print_code, status) VALUES ($1, 'activate', $2, $3, $4)`, [
        id,
        newActivateToken(),
        newPrintCode(),
        bound ? 'used' : 'active',
      ]);
      if (bound) {
        // ผูกมานาน ~3 สัปดาห์ + มีแบต/ติดต่อล่าสุด → หน้าเจ้าของบ้านในเดโมไม่ว่าง
        await q(
          `UPDATE app.box_tb SET owner_user_id = $2, house_no = '99/9', name = 'ตู้หน้าบ้าน', bound_date = now() - interval '21 days',
             last_seen_date = now() - interval '4 minutes', last_poll_date = now() - interval '4 minutes'
           WHERE box_id = $1`,
          [id, owner],
        );
        await q(`INSERT INTO app.zone_box_tb (zone_id, box_id) VALUES ($1, $2)`, [zone, id]);
      }
      return id;
    };
    await box(true); // BX-00001
    const techBox = await box(false); // BX-00002
    // ช่างติดตั้งตัวอย่าง (T03/T04) — เห็นตู้ที่ได้รับมอบหมาย + QR เปิดใช้ตู้
    await q(`UPDATE app.box_tb SET technician_user_id = $2, technician_expire_date = now() + interval '5 days' WHERE box_id = $1`, [techBox, technician]);

    // ── แพ็กเกจจุดตรวจ (tour) — บัญชี/สถานที่/จุดตรวจจำลอง ──────────────────
    await q(
      `INSERT INTO app.terms_tb (terms_version, body_md, published_date, scope)
       SELECT 'tour-dev-2026-12-11', '# แพ็กเกจจุดตรวจ (ฉบับเดโม)<!-- en --># Guard tour (demo)', now(), 'tour'
       WHERE NOT EXISTS (SELECT 1 FROM app.terms_tb WHERE scope = 'tour')`,
    );
    const tourTerms = (await q(`SELECT terms_version FROM app.terms_tb WHERE scope = 'tour' ORDER BY published_date DESC LIMIT 1`)).rows[0]
      ?.terms_version;
    const siteOwner = await user('0845678901', 'เจ้าของโกดัง (จำลอง)', null, 'site_owner');
    const guard = await user('0856789012', 'ยามสมหมาย (จำลอง)', null, 'guard');
    if (tourTerms) {
      await q(`INSERT INTO app.terms_acceptance_tb (user_id, terms_version) VALUES ($1,$2), ($3,$2) ON CONFLICT DO NOTHING`, [
        siteOwner,
        tourTerms,
        guard,
      ]);
    }
    const site = (
      await q(
        `INSERT INTO app.tour_site_tb (owner_user_id, name, center_lat, center_lng, radius_m)
         VALUES ($1, 'คลังสินค้าบางนา (จำลอง)', 13.6680, 100.6050, 300) RETURNING tour_site_id`,
        [siteOwner],
      )
    ).rows[0].tour_site_id;
    const points = [
      ['ประตูหน้า', 13.6685, 100.6045],
      ['ประตูหลัง', 13.6675, 100.6055],
      ['ห้องเย็น', 13.6682, 100.6052],
      ['ลานจอดรถ', 13.6678, 100.6048],
    ];
    for (const [name, lat, lng] of points) {
      const cp = (
        await q(
          `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, lat, lng, radius_m)
           VALUES ($1,$2,$3,$4,30) RETURNING tour_checkpoint_id`,
          [site, name, lat, lng],
        )
      ).rows[0].tour_checkpoint_id;
      await q(`INSERT INTO app.tour_qr_code_tb (tour_checkpoint_id, tour_site_id, token, print_code) VALUES ($1,$2,$3,$4)`, [
        cp,
        site,
        randomBytes(8).toString('hex').toUpperCase(),
        newPrintCode().slice(0, 6),
      ]);
    }
    await q(`INSERT INTO app.tour_guard_tb (owner_user_id, guard_user_id, status, decided_date) VALUES ($1,$2,'active', now())`, [
      siteOwner,
      guard,
    ]);
    await q(`INSERT INTO app.tour_site_guard_tb (tour_site_id, guard_user_id) VALUES ($1,$2)`, [site, guard]);
    console.log('   แพ็กเกจจุดตรวจ: 0845678901 เจ้าของสถานที่ · 0856789012 ยาม (รหัส demo1234)');
    console.log('   ช่างติดตั้ง: 0867890123 (รหัส demo1234 · ดูแลตู้ BX-00002)');

    await q('COMMIT');
  } catch (err) {
    await q('ROLLBACK');
    throw err;
  }
}

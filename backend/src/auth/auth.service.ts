import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import type { Env } from '../config/env.js';
import { PG_POOL } from '../db/db.module.js';
import { isPgError, PG_CHECK_VIOLATION, PG_UNIQUE_VIOLATION, withTx, type Db } from '../db/tx.js';
import { PlaceService } from '../place/place.service.js';
import { NotificationService } from '../push/notification.service.js';
import { COUNTER_STORE, type CounterStore } from '../rate-limit/rate-limit.store.js';
import type {
  AddOwnerRoleDto,
  ChangePasswordDto,
  JoinAgencyDto,
  SigninDto,
  SignupAgencyDto,
  SignupOfficerDto,
  SignupOwnerDto,
} from './auth.dto.js';
import { AccountService, adminExclusive } from './account.service.js';
import { deviceLabel } from './device-label.js';
import { MeService, type Me } from './me.service.js';
import { PasskeyService, type PasskeyStart } from './passkey.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';
import { TermsService } from './terms.service.js';

/** 💡 ผิดติดกัน 5 ครั้งใน 15 นาที → ล็อก 15 นาที (api.md §0 ยังไม่ได้ตกลงตัวเลข) */
export const LOCK_MAX_FAILS = 5;
export const LOCK_WINDOW_SEC = 15 * 60;

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
  /** รหัสเครื่องที่เว็บสุ่มเก็บไว้ (header X-Device-Id) — ใช้เทียบว่าเป็นเครื่องใหม่ไหม · ไม่บังคับ */
  deviceId?: string;
}

export interface SessionResult {
  token: string;
  me: Me;
  /** อายุ session ที่ควรตั้งใน cookie — แอดมิน/เครื่องกลาง 12 ชม. · ปกติ 30 วัน */
  ttlMs?: number;
}

/** แอดมินกรอกรหัสผ่านถูกแล้ว — ยังไม่ได้ session จนกว่าจะยืนยัน passkey (D-36) */
export interface PasskeyLogin {
  passkey: PasskeyStart;
}

/** ชื่อเครื่องแบบคร่าว ๆ จาก User-Agent (ไว้แสดงในแจ้งเตือน) — ย้ายไป device-label.ts แต่คง export ไว้ให้โค้ดเดิม */
export { deviceLabel } from './device-label.js';

/** ข้อมูลบ้านที่ละเอียดขึ้นจาก DTO (api.md §2.1) */
export interface HouseProfile {
  address_line?: string;
  subdistrict?: string;
  district?: string;
  province?: string;
  lat?: number;
  lng?: number;
  emergency_name?: string;
  emergency_phone?: string;
}

/** ลำดับตรงกับคอลัมน์: address_line, subdistrict, district, province, house_lat, house_lng, emergency_name, emergency_phone */
const profileParams = (p: HouseProfile) => [
  p.address_line ?? null,
  p.subdistrict ?? null,
  p.district ?? null,
  p.province ?? null,
  p.lat ?? null,
  p.lng ?? null,
  p.emergency_name ?? null,
  p.emergency_phone ?? null,
];

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(COUNTER_STORE) private readonly counters: CounterStore,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly terms: TermsService,
    private readonly me: MeService,
    private readonly account: AccountService,
    private readonly notifications: NotificationService,
    private readonly place: PlaceService,
    private readonly passkeys: PasskeyService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * ตรวจที่อยู่กับตารางพื้นที่กลาง แล้วคืนชื่อมาตรฐาน (undefined = ไม่ระบุ) — 400 PLACE_INVALID ถ้าไม่ตรงตาราง
   * ต้องเรียก **ก่อนเปิด transaction** (โหมด mock มี connection เดียว · ครั้งแรกอ่านตารางผ่าน pool)
   */
  private async canonPlace(a: { province?: string; district?: string; subdistrict?: string }): Promise<{ province?: string; district?: string; subdistrict?: string }> {
    const r = await this.place.resolve(a);
    return { province: r.province ?? undefined, district: r.district ?? undefined, subdistrict: r.subdistrict ?? undefined };
  }

  // ── สมัคร ────────────────────────────────────────────────────────────────

  /** เจ้าของบ้าน: บัญชี + บทบาท owner + แพ็ก free + ยอมรับข้อตกลง ใน transaction เดียว */
  async signupOwner(dto: SignupOwnerDto, meta: ClientMeta): Promise<SessionResult> {
    const hash = await this.passwords.hash(dto.password);
    const place = await this.canonPlace(dto);
    return withTx(this.pool, async (db) => {
      await this.terms.assertCurrent(db, dto.terms_version);
      const userId = await this.insertUser(db, { name: dto.name, phone: dto.phone, houseNo: dto.house_no, area: dto.area, profile: { ...dto, ...place }, extras: dto.profile, hash });
      await db.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, 'owner')`, [userId]);
      await this.account.giveDefaultPlan(db, userId);
      await this.terms.accept(db, userId, dto.terms_version, meta);
      return this.startSession(db, userId, meta);
    });
  }

  /** เจ้าหน้าที่: บัญชี + คำขอเข้าหน่วยงาน (pending) · ยังไม่มีบทบาท officer จนหัวหน้าอนุมัติ */
  async signupOfficer(dto: SignupOfficerDto, meta: ClientMeta): Promise<SessionResult> {
    const hash = await this.passwords.hash(dto.password);
    const { result, agencyId } = await withTx(this.pool, async (db) => {
      await this.terms.assertCurrent(db, dto.terms_version);
      const agencyId = await this.findAgencyByGroupCode(db, dto.group_code);
      const userId = await this.insertUser(db, {
        name: dto.name,
        phone: dto.phone,
        profile: { emergency_name: dto.emergency_name, emergency_phone: dto.emergency_phone },
        extras: dto.profile,
        hash,
      });
      await db.query(`INSERT INTO app.agency_member_tb (agency_id, user_id, position, staff_no) VALUES ($1, $2, $3, $4)`, [
        agencyId,
        userId,
        dto.position ?? null,
        dto.staff_no ?? null,
      ]);
      await this.terms.accept(db, userId, dto.terms_version, meta);
      return { result: await this.startSession(db, userId, meta), agencyId };
    });
    await this.notifyHeads(agencyId, dto.name);
    return result;
  }

  /** หน่วยงาน: หน่วยงาน (pending) + หัวหน้าคนแรก · บทบาท officer ได้ตอนแอดมินอนุมัติ */
  async signupAgency(dto: SignupAgencyDto, meta: ClientMeta): Promise<SessionResult> {
    const hash = await this.passwords.hash(dto.head.password);
    const place = await this.canonPlace(dto.agency);
    const result = await withTx(this.pool, async (db) => {
      await this.terms.assertCurrent(db, dto.terms_version);
      const userId = await this.insertUser(db, { name: dto.head.name, phone: dto.head.phone, extras: dto.head.profile, hash });
      const { rows } = await db.query<{ agency_id: string }>(
        `INSERT INTO app.agency_tb (name, type, contact, address, registration_no, subdistrict, district, province, postal_code, phone, email, contact_person, coverage_note, lat, lng)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING agency_id`,
        [
          dto.agency.name, dto.agency.type, dto.agency.contact, dto.agency.address ?? null, dto.agency.registration_no ?? null,
          place.subdistrict ?? null, place.district ?? null, place.province ?? null, dto.agency.postal_code ?? null,
          dto.agency.phone ?? null, dto.agency.email ?? null, dto.agency.contact_person ?? null, dto.agency.coverage_note ?? null,
          dto.agency.lat ?? null, dto.agency.lng ?? null,
        ],
      );
      await db.query(`INSERT INTO app.agency_member_tb (agency_id, user_id, is_head) VALUES ($1, $2, true)`, [
        rows[0].agency_id,
        userId,
      ]);
      await this.terms.accept(db, userId, dto.terms_version, meta);
      return this.startSession(db, userId, meta);
    });
    const { rows: admins } = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.user_role_tb WHERE role = 'admin' AND status = 'active'`,
    );
    await this.notifications.notify(
      admins.map((a) => a.user_id),
      { type: 'agency_pending', data: { agency_name: dto.agency.name }, link: '/admin/agencies' },
    );
    return result;
  }

  // ── เพิ่มบทบาทให้บัญชีที่มีอยู่ (1 เบอร์หลายบทบาท) ─────────────────────────

  async addOwnerRole(userId: string, sessionId: string, dto: AddOwnerRoleDto, meta: ClientMeta): Promise<Me> {
    const place = await this.canonPlace(dto);
    return withTx(this.pool, async (db) => {
      await this.terms.assertCurrent(db, dto.terms_version);
      await this.lockUser(db, userId);
      try {
        await db.query(`INSERT INTO app.user_role_tb (user_id, role) VALUES ($1, 'owner')`, [userId]);
      } catch (err) {
        if (isPgError(err, PG_UNIQUE_VIOLATION)) throw roleExists();
        if (isPgError(err, PG_CHECK_VIOLATION, 'admin_exclusive')) throw adminExclusive();
        throw err;
      }
      await db.query(
        `UPDATE app.user_tb SET house_no = $2, area = coalesce($3, area),
           address_line = $4, subdistrict = $5, district = $6, province = $7, house_lat = $8, house_lng = $9,
           emergency_name = $10, emergency_phone = $11, profile = profile || $12::jsonb, perm_version = perm_version + 1
         WHERE user_id = $1`,
        [userId, dto.house_no, dto.area ?? null, ...profileParams({ ...dto, ...place }), JSON.stringify(dto.profile ?? {})],
      );
      await this.account.giveDefaultPlan(db, userId);
      await this.terms.accept(db, userId, dto.terms_version, meta);
      return this.me.build(userId, db, sessionId);
    });
  }

  async joinAgency(userId: string, sessionId: string, dto: JoinAgencyDto, meta: ClientMeta): Promise<Me> {
    const { me, agencyId } = await withTx(this.pool, async (db) => {
      await this.terms.assertCurrent(db, dto.terms_version);
      await this.lockUser(db, userId);
      const { rows: admin } = await db.query(
        `SELECT 1 FROM app.user_role_tb WHERE user_id = $1 AND role = 'admin'`,
        [userId],
      );
      if (admin.length) throw adminExclusive();

      const { rows: member } = await db.query<{ status: string }>(
        `SELECT status FROM app.agency_member_tb WHERE user_id = $1`,
        [userId],
      );
      if (member[0] && member[0].status !== 'rejected') throw roleExists();
      const agencyId = await this.findAgencyByGroupCode(db, dto.group_code);
      // เคยถูกปฏิเสธ → ขอใหม่ได้ (1 คน 1 หน่วยงาน — แทนแถวเดิม)
      if (member[0]) await db.query(`DELETE FROM app.agency_member_tb WHERE user_id = $1`, [userId]);
      await db.query(`INSERT INTO app.agency_member_tb (agency_id, user_id, position, staff_no) VALUES ($1, $2, $3, $4)`, [
        agencyId,
        userId,
        dto.position ?? null,
        dto.staff_no ?? null,
      ]);
      await db.query(`UPDATE app.user_tb SET perm_version = perm_version + 1 WHERE user_id = $1`, [userId]);
      await this.terms.accept(db, userId, dto.terms_version, meta);
      return { me: await this.me.build(userId, db, sessionId), agencyId };
    });
    const { rows } = await this.pool.query<{ name: string }>(`SELECT name FROM app.user_tb WHERE user_id = $1`, [userId]);
    await this.notifyHeads(agencyId, rows[0].name);
    return me;
  }

  /** มีคนขอเข้าหน่วยงาน → แจ้งหัวหน้าทุกคน (หลัง commit) */
  private async notifyHeads(agencyId: string, memberName: string): Promise<void> {
    const { rows } = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.agency_member_tb WHERE agency_id = $1 AND is_head AND status = 'active'`,
      [agencyId],
    );
    await this.notifications.notify(
      rows.map((r) => r.user_id),
      { type: 'member_pending', data: { name: memberName }, link: '/agency/members' },
    );
  }

  // ── ล็อกอิน / เปลี่ยนรหัส ──────────────────────────────────────────────

  async signin(dto: SigninDto, meta: ClientMeta): Promise<SessionResult | PasskeyLogin> {
    // รวมบัญชีที่ผู้ใช้ขอลบ (พัก 7 วัน) ด้วย — เพื่อบอกเหตุเฉพาะคนที่รู้รหัสถูก · หลัง anonymize เบอร์ถูกแทนที่แล้วจึงหาไม่เจอ
    const { rows } = await this.pool.query<{ user_id: string; password_hash: string; token_version: number; status: string; deleted_date: Date | null }>(
      `SELECT user_id, password_hash, token_version, status, deleted_date FROM app.user_tb WHERE phone = $1`,
      [dto.phone],
    );
    const user = rows[0];

    // ล็อกอยู่ → ไม่ตรวจรหัสเลย (กันเดารหัสต่อระหว่างล็อก)
    if (user && (await this.failCount(user.user_id)) >= LOCK_MAX_FAILS) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'ACCOUNT_LOCKED', 'too many failed attempts, try again later');
    }
    // ไม่เจอเบอร์ก็ verify กับ hash หลอก → เวลาตอบเท่ากัน เดาไม่ได้ว่าเบอร์ไหนมีบัญชี
    const ok = await this.passwords.verify(user?.password_hash ?? null, dto.password);
    if (!user || !ok) {
      if (user) await this.recordFail(user.user_id);
      throw invalidCredentials();
    }
    if (user.deleted_date) {
      throw new AppError(HttpStatus.FORBIDDEN, 'ACCOUNT_PENDING_DELETION', 'account is scheduled for deletion — contact an admin to restore it');
    }
    // บอกว่าบัญชีถูกปิดเฉพาะคนที่รู้รหัสถูก
    if (user.status === 'disabled') {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'ACCOUNT_DISABLED', 'account disabled');
    }
    // แอดมิน: รหัสผ่านอย่างเดียวไม่พอ — ต้องยืนยัน passkey (D-36) · ยังไม่มี passkey = ไปตั้งก่อน
    const { rows: adminRole } = await this.pool.query(
      `SELECT 1 FROM app.user_role_tb WHERE user_id = $1 AND role = 'admin' AND status = 'active'`,
      [user.user_id],
    );
    if (adminRole.length && this.config.get('PASSKEY_ENFORCE', { infer: true })) {
      const start = await this.passkeys.startSignin(user.user_id, meta);
      if (!start) {
        throw new AppError(HttpStatus.FORBIDDEN, 'PASSKEY_SETUP_REQUIRED', 'set up a passkey before signing in');
      }
      await this.resetFails(user.user_id);
      return { passkey: start };
    }
    const result = await withTx(this.pool, async (db) => {
      // Keep the verified credential version stable until the session is written.
      const current = await db.query(
        `SELECT 1 FROM app.user_tb
         WHERE user_id = $1 AND token_version = $2 AND status <> 'disabled' AND deleted_date IS NULL
         FOR UPDATE`,
        [user.user_id, user.token_version],
      );
      if (!current.rowCount) throw invalidCredentials();
      return this.startSession(db, user.user_id, meta);
    });
    await this.resetFails(user.user_id);
    await this.checkDevice(user.user_id, meta).catch(() => undefined);
    return result;
  }

  /**
   * ล็อกอินด้วย user_id บนเครื่องกลางของจุดตรวจ (D-19) — endpoint ตรวจชื่อยาม+สถานที่มาก่อนแล้ว
   * กติกานับผิด/ล็อกบัญชีเหมือน signin ปกติ · session 12 ชม. (ไม่ต่ออายุแบบ 30 วัน)
   */
  async signinSharedGuard(userId: string, password: string, meta: ClientMeta): Promise<SessionResult> {
    const { rows } = await this.pool.query<{
      user_id: string;
      password_hash: string;
      token_version: number;
      status: string;
      deleted_date: Date | null;
    }>(`SELECT user_id, password_hash, token_version, status, deleted_date FROM app.user_tb WHERE user_id = $1`, [userId]);
    const user = rows[0];
    if (user && (await this.failCount(user.user_id)) >= LOCK_MAX_FAILS) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'ACCOUNT_LOCKED', 'too many failed attempts, try again later');
    }
    const ok = await this.passwords.verify(user?.password_hash ?? null, password);
    if (!user || !ok) {
      if (user) await this.recordFail(user.user_id);
      throw invalidCredentials();
    }
    if (user.deleted_date) {
      throw new AppError(HttpStatus.FORBIDDEN, 'ACCOUNT_PENDING_DELETION', 'account is scheduled for deletion — contact an admin to restore it');
    }
    if (user.status === 'disabled') {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'ACCOUNT_DISABLED', 'account disabled');
    }
    const result = await withTx(this.pool, async (db) => {
      const current = await db.query(
        `SELECT 1 FROM app.user_tb
         WHERE user_id = $1 AND token_version = $2 AND status <> 'disabled' AND deleted_date IS NULL
         FOR UPDATE`,
        [user.user_id, user.token_version],
      );
      if (!current.rowCount) throw invalidCredentials();
      return this.startSession(db, user.user_id, meta, { sharedDevice: true });
    });
    await this.resetFails(user.user_id);
    await this.checkDevice(user.user_id, meta).catch(() => undefined);
    return result;
  }

  /**
   * ✅ 2026-11-04 กันการสแกนแทนกัน: เจ้าหน้าที่เข้าสู่ระบบจากเครื่องที่ไม่เคยเห็น → แจ้งหัวหน้าทุกคนของหน่วยงาน (และตัวเจ้าหน้าที่)
   * เครื่องแรกของบัญชีไม่แจ้ง · เก็บแค่ hash
   * ไม่ส่งรหัสเครื่อง / รหัสผิดรูปแบบ = ถือว่าเป็นเครื่องที่ไม่รู้จัก (เว็บส่งให้ทุกคำขอ — ไม่มี = สคริปต์หรือเครื่องมืออื่น ห้ามข้ามการแจ้ง)
   */
  private async checkDevice(userId: string, meta: ClientMeta): Promise<void> {
    const raw = meta.deviceId?.trim();
    const id = raw && /^[A-Za-z0-9-]{16,64}$/.test(raw) ? raw : null;
    const hash = id ? createHash('sha256').update(id).digest('hex') : null;
    const ua = meta.userAgent?.slice(0, 300) ?? null;
    const { rows: known } = await this.pool.query<{ n: number; seen: boolean | null }>(
      `SELECT count(*)::int AS n, bool_or(device_hash = $2) AS seen FROM app.user_device_tb WHERE user_id = $1`,
      [userId, hash],
    );
    if (hash) {
      await this.pool.query(
        `INSERT INTO app.user_device_tb (user_id, device_hash, user_agent) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, device_hash) DO UPDATE SET last_seen_date = now(), user_agent = EXCLUDED.user_agent`,
        [userId, hash, ua],
      );
    }
    if (known[0].seen || known[0].n === 0) return;
    const { rows: m } = await this.pool.query<{ agency_id: string; name: string }>(
      `SELECT m.agency_id, u.display_name AS name FROM app.agency_member_tb m JOIN app.user_tb u ON u.user_id = m.user_id
       JOIN app.agency_tb a ON a.agency_id = m.agency_id AND a.status = 'approved'
       WHERE m.user_id = $1 AND m.status = 'active'`,
      [userId],
    );
    if (!m[0]) return;
    const { rows: heads } = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.agency_member_tb WHERE agency_id = $1 AND is_head AND status = 'active'`,
      [m[0].agency_id],
    );
    await this.notifications.notify([...heads.map((h) => h.user_id), userId], {
      type: 'officer_new_device',
      data: { officer_name: m[0].name, device: deviceLabel(ua) },
      link: '/agency/members',
    });
  }

  /** สำเร็จ = เตะทุก session รวมเครื่องนี้ (api.md §2) */
  /**
   * ยืนยันรหัสผ่านปัจจุบันก่อนทำรายการอันตราย (เปลี่ยนรหัส · ลบบัญชี) — ใช้ตัวนับล็อกเดียวกับล็อกอิน
   * ผิด → 401 INVALID_CREDENTIALS (เว็บไม่ตีเป็น session หมดอายุ) · ผิดซ้ำจนล็อก → 401 ACCOUNT_LOCKED
   */
  async assertCurrentPassword(userId: string, password: string): Promise<number> {
    if ((await this.failCount(userId)) >= LOCK_MAX_FAILS) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'ACCOUNT_LOCKED', 'too many failed attempts, try again later');
    }
    const { rows } = await this.pool.query<{ password_hash: string; token_version: number }>(
      `SELECT password_hash, token_version FROM app.user_tb WHERE user_id = $1`,
      [userId],
    );
    const user = rows[0];
    const ok = await this.passwords.verify(user?.password_hash ?? null, password);
    if (!user || !ok) {
      await this.recordFail(userId);
      throw invalidCredentials();
    }
    return user.token_version;
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const version = await this.assertCurrentPassword(userId, dto.current_password);
    const hash = await this.passwords.hash(dto.new_password);
    await withTx(this.pool, async (db) => {
      const updated = await db.query(
        `UPDATE app.user_tb SET password_hash = $2, must_change_password = false
         WHERE user_id = $1 AND token_version = $3 AND status <> 'disabled' AND deleted_date IS NULL`,
        [userId, hash, version],
      );
      if (!updated.rowCount) throw invalidCredentials();
      await this.sessions.revokeAll(db, userId);
    });
    await this.resetFails(userId);
  }

  // ── ตัวช่วย ────────────────────────────────────────────────────────────

  private async insertUser(
    db: Db,
    u: { name: string; phone: string; houseNo?: string; area?: string; profile?: HouseProfile; extras?: object; hash: string },
  ): Promise<string> {
    try {
      const { rows } = await db.query<{ user_id: string }>(
        `INSERT INTO app.user_tb (phone, name, display_name, house_no, area, password_hash,
           address_line, subdistrict, district, province, house_lat, house_lng, emergency_name, emergency_phone, profile)
         VALUES ($1, $2, $2, $3, $5, $4, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb) RETURNING user_id`,
        [u.phone, u.name, u.houseNo ?? null, u.hash, u.area ?? null, ...profileParams(u.profile ?? {}), JSON.stringify(u.extras ?? {})],
      );
      return rows[0].user_id;
    } catch (err) {
      if (isPgError(err, PG_UNIQUE_VIOLATION, 'user_tb_phone_key')) {
        throw new AppError(HttpStatus.CONFLICT, 'PHONE_TAKEN', 'phone already registered — sign in and add a role');
      }
      throw err;
    }
  }

  private async findAgencyByGroupCode(db: Db, groupCode: string): Promise<string> {
    const { rows } = await db.query<{ agency_id: string }>(
      `SELECT agency_id FROM app.agency_tb WHERE group_code = $1 AND status = 'approved'`,
      [groupCode],
    );
    if (!rows[0]) throw new AppError(HttpStatus.NOT_FOUND, 'GROUP_CODE_INVALID', 'group code not found');
    return rows[0].agency_id;
  }

  /** กันคำขอเพิ่มบทบาทของคนเดียวกันซ้อนกัน */
  private async lockUser(db: Db, userId: string): Promise<void> {
    await db.query(`SELECT 1 FROM app.user_tb WHERE user_id = $1 FOR UPDATE`, [userId]);
  }

  private async startSession(db: Db, userId: string, meta: ClientMeta, opts: { sharedDevice?: boolean; adminSession?: boolean } = {}): Promise<SessionResult> {
    const { token, sessionId, ttlMs } = await this.sessions.create(db, userId, meta, opts);
    return { token, ttlMs, me: await this.me.build(userId, db, sessionId) };
  }

  private failKey = (userId: string) => `authfail:${userId}`;

  private async failCount(userId: string): Promise<number> {
    try {
      return await this.counters.get(this.failKey(userId));
    } catch (err) {
      this.logger.warn(`lockout store unavailable: ${(err as Error).message}`);
      return 0;
    }
  }

  private async recordFail(userId: string): Promise<void> {
    await this.counters.hit(this.failKey(userId), LOCK_WINDOW_SEC).catch((err: Error) => {
      this.logger.warn(`lockout store unavailable: ${err.message}`);
    });
  }

  async resetFails(userId: string): Promise<void> {
    await this.counters.reset(this.failKey(userId)).catch(() => undefined);
  }
}

export const invalidCredentials = () =>
  new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'phone or password is incorrect');
const roleExists = () => new AppError(HttpStatus.CONFLICT, 'ROLE_EXISTS', 'role already exists');

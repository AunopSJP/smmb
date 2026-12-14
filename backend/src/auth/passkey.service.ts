import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  type WebAuthnCredential,
} from '@simplewebauthn/server';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { newRecoveryCode, normalizeRecoveryCode } from '../common/codes.js';
import type { Env } from '../config/env.js';
import { PG_POOL } from '../db/db.module.js';
import { withTx, type Db } from '../db/tx.js';
import { NotificationService } from '../push/notification.service.js';
import { deviceLabel } from './device-label.js';
import type { ClientMeta } from './auth.service.js';
import { MeService, type Me } from './me.service.js';
import { PasswordService } from './password.service.js';
import { SessionService } from './session.service.js';

/** ยืนยัน passkey ซ้ำได้ภายใน 5 นาที ก่อนงานอ่อนไหว (D-36) */
export const PASSKEY_REAUTH_MS = 5 * 60 * 1000;
/** ticket ระหว่างขั้นตอน WebAuthn มีอายุ 5 นาที (อยู่ในหน่วยความจำ — backend รันตัวเดียว) */
const TICKET_MS = 5 * 60 * 1000;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

interface PasskeyRow {
  admin_passkey_id: string;
  user_id: string;
  credential_id: string;
  public_key: Buffer;
  counter: string | number;
  transports: string[];
  device_name: string | null;
}

interface Pending {
  kind: 'signin' | 'setup' | 'reauth';
  userId: string;
  challenge: string;
  sessionId?: string;
  codeId?: string;
  codeKind?: 'setup' | 'recovery';
  meta: ClientMeta;
  expires: number;
}

export interface PasskeyStart {
  ticket: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

export interface PasskeySetupStart {
  ticket: string;
  options: PublicKeyCredentialCreationOptionsJSON;
}

export interface PasskeySession {
  token: string;
  me: Me;
  ttlMs: number;
  recoveryCode?: string;
}

/**
 * passkey (WebAuthn) ของแอดมิน (D-36 · R1-A6)
 * - ลงทะเบียน/กู้คืนด้วยรหัสใช้ครั้งเดียวจาก `admin:create` (เก็บ hash)
 * - ล็อกอินแอดมิน = รหัสผ่าน → passkey → session 12 ชม. ไม่ต่ออายุ
 * - งานอ่อนไหวต้องยืนยัน passkey ซ้ำภายใน 5 นาที (`passkeyVerifiedAt` ใน session)
 */
@Injectable()
export class PasskeyService {
  private readonly logger = new Logger('Passkey');
  private readonly pending = new Map<string, Pending>();
  private readonly rpID: string;
  private readonly origin: string;

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly config: ConfigService<Env, true>,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly me: MeService,
    private readonly notifications: NotificationService,
  ) {
    const base = this.config.get('PUBLIC_BASE_URL', { infer: true });
    if (base && URL.canParse(base)) {
      const url = new URL(base);
      this.rpID = url.hostname;
      this.origin = url.origin;
    } else {
      // dev ไม่ตั้ง PUBLIC_BASE_URL: ใช้ localhost (หน้าเว็บ ng serve)
      this.rpID = 'localhost';
      this.origin = 'http://localhost:4200';
    }
  }

  /** แอดมินที่ใช้งานได้ (role active + บัญชีไม่ถูกปิด/ลบ) */
  private async assertAdmin(userId: string, db: Db = this.pool): Promise<{ display_name: string; phone: string }> {
    const { rows } = await db.query<{ display_name: string; phone: string }>(
      `SELECT u.display_name, u.phone FROM app.user_tb u
       WHERE u.user_id = $1 AND u.status = 'active' AND u.deleted_date IS NULL
         AND EXISTS (SELECT 1 FROM app.user_role_tb r
                     WHERE r.user_id = u.user_id AND r.role = 'admin' AND r.status = 'active')`,
      [userId],
    );
    if (!rows[0]) throw new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'invalid account');
    return rows[0];
  }

  async hasPasskey(userId: string): Promise<boolean> {
    const { rows } = await this.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.admin_passkey_tb WHERE user_id = $1 AND revoked_date IS NULL`,
      [userId],
    );
    return rows[0].n > 0;
  }

  private async credentials(userId: string): Promise<PasskeyRow[]> {
    const { rows } = await this.pool.query<PasskeyRow>(
      `SELECT admin_passkey_id, user_id, credential_id, public_key, counter, transports, device_name
       FROM app.admin_passkey_tb WHERE user_id = $1 AND revoked_date IS NULL ORDER BY created_date`,
      [userId],
    );
    return rows;
  }

  private put(pending: Pending): string {
    const now = Date.now();
    for (const [ticket, p] of this.pending) if (p.expires <= now) this.pending.delete(ticket);
    if (this.pending.size > 500) this.pending.clear();
    const ticket = randomBytes(24).toString('base64url');
    this.pending.set(ticket, pending);
    return ticket;
  }

  private take(ticket: string, kind: Pending['kind']): Pending {
    const pending = this.pending.get(ticket);
    this.pending.delete(ticket);
    if (!pending || pending.kind !== kind || pending.expires <= Date.now()) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'PASSKEY_TICKET_INVALID', 'passkey challenge expired — try again');
    }
    return pending;
  }

  /** ล็อกอินขั้นที่ 2: สร้าง challenge ให้แอดมินที่กรอกรหัสผ่านถูกแล้ว */
  async startSignin(userId: string, meta: ClientMeta): Promise<PasskeyStart | null> {
    const creds = await this.credentials(userId);
    if (!creds.length) return null;
    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      allowCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports as AuthenticatorTransportFuture[] })),
      userVerification: 'preferred',
    });
    const ticket = this.put({ kind: 'signin', userId, challenge: options.challenge, meta, expires: Date.now() + TICKET_MS });
    return { ticket, options };
  }

  /** ตรวจ assertion แล้วสร้าง session แอดมิน 12 ชม. */
  async finishSignin(ticket: string, response: AuthenticationResponseJSON, meta: ClientMeta): Promise<PasskeySession> {
    const pending = this.take(ticket, 'signin');
    const row = await this.assertCredential(pending.userId, response);
    const verified = await this.verifyAuthentication(row, response, pending.challenge);
    const session = await withTx(this.pool, async (db) => {
      await db.query(`UPDATE app.admin_passkey_tb SET counter = $2, last_used_date = now() WHERE admin_passkey_id = $1`, [
        row.admin_passkey_id,
        verified.newCounter,
      ]);
      return this.startAdminSession(db, pending.userId, meta);
    });
    await this.checkAdminDevice(pending.userId, meta).catch(() => undefined);
    return session;
  }

  // ── ตั้ง passkey ครั้งแรก / กู้คืน ───────────────────────────────────────

  async setupOptions(input: { phone: string; password: string; code: string }): Promise<PasskeySetupStart> {
    const { rows } = await this.pool.query<{ user_id: string; password_hash: string; display_name: string }>(
      `SELECT u.user_id, u.password_hash, u.display_name FROM app.user_tb u
       WHERE u.phone = $1 AND u.status = 'active' AND u.deleted_date IS NULL`,
      [input.phone],
    );
    const user = rows[0];
    const ok = await this.passwords.verify(user?.password_hash ?? null, input.password);
    if (!user || !ok) throw new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'phone or password is incorrect');
    await this.assertAdmin(user.user_id);

    const code = await this.findCode(user.user_id, input.code);
    if (code.kind === 'setup' && (await this.hasPasskey(user.user_id))) {
      throw new AppError(HttpStatus.CONFLICT, 'PASSKEY_ALREADY_SET', 'this admin already has a passkey');
    }
    const existing = await this.credentials(user.user_id);
    const options = await generateRegistrationOptions({
      rpName: 'SMMB',
      rpID: this.rpID,
      userID: Buffer.from(user.user_id),
      userName: user.display_name,
      userDisplayName: user.display_name,
      excludeCredentials:
        code.kind === 'setup'
          ? existing.map((c) => ({ id: c.credential_id, transports: c.transports as AuthenticatorTransportFuture[] }))
          : [],
      authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
    });
    const ticket = this.put({
      kind: 'setup',
      userId: user.user_id,
      challenge: options.challenge,
      codeId: code.id,
      codeKind: code.kind,
      meta: {},
      expires: Date.now() + TICKET_MS,
    });
    return { ticket, options };
  }

  async finishSetup(ticket: string, response: RegistrationResponseJSON, meta: ClientMeta, deviceName?: string): Promise<PasskeySession> {
    const pending = this.take(ticket, 'setup');
    let registration;
    try {
      registration = await verifyRegistrationResponse({
        response,
        expectedChallenge: pending.challenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        requireUserVerification: false,
      });
    } catch (err) {
      this.logger.warn(`registration verify failed: ${(err as Error).message}`);
      throw new AppError(HttpStatus.BAD_REQUEST, 'PASSKEY_VERIFY_FAILED', 'passkey could not be verified');
    }
    if (!registration.verified || !registration.registrationInfo) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'PASSKEY_VERIFY_FAILED', 'passkey could not be verified');
    }
    const info = registration.registrationInfo;

    const result = await withTx(this.pool, async (db) => {
      const code = await db.query<{ kind: 'setup' | 'recovery' }>(
        `SELECT kind FROM app.admin_recovery_code_tb
         WHERE admin_recovery_code_id = $1 AND user_id = $2 AND used_date IS NULL
           AND (expires_date IS NULL OR expires_date > now()) FOR UPDATE`,
        [pending.codeId, pending.userId],
      );
      if (!code.rows[0]) throw new AppError(HttpStatus.UNAUTHORIZED, 'RECOVERY_CODE_INVALID', 'this code is not usable');
      const kind = code.rows[0].kind;
      if (kind === 'setup' && (await this.hasPasskey(pending.userId))) {
        throw new AppError(HttpStatus.CONFLICT, 'PASSKEY_ALREADY_SET', 'this admin already has a passkey');
      }
      if (kind === 'recovery') {
        // กู้คืน = เครื่องเก่าหาย: ยกเลิกทุกเครื่องเดิมก่อนผูกเครื่องใหม่
        await db.query(`UPDATE app.admin_passkey_tb SET revoked_date = now() WHERE user_id = $1 AND revoked_date IS NULL`, [
          pending.userId,
        ]);
      }
      await db.query(
        `INSERT INTO app.admin_passkey_tb (user_id, credential_id, public_key, counter, transports, device_name, device_type, backed_up)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          pending.userId,
          info.credential.id,
          Buffer.from(info.credential.publicKey),
          info.credential.counter,
          info.credential.transports ?? [],
          deviceName?.trim().slice(0, 100) || null,
          info.credentialDeviceType,
          info.credentialBackedUp,
        ],
      );
      await db.query(`UPDATE app.admin_recovery_code_tb SET used_date = now() WHERE admin_recovery_code_id = $1`, [pending.codeId]);

      let recoveryCode: string | undefined;
      if (kind === 'recovery') {
        recoveryCode = await this.insertRecoveryCode(db, pending.userId, 'recovery', null);
      }
      const session = await this.startAdminSession(db, pending.userId, meta);
      return { ...session, recoveryCode };
    });

    await this.checkAdminDevice(pending.userId, meta).catch(() => undefined);
    return result;
  }

  // ── ยืนยันซ้ำ 5 นาทีก่อนงานอ่อนไหว ─────────────────────────────────────

  async reauthOptions(userId: string, sessionId: string): Promise<PasskeyStart> {
    const creds = await this.credentials(userId);
    if (!creds.length) throw new AppError(HttpStatus.CONFLICT, 'PASSKEY_SETUP_REQUIRED', 'register a passkey first');
    const options = await generateAuthenticationOptions({
      rpID: this.rpID,
      allowCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports as AuthenticatorTransportFuture[] })),
      userVerification: 'preferred',
    });
    const ticket = this.put({ kind: 'reauth', userId, sessionId, challenge: options.challenge, meta: {}, expires: Date.now() + TICKET_MS });
    return { ticket, options };
  }

  async finishReauth(ticket: string, response: AuthenticationResponseJSON, auth: { userId: string; sessionId: string }): Promise<void> {
    const pending = this.take(ticket, 'reauth');
    if (pending.userId !== auth.userId || pending.sessionId !== auth.sessionId) {
      throw new AppError(HttpStatus.UNAUTHORIZED, 'PASSKEY_TICKET_INVALID', 'passkey challenge does not belong to this session');
    }
    const row = await this.assertCredential(auth.userId, response);
    const verified = await this.verifyAuthentication(row, response, pending.challenge);
    await this.pool.query(
      `UPDATE app.admin_passkey_tb SET counter = $2, last_used_date = now() WHERE admin_passkey_id = $1`,
      [row.admin_passkey_id, verified.newCounter],
    );
    await this.pool.query(`UPDATE app.session_tb SET passkey_verified_date = now() WHERE session_id = $1 AND revoked_date IS NULL`, [
      auth.sessionId,
    ]);
  }

  // ── ตัวช่วย ─────────────────────────────────────────────────────────────

  private async assertCredential(userId: string, response: AuthenticationResponseJSON): Promise<PasskeyRow> {
    const { rows } = await this.pool.query<PasskeyRow>(
      `SELECT admin_passkey_id, user_id, credential_id, public_key, counter, transports, device_name
       FROM app.admin_passkey_tb WHERE user_id = $1 AND credential_id = $2 AND revoked_date IS NULL`,
      [userId, response.id],
    );
    if (!rows[0]) throw new AppError(HttpStatus.UNAUTHORIZED, 'PASSKEY_UNKNOWN', 'this passkey is not registered for this account');
    return rows[0];
  }

  private async verifyAuthentication(
    row: PasskeyRow,
    response: AuthenticationResponseJSON,
    challenge: string,
  ): Promise<{ newCounter: number }> {
    const credential: WebAuthnCredential = {
      id: row.credential_id,
      publicKey: new Uint8Array(row.public_key),
      counter: Number(row.counter),
      transports: row.transports as AuthenticatorTransportFuture[],
    };
    try {
      const result = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: this.origin,
        expectedRPID: this.rpID,
        credential,
        requireUserVerification: false,
      });
      if (!result.verified) throw new Error('not verified');
      return { newCounter: result.authenticationInfo.newCounter };
    } catch (err) {
      this.logger.warn(`authentication verify failed: ${(err as Error).message}`);
      throw new AppError(HttpStatus.BAD_REQUEST, 'PASSKEY_VERIFY_FAILED', 'passkey could not be verified');
    }
  }

  private async findCode(userId: string, raw: string): Promise<{ id: string; kind: 'setup' | 'recovery' }> {
    const hash = sha256(normalizeRecoveryCode(raw));
    const { rows } = await this.pool.query<{ id: string; kind: 'setup' | 'recovery' }>(
      `SELECT admin_recovery_code_id::text AS id, kind FROM app.admin_recovery_code_tb
       WHERE user_id = $1 AND code_hash = $2 AND used_date IS NULL
         AND (expires_date IS NULL OR expires_date > now())`,
      [userId, hash],
    );
    if (!rows[0]) throw new AppError(HttpStatus.UNAUTHORIZED, 'RECOVERY_CODE_INVALID', 'this code is not usable');
    return rows[0];
  }

  /** สร้างรหัสใช้ครั้งเดียวใหม่ (คืน plaintext ครั้งเดียว ให้ผู้ใช้พิมพ์เก็บ) */
  async insertRecoveryCode(db: Db, userId: string, kind: 'setup' | 'recovery', expires?: Date | null): Promise<string> {
    const code = newRecoveryCode();
    await db.query(
      `INSERT INTO app.admin_recovery_code_tb (user_id, kind, code_hash, expires_date) VALUES ($1, $2, $3, $4)`,
      [userId, kind, sha256(normalizeRecoveryCode(code)), expires ?? null],
    );
    return code;
  }

  private async startAdminSession(db: Db, userId: string, meta: ClientMeta): Promise<PasskeySession> {
    const { token, sessionId, ttlMs } = await this.sessions.create(db, userId, meta, { adminSession: true });
    return { token, ttlMs, me: await this.me.build(userId, db, sessionId) };
  }

  /** แอดมินเข้าจากเครื่องใหม่ → แจ้งแอดมินคนอื่น (ไม่แจ้งตัวเอง) · เครื่องแรกไม่แจ้ง */
  private async checkAdminDevice(userId: string, meta: ClientMeta): Promise<void> {
    const raw = meta.deviceId?.trim();
    const id = raw && /^[A-Za-z0-9-]{16,64}$/.test(raw) ? raw : null;
    const hash = id ? sha256(id) : null;
    const { rows: known } = await this.pool.query<{ n: number; seen: boolean | null }>(
      `SELECT count(*)::int AS n, bool_or(device_hash = $2) AS seen FROM app.user_device_tb WHERE user_id = $1`,
      [userId, hash],
    );
    if (hash) {
      await this.pool.query(
        `INSERT INTO app.user_device_tb (user_id, device_hash, user_agent) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, device_hash) DO UPDATE SET last_seen_date = now(), user_agent = EXCLUDED.user_agent`,
        [userId, hash, meta.userAgent?.slice(0, 300) ?? null],
      );
    }
    if (known[0].seen || known[0].n === 0) return;
    const { rows: admins } = await this.pool.query<{ user_id: string; name: string }>(
      `SELECT u.user_id, u.display_name AS name FROM app.user_role_tb r
       JOIN app.user_tb u ON u.user_id = r.user_id
       WHERE r.role = 'admin' AND r.status = 'active' AND u.user_id <> $1 AND u.status = 'active' AND u.deleted_date IS NULL`,
      [userId],
    );
    const signedIn = admins[0] ? await this.pool.query<{ name: string }>(`SELECT display_name AS name FROM app.user_tb WHERE user_id = $1`, [userId]) : null;
    await this.notifications.notify(
      admins.map((a) => a.user_id),
      {
        type: 'admin_new_device',
        data: { name: signedIn?.rows[0]?.name ?? 'admin', device: deviceLabel(meta.userAgent ?? null) },
        link: '/admin/users',
      },
    );
  }

  /** ใช้ในเทสต์: ล้าง ticket ที่ค้าง */
  clearPending(): void {
    this.pending.clear();
  }
}

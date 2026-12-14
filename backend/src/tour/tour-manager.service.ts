import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import { AccountService, adminExclusive } from '../auth/account.service.js';
import { normalizePhone } from '../auth/phone.js';
import { PasswordService } from '../auth/password.service.js';
import { TermsService } from '../auth/terms.service.js';
import { AppError } from '../common/http-exception.filter.js';
import type { Env } from '../config/env.js';
import type { Db } from '../db/tx.js';
import { PG_POOL } from '../db/db.module.js';
import { withTx } from '../db/tx.js';
import { managerInviteUrl } from './tour.types.js';

const INVITE_DAYS = 7;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const newInviteToken = () => randomBytes(18).toString('base64url').replace(/[-_]/g, 'A').toUpperCase();
export const MANAGER_LIMIT = 1;
export const maskPhone = (phone: string) => `${phone.slice(0, 3)}-xxx-${phone.slice(-4)}`;

export interface NotifySettings {
  urgent_to_manager: boolean;
  owner_daily_digest: boolean;
  owner_urgent_after_consecutive_missed: number;
  quiet_from: string;
  quiet_to: string;
  digest_time: string;
  digest_enabled: boolean;
}

const DEFAULT_NOTIFY: NotifySettings = {
  urgent_to_manager: true,
  owner_daily_digest: true,
  owner_urgent_after_consecutive_missed: 2,
  quiet_from: '22:00',
  quiet_to: '06:00',
  digest_time: '07:00',
  digest_enabled: true,
};

interface ManagerInviteRow {
  tour_manager_invite_id: string;
  owner_user_id: string;
  tour_site_id: string;
  phone: string;
  invite_name: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired' | 'cancelled';
  expires_date: Date;
  manager_user_id: string | null;
}

/** user_id ของผู้ดูแลที่ยัง active ของสถานที่ — ใช้ส่งแจ้งเตือน (D-34) · ปิดได้ด้วยตั้งค่า urgent_to_manager */
export async function managerUserIds(db: Db, siteId: string, opts: { respectUrgent?: boolean } = {}): Promise<string[]> {
  if (opts.respectUrgent) {
    const { rows } = await db.query<{ urgent_to_manager: boolean }>(
      `SELECT urgent_to_manager FROM app.tour_site_notify_tb WHERE tour_site_id = $1`,
      [siteId],
    );
    if (rows[0] && rows[0].urgent_to_manager === false) return [];
  }
  const { rows } = await db.query<{ manager_user_id: string }>(
    `SELECT manager_user_id FROM app.tour_site_manager_tb WHERE tour_site_id = $1 AND status = 'active'`,
    [siteId],
  );
  return rows.map((r) => r.manager_user_id);
}

/**
 * ผู้ดูแลสถานที่ของจุดตรวจ (D-34 · R1-E6)
 * เชิญด้วยลิงก์ 7 วันใช้ครั้งเดียว · ดูได้อย่างเดียว · 1 คน/สถานที่ (ทุกแพ็ก)
 */
@Injectable()
export class TourManagerService {
  private readonly baseUrl: string;

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly account: AccountService,
    private readonly passwords: PasswordService,
    private readonly terms: TermsService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config.get('PUBLIC_BASE_URL', { infer: true });
  }

  // ── เจ้าของสถานที่ ─────────────────────────────────────────────────────────

  async list(ownerId: string, siteId: string) {
    const site = await this.ownerSite(ownerId, siteId);
    const { rows: managers } = await this.pool.query<{
      tour_site_manager_id: string;
      manager_user_id: string;
      display_name: string;
      phone: string;
      created_date: Date;
    }>(
      `SELECT m.tour_site_manager_id, m.manager_user_id, u.display_name, u.phone, m.created_date
       FROM app.tour_site_manager_tb m
       JOIN app.user_tb u ON u.user_id = m.manager_user_id
       WHERE m.tour_site_id = $1 AND m.status = 'active'
       ORDER BY m.created_date`,
      [site.tour_site_id],
    );
    const { rows: invites } = await this.pool.query<{
      tour_manager_invite_id: string;
      invite_name: string;
      phone: string;
      status: string;
      expires_date: Date;
    }>(
      `SELECT tour_manager_invite_id, invite_name, phone, status, expires_date
       FROM app.tour_manager_invite_tb
       WHERE tour_site_id = $1 AND status = 'pending' AND expires_date > now()
       ORDER BY created_date DESC`,
      [site.tour_site_id],
    );
    return {
      managers: managers.map((m) => ({
        id: m.tour_site_manager_id,
        user_id: m.manager_user_id,
        name: m.display_name,
        phone: m.phone,
        created_at: m.created_date.toISOString(),
      })),
      invites: invites.map((i) => ({
        id: i.tour_manager_invite_id,
        name: i.invite_name,
        phone_masked: maskPhone(i.phone),
        status: i.status,
        expires_at: i.expires_date.toISOString(),
      })),
    };
  }

  async invite(ownerId: string, siteId: string, dto: { name: string; phone: string }) {
    const site = await this.ownerSite(ownerId, siteId);
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_PHONE', 'phone number is invalid');
    const { rows: count } = await this.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.tour_site_manager_tb WHERE tour_site_id = $1 AND status = 'active'`,
      [site.tour_site_id],
    );
    if (count[0].n >= MANAGER_LIMIT) {
      throw new AppError(HttpStatus.CONFLICT, 'MANAGER_LIMIT', 'this site already has a manager');
    }
    const token = newInviteToken();
    const { rows } = await this.pool.query<{ tour_manager_invite_id: string; expires_date: Date }>(
      `INSERT INTO app.tour_manager_invite_tb (owner_user_id, tour_site_id, phone, invite_name, token_hash, expires_date)
       VALUES ($1,$2,$3,$4,$5, now() + make_interval(days => $6))
       RETURNING tour_manager_invite_id, expires_date`,
      [ownerId, site.tour_site_id, phone, dto.name.trim(), sha256(token), INVITE_DAYS],
    );
    return {
      id: rows[0].tour_manager_invite_id,
      kind: 'link' as const,
      url: managerInviteUrl(this.baseUrl, token),
      expires_at: rows[0].expires_date.toISOString(),
    };
  }

  async revoke(ownerId: string, siteId: string, inviteId: string): Promise<{ ok: true }> {
    const site = await this.ownerSite(ownerId, siteId);
    await this.pool.query(
      `UPDATE app.tour_manager_invite_tb SET status = 'cancelled', decided_date = now()
       WHERE tour_manager_invite_id = $1 AND tour_site_id = $2 AND status = 'pending'`,
      [inviteId, site.tour_site_id],
    );
    return { ok: true };
  }

  async remove(ownerId: string, siteId: string, managerId: string): Promise<{ ok: true }> {
    const site = await this.ownerSite(ownerId, siteId);
    await this.pool.query(
      `UPDATE app.tour_site_manager_tb SET status = 'removed', removed_by = $3, decided_date = now()
       WHERE tour_site_manager_id = $1 AND tour_site_id = $2 AND status = 'active'`,
      [managerId, site.tour_site_id, ownerId],
    );
    return { ok: true };
  }

  async notifySettings(ownerId: string, siteId: string): Promise<NotifySettings> {
    const site = await this.ownerSite(ownerId, siteId);
    const { rows } = await this.pool.query<NotifySettings>(
      `SELECT urgent_to_manager, owner_daily_digest, owner_urgent_after_consecutive_missed,
              quiet_from, quiet_to, digest_time, digest_enabled
       FROM app.tour_site_notify_tb WHERE tour_site_id = $1`,
      [site.tour_site_id],
    );
    return rows[0] ?? { ...DEFAULT_NOTIFY };
  }

  async setNotifySettings(ownerId: string, siteId: string, patch: Partial<NotifySettings>): Promise<NotifySettings> {
    const site = await this.ownerSite(ownerId, siteId);
    const current = await this.notifySettings(ownerId, siteId);
    const next: NotifySettings = {
      urgent_to_manager: patch.urgent_to_manager ?? current.urgent_to_manager,
      owner_daily_digest: patch.owner_daily_digest ?? current.owner_daily_digest,
      owner_urgent_after_consecutive_missed:
        patch.owner_urgent_after_consecutive_missed ?? current.owner_urgent_after_consecutive_missed,
      quiet_from: patch.quiet_from ?? current.quiet_from,
      quiet_to: patch.quiet_to ?? current.quiet_to,
      digest_time: patch.digest_time ?? current.digest_time,
      digest_enabled: patch.digest_enabled ?? current.digest_enabled,
    };
    await this.pool.query(
      `INSERT INTO app.tour_site_notify_tb
         (tour_site_id, urgent_to_manager, owner_daily_digest, owner_urgent_after_consecutive_missed,
          quiet_from, quiet_to, digest_time, digest_enabled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (tour_site_id) DO UPDATE SET
         urgent_to_manager = EXCLUDED.urgent_to_manager,
         owner_daily_digest = EXCLUDED.owner_daily_digest,
         owner_urgent_after_consecutive_missed = EXCLUDED.owner_urgent_after_consecutive_missed,
         quiet_from = EXCLUDED.quiet_from,
         quiet_to = EXCLUDED.quiet_to,
         digest_time = EXCLUDED.digest_time,
         digest_enabled = EXCLUDED.digest_enabled`,
      [
        site.tour_site_id,
        next.urgent_to_manager,
        next.owner_daily_digest,
        next.owner_urgent_after_consecutive_missed,
        next.quiet_from,
        next.quiet_to,
        next.digest_time,
        next.digest_enabled,
      ],
    );
    return next;
  }

  // ── ลิงก์คำชวน (public / ล็อกอิน) ───────────────────────────────────────────

  async inviteInfo(token: string) {
    const invite = await this.inviteByToken(this.pool, token);
    const { rows } = await this.pool.query<{ site_name: string; owner_name: string }>(
      `SELECT s.name AS site_name, u.display_name AS owner_name
       FROM app.tour_site_tb s JOIN app.user_tb u ON u.user_id = s.owner_user_id
       WHERE s.tour_site_id = $1`,
      [invite.tour_site_id],
    );
    const { rows: exists } = await this.pool.query(`SELECT 1 FROM app.user_tb WHERE phone = $1 AND deleted_date IS NULL`, [invite.phone]);
    const expired = invite.status === 'pending' && invite.expires_date.getTime() <= Date.now();
    return {
      id: invite.tour_manager_invite_id,
      site_name: rows[0]?.site_name ?? '',
      owner_name: rows[0]?.owner_name ?? '',
      manager_name: invite.invite_name,
      phone_masked: maskPhone(invite.phone),
      status: expired ? 'expired' : invite.status,
      expires_at: invite.expires_date.toISOString(),
      existing_account: exists.length > 0,
    };
  }

  async acceptNewAccount(
    token: string,
    dto: { name: string; password: string; terms_version: string },
    meta: { ip?: string; userAgent?: string },
  ) {
    const out = await withTx(this.pool, async (db) => {
      const invite = await this.inviteByToken(db, token, true);
      await this.assertUsable(db, invite);
      await this.assertManagerSlot(db, invite.tour_site_id);
      const exists = await db.query(`SELECT 1 FROM app.user_tb WHERE phone = $1 AND deleted_date IS NULL FOR UPDATE`, [invite.phone]);
      if (exists.rowCount) throw new AppError(HttpStatus.CONFLICT, 'PHONE_EXISTS', 'this phone already has an account', { existing_account: true });
      await this.terms.assertCurrent(db, dto.terms_version, 'tour');
      const u = await db.query<{ user_id: string }>(
        `INSERT INTO app.user_tb (phone, name, display_name, password_hash) VALUES ($1,$2,$2,$3) RETURNING user_id`,
        [invite.phone, dto.name.trim(), await this.passwords.hash(dto.password)],
      );
      const userId = u.rows[0].user_id;
      await this.terms.accept(db, userId, dto.terms_version, meta);
      await this.account.grantRole(db, userId, 'tour_manager', { grantedBy: invite.owner_user_id, status: 'active' });
      await this.activate(db, invite, userId);
      return { phone: invite.phone };
    });
    return { ok: true, phone: out.phone };
  }

  async acceptExisting(userId: string, token: string, termsVersion: string, meta: { ip?: string; userAgent?: string }) {
    await withTx(this.pool, async (db) => {
      const invite = await this.inviteByToken(db, token, true);
      await this.assertUsable(db, invite);
      const { rows } = await db.query<{ phone: string }>(
        `SELECT phone FROM app.user_tb WHERE user_id = $1 AND deleted_date IS NULL`,
        [userId],
      );
      if (!rows[0]) throw new NotFoundException();
      if (rows[0].phone !== invite.phone) {
        throw new AppError(HttpStatus.FORBIDDEN, 'PHONE_MISMATCH', 'this invite belongs to another phone number');
      }
      if (await this.account.hasRole(db, userId, 'admin')) throw adminExclusive();
      await this.assertManagerSlot(db, invite.tour_site_id);
      await this.terms.assertCurrent(db, termsVersion, 'tour');
      await this.terms.accept(db, userId, termsVersion, meta);
      await this.account.grantRole(db, userId, 'tour_manager', { grantedBy: invite.owner_user_id, status: 'active' });
      await this.activate(db, invite, userId);
    });
    return { ok: true };
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async ownerSite(ownerId: string, siteId: string): Promise<{ tour_site_id: string }> {
    const { rows } = await this.pool.query<{ tour_site_id: string }>(
      `SELECT tour_site_id FROM app.tour_site_tb WHERE tour_site_id = $1 AND owner_user_id = $2 AND deleted_date IS NULL`,
      [siteId, ownerId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  private async inviteByToken(db: Db, token: string, lock = false): Promise<ManagerInviteRow> {
    const { rows } = await db.query<ManagerInviteRow>(
      `SELECT tour_manager_invite_id, owner_user_id, tour_site_id, phone, invite_name, status, expires_date, manager_user_id
       FROM app.tour_manager_invite_tb WHERE token_hash = $1${lock ? ' FOR UPDATE' : ''}`,
      [sha256(token)],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  private async assertUsable(db: Db, invite: ManagerInviteRow): Promise<void> {
    if (invite.status !== 'pending') throw new AppError(HttpStatus.CONFLICT, 'INVITE_NOT_PENDING', 'invite is not pending');
    if (invite.expires_date.getTime() <= Date.now()) {
      await db.query(`UPDATE app.tour_manager_invite_tb SET status = 'expired', decided_date = now() WHERE tour_manager_invite_id = $1`, [
        invite.tour_manager_invite_id,
      ]);
      throw new AppError(HttpStatus.CONFLICT, 'INVITE_NOT_PENDING', 'invite expired');
    }
  }

  private async assertManagerSlot(db: Db, siteId: string): Promise<void> {
    const { rows } = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.tour_site_manager_tb WHERE tour_site_id = $1 AND status = 'active'`,
      [siteId],
    );
    if (rows[0].n >= MANAGER_LIMIT) {
      throw new AppError(HttpStatus.CONFLICT, 'MANAGER_LIMIT', 'this site already has a manager');
    }
  }

  private async activate(db: Db, invite: ManagerInviteRow, userId: string): Promise<void> {
    await db.query(
      `INSERT INTO app.tour_site_manager_tb (tour_site_id, manager_user_id, owner_user_id, status, decided_date)
       VALUES ($1,$2,$3,'active',now())
       ON CONFLICT (tour_site_id, manager_user_id) DO UPDATE SET status = 'active', decided_date = now(), removed_by = NULL`,
      [invite.tour_site_id, userId, invite.owner_user_id],
    );
    await db.query(
      `UPDATE app.tour_manager_invite_tb SET status = 'accepted', manager_user_id = $2, decided_date = now()
       WHERE tour_manager_invite_id = $1`,
      [invite.tour_manager_invite_id, userId],
    );
  }
}

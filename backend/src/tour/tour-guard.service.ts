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
import { PG_POOL } from '../db/db.module.js';
import { withTx, type Db } from '../db/tx.js';
import { NotificationService } from '../push/notification.service.js';
import { iso, inviteUrl, type GuardRow, type InviteRow } from './tour.types.js';
import { managerUserIds } from './tour-manager.service.js';
import { TourPlanService } from './tour-plan.service.js';
import { AssignGuardsDto, InviteGuardDto, OwnerRequestDto, OwnerSignupDto } from './tour.dto.js';

const INVITE_DAYS = 7;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const newInviteToken = () => randomBytes(18).toString('base64url').replace(/[-_]/g, 'A').toUpperCase();

export const maskPhone = (phone: string) => `${phone.slice(0, 3)}-xxx-${phone.slice(-4)}`;

@Injectable()
export class TourGuardService {
  private readonly baseUrl: string;

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly account: AccountService,
    private readonly passwords: PasswordService,
    private readonly terms: TermsService,
    private readonly notifications: NotificationService,
    private readonly plans: TourPlanService,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config.get('PUBLIC_BASE_URL', { infer: true });
  }

  // ── เจ้าของสถานที่: รายการยาม/คำชวน ───────────────────────────────────────

  async listGuards(ownerId: string) {
    const { rows } = await this.pool.query<GuardRow>(
      `SELECT g.*, u.display_name AS guard_name, u.phone AS guard_phone
       FROM app.tour_guard_tb g JOIN app.user_tb u ON u.user_id = g.guard_user_id
       WHERE g.owner_user_id = $1 AND g.status = 'active' ORDER BY u.display_name`,
      [ownerId],
    );
    const sites = await this.pool.query<{ guard_user_id: string; tour_site_id: string; name: string }>(
      `SELECT sg.guard_user_id, s.tour_site_id, s.name
       FROM app.tour_site_guard_tb sg JOIN app.tour_site_tb s ON s.tour_site_id = sg.tour_site_id
       WHERE s.owner_user_id = $1 AND s.deleted_date IS NULL ORDER BY s.name`,
      [ownerId],
    );
    const { rows: invites } = await this.pool.query<InviteRow>(
      `SELECT * FROM app.tour_guard_invite_tb
       WHERE owner_user_id = $1 AND status = 'pending' AND expires_date > now() ORDER BY created_date DESC`,
      [ownerId],
    );
    return {
      guards: rows.map((g) => ({
        id: g.guard_user_id,
        name: g.guard_name,
        phone: g.guard_phone,
        status: 'active' as const,
        sites: sites.rows.filter((s) => s.guard_user_id === g.guard_user_id).map((s) => ({ id: s.tour_site_id, name: s.name })),
        invite: null,
      })),
      invites: invites.map((i) => ({
        id: i.tour_guard_invite_id,
        name: i.invite_name,
        phone_masked: maskPhone(i.phone),
        status: i.status,
        expires_at: iso(i.expires_date)!,
      })),
    };
  }

  async invite(ownerId: string, dto: InviteGuardDto) {
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_PHONE', 'invalid phone number');

    const existing = await this.pool.query<{ user_id: string; name: string }>(
      `SELECT user_id, display_name AS name FROM app.user_tb WHERE phone = $1 AND deleted_date IS NULL`,
      [phone],
    );
    const user = existing.rows[0];
    if (user && (await this.account.hasRole(this.pool, user.user_id, 'admin'))) throw adminExclusive();
    if (user) {
      const dup = await this.pool.query(
        `SELECT 1 FROM app.tour_guard_tb WHERE owner_user_id = $1 AND guard_user_id = $2 AND status IN ('pending','active')
         UNION ALL
         SELECT 1 FROM app.tour_guard_invite_tb WHERE owner_user_id = $1 AND phone = $3 AND status = 'pending' AND expires_date > now()`,
        [ownerId, user.user_id, phone],
      );
      if (dup.rows.length) throw new AppError(HttpStatus.CONFLICT, 'GUARD_ALREADY_ADDED', 'this guard is already added');
    }
    await this.plans.assertCanAddGuard(ownerId);

    const groupCode = dto.group_code?.trim().toUpperCase() || null;
    if (groupCode) {
      const agency = await this.pool.query(`SELECT 1 FROM app.agency_tb WHERE group_code = $1 AND status = 'approved'`, [groupCode]);
      if (!agency.rowCount) throw new AppError(HttpStatus.NOT_FOUND, 'GROUP_CODE_INVALID', 'group code not found');
    }

    const token = newInviteToken();
    const { rows } = await this.pool.query<InviteRow>(
      `INSERT INTO app.tour_guard_invite_tb (owner_user_id, phone, invite_name, token_hash, group_code, expires_date)
       VALUES ($1,$2,$3,$4,$5, now() + ($6 || ' days')::interval) RETURNING *`,
      [ownerId, phone, dto.name.trim(), sha256(token), groupCode, INVITE_DAYS],
    );
    if (user) {
      const owner = await this.pool.query<{ display_name: string }>(`SELECT display_name FROM app.user_tb WHERE user_id = $1`, [ownerId]);
      await this.notifications.notify([user.user_id], {
        type: 'tour_guard_invite',
        data: { owner_name: owner.rows[0]?.display_name ?? '' },
        link: '/guard/invites',
        tag: `tour-invite-${rows[0].tour_guard_invite_id}`,
      });
    }
    return {
      id: rows[0].tour_guard_invite_id,
      kind: user ? 'invited' : 'link',
      url: inviteUrl(this.baseUrl, token),
      expires_at: iso(rows[0].expires_date)!,
    };
  }

  async revokeInvite(ownerId: string, inviteId: string): Promise<{ ok: true }> {
    const { rowCount } = await this.pool.query(
      `UPDATE app.tour_guard_invite_tb SET status = 'cancelled', decided_date = now()
       WHERE tour_guard_invite_id = $1 AND owner_user_id = $2 AND status = 'pending'`,
      [inviteId, ownerId],
    );
    if (!rowCount) throw new NotFoundException();
    return { ok: true };
  }

  // ── ลิงก์คำชวน (public + ผู้ถูกเชิญ) ─────────────────────────────────────

  async inviteInfo(token: string) {
    const { rows } = await this.pool.query<
      InviteRow & { owner_name: string; site_count: string }
    >(
      `SELECT i.*, u.display_name AS owner_name,
              (SELECT count(*) FROM app.tour_site_tb s WHERE s.owner_user_id = i.owner_user_id AND s.deleted_date IS NULL) AS site_count
       FROM app.tour_guard_invite_tb i JOIN app.user_tb u ON u.user_id = i.owner_user_id
       WHERE i.token_hash = $1`,
      [sha256(token)],
    );
    const i = rows[0];
    if (!i) throw new NotFoundException();
    const expired = i.status === 'pending' && i.expires_date.getTime() <= Date.now();
    return {
      id: i.tour_guard_invite_id,
      owner_name: i.owner_name,
      guard_name: i.invite_name,
      phone_masked: maskPhone(i.phone),
      status: expired ? 'expired' : i.status,
      expires_at: iso(i.expires_date)!,
      site_count: Number(i.site_count),
    };
  }

  /** ยามเบอร์ใหม่: เปิดลิงก์คำชวน → สมัคร + ยอมรับ terms + เป็นยามทันที (2026-12-11) */
  async acceptInviteNewAccount(token: string, dto: { name: string; password: string; terms_version: string }, meta: { ip?: string; userAgent?: string }) {
    const out = await withTx(this.pool, async (db) => {
      const { rows } = await db.query<InviteRow>(
        `SELECT * FROM app.tour_guard_invite_tb WHERE token_hash = $1 FOR UPDATE`,
        [sha256(token)],
      );
      const invite = rows[0];
      if (!invite) throw new NotFoundException();
      if (invite.status !== 'pending') throw new AppError(HttpStatus.CONFLICT, 'INVITE_NOT_PENDING', 'invite is not pending');
      if (invite.expires_date.getTime() <= Date.now()) {
        await db.query(`UPDATE app.tour_guard_invite_tb SET status = 'expired', decided_date = now() WHERE tour_guard_invite_id = $1`, [invite.tour_guard_invite_id]);
        throw new AppError(HttpStatus.CONFLICT, 'INVITE_NOT_PENDING', 'invite expired');
      }
      const exists = await db.query(`SELECT 1 FROM app.user_tb WHERE phone = $1 AND deleted_date IS NULL FOR UPDATE`, [invite.phone]);
      if (exists.rowCount) throw new AppError(HttpStatus.CONFLICT, 'PHONE_EXISTS', 'this phone already has an account', { existing_account: true });
      await this.terms.assertCurrent(db, dto.terms_version, 'tour');
      const u = await db.query<{ user_id: string }>(
        `INSERT INTO app.user_tb (phone, name, display_name, password_hash) VALUES ($1,$2,$2,$3) RETURNING user_id`,
        [invite.phone, dto.name.trim(), await this.passwords.hash(dto.password)],
      );
      const userId = u.rows[0].user_id;
      await this.terms.accept(db, userId, dto.terms_version, meta);
      await this.account.grantRole(db, userId, 'guard', { grantedBy: invite.owner_user_id, status: 'active' });
      await db.query(
        `INSERT INTO app.tour_guard_tb (owner_user_id, guard_user_id, status, decided_date) VALUES ($1,$2,'active', now())`,
        [invite.owner_user_id, userId],
      );
      const agencyHeads = await this.joinAgency(db, invite.group_code, userId, dto.name.trim());
      await db.query(
        `UPDATE app.tour_guard_invite_tb SET status = 'accepted', guard_user_id = $2, decided_date = now() WHERE tour_guard_invite_id = $1`,
        [invite.tour_guard_invite_id, userId],
      );
      const owner = await db.query<{ display_name: string }>(`SELECT display_name FROM app.user_tb WHERE user_id = $1`, [invite.owner_user_id]);
      return { ownerId: invite.owner_user_id, ownerName: owner.rows[0]?.display_name ?? '', guardName: dto.name.trim(), phone: invite.phone, agencyHeads };
    });
    await this.notifications.notify([out.ownerId], {
      type: 'tour_invite_answered',
      data: { guard_name: out.guardName, status: 'accepted' },
      link: '/site/guards',
    });
    if (out.agencyHeads.length) {
      await this.notifications
        .notify(out.agencyHeads, { type: 'member_pending', data: { name: out.guardName }, link: '/agency/members' })
        .catch(() => undefined);
    }
    return { ok: true, phone: out.phone, owner_name: out.ownerName };
  }

  async acceptInvite(userId: string, input: { token?: string; id?: string }, termsVersion: string, meta: { ip?: string; userAgent?: string }) {    const out = await withTx(this.pool, async (db) => {
      const invite = await this.lockInvite(db, userId, input);
      const user = await db.query<{ phone: string; display_name: string }>(
        `SELECT phone, display_name FROM app.user_tb WHERE user_id = $1 AND deleted_date IS NULL`,
        [userId],
      );
      if (!user.rows[0]) throw new NotFoundException();
      if (user.rows[0].phone !== invite.phone) {
        throw new AppError(HttpStatus.FORBIDDEN, 'PHONE_MISMATCH', 'this invite belongs to another phone number');
      }
      if (invite.status !== 'pending') throw new AppError(HttpStatus.CONFLICT, 'INVITE_NOT_PENDING', 'invite is not pending');
      if (invite.expires_date.getTime() <= Date.now()) {
        await db.query(`UPDATE app.tour_guard_invite_tb SET status = 'expired', decided_date = now() WHERE tour_guard_invite_id = $1`, [invite.tour_guard_invite_id]);
        throw new AppError(HttpStatus.CONFLICT, 'INVITE_NOT_PENDING', 'invite expired');
      }
      if (await this.account.hasRole(db, userId, 'admin')) throw adminExclusive();
      await this.terms.assertCurrent(db, termsVersion, 'tour');
      await this.terms.accept(db, userId, termsVersion, meta);
      await this.account.grantRole(db, userId, 'guard', { grantedBy: invite.owner_user_id, status: 'active' });
      await db.query(
        `INSERT INTO app.tour_guard_tb (owner_user_id, guard_user_id, status, decided_date)
         VALUES ($1,$2,'active', now())
         ON CONFLICT (owner_user_id, guard_user_id) WHERE status IN ('pending','active')
         DO UPDATE SET status = 'active', decided_date = now()`,
        [invite.owner_user_id, userId],
      );
      await db.query(
        `UPDATE app.tour_guard_invite_tb SET status = 'accepted', guard_user_id = $2, decided_date = now()
         WHERE tour_guard_invite_id = $1`,
        [invite.tour_guard_invite_id, userId],
      );
      const agencyHeads = await this.joinAgency(db, invite.group_code, userId, user.rows[0].display_name);
      const owner = await db.query<{ display_name: string }>(`SELECT display_name FROM app.user_tb WHERE user_id = $1`, [invite.owner_user_id]);
      return { ownerId: invite.owner_user_id, ownerName: owner.rows[0]?.display_name ?? '', guardName: user.rows[0].display_name, agencyHeads };
    });

    await this.notifications.notify([out.ownerId], {
      type: 'tour_invite_answered',
      data: { guard_name: out.guardName, status: 'accepted' },
      link: '/site/guards',
    });
    if (out.agencyHeads.length) {
      await this.notifications
        .notify(out.agencyHeads, { type: 'member_pending', data: { name: out.guardName }, link: '/agency/members' })
        .catch(() => undefined);
    }
    return { ok: true, owner_name: out.ownerName };
  }

  async declineInvite(userId: string, input: { token?: string; id?: string }) {
    const out = await withTx(this.pool, async (db) => {
      const invite = await this.lockInvite(db, userId, input);
      const user = await db.query<{ phone: string; display_name: string }>(`SELECT phone, display_name FROM app.user_tb WHERE user_id = $1`, [userId]);
      if (!user.rows[0] || user.rows[0].phone !== invite.phone) {
        throw new AppError(HttpStatus.FORBIDDEN, 'PHONE_MISMATCH', 'this invite belongs to another phone number');
      }
      if (invite.status !== 'pending') throw new AppError(HttpStatus.CONFLICT, 'INVITE_NOT_PENDING', 'invite is not pending');
      await db.query(`UPDATE app.tour_guard_invite_tb SET status = 'declined', decided_date = now() WHERE tour_guard_invite_id = $1`, [invite.tour_guard_invite_id]);
      return { ownerId: invite.owner_user_id, guardName: user.rows[0].display_name };
    });
    await this.notifications.notify([out.ownerId], {
      type: 'tour_invite_answered',
      data: { guard_name: out.guardName, status: 'declined' },
      link: '/site/guards',
    });
    return { ok: true };
  }

  /** คำชวนที่ยังรอตอบของเบอร์ตัวเอง (G06) */
  async myInvites(userId: string) {
    const { rows } = await this.pool.query<{ tour_guard_invite_id: string; owner_name: string; expires_date: Date }>(
      `SELECT i.tour_guard_invite_id, u.display_name AS owner_name, i.expires_date
       FROM app.tour_guard_invite_tb i
       JOIN app.user_tb u ON u.user_id = i.owner_user_id
       JOIN app.user_tb me ON me.user_id = $1 AND me.phone = i.phone
       WHERE i.status = 'pending' AND i.expires_date > now() ORDER BY i.created_date DESC`,
      [userId],
    );
    return rows.map((r) => ({ id: r.tour_guard_invite_id, owner_name: r.owner_name, expires_at: iso(r.expires_date)! }));
  }

  async assignSites(ownerId: string, siteId: string, dto: AssignGuardsDto): Promise<{ ok: true }> {
    await withTx(this.pool, async (db) => {
      const site = await db.query(`SELECT 1 FROM app.tour_site_tb WHERE tour_site_id = $1 AND owner_user_id = $2 AND deleted_date IS NULL`, [siteId, ownerId]);
      if (!site.rowCount) throw new NotFoundException();
      const valid = await db.query<{ guard_user_id: string }>(
        `SELECT guard_user_id FROM app.tour_guard_tb WHERE owner_user_id = $1 AND status = 'active' AND guard_user_id = ANY($2::text[])`,
        [ownerId, dto.guard_ids],
      );
      if (valid.rows.length !== new Set(dto.guard_ids).size) {
        throw new AppError(HttpStatus.BAD_REQUEST, 'GUARD_NOT_ACTIVE', 'one of the guards is not active for this owner');
      }
      await db.query(`DELETE FROM app.tour_site_guard_tb WHERE tour_site_id = $1`, [siteId]);
      for (const id of new Set(dto.guard_ids)) {
        await db.query(`INSERT INTO app.tour_site_guard_tb (tour_site_id, guard_user_id) VALUES ($1,$2)`, [siteId, id]);
      }
    });
    return { ok: true };
  }

  async leaveOwner(guardId: string, ownerId: string): Promise<{ ok: true }> {
    await withTx(this.pool, async (db) => {
      const { rowCount } = await db.query(
        `UPDATE app.tour_guard_tb SET status = 'ended', ended_by = $1, decided_date = now()
         WHERE owner_user_id = $2 AND guard_user_id = $1 AND status = 'active'`,
        [guardId, ownerId],
      );
      if (!rowCount) throw new NotFoundException();
      await db.query(
        `DELETE FROM app.tour_site_guard_tb sg USING app.tour_site_tb s
         WHERE sg.tour_site_id = s.tour_site_id AND s.owner_user_id = $2 AND sg.guard_user_id = $1`,
        [guardId, ownerId],
      );
    });
    return { ok: true };
  }

  async myOwners(guardId: string) {
    const { rows } = await this.pool.query<{
      owner_user_id: string;
      owner_name: string;
      since: Date;
      sites: { id: string; name: string }[];
    }>(
      `SELECT g.owner_user_id, u.display_name AS owner_name, g.created_date AS since,
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', s.tour_site_id, 'name', s.name) ORDER BY s.name)
                FROM app.tour_site_tb s
                JOIN app.tour_site_guard_tb sg ON sg.tour_site_id = s.tour_site_id
                WHERE s.owner_user_id = g.owner_user_id AND s.deleted_date IS NULL AND sg.guard_user_id = $1
              ), '[]'::jsonb) AS sites
       FROM app.tour_guard_tb g JOIN app.user_tb u ON u.user_id = g.owner_user_id
       WHERE g.guard_user_id = $1 AND g.status = 'active' ORDER BY u.display_name`,
      [guardId],
    );
    return rows.map((r) => ({ id: r.owner_user_id, name: r.owner_name, since: iso(r.since)!, sites: r.sites ?? [] }));
  }

  // ── คำขอเปิดใช้แพ็กเกจ (สมัครเอง) ────────────────────────────────────────

  async signupOwner(dto: OwnerSignupDto, meta: { ip?: string; userAgent?: string }) {
    const phone = normalizePhone(dto.phone);
    if (!phone) throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_PHONE', 'invalid phone number');
    const exists = await this.pool.query(`SELECT 1 FROM app.user_tb WHERE phone = $1 AND deleted_date IS NULL`, [phone]);
    if (exists.rowCount) throw new AppError(HttpStatus.CONFLICT, 'PHONE_EXISTS', 'this phone already has an account', { existing_account: true });

    await withTx(this.pool, async (db) => {
      await this.terms.assertCurrent(db, dto.terms_version, 'tour');
      const user = await db.query<{ user_id: string }>(
        `INSERT INTO app.user_tb (phone, name, display_name, password_hash)
         VALUES ($1,$2,$2,$3) RETURNING user_id`,
        [phone, dto.name.trim(), await this.passwords.hash(dto.password)],
      );
      const userId = user.rows[0].user_id;
      await this.terms.accept(db, userId, dto.terms_version, meta);
      await db.query(
        `INSERT INTO app.tour_owner_request_tb (user_id, site_name) VALUES ($1,$2)`,
        [userId, dto.site_name?.trim() || null],
      );
    });
    await this.notifyAdmins('tour_owner_request', { name: dto.name.trim(), phone: maskPhone(phone) }, '/admin/tour?tab=owners');
    return { request_status: 'pending' as const };
  }

  async requestOwnerRole(userId: string, dto: OwnerRequestDto, meta: { ip?: string; userAgent?: string }) {
    if (await this.account.hasRole(this.pool, userId, 'site_owner')) {
      throw new AppError(HttpStatus.CONFLICT, 'ALREADY_SITE_OWNER', 'this account is already a site owner');
    }
    if (await this.account.hasRole(this.pool, userId, 'admin')) throw adminExclusive();
    await withTx(this.pool, async (db) => {
      const pending = await db.query(`SELECT 1 FROM app.tour_owner_request_tb WHERE user_id = $1 AND status = 'pending'`, [userId]);
      if (pending.rowCount) throw new AppError(HttpStatus.CONFLICT, 'REQUEST_PENDING', 'a request is already waiting');
      await this.terms.assertCurrent(db, dto.terms_version, 'tour');
      await this.terms.accept(db, userId, dto.terms_version, meta);
      await db.query(`INSERT INTO app.tour_owner_request_tb (user_id, site_name) VALUES ($1,$2)`, [
        userId,
        dto.site_name?.trim() || null,
      ]);
    });
    const u = await this.pool.query<{ display_name: string; phone: string }>(`SELECT display_name, phone FROM app.user_tb WHERE user_id = $1`, [userId]);
    await this.notifyAdmins('tour_owner_request', { name: u.rows[0]?.display_name ?? '', phone: maskPhone(u.rows[0]?.phone ?? '') }, '/admin/tour?tab=owners');
    return { request_status: 'pending' as const };
  }

  async ownerRequestStatus(userId: string) {
    const { rows } = await this.pool.query<{ tour_owner_request_id: string; site_name: string | null; status: string; reason: string | null; created_date: Date; decided_date: Date | null }>(
      `SELECT tour_owner_request_id, site_name, status, reason, created_date, decided_date
       FROM app.tour_owner_request_tb WHERE user_id = $1 ORDER BY created_date DESC LIMIT 1`,
      [userId],
    );
    const r = rows[0];
    return r
      ? {
          id: r.tour_owner_request_id,
          site_name: r.site_name,
          status: r.status,
          reason: r.reason,
          created_at: iso(r.created_date)!,
          decided_at: iso(r.decided_date),
        }
      : null;
  }

  // ── แอดมิน: คำขอ/รีเซ็ต ──────────────────────────────────────────────────

  async adminOwnerRequests(status: 'pending' | 'approved' | 'rejected' | 'cancelled' = 'pending') {
    const { rows } = await this.pool.query(
      `SELECT r.*, u.display_name AS name, u.phone
       FROM app.tour_owner_request_tb r JOIN app.user_tb u ON u.user_id = r.user_id
       WHERE r.status = $1 ORDER BY r.created_date`,
      [status],
    );
    return rows.map((r) => ({
      id: r.tour_owner_request_id,
      user_id: r.user_id,
      name: r.name,
      phone: r.phone,
      site_name: r.site_name,
      status: r.status,
      reason: r.reason,
      created_at: iso(r.created_date)!,
    }));
  }

  async decideOwnerRequest(adminId: string, requestId: string, approve: boolean, reason?: string) {
    const out = await withTx(this.pool, async (db) => {
      const { rows } = await db.query<{ user_id: string; status: string }>(
        `SELECT user_id, status FROM app.tour_owner_request_tb WHERE tour_owner_request_id = $1 FOR UPDATE`,
        [requestId],
      );
      const r = rows[0];
      if (!r) throw new NotFoundException();
      if (r.status !== 'pending') throw new AppError(HttpStatus.CONFLICT, 'REQUEST_NOT_PENDING', 'request is not pending');
      if (approve) await this.account.grantRole(db, r.user_id, 'site_owner', { grantedBy: adminId, status: 'active' });
      await db.query(
        `UPDATE app.tour_owner_request_tb SET status = $2, reason = $3, decided_by = $4, decided_date = now()
         WHERE tour_owner_request_id = $1`,
        [requestId, approve ? 'approved' : 'rejected', approve ? null : reason?.trim() || 'ไม่ผ่านการอนุมัติ', adminId],
      );
      return { userId: r.user_id };
    });
    await this.notifications.notify([out.userId], {
      type: 'tour_owner_result',
      data: { approved: approve, reason: approve ? '' : reason?.trim() || '' },
      link: approve ? '/site' : '/site/pending',
    });
    return { ok: true };
  }

  async requestReset(phoneInput: string) {
    const phone = normalizePhone(phoneInput);
    if (!phone) return { ok: true }; // ไม่บอกว่าเบอร์มีหรือไม่
    const { rows } = await this.pool.query<{ user_id: string; display_name: string; phone: string; is_admin: boolean }>(
      `SELECT u.user_id, u.display_name, u.phone,
              EXISTS (SELECT 1 FROM app.user_role_tb r WHERE r.user_id = u.user_id AND r.role = 'admin') AS is_admin
       FROM app.user_tb u WHERE u.phone = $1 AND u.deleted_date IS NULL`,
      [phone],
    );
    const u = rows[0];
    if (!u || u.is_admin) return { ok: true };
    const guard = await this.account.hasRole(this.pool, u.user_id, 'guard');
    if (!guard) return { ok: true };
    await this.pool.query(
      `INSERT INTO app.tour_reset_request_tb (user_id, kind) VALUES ($1, 'reset') ON CONFLICT DO NOTHING`,
      [u.user_id],
    );
    await this.notifyAdmins('tour_reset_request', { name: u.display_name, phone: maskPhone(u.phone), kind: 'reset' }, '/admin/tour?tab=reset');
    return { ok: true };
  }

  /**
   * D-35 (R1-E11): แจ้งว่าเข้าระบบไม่ได้ (หน้าล็อกอินตอนกลางคืน) — ไม่บอกว่าเบอร์มีหรือไม่
   * เก็บคิวให้แอดมิน + แจ้งผู้ดูแลสถานที่ (ถ้าระบุ) · รอบที่พลาดยังนับพลาด (ไม่มีซิงก์ออฟไลน์)
   */
  async requestLoginHelp(phoneInput: string, siteId?: string) {
    const phone = normalizePhone(phoneInput);
    if (!phone) return { ok: true };
    const { rows } = await this.pool.query<{ user_id: string; display_name: string; phone: string; tour_role: boolean }>(
      `SELECT u.user_id, u.display_name, u.phone,
              EXISTS (SELECT 1 FROM app.user_role_tb r
                      WHERE r.user_id = u.user_id AND r.role IN ('guard', 'tour_manager', 'site_owner') AND r.status = 'active') AS tour_role
       FROM app.user_tb u WHERE u.phone = $1 AND u.deleted_date IS NULL AND u.status = 'active'`,
      [phone],
    );
    const u = rows[0];
    if (!u || !u.tour_role) return { ok: true };
    let site: string | null = siteId?.trim() || null;
    if (site) {
      const { rowCount } = await this.pool.query(`SELECT 1 FROM app.tour_site_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`, [site]);
      if (!rowCount) site = null;
    }
    const ins = await this.pool.query<{ tour_reset_request_id: string }>(
      `INSERT INTO app.tour_reset_request_tb (user_id, kind, reason, tour_site_id)
       VALUES ($1, 'login_help', 'cannot_sign_in', $2)
       ON CONFLICT DO NOTHING RETURNING tour_reset_request_id`,
      [u.user_id, site],
    );
    if (!ins.rowCount) return { ok: true }; // มีคำขอค้างอยู่แล้ว
    const data = { name: u.display_name, phone: u.phone, kind: 'login_help', site_id: site };
    await this.notifyAdmins('tour_reset_request', data, '/admin/tour?tab=reset');
    if (site) {
      const managers = await managerUserIds(this.pool, site);
      if (managers.length) {
        await this.notifications.notify(managers, { type: 'tour_reset_request', data, link: '/manager' });
      }
    }
    return { ok: true };
  }

  async adminResetRequests() {
    const { rows } = await this.pool.query(
      `SELECT r.*, u.display_name AS name, u.phone, s.name AS site_name,
              COALESCE((SELECT json_agg(o.display_name ORDER BY o.display_name)
                FROM app.tour_guard_tb g JOIN app.user_tb o ON o.user_id = g.owner_user_id
                WHERE g.guard_user_id = u.user_id AND g.status = 'active'), '[]') AS owners
       FROM app.tour_reset_request_tb r
       JOIN app.user_tb u ON u.user_id = r.user_id
       LEFT JOIN app.tour_site_tb s ON s.tour_site_id = r.tour_site_id
       WHERE r.status = 'pending' ORDER BY r.created_date`,
    );
    return rows.map((r) => ({
      id: r.tour_reset_request_id,
      user_id: r.user_id,
      name: r.name,
      phone: r.phone,
      owners: r.owners,
      kind: r.kind as 'reset' | 'login_help',
      reason: r.reason as string | null,
      site: r.tour_site_id ? { id: r.tour_site_id, name: r.site_name } : null,
      created_at: iso(r.created_date)!,
    }));
  }

  async resolveReset(adminId: string, requestId: string) {
    const out = await withTx(this.pool, async (db) => {
      const { rows } = await db.query<{ user_id: string; status: string }>(
        `SELECT user_id, status FROM app.tour_reset_request_tb WHERE tour_reset_request_id = $1 FOR UPDATE`,
        [requestId],
      );
      const r = rows[0];
      if (!r) throw new NotFoundException();
      if (r.status !== 'pending') throw new AppError(HttpStatus.CONFLICT, 'REQUEST_NOT_PENDING', 'request is not pending');
      const temp = await this.account.resetPassword(db, r.user_id);
      await db.query(
        `UPDATE app.tour_reset_request_tb SET status = 'resolved', resolved_by = $2, resolved_date = now()
         WHERE tour_reset_request_id = $1`,
        [requestId, adminId],
      );
      return { temp_password: temp };
    });
    return out;
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private async notifyAdmins(type: 'tour_owner_request' | 'tour_reset_request', data: Record<string, unknown>, link: string) {
    const { rows } = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.user_role_tb WHERE role = 'admin' AND status = 'active'`,
    );
    await this.notifications.notify(rows.map((r) => r.user_id), { type, data, link });
  }

  /** D-11: ถ้าคำชวนมีรหัสกลุ่ม → เพิ่มเป็นสมาชิกหน่วยงาน pending + คืนหัวหน้าเพื่อแจ้ง */
  private async joinAgency(db: Db, groupCode: string | null, userId: string, name: string): Promise<string[]> {
    if (!groupCode) return [];
    const agency = await db.query<{ agency_id: string }>(
      `SELECT agency_id FROM app.agency_tb WHERE group_code = $1 AND status = 'approved'`,
      [groupCode],
    );
    if (!agency.rows[0]) return [];
    await db.query(
      `INSERT INTO app.agency_member_tb (agency_id, user_id)
       SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM app.agency_member_tb WHERE user_id = $2)`,
      [agency.rows[0].agency_id, userId],
    );
    const heads = await db.query<{ user_id: string }>(
      `SELECT user_id FROM app.agency_member_tb WHERE agency_id = $1 AND is_head AND status = 'active'`,
      [agency.rows[0].agency_id],
    );
    return heads.rows.map((h) => h.user_id);
  }

  private async lockInvite(db: Db, userId: string, input: { token?: string; id?: string }): Promise<InviteRow> {
    const { rows } = input.token
      ? await db.query<InviteRow>(
          `SELECT i.* FROM app.tour_guard_invite_tb i
           JOIN app.user_tb me ON me.user_id = $2 AND me.phone = i.phone
           WHERE i.token_hash = $1 FOR UPDATE`,
          [sha256(input.token), userId],
        )
      : await db.query<InviteRow>(
          `SELECT i.* FROM app.tour_guard_invite_tb i
           JOIN app.user_tb me ON me.user_id = $2 AND me.phone = i.phone
           WHERE i.tour_guard_invite_id = $1 FOR UPDATE`,
          [input.id, userId],
        );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }
}

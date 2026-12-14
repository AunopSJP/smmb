import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';
import { normalizePhone } from '../auth/phone.js';
import { AppError } from '../common/http-exception.filter.js';
import { randomCode } from '../common/codes.js';
import type { Env } from '../config/env.js';
import { PG_POOL } from '../db/db.module.js';
import { isPgError, PG_UNIQUE_VIOLATION, withTx } from '../db/tx.js';
import { distanceM } from './judge.js';
import { ensureDefaultRoute } from './tour-routes.js';
import { iso, qrUrl, type SiteRow } from './tour.types.js';
import type { InstallBindDto } from './tour.dto.js';
import { TourPlanService } from './tour-plan.service.js';

const MAX_BLANK = 100;

/**
 * โหมดเดินติดตั้ง (D-22 · R1-E10)
 * - เจ้าของพิมพ์ QR เปล่า (unbound) ล่วงหน้า + มอบสิทธิ์ผู้ติดตั้งชั่วคราว (หมดอายุเอง)
 * - ผู้ติดตั้งสแกน QR เปล่า เก็บพิกัดเฉลี่ยแล้วผูกเป็นจุดตรวจ (ยามสแกนก่อนผูก = BAD_QR)
 */
@Injectable()
export class TourInstallService {
  private readonly baseUrl: string;

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    config: ConfigService<Env, true>,
    private readonly plans: TourPlanService,
  ) {
    this.baseUrl = config.get('PUBLIC_BASE_URL', { infer: true });
  }

  // ── เจ้าของ: QR เปล่า + สิทธิ์ผู้ติดตั้ง ─────────────────────────────────────

  async blankQrs(ownerId: string, siteId: string) {
    const site = await this.ownerSite(ownerId, siteId);
    const { rows } = await this.pool.query<{ id: string; token: string; print_code: string; created_at: Date }>(
      `SELECT tour_qr_code_id AS id, token, print_code, created_date AS created_at
       FROM app.tour_qr_code_tb
       WHERE tour_site_id = $1 AND status = 'unbound'
       ORDER BY created_date`,
      [site.tour_site_id],
    );
    return {
      data: rows.map((r) => ({
        id: r.id,
        token: r.token,
        url: qrUrl(this.baseUrl, r.token),
        print_code: `${r.print_code.slice(0, 3)}-${r.print_code.slice(3)}`,
        created_at: iso(r.created_at),
      })),
    };
  }

  async createBlank(ownerId: string, siteId: string, count = 10) {
    const site = await this.ownerSite(ownerId, siteId);
    const { rows: existing } = await this.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.tour_qr_code_tb WHERE tour_site_id = $1 AND status = 'unbound'`,
      [site.tour_site_id],
    );
    const wanted = Math.min(Math.max(count, 1), 50);
    if (existing[0].n + wanted > MAX_BLANK) {
      throw new AppError(HttpStatus.CONFLICT, 'BLANK_QR_LIMIT', `a site can keep at most ${MAX_BLANK} blank QR codes`);
    }
    for (let i = 0; i < wanted; i++) {
      let done = false;
      for (let attempt = 0; attempt < 5 && !done; attempt++) {
        try {
          await this.pool.query(
            `INSERT INTO app.tour_qr_code_tb (tour_checkpoint_id, tour_site_id, token, print_code, status)
             VALUES (NULL, $1, $2, $3, 'unbound')`,
            [site.tour_site_id, randomCode(16), randomCode(6)],
          );
          done = true;
        } catch (err) {
          if (isPgError(err, PG_UNIQUE_VIOLATION) && attempt < 4) continue;
          throw err;
        }
      }
      if (!done) throw new Error('could not allocate a unique QR token');
    }
    return this.blankQrs(ownerId, siteId);
  }

  async listGrants(ownerId: string, siteId: string) {
    const site = await this.ownerSite(ownerId, siteId);
    const { rows } = await this.pool.query<{
      id: string;
      user_id: string;
      name: string;
      phone: string;
      expires_date: Date;
    }>(
      `SELECT g.tour_installer_grant_id AS id, g.installer_user_id AS user_id, u.display_name AS name, u.phone, g.expires_date
       FROM app.tour_installer_grant_tb g JOIN app.user_tb u ON u.user_id = g.installer_user_id
       WHERE g.tour_site_id = $1 AND g.revoked_date IS NULL AND g.expires_date > now()
       ORDER BY g.expires_date`,
      [site.tour_site_id],
    );
    return { data: rows.map((r) => ({ id: r.id, user_id: r.user_id, name: r.name, phone: r.phone, expires_at: iso(r.expires_date) })) };
  }

  async grant(ownerId: string, siteId: string, phoneInput: string, days = 3) {
    const site = await this.ownerSite(ownerId, siteId);
    const phone = normalizePhone(phoneInput);
    if (!phone) throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_PHONE', 'phone number is invalid');
    const { rows: users } = await this.pool.query<{ user_id: string; display_name: string }>(
      `SELECT user_id, display_name FROM app.user_tb WHERE phone = $1 AND deleted_date IS NULL AND status = 'active'`,
      [phone],
    );
    const user = users[0];
    if (!user) throw new AppError(HttpStatus.NOT_FOUND, 'USER_NOT_FOUND', 'no active account with this phone');
    const { rows: admin } = await this.pool.query(
      `SELECT 1 FROM app.user_role_tb WHERE user_id = $1 AND role = 'admin' AND status = 'active'`,
      [user.user_id],
    );
    if (admin.length) throw new AppError(HttpStatus.CONFLICT, 'ADMIN_CANNOT_INSTALL', 'admin accounts cannot be installers');
    const expires = new Date(Date.now() + Math.min(Math.max(Math.trunc(days), 1), 14) * 86_400_000);
    const { rows } = await this.pool.query<{ tour_installer_grant_id: string; expires_date: Date }>(
      `INSERT INTO app.tour_installer_grant_tb (owner_user_id, tour_site_id, installer_user_id, expires_date)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (tour_site_id, installer_user_id) WHERE revoked_date IS NULL
       DO UPDATE SET expires_date = EXCLUDED.expires_date, owner_user_id = EXCLUDED.owner_user_id
       RETURNING tour_installer_grant_id, expires_date`,
      [ownerId, site.tour_site_id, user.user_id, expires],
    );
    return {
      id: rows[0].tour_installer_grant_id,
      user_id: user.user_id,
      name: user.display_name,
      expires_at: iso(rows[0].expires_date),
    };
  }

  async revokeGrant(ownerId: string, siteId: string, grantId: string) {
    const site = await this.ownerSite(ownerId, siteId);
    await this.pool.query(
      `UPDATE app.tour_installer_grant_tb SET revoked_date = now()
       WHERE tour_installer_grant_id = $1 AND tour_site_id = $2 AND revoked_date IS NULL`,
      [grantId, site.tour_site_id],
    );
    return { ok: true as const };
  }

  // ── ผู้ติดตั้ง (หรือเจ้าของ) ────────────────────────────────────────────────

  /** สถานที่ที่ผู้ใช้มีสิทธิ์ติดตั้งอยู่ (สิทธิ์หมดอายุเอง = หายจากรายการ) */
  async myGrants(userId: string) {
    const { rows } = await this.pool.query<{ site_id: string; name: string; expires_date: Date; owner: boolean }>(
      `SELECT s.tour_site_id AS site_id, s.name, g.expires_date, false AS owner
       FROM app.tour_installer_grant_tb g JOIN app.tour_site_tb s ON s.tour_site_id = g.tour_site_id
       WHERE g.installer_user_id = $1 AND g.revoked_date IS NULL AND g.expires_date > now() AND s.deleted_date IS NULL
       UNION ALL
       SELECT s.tour_site_id, s.name, NULL::timestamptz, true
       FROM app.tour_site_tb s
       WHERE s.owner_user_id = $1 AND s.deleted_date IS NULL
       ORDER BY name`,
      [userId],
    );
    return {
      data: rows.map((r) => ({
        site_id: r.site_id,
        name: r.name,
        owner: r.owner,
        expires_at: r.expires_date ? iso(r.expires_date) : null,
      })),
    };
  }

  async installSummary(userId: string, siteId: string) {
    const site = await this.accessibleSite(userId, siteId);
    const { rows: blanks } = await this.pool.query<{ id: string; token: string; print_code: string }>(
      `SELECT tour_qr_code_id AS id, token, print_code FROM app.tour_qr_code_tb
       WHERE tour_site_id = $1 AND status = 'unbound' ORDER BY created_date`,
      [site.tour_site_id],
    );
    const { rows: stats } = await this.pool.query<{
      points: number;
      without_qr: number;
      avg_accuracy: string | null;
    }>(
      `SELECT count(*)::int AS points,
              count(*) FILTER (WHERE NOT EXISTS (
                SELECT 1 FROM app.tour_qr_code_tb q WHERE q.tour_checkpoint_id = c.tour_checkpoint_id AND q.status = 'active'
              ))::int AS without_qr,
              avg(c.install_accuracy_m)::text AS avg_accuracy
       FROM app.tour_checkpoint_tb c
       WHERE c.tour_site_id = $1 AND c.deleted_date IS NULL`,
      [site.tour_site_id],
    );
    return {
      site: { id: site.tour_site_id, name: site.name, center: { lat: site.center_lat, lng: site.center_lng }, radius_m: site.radius_m },
      blank_qrs: blanks.map((b) => ({
        id: b.id,
        token: b.token,
        url: qrUrl(this.baseUrl, b.token),
        print_code: `${b.print_code.slice(0, 3)}-${b.print_code.slice(3)}`,
      })),
      points: stats[0]?.points ?? 0,
      points_without_qr: stats[0]?.without_qr ?? 0,
      avg_accuracy_m: stats[0]?.avg_accuracy ? Math.round(Number(stats[0].avg_accuracy)) : null,
    };
  }

  /** ผูก QR เปล่ากับจุดใหม่ (พิกัดเฉลี่ยจาก samples หรือ lat/lng) */
  async bind(userId: string, dto: InstallBindDto) {
    const parsed = parseQr(dto);
    if (!parsed) throw new AppError(HttpStatus.BAD_REQUEST, 'BAD_QR', 'provide qr_text or code');
    const { rows: qrRows } = await this.pool.query<{ id: string; site_id: string; status: string }>(
      `SELECT tour_qr_code_id AS id, tour_site_id AS site_id, status FROM app.tour_qr_code_tb
       WHERE ${parsed.kind === 'qr' ? 'token' : 'print_code'} = $1`,
      [parsed.value],
    );
    const qr = qrRows[0];
    if (!qr || qr.status !== 'unbound') throw new AppError(HttpStatus.BAD_REQUEST, 'BAD_QR', 'this QR is not a blank install QR');
    const site = await this.accessibleSite(userId, qr.site_id);
    // เพดานจุดตามแพ็กของเจ้าของสถานที่ (R1-F2) — ผู้ติดตั้งไม่ใช่เจ้าของแพ็ก
    await this.plans.assertCanAddCheckpoint(site.owner_user_id, site.tour_site_id);

    const coords = resolveCoords(dto);
    if (!coords) throw new AppError(HttpStatus.BAD_REQUEST, 'LOCATION_REQUIRED', 'provide lat/lng or samples');
    if (distanceM(site.center_lat, site.center_lng, coords.lat, coords.lng) > site.radius_m) {
      throw new AppError(HttpStatus.CONFLICT, 'CHECKPOINT_OUTSIDE_SITE', 'the point is outside the site boundary');
    }

    const out = await withTx(this.pool, async (db) => {
      const cp = await db.query<{ tour_checkpoint_id: string }>(
        `INSERT INTO app.tour_checkpoint_tb
           (tour_site_id, name, note, lat, lng, radius_m, is_indoor, install_accuracy_m)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING tour_checkpoint_id`,
        [
          site.tour_site_id,
          dto.name.trim(),
          dto.note?.trim() || null,
          coords.lat,
          coords.lng,
          dto.radius_m ?? null,
          dto.is_indoor === true,
          coords.accuracy === null ? null : Math.round(coords.accuracy),
        ],
      );
      const checkpointId = cp.rows[0].tour_checkpoint_id;
      const upd = await db.query(
        `UPDATE app.tour_qr_code_tb SET tour_checkpoint_id = $2, status = 'active'
         WHERE tour_qr_code_id = $1 AND status = 'unbound'`,
        [qr.id, checkpointId],
      );
      if (!upd.rowCount) throw new AppError(HttpStatus.CONFLICT, 'QR_ALREADY_BOUND', 'this QR was already installed');
      // เข้าเส้นทางหลักอัตโนมัติ (D-17a)
      const route = await ensureDefaultRoute(db, site);
      await db.query(
        `INSERT INTO app.tour_route_checkpoint_tb (tour_route_id, tour_checkpoint_id) VALUES ($1,$2)
         ON CONFLICT DO NOTHING`,
        [route.tour_route_id, checkpointId],
      );
      return checkpointId;
    });
    return { checkpoint_id: out, lat: coords.lat, lng: coords.lng, accuracy_m: coords.accuracy };
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async ownerSite(ownerId: string, siteId: string): Promise<SiteRow> {
    const { rows } = await this.pool.query<SiteRow>(
      `SELECT * FROM app.tour_site_tb WHERE tour_site_id = $1 AND owner_user_id = $2 AND deleted_date IS NULL`,
      [siteId, ownerId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  private async accessibleSite(userId: string, siteId: string): Promise<SiteRow> {
    const { rows } = await this.pool.query<SiteRow>(
      `SELECT * FROM app.tour_site_tb s
       WHERE s.tour_site_id = $1 AND s.deleted_date IS NULL AND (
         s.owner_user_id = $2 OR EXISTS (
           SELECT 1 FROM app.tour_installer_grant_tb g
           WHERE g.tour_site_id = s.tour_site_id AND g.installer_user_id = $2
             AND g.revoked_date IS NULL AND g.expires_date > now()
         )
       )`,
      [siteId, userId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }
}

function parseQr(dto: InstallBindDto): { kind: 'qr' | 'code'; value: string } | null {
  if (dto.qr_text?.trim()) {
    const text = dto.qr_text.trim();
    const m = text.match(/\/p\/([A-Za-z0-9]{16})(?:$|\?)/) ?? text.match(/^([A-Za-z0-9]{16})$/);
    return m ? { kind: 'qr', value: m[1].toUpperCase() } : null;
  }
  if (dto.code?.trim()) {
    const code = dto.code.replace(/[\s-]/g, '').toUpperCase();
    return /^[A-Z0-9]{6}$/.test(code) ? { kind: 'code', value: code } : null;
  }
  return null;
}

function resolveCoords(dto: InstallBindDto): { lat: number; lng: number; accuracy: number | null } | null {
  if (dto.samples?.length) {
    let lat = 0;
    let lng = 0;
    let accSum = 0;
    let accN = 0;
    for (const s of dto.samples) {
      lat += s.lat;
      lng += s.lng;
      if (typeof s.accuracy === 'number' && Number.isFinite(s.accuracy)) {
        accSum += s.accuracy;
        accN += 1;
      }
    }
    return {
      lat: Number((lat / dto.samples.length).toFixed(6)),
      lng: Number((lng / dto.samples.length).toFixed(6)),
      accuracy: accN ? accSum / accN : null,
    };
  }
  if (typeof dto.lat === 'number' && typeof dto.lng === 'number') {
    return { lat: dto.lat, lng: dto.lng, accuracy: typeof dto.accuracy === 'number' ? dto.accuracy : null };
  }
  return null;
}

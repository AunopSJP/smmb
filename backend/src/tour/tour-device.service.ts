import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { AuthService, type ClientMeta, type SessionResult } from '../auth/auth.service.js';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';

/** รูปแบบ X-Device-Id ที่ยอมรับ (ตรงกับฝั่งเว็บ/ auth.checkDevice) */
const DEVICE_ID = /^[A-Za-z0-9-]{16,64}$/;

interface BoundSite {
  tour_site_id: string;
  name: string;
  shared_device: boolean;
}

/**
 * เครื่องกลางของจุดตรวจ (D-19 · R1-E4)
 * เจ้าของเปิดต่อสถานที่ + ผูกเครื่อง → หน้า login แสดงชื่อยามให้แตะ + รหัส
 * session ที่ได้ = 12 ชม. (ไม่ต่ออายุแบบ 30 วัน) · ไม่มี PIN
 */
@Injectable()
export class TourDeviceService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly auth: AuthService,
  ) {}

  // ── เครื่องกลาง (public — มีแค่ X-Device-Id ที่ผูกกับสถานที่แล้ว) ─────────────

  async context(deviceId: string | undefined) {
    const site = await this.boundSite(this.hash(deviceId));
    const { rows } = await this.pool.query<{ user_id: string; display_name: string }>(
      `SELECT DISTINCT u.user_id, u.display_name
       FROM app.tour_site_guard_tb sg
       JOIN app.tour_guard_tb g ON g.guard_user_id = sg.guard_user_id AND g.status = 'active'
       JOIN app.user_tb u ON u.user_id = sg.guard_user_id
       WHERE sg.tour_site_id = $1 AND u.status = 'active' AND u.deleted_date IS NULL
       ORDER BY u.display_name`,
      [site.tour_site_id],
    );
    return {
      site: { id: site.tour_site_id, name: site.name },
      guards: rows.map((r) => ({ id: r.user_id, name: r.display_name })),
    };
  }

  async signin(
    deviceId: string | undefined,
    guardUserId: string,
    password: string,
    meta: ClientMeta,
  ): Promise<SessionResult> {
    const site = await this.boundSite(this.hash(deviceId));
    // ต้องเป็นยาม active ที่ถูกมอบหมายสถานที่นี้ + ยังมีบทบาท guard
    const { rowCount } = await this.pool.query(
      `SELECT 1 FROM app.tour_site_guard_tb sg
       JOIN app.tour_guard_tb g ON g.guard_user_id = sg.guard_user_id AND g.status = 'active'
       JOIN app.user_role_tb r ON r.user_id = sg.guard_user_id AND r.role = 'guard' AND r.status = 'active'
       WHERE sg.tour_site_id = $1 AND sg.guard_user_id = $2`,
      [site.tour_site_id, guardUserId],
    );
    if (!rowCount) throw new NotFoundException();
    return this.auth.signinSharedGuard(guardUserId, password, meta);
  }

  // ── เจ้าของสถานที่ ─────────────────────────────────────────────────────────

  async list(ownerId: string, siteId: string) {
    const site = await this.ownerSite(ownerId, siteId);
    const { rows } = await this.pool.query<{
      tour_shared_device_id: string;
      device_label: string | null;
      created_date: Date;
    }>(
      `SELECT tour_shared_device_id, device_label, created_date
       FROM app.tour_shared_device_tb
       WHERE tour_site_id = $1 ORDER BY created_date`,
      [site.tour_site_id],
    );
    return {
      enabled: site.shared_device,
      devices: rows.map((r) => ({
        id: r.tour_shared_device_id,
        label: r.device_label,
        created_at: r.created_date.toISOString(),
      })),
    };
  }

  /** เปิด/ปิดการใช้งานเครื่องกลางของสถานที่ — ปิด = ล้างเครื่องที่ผูกทั้งหมด */
  async setEnabled(ownerId: string, siteId: string, enabled: boolean): Promise<{ ok: true; enabled: boolean }> {
    const site = await this.ownerSite(ownerId, siteId);
    await this.pool.query(`UPDATE app.tour_site_tb SET shared_device = $2 WHERE tour_site_id = $1`, [site.tour_site_id, enabled]);
    if (!enabled) await this.pool.query(`DELETE FROM app.tour_shared_device_tb WHERE tour_site_id = $1`, [site.tour_site_id]);
    return { ok: true, enabled };
  }

  /** ผูกเครื่องที่กำลังใช้งาน (X-Device-Id) กับสถานที่ — ต้องเปิดเครื่องกลางก่อน */
  async bind(ownerId: string, siteId: string, deviceId: string | undefined, label?: string): Promise<{ id: string }> {
    const site = await this.ownerSite(ownerId, siteId);
    if (!site.shared_device) throw new AppError(HttpStatus.CONFLICT, 'SHARED_DEVICE_DISABLED', 'enable shared device for this site first');
    const hash = this.hash(deviceId);
    const { rows } = await this.pool.query<{ tour_shared_device_id: string }>(
      `INSERT INTO app.tour_shared_device_tb (tour_site_id, device_hash, device_label)
       VALUES ($1,$2,$3)
       ON CONFLICT (device_hash) DO UPDATE SET
         tour_site_id = EXCLUDED.tour_site_id,
         device_label = COALESCE(EXCLUDED.device_label, app.tour_shared_device_tb.device_label)
       RETURNING tour_shared_device_id`,
      [site.tour_site_id, hash, label?.trim().slice(0, 80) || null],
    );
    return { id: rows[0].tour_shared_device_id };
  }

  async unbind(ownerId: string, siteId: string, deviceId: string | undefined): Promise<{ ok: true }> {
    const site = await this.ownerSite(ownerId, siteId);
    await this.pool.query(`DELETE FROM app.tour_shared_device_tb WHERE tour_site_id = $1 AND device_hash = $2`, [
      site.tour_site_id,
      this.hash(deviceId),
    ]);
    return { ok: true };
  }
  async unbindById(ownerId: string, siteId: string, bindingId: string): Promise<{ ok: true }> {
    const site = await this.ownerSite(ownerId, siteId);
    await this.pool.query(`DELETE FROM app.tour_shared_device_tb WHERE tour_site_id = $1 AND tour_shared_device_id = $2`, [
      site.tour_site_id,
      bindingId,
    ]);
    return { ok: true };
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private hash(deviceId: string | undefined): string {
    if (!deviceId || !DEVICE_ID.test(deviceId)) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'DEVICE_ID_REQUIRED', 'a valid X-Device-Id header is required');
    }
    return createHash('sha256').update(deviceId).digest('hex');
  }

  private async boundSite(deviceHash: string): Promise<BoundSite> {
    const { rows } = await this.pool.query<BoundSite>(
      `SELECT s.tour_site_id, s.name, s.shared_device
       FROM app.tour_shared_device_tb d
       JOIN app.tour_site_tb s ON s.tour_site_id = d.tour_site_id
       WHERE d.device_hash = $1 AND s.deleted_date IS NULL
       ORDER BY d.created_date LIMIT 1`,
      [deviceHash],
    );
    if (!rows[0] || !rows[0].shared_device) throw new NotFoundException();
    return rows[0];
  }

  private async ownerSite(ownerId: string, siteId: string): Promise<BoundSite> {
    const { rows } = await this.pool.query<BoundSite>(
      `SELECT tour_site_id, name, shared_device FROM app.tour_site_tb
       WHERE tour_site_id = $1 AND owner_user_id = $2 AND deleted_date IS NULL`,
      [siteId, ownerId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }
}

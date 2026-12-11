import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { randomCode } from '../common/codes.js';
import type { Env } from '../config/env.js';
import { PG_POOL } from '../db/db.module.js';
import { isPgError, PG_UNIQUE_VIOLATION, withTx } from '../db/tx.js';
import { currentRound, localDayStart, nextRound, roundsForDay, type RoundWindow } from './rounds.js';
import {
  iso,
  qrUrl,
  roundJson,
  scheduleJson,
  scheduleOf,
  type CheckpointJson,
  type CheckpointRow,
  type IssueJson,
  type OwnerScanJson,
  type QrRow,
  type RoundJson,
  type SiteJson,
  type SiteRow,
} from './tour.types.js';
import { CreateCheckpointDto, CreateSiteDto, LogsQuery, UpdateCheckpointDto, UpdateSiteDto } from './tour.dto.js';
import { distanceM } from './judge.js';

/** เพดานจุดต่อสถานที่ (✅ 2026-12-11) */
export const CHECKPOINT_LIMIT = 200;
const MAX_SITES = 200;

@Injectable()
export class TourService {
  private readonly baseUrl: string;

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    config: ConfigService<Env, true>,
  ) {
    this.baseUrl = config.get('PUBLIC_BASE_URL', { infer: true });
  }

  // ── สถานที่ ───────────────────────────────────────────────────────────────

  async listSites(ownerId: string): Promise<SiteJson[]> {
    const { rows } = await this.pool.query<SiteRow>(
      `SELECT * FROM app.tour_site_tb WHERE owner_user_id = $1 AND deleted_date IS NULL ORDER BY created_date DESC`,
      [ownerId],
    );
    const now = new Date();
    const out: SiteJson[] = [];
    for (const s of rows) out.push(await this.siteJson(s, now, false));
    return out;
  }

  async getSite(ownerId: string, siteId: string): Promise<{ site: SiteJson; checkpoints: CheckpointJson[] }> {
    const s = await this.ownerSite(ownerId, siteId);
    const now = new Date();
    return { site: await this.siteJson(s, now, true), checkpoints: await this.checkpointsFor(s, now) };
  }

  async createSite(ownerId: string, dto: CreateSiteDto): Promise<{ id: string }> {
    const { rows: count } = await this.pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.tour_site_tb WHERE owner_user_id = $1 AND deleted_date IS NULL`,
      [ownerId],
    );
    if (Number(count[0].n) >= MAX_SITES) throw new AppError(HttpStatus.CONFLICT, 'SITE_LIMIT', 'too many sites');

    const days = this.validDays(dto.days ?? [0, 1, 2, 3, 4, 5, 6]);
    const everyMin = this.everyMin(dto.every_h ?? 2);
    const from = dto.from ?? '00:00';
    const to = dto.to ?? '24:00';
    this.assertRange(from, to, everyMin);

    const { rows } = await this.pool.query<{ tour_site_id: string }>(
      `INSERT INTO app.tour_site_tb
         (owner_user_id, name, center_lat, center_lng, radius_m, round_days, round_every_min, round_from, round_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING tour_site_id`,
      [ownerId, dto.name.trim(), dto.lat, dto.lng, dto.radius_m ?? 150, days, everyMin, from, to],
    );
    return { id: rows[0].tour_site_id };
  }

  async updateSite(ownerId: string, siteId: string, dto: UpdateSiteDto): Promise<{ ok: true }> {
    const s = await this.ownerSite(ownerId, siteId);
    const lat = dto.lat ?? s.center_lat;
    const lng = dto.lng ?? s.center_lng;
    const radius = dto.radius_m ?? s.radius_m;
    if (radius !== s.radius_m || lat !== s.center_lat || lng !== s.center_lng) {
      const outside = await this.pointsOutside(siteId, lat, lng, radius);
      if (outside.length && dto.confirm !== true) {
        throw new AppError(HttpStatus.CONFLICT, 'POINTS_OUTSIDE_SITE', 'some checkpoints are outside the new boundary', {
          count: outside.length,
          checkpoints: outside.slice(0, 10),
        });
      }
    }

    const days = dto.days ? this.validDays(dto.days) : s.round_days;
    const everyMin = dto.every_h !== undefined ? this.everyMin(dto.every_h) : s.round_every_min;
    const from = dto.from ?? s.round_from;
    const to = dto.to ?? s.round_to;
    this.assertRange(from, to, everyMin);
    const scheduleChanged =
      days.join(',') !== s.round_days.join(',') || everyMin !== s.round_every_min || from !== s.round_from || to !== s.round_to;

    await this.pool.query(
      `UPDATE app.tour_site_tb SET
         name = COALESCE($2, name), center_lat = $3, center_lng = $4, radius_m = $5,
         round_days = $6, round_every_min = $7, round_from = $8, round_to = $9,
         schedule_changed_date = CASE WHEN $10 THEN now() ELSE schedule_changed_date END
       WHERE tour_site_id = $1`,
      [siteId, dto.name?.trim() ?? null, lat, lng, radius, days, everyMin, from, to, scheduleChanged],
    );
    return { ok: true };
  }

  async deleteSite(ownerId: string, siteId: string): Promise<{ ok: true }> {
    await this.ownerSite(ownerId, siteId);
    await withTx(this.pool, async (db) => {
      await db.query(
        `UPDATE app.tour_qr_code_tb q SET status = 'revoked', revoked_date = now()
         FROM app.tour_checkpoint_tb c WHERE q.tour_checkpoint_id = c.tour_checkpoint_id
           AND c.tour_site_id = $1 AND q.status = 'active'`,
        [siteId],
      );
      await db.query(`UPDATE app.tour_checkpoint_tb SET deleted_date = now() WHERE tour_site_id = $1 AND deleted_date IS NULL`, [siteId]);
      await db.query(`DELETE FROM app.tour_site_guard_tb WHERE tour_site_id = $1`, [siteId]);
      await db.query(`UPDATE app.tour_site_tb SET deleted_date = now() WHERE tour_site_id = $1`, [siteId]);
    });
    return { ok: true };
  }

  // ── จุดตรวจ ───────────────────────────────────────────────────────────────

  async addCheckpoint(ownerId: string, siteId: string, dto: CreateCheckpointDto): Promise<{ id: string }> {
    const s = await this.ownerSite(ownerId, siteId);
    await this.assertCheckpointInside(s, dto.lat, dto.lng);
    const { rows: count } = await this.pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
      [siteId],
    );
    if (Number(count[0].n) >= CHECKPOINT_LIMIT) {
      throw new AppError(HttpStatus.CONFLICT, 'CHECKPOINT_LIMIT', `a site can have at most ${CHECKPOINT_LIMIT} checkpoints`);
    }
    const { rows } = await this.pool.query<{ tour_checkpoint_id: string }>(
      `INSERT INTO app.tour_checkpoint_tb (tour_site_id, name, note, lat, lng, radius_m)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING tour_checkpoint_id`,
      [siteId, dto.name.trim(), dto.note?.trim() || null, dto.lat, dto.lng, dto.radius_m ?? null],
    );
    await this.createQr(rows[0].tour_checkpoint_id);
    return { id: rows[0].tour_checkpoint_id };
  }

  async updateCheckpoint(ownerId: string, checkpointId: string, dto: UpdateCheckpointDto): Promise<{ ok: true }> {
    const { rows } = await this.pool.query<CheckpointRow & { owner_user_id: string; center_lat: number; center_lng: number; radius_m_site: number }>(
      `SELECT c.*, s.owner_user_id, s.center_lat, s.center_lng, s.radius_m AS radius_m_site
       FROM app.tour_checkpoint_tb c JOIN app.tour_site_tb s ON s.tour_site_id = c.tour_site_id
       WHERE c.tour_checkpoint_id = $1 AND c.deleted_date IS NULL AND s.deleted_date IS NULL`,
      [checkpointId],
    );
    const c = rows[0];
    if (!c || c.owner_user_id !== ownerId) throw new NotFoundException();
    const lat = dto.lat ?? c.lat;
    const lng = dto.lng ?? c.lng;
    if (lat !== c.lat || lng !== c.lng) {
      await this.assertCheckpointInside(
        { center_lat: c.center_lat, center_lng: c.center_lng, radius_m: c.radius_m_site } as SiteRow,
        lat,
        lng,
      );
    }
    const radius = Object.prototype.hasOwnProperty.call(dto, 'radius_m') ? (dto.radius_m ?? null) : c.radius_m;
    await this.pool.query(
      `UPDATE app.tour_checkpoint_tb
       SET name = COALESCE($2, name), note = CASE WHEN $3::boolean THEN $4 ELSE note END,
           lat = $5, lng = $6, radius_m = $7
       WHERE tour_checkpoint_id = $1`,
      [checkpointId, dto.name?.trim() ?? null, Object.prototype.hasOwnProperty.call(dto, 'note'), dto.note?.trim() || null, lat, lng, radius],
    );
    return { ok: true };
  }

  async deleteCheckpoint(ownerId: string, checkpointId: string): Promise<{ ok: true }> {
    const { rows } = await this.pool.query<{ tour_checkpoint_id: string }>(
      `SELECT c.tour_checkpoint_id FROM app.tour_checkpoint_tb c
       JOIN app.tour_site_tb s ON s.tour_site_id = c.tour_site_id
       WHERE c.tour_checkpoint_id = $1 AND c.deleted_date IS NULL AND s.owner_user_id = $2 AND s.deleted_date IS NULL`,
      [checkpointId, ownerId],
    );
    if (!rows[0]) throw new NotFoundException();
    await withTx(this.pool, async (db) => {
      await db.query(
        `UPDATE app.tour_qr_code_tb SET status = 'revoked', revoked_date = now()
         WHERE tour_checkpoint_id = $1 AND status = 'active'`,
        [checkpointId],
      );
      await db.query(`UPDATE app.tour_checkpoint_tb SET deleted_date = now() WHERE tour_checkpoint_id = $1`, [checkpointId]);
    });
    return { ok: true };
  }

  // ── QR ────────────────────────────────────────────────────────────────────

  async qrSheet(ownerId: string, siteId: string) {
    const s = await this.ownerSite(ownerId, siteId);
    const { rows } = await this.pool.query<{ tour_checkpoint_id: string; name: string; token: string; print_code: string }>(
      `SELECT c.tour_checkpoint_id, c.name, q.token, q.print_code
       FROM app.tour_checkpoint_tb c
       JOIN app.tour_qr_code_tb q ON q.tour_checkpoint_id = c.tour_checkpoint_id AND q.status = 'active'
       WHERE c.tour_site_id = $1 AND c.deleted_date IS NULL ORDER BY c.name`,
      [siteId],
    );
    return {
      site: { id: s.tour_site_id, name: s.name },
      checkpoints: rows.map((r) => ({
        id: r.tour_checkpoint_id,
        name: r.name,
        url: qrUrl(this.baseUrl, r.token),
        print_code: `${r.print_code.slice(0, 3)}-${r.print_code.slice(3)}`,
      })),
    };
  }

  async reissueCheckpoint(ownerId: string, checkpointId: string): Promise<{ url: string; print_code: string }> {
    const { rows } = await this.pool.query<{ tour_checkpoint_id: string }>(
      `SELECT c.tour_checkpoint_id FROM app.tour_checkpoint_tb c
       JOIN app.tour_site_tb s ON s.tour_site_id = c.tour_site_id
       WHERE c.tour_checkpoint_id = $1 AND c.deleted_date IS NULL AND s.owner_user_id = $2 AND s.deleted_date IS NULL`,
      [checkpointId, ownerId],
    );
    if (!rows[0]) throw new NotFoundException();
    await this.revokeQr(checkpointId);
    const qr = await this.createQr(checkpointId);
    return { url: qrUrl(this.baseUrl, qr.token), print_code: `${qr.print_code.slice(0, 3)}-${qr.print_code.slice(3)}` };
  }

  async reissueSite(ownerId: string, siteId: string): Promise<{ count: number }> {
    await this.ownerSite(ownerId, siteId);
    const { rows } = await this.pool.query<{ tour_checkpoint_id: string }>(
      `SELECT tour_checkpoint_id FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
      [siteId],
    );
    for (const c of rows) {
      await this.revokeQr(c.tour_checkpoint_id);
      await this.createQr(c.tour_checkpoint_id);
    }
    return { count: rows.length };
  }

  // ── บันทึก/รายงาน ─────────────────────────────────────────────────────────

  async logs(ownerId: string, siteId: string, q: LogsQuery) {
    const s = await this.ownerSite(ownerId, siteId);
    const now = new Date();
    if (q.tab === 'rounds') {
      const { rows, total } = await this.page(
        `SELECT r.* FROM app.tour_round_tb r WHERE r.tour_site_id = $1 ORDER BY r.round_start_date DESC`,
        [siteId],
        q,
      );
      const ids = [...new Set(rows.flatMap((r) => r.missed_checkpoint_ids))];
      const names = await this.checkpointNames(siteId, ids);
      return {
        data: rows.map<RoundJson>((r) => ({
          id: String(r.tour_round_id),
          start_at: iso(r.round_start_date)!,
          end_at: iso(r.round_end_date)!,
          total: r.total,
          done: r.done,
          missed: r.missed_checkpoint_ids.map((id: string) => ({ id, name: names.get(id) ?? '' })),
        })),
        page: q.page,
        per_page: q.per_page,
        total,
      };
    }
    if (q.tab === 'scans') {
      const { rows, total } = await this.page(
        `SELECT l.*, c.name AS checkpoint_name, u.display_name AS guard_name
         FROM app.tour_scan_log_tb l
         LEFT JOIN app.tour_checkpoint_tb c ON c.tour_checkpoint_id = l.tour_checkpoint_id
         JOIN app.user_tb u ON u.user_id = l.user_id
         WHERE l.tour_site_id = $1 ORDER BY l.created_date DESC`,
        [siteId],
        q,
      );
      return {
        data: rows.map<OwnerScanJson>((r) => ({
          id: String(r.tour_scan_log_id),
          at: iso(r.created_date)!,
          method: r.method,
          result: r.result,
          reason: r.reason,
          checkpoint_name: r.checkpoint_name ?? null,
          guard_name: r.guard_name,
          distance_point_m: r.distance_point_m,
          round_start_at: iso(r.round_start_date),
        })),
        page: q.page,
        per_page: q.per_page,
        total,
      };
    }
    // ค่าเริ่มต้น = ปัญหา
    const { rows, total } = await this.page(
      `SELECT i.*, c.name AS checkpoint_name, u.display_name AS guard_name
       FROM app.tour_issue_tb i
       JOIN app.tour_checkpoint_tb c ON c.tour_checkpoint_id = i.tour_checkpoint_id
       JOIN app.user_tb u ON u.user_id = i.user_id
       WHERE i.tour_site_id = $1 ORDER BY (i.status = 'open') DESC, i.created_date DESC`,
      [siteId],
      q,
    );
    return {
      data: rows.map<IssueJson>((r) => ({
        id: r.tour_issue_id,
        site_id: r.tour_site_id,
        checkpoint_name: r.checkpoint_name,
        guard_name: r.guard_name,
        note: r.note,
        status: r.status,
        created_at: iso(r.created_date)!,
        resolved_at: iso(r.resolved_date),
      })),
      page: q.page,
      per_page: q.per_page,
      total,
      today: await this.today(s, now),
    };
  }

  async resolveIssue(ownerId: string, issueId: string): Promise<IssueJson> {
    const { rows } = await this.pool.query<IssueJson & { checkpoint_name: string; guard_name: string }>(
      `SELECT i.*, c.name AS checkpoint_name, u.display_name AS guard_name
       FROM app.tour_issue_tb i
       JOIN app.tour_site_tb s ON s.tour_site_id = i.tour_site_id
       JOIN app.tour_checkpoint_tb c ON c.tour_checkpoint_id = i.tour_checkpoint_id
       JOIN app.user_tb u ON u.user_id = i.user_id
       WHERE i.tour_issue_id = $1 AND s.owner_user_id = $2 AND s.deleted_date IS NULL`,
      [issueId, ownerId],
    );
    const i = rows[0];
    if (!i) throw new NotFoundException();
    if (i.status === 'open') {
      await this.pool.query(
        `UPDATE app.tour_issue_tb SET status = 'resolved', resolved_by = $2, resolved_date = now() WHERE tour_issue_id = $1`,
        [issueId, ownerId],
      );
    }
    return { ...i, status: 'resolved', resolved_at: i.resolved_at ?? new Date().toISOString() };
  }

  /** สรุปวันนี้ (การ์ดบน P01) — นับรอบที่จบแล้ววันนี้ + รอบปัจจุบัน */
  async today(s: SiteRow, now = new Date()) {
    const schedule = scheduleOf(s);
    const todayStart = new Date(localDayStart(now));
    const windows = roundsForDay(schedule, todayStart.getTime()).filter(
      (r) => r.start.getTime() >= s.schedule_changed_date.getTime() && r.start.getTime() <= now.getTime(),
    );
    const ended = windows.filter((r) => r.end.getTime() <= now.getTime());
    const { rows } = await this.pool.query<{ round_start_date: Date; total: number; done: number; missed: number }>(
      `SELECT round_start_date, total, done, cardinality(missed_checkpoint_ids) AS missed
       FROM app.tour_round_tb WHERE tour_site_id = $1 AND round_start_date >= $2`,
      [s.tour_site_id, todayStart],
    );
    let missed = 0;    for (const r of rows) missed += Number(r.missed);
    const current = currentRound(schedule, now);
    const currentProgress = current ? await this.progress(s, current) : { done: 0, total: await this.countCheckpoints(s) };
    return {
      rounds_ended: ended.length,
      rounds_recorded: rows.length,
      rounds_missed: missed,
      current: current ? { ...roundJson(current), ...currentProgress } : null,
    };
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private async ownerSite(ownerId: string, siteId: string): Promise<SiteRow> {
    const { rows } = await this.pool.query<SiteRow>(
      `SELECT * FROM app.tour_site_tb WHERE tour_site_id = $1 AND owner_user_id = $2 AND deleted_date IS NULL`,
      [siteId, ownerId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  private async siteJson(s: SiteRow, now: Date, withToday: boolean): Promise<SiteJson & { today?: unknown }> {
    const schedule = scheduleOf(s);
    const current = currentRound(schedule, now);
    const next = nextRound(schedule, now);
    const progress = current ? await this.progress(s, current) : { done: 0, total: await this.countCheckpoints(s) };
    const { rows: m } = await this.pool.query<{ missed: string; issues: string }>(
      `SELECT
         (SELECT COALESCE(sum(cardinality(missed_checkpoint_ids)),0) FROM app.tour_round_tb
          WHERE tour_site_id = $1 AND round_end_date > now() - interval '24 hours') AS missed,
         (SELECT count(*) FROM app.tour_issue_tb WHERE tour_site_id = $1 AND status = 'open') AS issues`,
      [s.tour_site_id],
    );
    const json: SiteJson & { today?: unknown } = {
      id: s.tour_site_id,
      name: s.name,
      center: { lat: s.center_lat, lng: s.center_lng },
      radius_m: s.radius_m,
      schedule: scheduleJson(s),
      progress,
      current_round: roundJson(current),
      next_round: roundJson(next),
      missed_24h: Number(m[0]?.missed ?? 0),
      open_issues: Number(m[0]?.issues ?? 0),
      created_at: iso(s.created_date)!,
    };
    if (withToday) json.today = await this.today(s, now);
    return json;
  }

  private async countCheckpoints(s: SiteRow): Promise<number> {
    const { rows } = await this.pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
      [s.tour_site_id],
    );
    return Number(rows[0].n);
  }

  private async progress(s: SiteRow, round: RoundWindow): Promise<{ done: number; total: number }> {
    const { rows } = await this.pool.query<{ done: string; total: string }>(
      `SELECT count(DISTINCT c.tour_checkpoint_id) AS total,
              count(DISTINCT l.tour_checkpoint_id) FILTER (WHERE l.result = 'pass') AS done
       FROM app.tour_checkpoint_tb c
       LEFT JOIN app.tour_scan_log_tb l ON l.tour_checkpoint_id = c.tour_checkpoint_id
         AND l.result = 'pass' AND l.created_date >= $2 AND l.created_date < $3
       WHERE c.tour_site_id = $1 AND c.deleted_date IS NULL`,
      [s.tour_site_id, round.start, round.end],
    );
    return { done: Number(rows[0]?.done ?? 0), total: Number(rows[0]?.total ?? 0) };
  }

  private async checkpointsFor(s: SiteRow, now: Date): Promise<(CheckpointJson & { qr_active: boolean; qr_print_code: string | null })[]> {
    const round = currentRound(scheduleOf(s), now);
    const { rows } = await this.pool.query<
      CheckpointRow & {
        done: boolean;
        last_scan: Date | null;
        last_guard: string | null;
        has_issue: boolean;
        qr_active: boolean;
        qr_print_code: string | null;
      }
    >(
      `SELECT c.*,
         EXISTS (SELECT 1 FROM app.tour_scan_log_tb l WHERE l.tour_checkpoint_id = c.tour_checkpoint_id
                 AND l.result = 'pass' AND $2::timestamptz IS NOT NULL AND l.created_date >= $2 AND l.created_date < $3) AS done,
         (SELECT max(l.created_date) FROM app.tour_scan_log_tb l WHERE l.tour_checkpoint_id = c.tour_checkpoint_id AND l.result = 'pass') AS last_scan,
         (SELECT u.display_name FROM app.tour_scan_log_tb l JOIN app.user_tb u ON u.user_id = l.user_id
          WHERE l.tour_checkpoint_id = c.tour_checkpoint_id AND l.result = 'pass' ORDER BY l.created_date DESC LIMIT 1) AS last_guard,
         EXISTS (SELECT 1 FROM app.tour_issue_tb i WHERE i.tour_checkpoint_id = c.tour_checkpoint_id AND i.status = 'open') AS has_issue,
         EXISTS (SELECT 1 FROM app.tour_qr_code_tb q WHERE q.tour_checkpoint_id = c.tour_checkpoint_id AND q.status = 'active') AS qr_active,
         (SELECT q.print_code FROM app.tour_qr_code_tb q WHERE q.tour_checkpoint_id = c.tour_checkpoint_id AND q.status = 'active' LIMIT 1) AS qr_print_code
       FROM app.tour_checkpoint_tb c
       WHERE c.tour_site_id = $1 AND c.deleted_date IS NULL ORDER BY c.name`,
      [s.tour_site_id, round?.start ?? null, round?.end ?? null],
    );
    return rows.map((r) => ({
      id: r.tour_checkpoint_id,
      name: r.name,
      note: r.note,
      lat: r.lat,
      lng: r.lng,
      radius_m: r.radius_m,
      status: r.done ? 'done' : r.has_issue ? 'issue' : 'todo',
      last_scan_at: iso(r.last_scan),
      last_guard_name: r.last_guard,
      qr_active: r.qr_active,
      qr_print_code: r.qr_print_code ? `${r.qr_print_code.slice(0, 3)}-${r.qr_print_code.slice(3)}` : null,
    }));
  }

  private async createQr(checkpointId: string): Promise<QrRow> {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const { rows } = await this.pool.query<QrRow>(
          `INSERT INTO app.tour_qr_code_tb (tour_checkpoint_id, token, print_code)
           VALUES ($1,$2,$3) RETURNING *`,
          [checkpointId, randomCode(16), randomCode(6)],
        );
        return rows[0];
      } catch (err) {
        if (isPgError(err, PG_UNIQUE_VIOLATION) && attempt < 4) continue;
        throw err;
      }
    }
    throw new Error('could not allocate a unique QR token');
  }

  private async revokeQr(checkpointId: string): Promise<void> {
    await this.pool.query(
      `UPDATE app.tour_qr_code_tb SET status = 'revoked', revoked_date = now()
       WHERE tour_checkpoint_id = $1 AND status = 'active'`,
      [checkpointId],
    );
  }

  private async assertCheckpointInside(s: Pick<SiteRow, 'center_lat' | 'center_lng' | 'radius_m'>, lat: number, lng: number): Promise<void> {
    const d = distanceM(s.center_lat, s.center_lng, lat, lng);
    if (d > s.radius_m) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'CHECKPOINT_OUTSIDE_SITE', 'checkpoint is outside the site boundary', {
        distance_m: Math.round(d),
        radius_m: s.radius_m,
      });
    }
  }

  private async pointsOutside(siteId: string, lat: number, lng: number, radius: number) {
    const { rows } = await this.pool.query<{ tour_checkpoint_id: string; name: string; lat: number; lng: number }>(
      `SELECT tour_checkpoint_id, name, lat, lng FROM app.tour_checkpoint_tb
       WHERE tour_site_id = $1 AND deleted_date IS NULL`,
      [siteId],
    );
    return rows
      .map((r) => ({ id: r.tour_checkpoint_id, name: r.name, distance_m: Math.round(distanceM(lat, lng, r.lat, r.lng)) }))
      .filter((r) => r.distance_m > radius);
  }

  private async checkpointNames(siteId: string, ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const { rows } = await this.pool.query<{ tour_checkpoint_id: string; name: string }>(
      `SELECT tour_checkpoint_id, name FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND tour_checkpoint_id = ANY($2::uuid[])`,
      [siteId, ids],
    );
    return new Map(rows.map((r) => [r.tour_checkpoint_id, r.name]));
  }

  private async page(sql: string, args: unknown[], q: LogsQuery): Promise<{ rows: any[]; total: number }> {
    const { rows } = await this.pool.query(`${sql} LIMIT $${args.length + 1} OFFSET $${args.length + 2}`, [
      ...args,
      q.per_page,
      (q.page - 1) * q.per_page,
    ]);
    const { rows: c } = await this.pool.query<{ n: string }>(`SELECT count(*) AS n FROM (${sql}) x`, args);
    return { rows, total: Number(c[0].n) };
  }

  private validDays(days: number[]): number[] {
    const uniq = [...new Set(days)];
    if (uniq.length !== days.length || uniq.some((d) => d < 0 || d > 6)) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_SCHEDULE', 'days must be unique values 0-6');
    }
    return uniq.sort((a, b) => a - b);
  }

  private everyMin(everyH: number): number {
    const min = Math.round(everyH * 60);
    if (min % 30 !== 0 || min < 30 || min > 720) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_SCHEDULE', 'every_h must be 0.5-12 in 0.5 steps');
    }
    return min;
  }

  private assertRange(from: string, to: string, everyMin: number): void {
    const toMin = (v: string) => {
      const [h, m] = v.split(':').map(Number);
      return h * 60 + m;
    };
    const span = toMin(to) <= toMin(from) ? toMin(to) + 1440 - toMin(from) : toMin(to) - toMin(from);
    if (span < everyMin) throw new AppError(HttpStatus.BAD_REQUEST, 'INVALID_SCHEDULE', 'time range is shorter than one round');
  }
}

import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';
import { NotificationService } from '../push/notification.service.js';
import { CodeAttempts } from '../rate-limit/code-attempts.js';
import { currentRoundsForCheckpoint, type RoundSchedule, type RouteScheduleEntry } from './rounds.js';
import { judgeScan, isAnomalousTravel, distanceM, type ScanReason } from './judge.js';
import { GUARD_SITES_SQL, isAssigned } from './tour-scope.js';
import { iso, roundJson, scheduleOf, type CheckpointRow, type QrRow, type SiteRow } from './tour.types.js';
import { activePassedSet, activeProgress, routesState, siteRoutes, type ActiveRoute } from './tour-route-state.js';
import { ScanDto } from './tour.dto.js';
import { managerUserIds } from './tour-manager.service.js';
import { TourShiftService } from './tour-shift.service.js';

interface ScanLookupRow extends QrRow {
  site_id: string;
  site_deleted: boolean;
  checkpoint_deleted: boolean;
  checkpoint_name: string;
  cp_lat: number;
  cp_lng: number;
  radius_m: number | null;
  cp_is_indoor: boolean;
  site_name: string;
  center_lat: number;
  center_lng: number;
  site_radius_m: number;
  owner_user_id: string;
  round_days: number[];
  round_every_min: number;
  round_from: string;
  round_to: string;
}

export interface ScanResponse {
  id: string;
  at: string;
  result: 'pass' | 'pass_no_gps' | 'fail' | 'retry';
  reason: ScanReason | null;
  site_name: string | null;
  checkpoint_name: string | null;
  progress: { done: number; total: number };
  distance_site_m: number | null;
  distance_point_m: number | null;
  anomaly_flag: boolean;
  can_report: boolean;
  /** รอบถัดไปของสถานที่ (ใช้แสดงข้อความ "รอบหน้าเริ่ม …" เมื่ออยู่นอกรอบ) */
  next_round: { start_at: string; end_at: string } | null;
}

@Injectable()
export class TourScanService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly codes: CodeAttempts,
    private readonly notifications: NotificationService,
    private readonly shifts: TourShiftService,
  ) {}

  async scan(userId: string, dto: ScanDto, ip: string): Promise<ScanResponse> {
    const now = new Date();
    const parsed = parseInput(dto);
    if (!parsed) throw new AppError(HttpStatus.BAD_REQUEST, 'BAD_QR', 'provide qr_text or code');
    if (parsed.kind === 'code') await this.codes.check(ip);

    const qr = parsed.kind === 'qr' ? await this.lookup('token', parsed.value) : await this.lookup('print_code', parsed.value);
    if (!qr) {
      if (parsed.kind === 'code') await this.codes.fail(ip);
      const log = await this.insertLog({
        userId,
        method: parsed.kind,
        raw: parsed.raw,
        result: 'fail',
        reason: 'BAD_QR',
        ip,
        lat: dto.lat ?? null,
        lng: dto.lng ?? null,
        accuracy: dto.accuracy ?? null,
      });
      return {
        id: log,
        at: now.toISOString(),
        result: 'fail',
        reason: 'BAD_QR',
        site_name: null,
        checkpoint_name: null,
        progress: { done: 0, total: 0 },
        distance_site_m: null,
        distance_point_m: null,
        anomaly_flag: false,
        can_report: false,
        next_round: null,
      };
    }
    if (parsed.kind === 'code') await this.codes.succeed(ip);

    const site: SiteRow = {
      tour_site_id: qr.site_id,
      owner_user_id: qr.owner_user_id,
      name: qr.site_name,
      center_lat: qr.center_lat,
      center_lng: qr.center_lng,
      radius_m: qr.site_radius_m,
      round_days: qr.round_days,
      round_every_min: qr.round_every_min,
      round_from: qr.round_from,
      round_to: qr.round_to,
      schedule_changed_date: qr.created_date,
      shared_device: false,
      trial_until: null,
      created_date: qr.created_date,
      updated_date: qr.created_date,
      deleted_date: qr.site_deleted ? qr.created_date : null,
    };
    const assigned = qr.site_deleted ? false : await isAssigned(this.pool, userId, qr.site_id);
    // D-40: สแกนครั้งแรกที่สถานที่ที่ได้รับมอบหมาย = เริ่มเวรอัตโนมัติ (ไม่บล็อกการสแกนถ้าเขียนไม่สำเร็จ)
    if (assigned) await this.shifts.autoStartOnScan(userId, qr.site_id, now).catch(() => undefined);
    // D-17: จุดหนึ่งอยู่ได้หลายเส้นทาง · สแกนครั้งเดียวนับให้ทุกเส้นทางที่กำลังอยู่ในรอบ
    const routeEntries = assigned && !qr.site_deleted ? await this.routeEntries(qr.site_id, site) : [];
    const activeRounds = currentRoundsForCheckpoint(routeEntries, qr.tour_checkpoint_id!, now);
    const round = activeRounds.length
      ? activeRounds.reduce((a, b) => (b.round.start.getTime() > a.round.start.getTime() ? b : a)).round
      : null;
    let passedThisRound = false;
    for (const ar of activeRounds) {
      const { rows } = await this.pool.query(
        `SELECT 1 FROM app.tour_scan_log_tb
         WHERE user_id = $1 AND tour_checkpoint_id = $2 AND result IN ('pass', 'pass_no_gps')
           AND created_date >= $3 AND created_date < $4 LIMIT 1`,
        [userId, qr.tour_checkpoint_id, ar.round.start, ar.round.end],
      );
      if (rows.length) {
        passedThisRound = true;
        break;
      }
    }

    const verdict = judgeScan({
      qr: { status: qr.status, checkpointDeleted: qr.checkpoint_deleted },
      assigned,
      inRound: round !== null,
      lat: dto.lat ?? null,
      lng: dto.lng ?? null,
      accuracy: dto.accuracy ?? null,
      site: { lat: qr.center_lat, lng: qr.center_lng, radius_m: qr.site_radius_m },
      checkpoint: { lat: qr.cp_lat, lng: qr.cp_lng, radius_m: qr.radius_m, is_indoor: qr.cp_is_indoor },
      passedThisRound,
    });

    // ธง "ผิดปกติ": เทียบเวลากับระยะระหว่างจุดที่สแกนผ่านล่าสุดของยามคนนี้ (D-18 · ใช้พิกัดจุด)
    let anomaly = false;
    if (verdict.result === 'pass' || verdict.result === 'pass_no_gps') {
      const { rows: prev } = await this.pool.query<{ created_date: Date; lat: number; lng: number }>(
        `SELECT l.created_date, pc.lat, pc.lng
         FROM app.tour_scan_log_tb l
         JOIN app.tour_checkpoint_tb pc ON pc.tour_checkpoint_id = l.tour_checkpoint_id
         WHERE l.user_id = $1 AND l.tour_site_id = $2 AND l.result IN ('pass', 'pass_no_gps')
           AND l.created_date > now() - interval '6 hours'
           AND l.tour_checkpoint_id IS NOT NULL AND l.tour_checkpoint_id <> $3
         ORDER BY l.created_date DESC LIMIT 1`,
        [userId, qr.site_id, qr.tour_checkpoint_id],
      );
      const p = prev[0];
      if (p) anomaly = isAnomalousTravel(p.created_date, now, distanceM(p.lat, p.lng, qr.cp_lat, qr.cp_lng));
    }

    const logId = await this.insertLog({
      userId,
      siteId: qr.site_id,
      checkpointId: qr.tour_checkpoint_id ?? undefined,
      qrId: qr.tour_qr_code_id,
      method: parsed.kind,
      raw: parsed.raw,
      lat: dto.lat ?? null,
      lng: dto.lng ?? null,
      accuracy: dto.accuracy ?? null,
      distanceSite: verdict.distance_site_m,
      distancePoint: verdict.distance_point_m,
      result: verdict.result,
      anomalyFlag: anomaly,
      reason: verdict.reason,
      roundStart: round?.start ?? null,
      ip,
    });

    const progress = round ? await this.progress(qr.site_id, round.start, round.end) : { done: 0, total: await this.total(qr.site_id) };
    const reveal = assigned; // ไม่บอกชื่อสถานที่/จุดให้คนที่ไม่ได้ถูกมอบหมาย
    const nextState = reveal && !qr.site_deleted ? routesState(await siteRoutes(this.pool, site), now) : null;
    return {
      id: logId,
      at: now.toISOString(),
      result: verdict.result,
      reason: verdict.reason,
      site_name: reveal ? qr.site_name : null,
      checkpoint_name: reveal ? qr.checkpoint_name : null,
      progress,
      distance_site_m: verdict.distance_site_m,
      distance_point_m: verdict.distance_point_m,
      anomaly_flag: anomaly,
      can_report: verdict.result === 'pass' || verdict.result === 'pass_no_gps',
      next_round: roundJson(nextState?.next ?? null),
    };
  }

  /** เส้นทางของสถานที่ + ชุดจุด — ใช้ตัดสิน "อยู่ในรอบไหม" ตอนสแกน */
  private async routeEntries(siteId: string, site: SiteRow): Promise<RouteScheduleEntry[]> {
    const { rows } = await this.pool.query<{
      tour_route_id: string;
      round_days: number[];
      round_every_min: number;
      round_from: string;
      round_to: string;
      checkpoint_ids: string[] | null;
    }>(
      `SELECT r.tour_route_id, r.round_days, r.round_every_min, r.round_from, r.round_to,
              array_remove(array_agg(rc.tour_checkpoint_id), NULL::uuid) AS checkpoint_ids
       FROM app.tour_route_tb r
       LEFT JOIN app.tour_route_checkpoint_tb rc ON rc.tour_route_id = r.tour_route_id
       WHERE r.tour_site_id = $1 AND r.deleted_date IS NULL
       GROUP BY r.tour_route_id`,
      [siteId],
    );
    if (!rows.length) {
      // สถานที่รุ่นเก่าที่ยังไม่มีเส้นทาง → ใช้ตารางรอบเดิมของสถานที่
      const { rows: cps } = await this.pool.query<{ tour_checkpoint_id: string }>(
        `SELECT tour_checkpoint_id FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
        [siteId],
      );
      return [{ id: 'legacy', schedule: scheduleOf(site), checkpointIds: cps.map((c) => c.tour_checkpoint_id) }];
    }
    return rows.map((r) => ({
      id: r.tour_route_id,
      schedule: {
        days: r.round_days,
        every_min: r.round_every_min,
        from: r.round_from,
        to: r.round_to,
      } satisfies RoundSchedule,
      checkpointIds: r.checkpoint_ids ?? [],
    }));
  }

  async mySites(userId: string) {
    const { rows } = await this.pool.query<SiteRow & { owner_name: string }>(GUARD_SITES_SQL, [userId]);
    const now = new Date();
    return Promise.all(
      rows.map(async (s) => {
        // D-17 · E2-b: รอบและความคืบหน้าคิดรวมทุกเส้นทางที่กำลังอยู่ในรอบ
        const state = routesState(await siteRoutes(this.pool, s), now);
        const activeIds = state.active.length ? new Set(state.active.flatMap((a) => a.checkpointIds)) : null;
        return {
          id: s.tour_site_id,
          name: s.name,
          owner_name: s.owner_name,
          progress: state.current
            ? await activeProgress(this.pool, s.tour_site_id, state.active)
            : { done: 0, total: await this.total(s.tour_site_id) },
          current_round: roundJson(state.current),
          next_round: roundJson(state.next),
          pending_checkpoints: await this.pendingCheckpoints(s.tour_site_id, activeIds, state.active),
        };
      }),
    );
  }

  async mySite(userId: string, siteId: string) {
    if (!(await isAssigned(this.pool, userId, siteId))) throw new NotFoundException();
    const { rows } = await this.pool.query<SiteRow & { owner_name: string }>(
      `SELECT s.*, o.display_name AS owner_name
       FROM app.tour_site_tb s
       JOIN app.user_tb o ON o.user_id = s.owner_user_id
       WHERE s.tour_site_id = $1 AND s.deleted_date IS NULL`,
      [siteId],
    );
    const s = rows[0];
    if (!s) throw new NotFoundException();
    const now = new Date();
    const state = routesState(await siteRoutes(this.pool, s), now);
    const passed = await activePassedSet(this.pool, siteId, state.active);
    const { rows: points } = await this.pool.query<
      CheckpointRow & { has_issue: boolean; last_scan_at: Date | null }
    >(
      `SELECT c.*,
         EXISTS (SELECT 1 FROM app.tour_issue_tb i WHERE i.tour_checkpoint_id = c.tour_checkpoint_id AND i.status = 'open') AS has_issue,
         (SELECT max(l.created_date) FROM app.tour_scan_log_tb l
          WHERE l.tour_checkpoint_id = c.tour_checkpoint_id AND l.result IN ('pass', 'pass_no_gps')) AS last_scan_at
       FROM app.tour_checkpoint_tb c
       WHERE c.tour_site_id = $1 AND c.deleted_date IS NULL ORDER BY c.name`,
      [siteId],
    );
    return {
      id: s.tour_site_id,
      name: s.name,
      owner_name: s.owner_name,
      center: { lat: s.center_lat, lng: s.center_lng },
      radius_m: s.radius_m,
      progress: state.current
        ? await activeProgress(this.pool, siteId, state.active)
        : { done: 0, total: points.length },
      current_round: roundJson(state.current),
      next_round: roundJson(state.next),
      checkpoints: points.map((p) => ({
        id: p.tour_checkpoint_id,
        name: p.name,
        note: p.note,
        lat: p.lat,
        lng: p.lng,
        radius_m: p.radius_m,
        is_indoor: p.is_indoor,
        status: passed.has(p.tour_checkpoint_id) ? 'done' : p.has_issue ? 'issue' : 'todo',
        last_scan_at: iso(p.last_scan_at),
      })),
    };
  }

  /** จุดที่ยังไม่ผ่านในรอบนี้ (ไม่เกิน 3 จุด) — ใช้แสดงรายการ "ยังไม่ตรวจ" ที่ G01 */
  private async pendingCheckpoints(
    siteId: string,
    activeIds: Set<string> | null,
    active: ActiveRoute[],
  ): Promise<{ id: string; name: string; lat: number; lng: number; status: 'todo' | 'issue' }[]> {
    const { rows } = await this.pool.query<{
      tour_checkpoint_id: string;
      name: string;
      lat: number;
      lng: number;
      has_issue: boolean;
    }>(
      `SELECT c.tour_checkpoint_id, c.name, c.lat, c.lng,
         EXISTS (SELECT 1 FROM app.tour_issue_tb i WHERE i.tour_checkpoint_id = c.tour_checkpoint_id AND i.status = 'open') AS has_issue
       FROM app.tour_checkpoint_tb c
       WHERE c.tour_site_id = $1 AND c.deleted_date IS NULL ORDER BY c.name`,
      [siteId],
    );
    const passed = active.length ? await activePassedSet(this.pool, siteId, active) : new Set<string>();
    return rows
      .filter((p) => !passed.has(p.tour_checkpoint_id) && (!activeIds || activeIds.has(p.tour_checkpoint_id)))
      .slice(0, 3)
      .map((p) => ({
        id: p.tour_checkpoint_id,
        name: p.name,
        lat: p.lat,
        lng: p.lng,
        status: p.has_issue ? ('issue' as const) : ('todo' as const),
      }));
  }

  async reportIssue(userId: string, scanId: string, note: string) {
    const { rows } = await this.pool.query<{
      tour_scan_log_id: string;
      user_id: string;
      tour_site_id: string;
      tour_checkpoint_id: string;
      result: string;
      created_date: Date;
      owner_user_id: string;
      site_name: string;
      checkpoint_name: string;
      guard_name: string;
      existing: boolean;
    }>(
      `SELECT l.*, s.owner_user_id, s.name AS site_name, c.name AS checkpoint_name, u.display_name AS guard_name,
              EXISTS (SELECT 1 FROM app.tour_issue_tb i WHERE i.tour_scan_log_id = l.tour_scan_log_id) AS existing
       FROM app.tour_scan_log_tb l
       JOIN app.tour_site_tb s ON s.tour_site_id = l.tour_site_id
       JOIN app.tour_checkpoint_tb c ON c.tour_checkpoint_id = l.tour_checkpoint_id
       JOIN app.user_tb u ON u.user_id = l.user_id
       WHERE l.tour_scan_log_id = $1 AND l.user_id = $2`,
      [scanId, userId],
    );
    const s = rows[0];
    if (!s || (s.result !== 'pass' && s.result !== 'pass_no_gps')) throw new NotFoundException();
    if (Date.now() - s.created_date.getTime() > 30 * 60_000) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'ISSUE_REPORT_EXPIRED', 'you can report a problem within 30 minutes of the scan');
    }
    if (s.existing) throw new AppError(HttpStatus.CONFLICT, 'ISSUE_ALREADY_REPORTED', 'a problem was already reported for this scan');

    const { rows: ins } = await this.pool.query<{ tour_issue_id: string }>(
      `INSERT INTO app.tour_issue_tb (tour_scan_log_id, tour_site_id, tour_checkpoint_id, user_id, note)
       VALUES ($1,$2,$3,$4,$5) RETURNING tour_issue_id`,
      [scanId, s.tour_site_id, s.tour_checkpoint_id, userId, note.trim()],
    );
    await this.notifications.notify([s.owner_user_id, ...(await managerUserIds(this.pool, s.tour_site_id, { respectUrgent: true }))], {
      type: 'tour_issue',
      data: {
        site_name: s.site_name,
        checkpoint_name: s.checkpoint_name,
        guard_name: s.guard_name,
        note: note.trim().slice(0, 120),
      },
      link: `/site/s/${s.tour_site_id}/log?tab=issues`,
      tag: `tour-issue-${ins[0].tour_issue_id}`,
    });
    return { id: ins[0].tour_issue_id };
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private async lookup(column: 'token' | 'print_code', value: string): Promise<ScanLookupRow | null> {
    const { rows } = await this.pool.query<ScanLookupRow>(
      `SELECT q.*, s.tour_site_id AS site_id, s.name AS site_name, s.owner_user_id,
              s.center_lat, s.center_lng, s.radius_m AS site_radius_m,
              s.round_days, s.round_every_min, s.round_from, s.round_to,
              (s.deleted_date IS NOT NULL) AS site_deleted,
              c.name AS checkpoint_name, c.lat AS cp_lat, c.lng AS cp_lng, c.radius_m, c.is_indoor AS cp_is_indoor,
              (c.deleted_date IS NOT NULL) AS checkpoint_deleted
       FROM app.tour_qr_code_tb q
       JOIN app.tour_checkpoint_tb c ON c.tour_checkpoint_id = q.tour_checkpoint_id
       JOIN app.tour_site_tb s ON s.tour_site_id = c.tour_site_id
       WHERE q.${column} = $1`,
      [value],
    );
    return rows[0] ?? null;
  }

  private async insertLog(p: {
    userId: string;
    siteId?: string;
    checkpointId?: string;
    qrId?: string;
    method: 'qr' | 'code';
    raw: string | null;
    lat: number | null;
    lng: number | null;
    accuracy: number | null;
    distanceSite?: number | null;
    distancePoint?: number | null;
    result: 'pass' | 'pass_no_gps' | 'fail' | 'retry';
    anomalyFlag?: boolean;
    reason: string | null;
    roundStart?: Date | null;
    ip: string;
  }): Promise<string> {
    const { rows } = await this.pool.query<{ tour_scan_log_id: string }>(
      `INSERT INTO app.tour_scan_log_tb
         (user_id, tour_site_id, tour_checkpoint_id, tour_qr_code_id, method, raw, lat, lng, accuracy_m,
          distance_site_m, distance_point_m, result, anomaly_flag, reason, round_start_date, ip)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
       RETURNING tour_scan_log_id`,
      [
        p.userId,
        p.siteId ?? null,
        p.checkpointId ?? null,
        p.qrId ?? null,
        p.method,
        p.raw,
        p.lat,
        p.lng,
        p.accuracy,
        p.distanceSite ?? null,
        p.distancePoint ?? null,
        p.result,
        p.anomalyFlag ?? false,
        p.reason,
        p.roundStart ?? null,
        p.ip,
      ],
    );
    return String(rows[0].tour_scan_log_id);
  }

  private async progress(siteId: string, start: Date, end: Date) {
    const { rows } = await this.pool.query<{ done: string; total: string }>(
      `SELECT count(DISTINCT c.tour_checkpoint_id) AS total, count(DISTINCT l.tour_checkpoint_id) FILTER (WHERE l.result IN ('pass', 'pass_no_gps')) AS done
       FROM app.tour_checkpoint_tb c
       LEFT JOIN app.tour_scan_log_tb l ON l.tour_checkpoint_id = c.tour_checkpoint_id
         AND l.result IN ('pass', 'pass_no_gps') AND l.created_date >= $2 AND l.created_date < $3
       WHERE c.tour_site_id = $1 AND c.deleted_date IS NULL`,
      [siteId, start, end],
    );
    return { done: Number(rows[0]?.done ?? 0), total: Number(rows[0]?.total ?? 0) };
  }

  private async total(siteId: string): Promise<number> {
    const { rows } = await this.pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
      [siteId],
    );
    return Number(rows[0].n);
  }
}

/** รับทั้งลิงก์เต็ม `/p/<token>` และข้อความ QR ดิบ · หรือรหัส 6 ตัว (มี/ไม่มีขีด) */
function parseInput(dto: ScanDto): { kind: 'qr' | 'code'; value: string; raw: string } | null {
  if (dto.qr_text?.trim()) {
    const text = dto.qr_text.trim();
    const m = text.match(/\/p\/([A-Za-z0-9]{16})(?:$|\?)/) ?? text.match(/^([A-Za-z0-9]{16})$/);
    if (m) return { kind: 'qr', value: m[1].toUpperCase(), raw: text.slice(0, 200) };
    return null;
  }
  if (dto.code?.trim()) {
    const code = dto.code.replace(/[\s-]/g, '').toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(code)) return null;
    return { kind: 'code', value: code, raw: code };
  }
  return null;
}

import { Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { PG_POOL } from '../db/db.module.js';

export interface PilotSiteRow {
  site_id: string;
  site_name: string;
  owner_name: string;
  rounds: number;
  first_attempts: number;
  first_passes: number;
  first_pass_pct: number | null;
  missed_points: number;
  confirmed_points: number;
  confirmed_pct: number | null;
  digest_days_by_week: number[];
  digest_ok_weeks: number;
  digest_ok: boolean;
}

export interface PilotReport {
  period: { days: number; from: string; to: string };
  thresholds: {
    first_pass_pct: number;
    confirmed_pct: number;
    urgent_seconds: number;
    digest_days_per_week: number;
    digest_weeks: number;
  };
  sites: PilotSiteRow[];
  summary: {
    first_attempts: number;
    first_passes: number;
    first_pass_pct: number | null;
    missed_points: number;
    confirmed_points: number;
    confirmed_pct: number | null;
    urgent: { count: number; median_seconds: number | null; max_seconds: number | null; over_60: number };
    digest_ok_sites: number;
    digest_sites: number;
  };
  pass: {
    first_pass: boolean | null;
    confirmed: boolean | null;
    urgent: boolean | null;
    digest: boolean | null;
  };
  /** Uptime ต้องอ่านจาก UptimeRobot (D-28) — ไม่มีข้อมูลในฐานระบบ */
  uptime: { source: 'uptime_robot'; value: null };
}

/** เกณฑ์ D-41 */
export const PILOT_THRESHOLDS = {
  first_pass_pct: 90,
  confirmed_pct: 2,
  urgent_seconds: 60,
  digest_days_per_week: 4,
  digest_weeks: 3,
} as const;

const pct = (num: number, den: number): number | null => (den > 0 ? Math.round((num / den) * 1000) / 10 : null);

/**
 * รายงานนำร่อง 5 ตัวชี้วัด (D-41 · R1-E14b)
 * 4 ตัวจากฐานข้อมูล + uptime อ่านจาก UptimeRobot (แสดงเป็น external)
 */
@Injectable()
export class TourPilotService {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async report(days = 28, now = new Date()): Promise<PilotReport> {
    const clamped = Math.min(Math.max(days, 7), 90);
    const [sitesRes, firstRes, roundsRes, confirmedRes, urgentRes, opensRes] = await Promise.all([
      this.pool.query<{ tour_site_id: string; name: string; owner_user_id: string; owner_name: string }>(
        `SELECT s.tour_site_id, s.name, s.owner_user_id, u.display_name AS owner_name
         FROM app.tour_site_tb s
         JOIN app.user_tb u ON u.user_id = s.owner_user_id
         WHERE s.deleted_date IS NULL
         ORDER BY s.created_date`,
      ),
      this.pool.query<{ tour_site_id: string; attempts: number; passes: number }>(
        `SELECT tour_site_id,
                count(*)::int AS attempts,
                count(*) FILTER (WHERE result IN ('pass', 'pass_no_gps'))::int AS passes
         FROM (
           SELECT tour_site_id, result,
                  row_number() OVER (
                    PARTITION BY tour_site_id, round_start_date, tour_checkpoint_id, user_id
                    ORDER BY created_date
                  ) AS rn
           FROM app.tour_scan_log_tb
           WHERE round_start_date IS NOT NULL
             AND created_date >= $1::timestamptz - make_interval(days => $2)
         ) q
         WHERE rn = 1
         GROUP BY tour_site_id`,
        [now, clamped],
      ),
      this.pool.query<{ tour_site_id: string; rounds: number; missed: number }>(
        `SELECT tour_site_id, count(*)::int AS rounds,
                coalesce(sum(cardinality(missed_checkpoint_ids)), 0)::int AS missed
         FROM app.tour_round_tb
         WHERE round_end_date >= $1::timestamptz - make_interval(days => $2)
         GROUP BY tour_site_id`,
        [now, clamped],
      ),
      this.pool.query<{ tour_site_id: string; confirmed: number }>(
        `SELECT tour_site_id, coalesce(sum(cardinality(missed_checkpoint_ids)), 0)::int AS confirmed
         FROM (
           SELECT DISTINCT r.tour_round_id, r.tour_site_id, r.missed_checkpoint_ids
           FROM app.tour_round_dispute_tb d
           JOIN app.tour_round_tb r ON r.tour_round_id = d.tour_round_id
           WHERE d.status = 'accepted'
             AND r.round_end_date >= $1::timestamptz - make_interval(days => $2)
         ) x
         GROUP BY tour_site_id`,
        [now, clamped],
      ),
      this.pool.query<{ n: number; median: string | null; max: string | null; over60: number }>(
        `SELECT count(*)::int AS n,
                percentile_cont(0.5) WITHIN GROUP (
                  ORDER BY extract(epoch FROM (notif.created_date - (notif.data->>'round_end')::timestamptz))
                ) AS median,
                max(extract(epoch FROM (notif.created_date - (notif.data->>'round_end')::timestamptz))) AS max,
                count(*) FILTER (
                  WHERE extract(epoch FROM (notif.created_date - (notif.data->>'round_end')::timestamptz)) > 60
                )::int AS over60
         FROM app.notification_tb notif
         WHERE notif.type = 'tour_missed'
           AND (notif.data->>'urgent') = 'true'
           AND notif.data ? 'round_end'
           AND notif.created_date >= $1::timestamptz - make_interval(days => $2)
           AND (notif.data->>'round_end')::timestamptz <= notif.created_date`,
        [now, clamped],
      ),
      this.pool.query<{ user_id: string; week_idx: number; days: number }>(
        `SELECT user_id,
                ((($1::timestamptz AT TIME ZONE 'Asia/Bangkok')::date - digest_date) / 7)::int AS week_idx,
                count(*)::int AS days
         FROM app.tour_digest_open_tb
         WHERE digest_date > ($1::timestamptz AT TIME ZONE 'Asia/Bangkok')::date - 28
         GROUP BY user_id, week_idx`,
        [now],
      ),
    ]);

    const first = new Map(firstRes.rows.map((r) => [r.tour_site_id, r]));
    const rounds = new Map(roundsRes.rows.map((r) => [r.tour_site_id, r]));
    const confirmed = new Map(confirmedRes.rows.map((r) => [r.tour_site_id, r.confirmed]));
    const opens = new Map<string, number[]>();
    for (const row of opensRes.rows) {
      if (row.week_idx < 0 || row.week_idx > 3) continue;
      const arr = opens.get(row.user_id) ?? [0, 0, 0, 0];
      arr[row.week_idx] = row.days;
      opens.set(row.user_id, arr);
    }

    const sites: PilotSiteRow[] = sitesRes.rows.map((s) => {
      const f = first.get(s.tour_site_id);
      const r = rounds.get(s.tour_site_id);
      const attempts = Number(f?.attempts ?? 0);
      const passes = Number(f?.passes ?? 0);
      const missed = Number(r?.missed ?? 0);
      const conf = Number(confirmed.get(s.tour_site_id) ?? 0);
      const digestDays = opens.get(s.owner_user_id) ?? [0, 0, 0, 0];
      const okWeeks = digestDays.filter((d) => d >= PILOT_THRESHOLDS.digest_days_per_week).length;
      return {
        site_id: s.tour_site_id,
        site_name: s.name,
        owner_name: s.owner_name,
        rounds: Number(r?.rounds ?? 0),
        first_attempts: attempts,
        first_passes: passes,
        first_pass_pct: pct(passes, attempts),
        missed_points: missed,
        confirmed_points: conf,
        confirmed_pct: pct(conf, missed),
        digest_days_by_week: digestDays,
        digest_ok_weeks: okWeeks,
        digest_ok: okWeeks >= PILOT_THRESHOLDS.digest_weeks,
      };
    });

    const attempts = sites.reduce((n, s) => n + s.first_attempts, 0);
    const passes = sites.reduce((n, s) => n + s.first_passes, 0);
    const missed = sites.reduce((n, s) => n + s.missed_points, 0);
    const conf = sites.reduce((n, s) => n + s.confirmed_points, 0);
    const urgent = urgentRes.rows[0];
    const urgentMedian = urgent?.median == null ? null : Math.round(Number(urgent.median) * 10) / 10;
    const urgentMax = urgent?.max == null ? null : Math.round(Number(urgent.max) * 10) / 10;
    const firstPct = pct(passes, attempts);
    const confPct = pct(conf, missed);

    return {
      period: {
        days: clamped,
        from: new Date(now.getTime() - clamped * 24 * 3600_000).toISOString(),
        to: now.toISOString(),
      },
      thresholds: PILOT_THRESHOLDS,
      sites,
      summary: {
        first_attempts: attempts,
        first_passes: passes,
        first_pass_pct: firstPct,
        missed_points: missed,
        confirmed_points: conf,
        confirmed_pct: confPct,
        urgent: {
          count: Number(urgent?.n ?? 0),
          median_seconds: urgentMedian,
          max_seconds: urgentMax,
          over_60: Number(urgent?.over60 ?? 0),
        },
        digest_ok_sites: sites.filter((s) => s.digest_ok).length,
        digest_sites: sites.length,
      },
      pass: {
        first_pass: firstPct == null ? null : firstPct >= PILOT_THRESHOLDS.first_pass_pct,
        confirmed: confPct == null ? null : confPct <= PILOT_THRESHOLDS.confirmed_pct,
        urgent: urgent?.n ? Number(urgent.over60) === 0 : null,
        digest: sites.length ? sites.every((s) => s.digest_ok) : null,
      },
      uptime: { source: 'uptime_robot', value: null },
    };
  }
}

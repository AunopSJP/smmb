import { Inject, Injectable, Logger } from '@nestjs/common';
import pg from 'pg';
import { PG_POOL } from '../db/db.module.js';
import { NotificationService } from '../push/notification.service.js';
import { managerUserIds } from './tour-manager.service.js';
import { isTrialActive } from './tour.types.js';

export interface DigestSite {
  id: string;
  name: string;
  rounds: number;
  rounds_complete: number;
  rounds_zero_scan: number;
  total: number;
  done: number;
  missed_points: number;
  issues_open: number;
  anomalies: number;
  login_help: number;
  disputes_open: number;
  guards: string[];
  percent: number;
  /** ค่าเฉลี่ย % ครบของ 7 วันก่อนหน้า (ไม่รวมวันนี้) — null เมื่อยังไม่มีข้อมูล (D-39) */
  avg_7d: number | null;
}

export interface DigestSummary {
  date: string;
  sites: DigestSite[];
  attention: number;
  line: string;
}

/** 'HH:mm' อยู่ในช่วงเงียบ [from, to) ไหม (รองรับข้ามเที่ยงคืน · from = to = ไม่มีช่วงเงียบ) */
export function inQuietHours(hhmm: string, from: string, to: string): boolean {
  const toMin = (s: string) => {
    const [h, m] = s.split(':').map(Number);
    return h * 60 + m;
  };
  const t = toMin(hhmm);
  const f = toMin(from);
  const e = toMin(to);
  if (f === e) return false;
  return f < e ? t >= f && t < e : t >= f || t < e;
}

const BANGKOK = 'Asia/Bangkok';
const localHhmm = (now: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: BANGKOK, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
const localDate = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: BANGKOK }).format(now);

interface DueSite {
  tour_site_id: string;
  name: string;
  owner_user_id: string;
  digest_enabled: boolean;
  owner_daily_digest: boolean;
  digest_time: string;
  quiet_from: string;
  quiet_to: string;
  digest_last_date: string | null;
  trial_until: Date | null;
}

/**
 * สรุปเช้า (D-39 · R1-E8) — push 1 ครั้ง/วัน/ผู้รับ แล้วเก็บในแอป
 * ใช้ตั้งค่าต่อสถานที่ (digest_time/digest_enabled/quiet) จาก R1-E7 · งดส่งวันไม่มีรอบ
 */
@Injectable()
export class TourDigestService {
  private readonly logger = new Logger('TourDigest');

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly notifications: NotificationService,
  ) {}

  /** เรียกทุกนาทีจาก scheduler */
  async run(now = new Date()): Promise<number> {
    const hhmm = localHhmm(now);
    const today = localDate(now);
    const { rows } = await this.pool.query<DueSite>(
      `SELECT s.tour_site_id, s.name, s.owner_user_id,
              coalesce(n.digest_enabled, true) AS digest_enabled,
              coalesce(n.owner_daily_digest, true) AS owner_daily_digest,
              coalesce(n.digest_time, '07:00') AS digest_time,
              coalesce(n.quiet_from, '22:00') AS quiet_from,
              coalesce(n.quiet_to, '06:00') AS quiet_to,
              to_char(n.digest_last_date, 'YYYY-MM-DD') AS digest_last_date,
              s.trial_until
       FROM app.tour_site_tb s
       LEFT JOIN app.tour_site_notify_tb n ON n.tour_site_id = s.tour_site_id
       WHERE s.deleted_date IS NULL`,
    );
    const due = rows.filter(
      (s) => s.digest_enabled && hhmm >= s.digest_time && (!s.digest_last_date || s.digest_last_date < today),
    );
    if (!due.length) return 0;

    const { rows: adminRows } = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.user_role_tb WHERE role = 'admin' AND status = 'active'`,
    );
    const adminIds = new Set(adminRows.map((r) => r.user_id));

    // สรุปต่อสถานที่ (24 ชม.ล่าสุด) + ผู้รับต่อคน
    const summaries = new Map<string, DigestSite>();
    const recipients = new Map<string, { sites: DigestSite[]; pushAllowed: boolean }>();
    for (const site of due) {
      const summary = await this.siteSummary(site.tour_site_id, now);
      if (summary.rounds === 0) continue; // วันไม่มีรอบ = ไม่ส่ง
      summaries.set(site.tour_site_id, summary);
      const pushAllowed = !inQuietHours(site.digest_time, site.quiet_from, site.quiet_to);
      const trial = isTrialActive(site.trial_until, now);
      const users = [
        ...(site.owner_daily_digest && !trial ? [site.owner_user_id] : []),
        ...(await managerUserIds(this.pool, site.tour_site_id)),
        // ระหว่างช่วงลองใช้ (D-33): ทีมแอดมินรับสรุปแทนเจ้าของ
        ...(trial ? [...adminIds] : []),
      ];
      for (const userId of new Set(users)) {
        const entry = recipients.get(userId) ?? { sites: [], pushAllowed: false };
        entry.sites.push(summary);
        entry.pushAllowed ||= pushAllowed;
        recipients.set(userId, entry);
      }
    }

    for (const [userId, entry] of recipients) {
      const attention = entry.sites.reduce((n, s) => n + attentionOf(s), 0);
      const line = digestLine(entry.sites, attention);
      const owns = await this.pool.query(`SELECT 1 FROM app.tour_site_tb WHERE owner_user_id = $1 AND deleted_date IS NULL LIMIT 1`, [userId]);
      const link = adminIds.has(userId) ? '/admin/tour?tab=sites' : owns.rowCount ? '/site/digest' : '/manager/digest';
      await this.notifications
        .notify(
          [userId],
          {
            type: 'tour_digest',
            data: { line, date: today, attention, sites: entry.sites.map((s) => s.name) },
            link,
            tag: `tour-digest-${today}`,
          },
          { push: entry.pushAllowed },
        )
        .catch((err: Error) => this.logger.warn(`digest to ${userId}: ${err.message}`));
    }

    // กันส่งซ้ำในวันเดียวกัน แม้วันนั้นไม่มีรอบ
    const ids = due.map((s) => s.tour_site_id);
    await this.pool.query(
      `UPDATE app.tour_site_notify_tb SET digest_last_date = $2::date WHERE tour_site_id = ANY($1::uuid[])`,
      [ids, today],
    );
    return recipients.size;
  }

  /** บันทึกว่าเจ้าของ/ผู้ดูแลเปิดสรุปของวันนี้ (D-41 metric 5) — วันละครั้งต่อคน */
  async markOpen(userId: string, now = new Date()): Promise<void> {
    const date = localDate(now);
    await this.pool.query(
      `INSERT INTO app.tour_digest_open_tb (user_id, digest_date) VALUES ($1, $2::date) ON CONFLICT DO NOTHING`,
      [userId, date],
    );
  }

  /** สรุปของผู้ใช้ (เจ้าของ + ผู้ดูแล) สำหรับหน้าสรุปในแอป */
  async summary(userId: string, now = new Date()): Promise<DigestSummary> {
    const { rows } = await this.pool.query<{ tour_site_id: string }>(
      `SELECT s.tour_site_id FROM app.tour_site_tb s
       WHERE s.deleted_date IS NULL AND (
         s.owner_user_id = $1 OR EXISTS (
           SELECT 1 FROM app.tour_site_manager_tb m
           WHERE m.tour_site_id = s.tour_site_id AND m.manager_user_id = $1 AND m.status = 'active'
         )
       ) ORDER BY s.created_date`,
      [userId],
    );
    const sites: DigestSite[] = [];
    for (const row of rows) {
      const summary = await this.siteSummary(row.tour_site_id, now);
      if (summary.rounds > 0) sites.push(summary);
    }
    const attention = sites.reduce((n, s) => n + attentionOf(s), 0);
    return { date: localDate(now), sites, attention, line: digestLine(sites, attention) };
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private async siteSummary(siteId: string, now: Date): Promise<DigestSite> {
    const { rows } = await this.pool.query<{
      id: string;
      name: string;
      rounds: number;
      complete: number;
      zero: number;
      total: number;
      done: number;
      missed: number;
    }>(
      `SELECT s.tour_site_id AS id, s.name,
              count(r.tour_round_id)::int AS rounds,
              count(r.tour_round_id) FILTER (WHERE cardinality(r.missed_checkpoint_ids) = 0)::int AS complete,
              count(r.tour_round_id) FILTER (WHERE r.scan_count = 0)::int AS zero,
              coalesce(sum(r.total), 0)::int AS total,
              coalesce(sum(r.done), 0)::int AS done,
              coalesce(sum(cardinality(r.missed_checkpoint_ids)), 0)::int AS missed
       FROM app.tour_site_tb s
       LEFT JOIN app.tour_round_tb r ON r.tour_site_id = s.tour_site_id AND r.round_end_date > $2::timestamptz - interval '24 hours'
       WHERE s.tour_site_id = $1
       GROUP BY s.tour_site_id, s.name`,
      [siteId, now],
    );
    const r = rows[0];
    const { rows: extra } = await this.pool.query<{ issues: number; anomalies: number; login_help: number; disputes: number; guards: string[] | null }>(
      `SELECT
         (SELECT count(*)::int FROM app.tour_issue_tb WHERE tour_site_id = $1 AND status = 'open') AS issues,
         (SELECT count(*)::int FROM app.tour_scan_log_tb WHERE tour_site_id = $1 AND anomaly_flag AND created_date > $2::timestamptz - interval '24 hours') AS anomalies,
         (SELECT count(*)::int FROM app.tour_reset_request_tb rr
          WHERE rr.kind = 'login_help' AND rr.created_date > $2::timestamptz - interval '24 hours'
            AND (rr.tour_site_id = $1 OR (rr.tour_site_id IS NULL AND EXISTS (
              SELECT 1 FROM app.tour_site_guard_tb sg WHERE sg.tour_site_id = $1 AND sg.guard_user_id = rr.user_id)))) AS login_help,
         (SELECT count(*)::int FROM app.tour_round_dispute_tb d WHERE d.tour_site_id = $1 AND d.status = 'open') AS disputes,
         (SELECT array_agg(DISTINCT u.display_name) FROM app.tour_scan_log_tb l JOIN app.user_tb u ON u.user_id = l.user_id
          WHERE l.tour_site_id = $1 AND l.created_date > $2::timestamptz - interval '24 hours') AS guards`,
      [siteId, now],
    );
    // ค่าเฉลี่ยของ 7 วันก่อนหน้า (เทียบกับผลเมื่อคืน) — เฉลี่ยรายวัน เฉพาะวันที่มีรอบ
    const { rows: avgRows } = await this.pool.query<{ avg_7d: number | null }>(
      `SELECT round(avg(pct))::int AS avg_7d
       FROM (
         SELECT sum(r.done)::numeric * 100 / nullif(sum(r.total), 0) AS pct
         FROM app.tour_round_tb r
         WHERE r.tour_site_id = $1
           AND (r.round_end_date AT TIME ZONE 'Asia/Bangkok')::date
               BETWEEN (($2::timestamptz AT TIME ZONE 'Asia/Bangkok')::date - 7)
                   AND (($2::timestamptz AT TIME ZONE 'Asia/Bangkok')::date - 1)
         GROUP BY (r.round_end_date AT TIME ZONE 'Asia/Bangkok')::date
       ) days
       WHERE pct IS NOT NULL`,
      [siteId, now],
    );
    const total = Number(r?.total ?? 0);
    const done = Number(r?.done ?? 0);
    return {
      id: r?.id ?? siteId,
      name: r?.name ?? '',
      rounds: Number(r?.rounds ?? 0),
      rounds_complete: Number(r?.complete ?? 0),
      rounds_zero_scan: Number(r?.zero ?? 0),
      total,
      done,
      missed_points: Number(r?.missed ?? 0),
      issues_open: Number(extra[0]?.issues ?? 0),
      anomalies: Number(extra[0]?.anomalies ?? 0),
      login_help: Number(extra[0]?.login_help ?? 0),
      disputes_open: Number(extra[0]?.disputes ?? 0),
      guards: (extra[0]?.guards ?? []).filter(Boolean).sort(),
      percent: total ? Math.round((done / total) * 100) : 0,
      avg_7d: avgRows[0]?.avg_7d ?? null,
    };
  }
}

function attentionOf(s: DigestSite): number {
  return s.rounds_zero_scan + s.issues_open + s.anomalies + s.login_help + s.disputes_open + s.rounds - s.rounds_complete;
}

function digestLine(sites: DigestSite[], attention: number): string {
  const parts = sites.map((s) => `${s.name} ${s.percent}%`);
  if (attention > 0) parts.push(`มีเรื่องต้องดู ${attention} รายการ`);
  else parts.push('เรียบร้อย');
  return parts.join(' · ');
}

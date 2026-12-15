import { Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { BoxConfigService } from '../box/box-config.service.js';
import { type BoxStatus } from '../box/box-config.js';
import { PG_POOL } from '../db/db.module.js';
import { QrIssueService } from '../box/qr-issue.service.js';

const PENDING_AGENCY_STATUS = 'pending';
const OPEN_SOS_STATUSES = ['open', 'accepted'] as const;
const OPEN_TECHNICIAN_REQUEST_STATUS = 'open';

interface OverviewBoxRow {
  box_id: string;
  owner_user_id: string | null;
  house_no: string | null;
  service_active: boolean;
  last_poll_date: Date | null;
  last_seen_date: Date | null;
  updated_date: Date | null;
  config_override: Record<string, unknown>;
}

interface NeedAttentionBox {
  box_id: string;
  house_no: string | null;
  issue: 'offline' | 'silent' | 'scan_failed';
  since: Date;
}

const SILENT_AFTER_HOURS = 26;

const INITIAL_BOX_COUNTS = {
  total: 0,
  online: 0,
  offline: 0,
  sleeping: 0,
  service_closed: 0,
  unbound: 0,
};

@Injectable()
export class AdminOverviewService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly configs: BoxConfigService,
    private readonly qrIssues: QrIssueService,
  ) {}

  /** กิจกรรม 7 วันล่าสุด (วันตามเวลาไทย รวมวันนี้) — ตรวจผ่าน · มีปัญหา · ส่งของ · SOS */
  private async activity(): Promise<{ date: string; inspections: number; problems: number; deliveries: number; sos: number }[]> {
    const { rows } = await this.pool.query<{ date: string; inspections: number; problems: number; deliveries: number; sos: number }>(
      `WITH days AS (
         SELECT d::date AS d FROM generate_series((now() AT TIME ZONE 'Asia/Bangkok')::date - 6, (now() AT TIME ZONE 'Asia/Bangkok')::date, interval '1 day') AS d
       ),
       insp AS (
         SELECT (i.created_date AT TIME ZONE 'Asia/Bangkok')::date AS d,
                count(*) FILTER (WHERE i.status = 'passed')::int AS inspections,
                count(*) FILTER (WHERE i.status IN ('failed', 'box_problem'))::int AS problems
         FROM app.inspection_tb i
         WHERE i.created_date >= (((now() AT TIME ZONE 'Asia/Bangkok')::date - 6) AT TIME ZONE 'Asia/Bangkok')
         GROUP BY 1
       ),
       del AS (
         SELECT (l.created_date AT TIME ZONE 'Asia/Bangkok')::date AS d, count(*)::int AS deliveries
         FROM app.delivery_tb l
         WHERE l.created_date >= (((now() AT TIME ZONE 'Asia/Bangkok')::date - 6) AT TIME ZONE 'Asia/Bangkok')
         GROUP BY 1
       ),
       sos AS (
         SELECT (s.created_date AT TIME ZONE 'Asia/Bangkok')::date AS d, count(*)::int AS sos
         FROM app.sos_case_tb s
         WHERE s.created_date >= (((now() AT TIME ZONE 'Asia/Bangkok')::date - 6) AT TIME ZONE 'Asia/Bangkok')
         GROUP BY 1
       )
       SELECT to_char(days.d, 'YYYY-MM-DD') AS date,
              coalesce(insp.inspections, 0) AS inspections,
              coalesce(insp.problems, 0) AS problems,
              coalesce(del.deliveries, 0) AS deliveries,
              coalesce(sos.sos, 0) AS sos
       FROM days
       LEFT JOIN insp ON insp.d = days.d
       LEFT JOIN del ON del.d = days.d
       LEFT JOIN sos ON sos.d = days.d
       ORDER BY days.d`,
    );
    return rows;
  }

  /** ตรวจวันนี้ (ตามเวลาไทย): ผ่าน / ไม่ผ่านหรือตู้มีปัญหา */
  private async inspectionsToday(): Promise<{ passed: number; failed: number }> {
    const { rows } = await this.pool.query<{ passed: number; failed: number }>(
      `SELECT count(*) FILTER (WHERE status = 'passed')::int AS passed,
              count(*) FILTER (WHERE status IN ('failed', 'box_problem'))::int AS failed
       FROM app.inspection_tb
       WHERE created_date >= ((now() AT TIME ZONE 'Asia/Bangkok')::date AT TIME ZONE 'Asia/Bangkok')`,
    );
    return rows[0] ?? { passed: 0, failed: 0 };
  }

  /** สลิปรอตรวจ (pending_review) + เวลาที่เก่าสุด */
  private async pendingSlips(): Promise<{ count: number; oldest_at: Date | null }> {
    const { rows } = await this.pool.query<{ count: number; oldest: Date | null }>(
      `SELECT count(*)::int AS count, min(r.created_date) AS oldest
       FROM app.plan_change_request_tb r
       JOIN app.plan_payment_slip_tb s ON s.plan_change_request_id = r.plan_change_request_id
       WHERE r.status = 'pending_review'`,
    );
    return { count: rows[0]?.count ?? 0, oldest_at: rows[0]?.oldest ?? null };
  }

  /** คำขอแพ็กเกจจุดตรวจ (เจ้าของสถานที่สมัครเอง) รออนุมัติ */
  private async tourRequestsPending(): Promise<number> {
    const { rows } = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM app.tour_owner_request_tb WHERE status = 'pending'`,
    );
    return rows[0]?.count ?? 0;
  }

  /** คำขอติดตั้งตู้ใหม่รอดำเนินการ (D-16) */
  private async installRequestsPending(): Promise<number> {
    const { rows } = await this.pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM app.box_install_request_tb WHERE status = 'pending'`,
    );
    return rows[0]?.count ?? 0;
  }

  /** ตู้ที่อ่าน QR ไม่ผ่าน/ตู้ไม่ตอบ เกิน 3 ครั้งใน 24 ชม. */
  private async scanFailedBoxes(): Promise<Map<string, Date>> {
    const { rows } = await this.pool.query<{ box_id: string; since: Date }>(
      `SELECT j.box_id, min(a.created_date) AS since
       FROM app.box_job_attempt_tb a
       JOIN app.box_job_tb j ON j.box_job_id = a.box_job_id
       WHERE a.verdict = 'fail' AND a.created_date > now() - interval '24 hours'
       GROUP BY j.box_id
       HAVING count(*) >= 3`,
    );
    return new Map(rows.map((r) => [r.box_id, r.since]));
  }

  async get() {
    const [boxRows, agencyCount, qrIssues, sosCount, technicianCount, planRows, activity, today, slips, tourPending, installPending, scanFailed] =
      await Promise.all([
      this.pool.query<OverviewBoxRow>(
        `SELECT box_id, owner_user_id, house_no, service_active, last_poll_date, last_seen_date, updated_date, config_override
         FROM app.box_tb`,
      ),
      this.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM app.agency_tb WHERE status = $1`, [PENDING_AGENCY_STATUS]),
      this.qrIssues.summary(),
      this.pool.query<{ count: number; unclaimed: number }>(
        `SELECT count(*)::int AS count, count(*) FILTER (WHERE status = 'open')::int AS unclaimed FROM app.sos_case_tb WHERE status = ANY($1::text[])`,
        [OPEN_SOS_STATUSES],
      ),
      this.pool.query<{ count: number }>(`SELECT count(*)::int AS count FROM app.technician_request_tb WHERE status = $1`, [OPEN_TECHNICIAN_REQUEST_STATUS]),
      this.pool.query<{ plan_code: string; owners_count: number }>(
        `SELECT p.plan_code, count(DISTINCT up.user_id) FILTER (WHERE tstzrange(up.start_date, up.end_date) @> now())::int AS owners_count
         FROM app.plan_tb p
         LEFT JOIN app.user_plan_tb up ON up.plan_code = p.plan_code
         GROUP BY p.plan_code
         ORDER BY p.sort_order, p.plan_code`,
      ),
      this.activity(),
      this.inspectionsToday(),
      this.pendingSlips(),
      this.tourRequestsPending(),
      this.installRequestsPending(),
      this.scanFailedBoxes(),
    ]);
    const boxes = boxRows.rows;
    const statusByBox = await this.configs.statusOf(boxes);
    const boxCounts = { ...INITIAL_BOX_COUNTS };
    for (const box of boxes) {
      const status: BoxStatus | undefined = statusByBox.get(box.box_id);
      boxCounts.total += 1;
      if (status) boxCounts[status] += 1;
    }

    // ตู้ที่ต้องดู: ไม่ออนไลน์ · เงียบ 26 ชม. · อ่าน QR ไม่ผ่าน 3 ครั้ง (เรียงตามเวลาเริ่มนานสุดก่อน)
    const now = Date.now();
    const silentBefore = now - SILENT_AFTER_HOURS * 3600_000;
    const needAttention: NeedAttentionBox[] = [];
    for (const box of boxes) {
      const status = statusByBox.get(box.box_id);
      const base = { box_id: box.box_id, house_no: box.house_no };
      if (status === 'offline') {
        needAttention.push({
          ...base,
          issue: 'offline',
          since: box.last_poll_date ?? box.last_seen_date ?? box.updated_date ?? new Date(now),
        });
        continue;
      }
      if (box.last_seen_date && box.last_seen_date.getTime() < silentBefore) {
        needAttention.push({ ...base, issue: 'silent', since: box.last_seen_date });
        continue;
      }
      const failedSince = scanFailed.get(box.box_id);
      if (failedSince) needAttention.push({ ...base, issue: 'scan_failed', since: failedSince });
    }
    needAttention.sort((a, b) => a.since.getTime() - b.since.getTime());

    return {
      boxes: boxCounts,
      agencies_pending: agencyCount.rows[0]?.count ?? 0,
      qr_issues: qrIssues,
      sos_open: sosCount.rows[0]?.count ?? 0,
      sos_unclaimed: sosCount.rows[0]?.unclaimed ?? 0,
      technician_requests_open: technicianCount.rows[0]?.count ?? 0,
      owners_by_plan: planRows.rows.map((row) => ({ plan_code: row.plan_code, owners_count: row.owners_count })),
      activity_7d: activity,
      inspections_today: today,
      plan_slips_pending: slips,
      tour_requests_pending: tourPending,
      install_requests_pending: installPending,
      boxes_need_attention: needAttention.slice(0, 10).map((b) => ({
        box_id: b.box_id,
        house_no: b.house_no,
        issue: b.issue,
        since: b.since.toISOString(),
      })),
      boxes_need_attention_total: needAttention.length,
    };
  }
}

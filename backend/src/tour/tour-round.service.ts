import { Inject, Injectable, Logger } from '@nestjs/common';
import pg from 'pg';
import { NotificationService } from '../push/notification.service.js';
import { PG_POOL } from '../db/db.module.js';
import { endedRounds } from './rounds.js';
import { ensureDefaultRoute } from './tour-routes.js';
import { managerUserIds } from './tour-manager.service.js';
import { isTrialActive } from './tour.types.js';
import { routeScheduleOf, type RouteRow, type SiteRow } from './tour.types.js';

/**
 * ปิดรอบที่จบแล้ว + บันทึกจุดพลาด + แจ้งเจ้าของ (สเปก §4.4 · D-17 ต่อเส้นทาง)
 * เรียกทุกนาทีจาก SchedulerService · idempotent ด้วย UNIQUE (route, round_start_date)
 */
@Injectable()
export class TourRoundService {
  private readonly logger = new Logger('TourRounds');

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly notifications: NotificationService,
  ) {}

  async closeRounds(now = new Date()): Promise<number> {
    const { rows: sites } = await this.pool.query<SiteRow>(
      `SELECT * FROM app.tour_site_tb WHERE deleted_date IS NULL`,
    );
    let inserted = 0;
    for (const site of sites) {
      try {
        // สถานที่รุ่นก่อน migration/แถวที่สร้างตรง → ให้มีเส้นทาง "ทุกจุด" ก่อนปิดรอบ
        await ensureDefaultRoute(this.pool, site);
        const { rows: routes } = await this.pool.query<RouteRow>(
          `SELECT * FROM app.tour_route_tb
           WHERE tour_site_id = $1 AND deleted_date IS NULL ORDER BY is_default DESC, created_date`,
          [site.tour_site_id],
        );
        for (const route of routes) inserted += await this.closeRoute(site, route, now);
      } catch (err) {
        this.logger.warn(`close site ${site.tour_site_id}: ${(err as Error).message}`);
      }
    }
    return inserted;
  }

  private async closeRoute(site: SiteRow, route: RouteRow, now: Date): Promise<number> {
    const schedule = routeScheduleOf(route);
    const { rows: stored } = await this.pool.query<{ round_start_date: Date }>(
      `SELECT round_start_date FROM app.tour_round_tb
       WHERE tour_route_id = $1 AND round_start_date > $2`,
      [route.tour_route_id, new Date(now.getTime() - 48 * 3600_000)],
    );
    const seen = new Set(stored.map((r) => new Date(r.round_start_date).getTime()));
    let inserted = 0;

    for (const r of endedRounds(schedule, now, 24 * 3600_000)) {
      if (r.start.getTime() < route.schedule_changed_date.getTime()) continue;
      if (seen.has(r.start.getTime())) continue;

      // จุดของเส้นทางนี้ที่ใช้งานอยู่ในช่วงรอบ
      const { rows: counted } = await this.pool.query<{ tour_checkpoint_id: string; name: string }>(
        `SELECT c.tour_checkpoint_id, c.name
         FROM app.tour_route_checkpoint_tb rc
         JOIN app.tour_checkpoint_tb c ON c.tour_checkpoint_id = rc.tour_checkpoint_id
         WHERE rc.tour_route_id = $1 AND c.created_date <= $2
           AND (c.deleted_date IS NULL OR c.deleted_date >= $3)
         ORDER BY c.name`,
        [route.tour_route_id, r.start, r.end],
      );
      const ids = counted.map((c) => c.tour_checkpoint_id);
      const { rows: passed } = ids.length
        ? await this.pool.query<{ tour_checkpoint_id: string }>(
            `SELECT DISTINCT tour_checkpoint_id FROM app.tour_scan_log_tb
             WHERE tour_site_id = $1 AND result IN ('pass', 'pass_no_gps') AND created_date >= $2 AND created_date < $3
               AND tour_checkpoint_id = ANY($4::uuid[])`,
            [site.tour_site_id, r.start, r.end, ids],
          )
        : { rows: [] as { tour_checkpoint_id: string }[] };
      const passedIds = new Set(passed.map((p) => p.tour_checkpoint_id));
      const missed = counted.filter((c) => !passedIds.has(c.tour_checkpoint_id));

      const { rows: scanRows } = await this.pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM app.tour_scan_log_tb
         WHERE tour_site_id = $1 AND created_date >= $2 AND created_date < $3`,
        [site.tour_site_id, r.start, r.end],
      );
      const scanCount = scanRows[0]?.n ?? 0;

      const ins = await this.pool.query<{ tour_round_id: string }>(
        `INSERT INTO app.tour_round_tb
           (tour_site_id, tour_route_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids, scan_count)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT DO NOTHING
         RETURNING tour_round_id`,
        [
          site.tour_site_id,
          route.tour_route_id,
          r.start,
          r.end,
          counted.length,
          counted.length - missed.length,
          missed.map((m) => m.tour_checkpoint_id),
          scanCount,
        ],
      );
      if (!ins.rows.length) continue;
      inserted++;

      // ระดับการแจ้ง (D-21 · R1-E7): ⚪ ในแอปทุกรอบ · 🔴 ด่วนเฉพาะ "ทั้งรอบไม่มีการสแกนเลย"
      if (missed.length > 0 && r.end.getTime() > now.getTime() - 10 * 60_000) {
        const settings = await this.notifySettings(site.tour_site_id);
        const managers = await managerUserIds(this.pool, site.tour_site_id);
        const data = {
          site_name: site.name,
          round_start: r.start.toISOString(),
          round_end: r.end.toISOString(),
          missed_count: missed.length,
          missed_names: missed.slice(0, 5).map((m) => m.name),
          zero_scan: scanCount === 0,
          urgent: false,
        };
        const urgentRecipients = new Set<string>();
        const trial = isTrialActive(site.trial_until, now);
        if (route.is_default && scanCount === 0) {
          const consecutive = await this.consecutiveZeroRounds(
            site.tour_site_id,
            route.tour_route_id,
            r.start,
            settings.owner_urgent_after_consecutive_missed,
          );
          if (settings.urgent_to_manager) for (const m of managers) urgentRecipients.add(m);
          // ระหว่างช่วงลองใช้ (D-33) เจ้าของยังไม่รับด่วน — ทีมแอดมินดูผลแทน
          if (!trial && consecutive >= settings.owner_urgent_after_consecutive_missed) urgentRecipients.add(site.owner_user_id);
        }
        const inApp = [site.owner_user_id, ...managers].filter((u) => !urgentRecipients.has(u));
        if (inApp.length) {
          await this.notifications
            .notify(inApp, {
              type: 'tour_missed',
              data,
              link: `/site/s/${site.tour_site_id}/log?tab=rounds`,
              tag: `tour-missed-${site.tour_site_id}`,
            }, { push: false })
            .catch((err: Error) => this.logger.warn(`notify missed: ${err.message}`));
        }
        if (urgentRecipients.size) {
          await this.notifications
            .notify([...urgentRecipients], {
              type: 'tour_missed',
              data: { ...data, urgent: true },
              link: `/site/s/${site.tour_site_id}/log?tab=rounds`,
              tag: `tour-urgent-${site.tour_site_id}`,
            })
            .catch((err: Error) => this.logger.warn(`notify urgent: ${err.message}`));
        }
        if (trial && route.is_default && scanCount === 0) {
          const admins = await this.adminIds();
          if (admins.length) {
            await this.notifications
              .notify(admins, {
                type: 'tour_missed',
                data: { ...data, urgent: true, trial: true },
                link: '/admin/tour?tab=sites',
                tag: `tour-urgent-trial-${site.tour_site_id}`,
              })
              .catch((err: Error) => this.logger.warn(`notify trial admins: ${err.message}`));
          }
        }
      }
    }
    return inserted;
  }

  /** แอดมินที่ active — ผู้รับช่วงลองใช้แทนเจ้าของ (D-33) */
  private async adminIds(): Promise<string[]> {
    const { rows } = await this.pool.query<{ user_id: string }>(
      `SELECT user_id FROM app.user_role_tb WHERE role = 'admin' AND status = 'active'`,
    );
    return rows.map((r) => r.user_id);
  }

  private async notifySettings(siteId: string): Promise<{ urgent_to_manager: boolean; owner_urgent_after_consecutive_missed: number }> {    const { rows } = await this.pool.query<{ urgent_to_manager: boolean; owner_urgent_after_consecutive_missed: number }>(
      `SELECT urgent_to_manager, owner_urgent_after_consecutive_missed FROM app.tour_site_notify_tb WHERE tour_site_id = $1`,
      [siteId],
    );
    return rows[0] ?? { urgent_to_manager: true, owner_urgent_after_consecutive_missed: 2 };
  }

  /** จำนวนรอบ "ไม่มีการสแกนเลย" ติดกัน (นับรวมรอบปัจจุบัน) — ใช้เกณฑ์แจ้งเจ้าของ (D-34) */  private async consecutiveZeroRounds(siteId: string, routeId: string, roundStart: Date, threshold: number): Promise<number> {
    if (threshold <= 1) return 1;
    const { rows } = await this.pool.query<{ scan_count: number }>(
      `SELECT scan_count FROM app.tour_round_tb
       WHERE tour_site_id = $1 AND tour_route_id = $2 AND round_end_date < $3
       ORDER BY round_start_date DESC LIMIT $4`,
      [siteId, routeId, roundStart, threshold - 1],
    );
    let count = 1;
    for (const row of rows) {
      if (row.scan_count === 0) count++;
      else break;
    }
    return count;
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import pg from 'pg';
import { NotificationService } from '../push/notification.service.js';
import { PG_POOL } from '../db/db.module.js';
import { endedRounds } from './rounds.js';
import { scheduleOf, type SiteRow } from './tour.types.js';

/**
 * ปิดรอบที่จบแล้ว + บันทึกจุดพลาด + แจ้งเจ้าของ (สเปก §4.4)
 * เรียกทุกนาทีจาก SchedulerService · idempotent ด้วย UNIQUE (site, round_start_date)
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
        inserted += await this.closeSite(site, now);
      } catch (err) {
        this.logger.warn(`close site ${site.tour_site_id}: ${(err as Error).message}`);
      }
    }
    return inserted;
  }

  private async closeSite(site: SiteRow, now: Date): Promise<number> {
    const schedule = scheduleOf(site);
    const { rows: stored } = await this.pool.query<{ round_start_date: Date }>(
      `SELECT round_start_date FROM app.tour_round_tb WHERE tour_site_id = $1 AND round_start_date > $2`,
      [site.tour_site_id, new Date(now.getTime() - 48 * 3600_000)],
    );
    const seen = new Set(stored.map((r) => new Date(r.round_start_date).getTime()));
    let inserted = 0;

    for (const r of endedRounds(schedule, now, 24 * 3600_000)) {
      if (r.start.getTime() < site.schedule_changed_date.getTime()) continue;
      if (seen.has(r.start.getTime())) continue;

      const { rows: counted } = await this.pool.query<{ tour_checkpoint_id: string; name: string }>(
        `SELECT tour_checkpoint_id, name FROM app.tour_checkpoint_tb
         WHERE tour_site_id = $1 AND created_date <= $2
           AND (deleted_date IS NULL OR deleted_date >= $3)
         ORDER BY name`,
        [site.tour_site_id, r.start, r.end],
      );
      const { rows: passed } = await this.pool.query<{ tour_checkpoint_id: string }>(
        `SELECT DISTINCT tour_checkpoint_id FROM app.tour_scan_log_tb
         WHERE tour_site_id = $1 AND result = 'pass' AND created_date >= $2 AND created_date < $3
           AND tour_checkpoint_id IS NOT NULL`,
        [site.tour_site_id, r.start, r.end],
      );
      const passedIds = new Set(passed.map((p) => p.tour_checkpoint_id));
      const missed = counted.filter((c) => !passedIds.has(c.tour_checkpoint_id));

      const ins = await this.pool.query<{ tour_round_id: string }>(
        `INSERT INTO app.tour_round_tb (tour_site_id, round_start_date, round_end_date, total, done, missed_checkpoint_ids)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (tour_site_id, round_start_date) DO NOTHING
         RETURNING tour_round_id`,
        [site.tour_site_id, r.start, r.end, counted.length, counted.length - missed.length, missed.map((m) => m.tour_checkpoint_id)],
      );
      if (!ins.rows.length) continue;
      inserted++;

      // แจ้งเฉพาะรอบที่เพิ่งจบ (กันแจ้งย้อนหลังตอน deploy/รีสตาร์ต)
      if (missed.length > 0 && r.end.getTime() > now.getTime() - 10 * 60_000) {
        await this.notifications
          .notify([site.owner_user_id], {
            type: 'tour_missed',
            data: {
              site_name: site.name,
              round_start: r.start.toISOString(),
              round_end: r.end.toISOString(),
              missed_count: missed.length,
              missed_names: missed.slice(0, 5).map((m) => m.name),
            },
            link: `/site/s/${site.tour_site_id}/log?tab=rounds`,
            tag: `tour-missed-${site.tour_site_id}`,
          })
          .catch((err: Error) => this.logger.warn(`notify missed: ${err.message}`));
      }
    }
    return inserted;
  }
}

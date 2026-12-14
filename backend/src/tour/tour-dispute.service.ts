import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';
import { isPgError, PG_UNIQUE_VIOLATION } from '../db/tx.js';
import { NotificationService } from '../push/notification.service.js';
import { iso, type RoundDisputeJson } from './tour.types.js';

/** ยื่นโต้แย้งได้ภายใน 7 วันหลังรอบจบ (กติกา grill 2026-12-14) */
export const DISPUTE_WINDOW_DAYS = 7;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface DisputeRow {
  tour_round_dispute_id: string;
  tour_round_id: string;
  tour_site_id: string;
  disputed_by_name: string;
  reason: string;
  status: 'open' | 'accepted' | 'rejected';
  created_date: Date;
  resolved_date: Date | null;
  resolved_by_name: string | null;
  resolution_note: string | null;
  site_name?: string;
}

interface RoundScopeRow {
  tour_round_id: string;
  tour_site_id: string;
  round_end_date: Date;
  missed_checkpoint_ids: string[];
  site_name: string;
  owner_user_id: string;
  disputer_name: string;
}

/**
 * โต้แย้งจุดพลาด (D-41 · R1-E14a) — เจ้าของ/ผู้ดูแลยื่น · เจ้าของสถานที่ตัดสิน
 * - ไม่แก้/ไม่ลบผลรอบเดิม (ตาราง log เป็น append-only)
 * - รับคำโต้แย้งแล้วติดป้าย "ยืนยันว่าเดินจริง" แต่ยังนับเป็นจุดพลาดใน % ครบรอบ
 */
@Injectable()
export class TourDisputeService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly notifications: NotificationService,
  ) {}

  async create(userId: string, roundId: string, reason: string, now = new Date()): Promise<RoundDisputeJson> {
    if (!/^\d{1,19}$/.test(roundId)) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'round not found');
    const scoped = await this.pool.query<RoundScopeRow>(
      `SELECT r.tour_round_id, r.tour_site_id, r.round_end_date, r.missed_checkpoint_ids,
              s.name AS site_name, s.owner_user_id, u.display_name AS disputer_name
       FROM app.tour_round_tb r
       JOIN app.tour_site_tb s ON s.tour_site_id = r.tour_site_id
       JOIN app.user_tb u ON u.user_id = $2
       WHERE r.tour_round_id = $1 AND s.deleted_date IS NULL
         AND (s.owner_user_id = $2 OR EXISTS (
           SELECT 1 FROM app.tour_site_manager_tb m
           WHERE m.tour_site_id = s.tour_site_id AND m.manager_user_id = $2 AND m.status = 'active'
         ))`,
      [roundId, userId],
    );
    const round = scoped.rows[0];
    if (!round) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'round not found');
    if (!round.missed_checkpoint_ids.length) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'NO_MISSED_POINTS', 'this round has no missed checkpoints');
    }
    if (now.getTime() - new Date(round.round_end_date).getTime() > DISPUTE_WINDOW_DAYS * 24 * 3600_000) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'DISPUTE_WINDOW_CLOSED', 'the dispute window has closed');
    }

    let inserted: { tour_round_dispute_id: string; created_date: Date };
    try {
      const res = await this.pool.query<{ tour_round_dispute_id: string; created_date: Date }>(
        `INSERT INTO app.tour_round_dispute_tb (tour_round_id, tour_site_id, disputed_by, reason)
         VALUES ($1, $2, $3, $4)
         RETURNING tour_round_dispute_id, created_date`,
        [roundId, round.tour_site_id, userId, reason],
      );
      inserted = res.rows[0];
    } catch (err) {
      if (isPgError(err, PG_UNIQUE_VIOLATION)) {
        throw new AppError(HttpStatus.CONFLICT, 'DISPUTE_EXISTS', 'you already disputed this round');
      }
      throw err;
    }

    if (round.owner_user_id !== userId) {
      await this.notifications
        .notify([round.owner_user_id], {
          type: 'tour_dispute',
          data: {
            site_name: round.site_name,
            round_at: round.round_end_date,
            disputed_by: round.disputer_name,
            missed_count: round.missed_checkpoint_ids.length,
            reason,
          },
          link: `/site/s/${round.tour_site_id}/log`,
        })
        .catch(() => undefined);
    }

    return {
      id: inserted.tour_round_dispute_id,
      round_id: String(roundId),
      site_id: round.tour_site_id,
      disputed_by_name: round.disputer_name,
      reason,
      status: 'open',
      created_at: inserted.created_date.toISOString(),
      resolved_at: null,
      resolved_by_name: null,
      resolution_note: null,
    };
  }

  /** เจ้าของสถานที่ตัดสิน — รับ/ปฏิเสธได้ครั้งเดียว */
  async resolve(
    ownerId: string,
    disputeId: string,
    status: 'accepted' | 'rejected',
    note: string | undefined,
  ): Promise<RoundDisputeJson> {
    if (!UUID_RE.test(disputeId)) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'dispute not found');
    const { rows } = await this.pool.query<{
      tour_round_dispute_id: string;
      tour_round_id: string;
      tour_site_id: string;
      disputed_by: string;
      site_name: string;
      round_end_date: Date;
      resolved_date: Date;
      disputed_by_name: string;
      reason: string;
      created_date: Date;
      resolved_by_name: string;
    }>(
      `UPDATE app.tour_round_dispute_tb d
       SET status = $3, resolved_by = $1, resolved_date = now(), resolution_note = $4
       FROM app.tour_site_tb s, app.tour_round_tb r, app.user_tb u, app.user_tb o
       WHERE d.tour_round_dispute_id = $2
         AND s.tour_site_id = d.tour_site_id AND s.owner_user_id = $1 AND s.deleted_date IS NULL
         AND r.tour_round_id = d.tour_round_id
         AND u.user_id = d.disputed_by
         AND o.user_id = $1
         AND d.status = 'open'
       RETURNING d.tour_round_dispute_id, d.tour_round_id, d.tour_site_id, d.disputed_by,
                 s.name AS site_name, r.round_end_date, d.resolved_date, u.display_name AS disputed_by_name,
                 d.reason, d.created_date, o.display_name AS resolved_by_name`,
      [ownerId, disputeId, status, note ?? null],
    );
    const row = rows[0];
    if (!row) {
      const exists = await this.pool.query<{ status: string; is_owner: boolean }>(
        `SELECT d.status, (s.owner_user_id = $1) AS is_owner
         FROM app.tour_round_dispute_tb d
         JOIN app.tour_site_tb s ON s.tour_site_id = d.tour_site_id
         WHERE d.tour_round_dispute_id = $2 AND s.deleted_date IS NULL`,
        [ownerId, disputeId],
      );
      if (!exists.rows[0] || !exists.rows[0].is_owner) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'dispute not found');
      throw new AppError(HttpStatus.CONFLICT, 'DISPUTE_CLOSED', 'this dispute was already resolved');
    }

    // แจ้งผู้ยื่น (เจ้าของหรือผู้ดูแล) พร้อมลิงก์ที่ถูกบทบาท
    const { rows: roleRows } = await this.pool.query<{ is_manager: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM app.user_role_tb WHERE user_id = $1 AND role = 'tour_manager' AND status = 'active'
       ) AS is_manager`,
      [row.disputed_by],
    );
    const link = roleRows[0]?.is_manager ? `/manager/s/${row.tour_site_id}` : `/site/s/${row.tour_site_id}/log`;
    await this.notifications
      .notify([row.disputed_by], {
        type: 'tour_dispute_result',
        data: {
          site_name: row.site_name,
          round_at: row.round_end_date,
          status,
          note: note ?? '',
        },
        link,
      })
      .catch(() => undefined);

    return {
      id: row.tour_round_dispute_id,
      round_id: String(row.tour_round_id),
      site_id: row.tour_site_id,
      disputed_by_name: row.disputed_by_name,
      reason: row.reason,
      status,
      created_at: row.created_date.toISOString(),
      resolved_at: row.resolved_date.toISOString(),
      resolved_by_name: row.resolved_by_name,
      resolution_note: note ?? null,
    };
  }

  /** รายการคำโต้แย้งของสถานที่ (เจ้าของ/ผู้ดูแล) */
  async listForSite(userId: string, siteId: string): Promise<{ data: RoundDisputeJson[] }> {
    if (!UUID_RE.test(siteId)) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'site not found');
    const scope = await this.pool.query(
      `SELECT 1 FROM app.tour_site_tb s
       WHERE s.tour_site_id = $2 AND s.deleted_date IS NULL
         AND (s.owner_user_id = $1 OR EXISTS (
           SELECT 1 FROM app.tour_site_manager_tb m
           WHERE m.tour_site_id = s.tour_site_id AND m.manager_user_id = $1 AND m.status = 'active'
         ))`,
      [userId, siteId],
    );
    if (!scope.rowCount) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'site not found');
    const rows = await this.rowsForSite(siteId);
    return { data: rows };
  }

  /** แอดมินดูทุกเรื่อง (D18) */
  async adminList(status?: 'open' | 'accepted' | 'rejected'): Promise<{ data: RoundDisputeJson[] }> {
    const { rows } = await this.pool.query<DisputeRow & { site_name: string; round_end_date: Date }>(
      `SELECT d.tour_round_dispute_id, d.tour_round_id, d.tour_site_id, u.display_name AS disputed_by_name,
              d.reason, d.status, d.created_date, d.resolved_date,
              ru.display_name AS resolved_by_name, d.resolution_note,
              s.name AS site_name, r.round_end_date
       FROM app.tour_round_dispute_tb d
       JOIN app.tour_site_tb s ON s.tour_site_id = d.tour_site_id
       JOIN app.tour_round_tb r ON r.tour_round_id = d.tour_round_id
       JOIN app.user_tb u ON u.user_id = d.disputed_by
       LEFT JOIN app.user_tb ru ON ru.user_id = d.resolved_by
       WHERE ($1::text IS NULL OR d.status = $1)
       ORDER BY (d.status = 'open') DESC, d.created_date DESC
       LIMIT 200`,
      [status ?? null],
    );
    return { data: rows.map((r) => this.toJson(r)) };
  }

  /** เติมคำโต้แย้งให้รายการรอบในหน้า P06/M02 (query เดียวต่อหน้า) */
  async forRounds(roundIds: string[]): Promise<Map<string, RoundDisputeJson[]>> {
    const map = new Map<string, RoundDisputeJson[]>();
    if (!roundIds.length) return map;
    const { rows } = await this.pool.query<DisputeRow>(
      `SELECT d.tour_round_dispute_id, d.tour_round_id, d.tour_site_id, u.display_name AS disputed_by_name,
              d.reason, d.status, d.created_date, d.resolved_date,
              ru.display_name AS resolved_by_name, d.resolution_note
       FROM app.tour_round_dispute_tb d
       JOIN app.user_tb u ON u.user_id = d.disputed_by
       LEFT JOIN app.user_tb ru ON ru.user_id = d.resolved_by
       WHERE d.tour_round_id = ANY($1::bigint[])
       ORDER BY d.created_date`,
      [roundIds],
    );
    for (const r of rows) {
      const key = String(r.tour_round_id);
      const list = map.get(key) ?? [];
      list.push(this.toJson(r));
      map.set(key, list);
    }
    return map;
  }

  private async rowsForSite(siteId: string): Promise<RoundDisputeJson[]> {
    const { rows } = await this.pool.query<DisputeRow>(
      `SELECT d.tour_round_dispute_id, d.tour_round_id, d.tour_site_id, u.display_name AS disputed_by_name,
              d.reason, d.status, d.created_date, d.resolved_date,
              ru.display_name AS resolved_by_name, d.resolution_note
       FROM app.tour_round_dispute_tb d
       JOIN app.user_tb u ON u.user_id = d.disputed_by
       LEFT JOIN app.user_tb ru ON ru.user_id = d.resolved_by
       WHERE d.tour_site_id = $1
       ORDER BY (d.status = 'open') DESC, d.created_date DESC
       LIMIT 200`,
      [siteId],
    );
    return rows.map((r) => this.toJson(r));
  }

  private toJson(r: DisputeRow): RoundDisputeJson {
    return {
      id: r.tour_round_dispute_id,
      round_id: String(r.tour_round_id),
      site_id: r.tour_site_id,
      disputed_by_name: r.disputed_by_name,
      reason: r.reason,
      status: r.status,
      created_at: iso(r.created_date)!,
      resolved_at: iso(r.resolved_date),
      resolved_by_name: r.resolved_by_name,
      resolution_note: r.resolution_note,
      ...(r.site_name ? { site_name: r.site_name } : {}),
    };
  }
}

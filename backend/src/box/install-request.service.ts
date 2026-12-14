import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';
import { withTx } from '../db/tx.js';
import { NotificationService } from '../push/notification.service.js';

export type InstallStatus = 'pending' | 'contacted' | 'scheduled' | 'done' | 'cancelled';

export interface InstallRequestDto {
  id: string;
  box_id: string | null;
  site_id: string | null;
  quantity: number;
  phone: string;
  note: string | null;
  status: InstallStatus;
  admin_note: string | null;
  created_at: string;
}

interface Row {
  box_install_request_id: string;
  box_id: string | null;
  tour_site_id: string | null;
  quantity: number;
  phone: string;
  note: string | null;
  status: InstallStatus;
  admin_note: string | null;
  created_date: Date;
  requester_user_id: string;
  requester_name?: string;
}

/** คำขอติดตั้งตู้ใหม่ (D-16) — ลูกค้าขอ · แอดมินโทรปิดการขาย · ช่างติดตั้ง/ผูกตู้ */
@Injectable()
export class InstallRequestService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly notifications: NotificationService,
  ) {}

  async create(
    userId: string,
    input: { box_id?: string; site_id?: string; quantity: number; phone: string; note?: string },
  ): Promise<InstallRequestDto> {
    const row = await withTx(this.pool, async (db) => {
      if (input.box_id) {
        const own = await db.query(`SELECT 1 FROM app.box_tb WHERE box_id = $1 AND owner_user_id = $2`, [input.box_id, userId]);
        if (!own.rowCount) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'box not found');
      }
      if (input.site_id) {
        const own = await db.query(`SELECT 1 FROM app.tour_site_tb WHERE tour_site_id = $1 AND owner_user_id = $2 AND deleted_date IS NULL`, [
          input.site_id,
          userId,
        ]);
        if (!own.rowCount) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'site not found');
      }
      const ins = await db.query<Row>(
        `INSERT INTO app.box_install_request_tb (requester_user_id, box_id, tour_site_id, quantity, phone, note)
         VALUES ($1,$2,$3,$4,$5,$6)
         RETURNING *`,
        [userId, input.box_id ?? null, input.site_id ?? null, input.quantity, input.phone, input.note ?? null],
      );
      return ins.rows[0];
    });
    const admins = await this.pool.query<{ user_id: string }>(
      `SELECT r.user_id FROM app.user_role_tb r JOIN app.user_tb u ON u.user_id = r.user_id
       WHERE r.role = 'admin' AND r.status = 'active' AND u.status = 'active' AND u.deleted_date IS NULL`,
    );
    const requester = await this.pool.query<{ display_name: string }>(`SELECT display_name FROM app.user_tb WHERE user_id = $1`, [userId]);
    await this.notifications
      .notify(
        admins.rows.map((a) => a.user_id),
        {
          type: 'install_request',
          data: { requester_name: requester.rows[0]?.display_name ?? '', quantity: row.quantity, phone: row.phone },
          link: '/admin/technician-requests?tab=install',
        },
      )
      .catch(() => undefined);
    return this.toJson(row);
  }

  async listMine(userId: string): Promise<InstallRequestDto[]> {
    const { rows } = await this.pool.query<Row>(
      `SELECT * FROM app.box_install_request_tb WHERE requester_user_id = $1 ORDER BY created_date DESC LIMIT 20`,
      [userId],
    );
    return rows.map((r) => this.toJson(r));
  }

  async adminList(status?: InstallStatus): Promise<InstallRequestDto[]> {
    const { rows } = await this.pool.query<Row & { requester_name: string }>(
      `SELECT r.*, u.display_name AS requester_name
       FROM app.box_install_request_tb r JOIN app.user_tb u ON u.user_id = r.requester_user_id
       WHERE ($1::text IS NULL OR r.status = $1)
       ORDER BY (r.status = 'pending') DESC, r.created_date DESC LIMIT 200`,
      [status ?? null],
    );
    return rows.map((r) => this.toJson(r));
  }

  async update(
    adminId: string,
    id: string,
    input: { status: InstallStatus; admin_note?: string; technician_user_id?: string | null },
  ): Promise<InstallRequestDto> {
    const { rows } = await this.pool.query<Row>(
      `UPDATE app.box_install_request_tb
       SET status = $2, admin_note = $3, technician_user_id = $4
       WHERE box_install_request_id = $1
       RETURNING *`,
      [id, input.status, input.admin_note ?? null, input.technician_user_id ?? null],
    );
    const row = rows[0];
    if (!row) throw new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'install request not found');
    await this.notifications
      .notify([row.requester_user_id], {
        type: 'install_result',
        data: { status: row.status, note: row.admin_note ?? '' },
        link: '/home/settings/technician',
      })
      .catch(() => undefined);
    void adminId;
    return this.toJson(row);
  }

  private toJson(r: Row): InstallRequestDto {
    return {
      id: r.box_install_request_id,
      box_id: r.box_id,
      site_id: r.tour_site_id,
      quantity: r.quantity,
      phone: r.phone,
      note: r.note,
      status: r.status,
      admin_note: r.admin_note,
      created_at: r.created_date.toISOString(),
    };
  }
}

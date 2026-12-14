import { HttpStatus } from '@nestjs/common';
import { AppError } from '../common/http-exception.filter.js';
import type { Db } from '../db/tx.js';
import type { RouteRow, SiteRow } from './tour.types.js';

/**
 * เส้นทางหลัก ("ทุกจุด") ของสถานที่ — สร้างให้ถ้ายังไม่มี (D-17a)
 * ใช้กับสถานที่รุ่นก่อน migration หรือแถวที่สร้างตรงในฐานข้อมูล (เทสต์/เครื่องมือ)
 */
export async function ensureDefaultRoute(db: Db, site: SiteRow): Promise<RouteRow> {
  const { rows } = await db.query<RouteRow>(
    `SELECT * FROM app.tour_route_tb WHERE tour_site_id = $1 AND is_default AND deleted_date IS NULL`,
    [site.tour_site_id],
  );
  if (rows[0]) return rows[0];

  const ins = await db.query<RouteRow>(
    `INSERT INTO app.tour_route_tb
       (tour_site_id, name, round_days, round_every_min, round_from, round_to, schedule_changed_date, is_default)
     SELECT tour_site_id, 'ทุกจุด', round_days, round_every_min, round_from, round_to, schedule_changed_date, true
     FROM app.tour_site_tb WHERE tour_site_id = $1
     ON CONFLICT (tour_site_id) WHERE is_default AND deleted_date IS NULL DO NOTHING
     RETURNING *`,
    [site.tour_site_id],
  );
  if (!ins.rows[0]) {
    const again = await db.query<RouteRow>(
      `SELECT * FROM app.tour_route_tb WHERE tour_site_id = $1 AND is_default AND deleted_date IS NULL`,
      [site.tour_site_id],
    );
    if (!again.rows[0]) throw new AppError(HttpStatus.CONFLICT, 'ROUTE_DEFAULT_MISSING', 'default route is missing');
    return again.rows[0];
  }

  await db.query(
    `INSERT INTO app.tour_route_checkpoint_tb (tour_route_id, tour_checkpoint_id)
     SELECT $1, tour_checkpoint_id FROM app.tour_checkpoint_tb
     WHERE tour_site_id = $2 AND deleted_date IS NULL
     ON CONFLICT DO NOTHING`,
    [ins.rows[0].tour_route_id, site.tour_site_id],
  );
  return ins.rows[0];
}

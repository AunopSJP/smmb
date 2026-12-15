import type { Db } from '../db/tx.js';

/**
 * เงื่อนไข "ยามได้รับมอบหมายสถานที่นี้" — ใช้ SQL เดียวกันทุกที่ (สเปก §3.2)
 * $1 = user_id, $2 = site_id
 */
export const ASSIGNED_SITE_SQL = `
  EXISTS (
    SELECT 1 FROM app.tour_site_guard_tb sg
    JOIN app.tour_site_tb s ON s.tour_site_id = sg.tour_site_id AND s.deleted_date IS NULL
    JOIN app.tour_guard_tb g ON g.owner_user_id = s.owner_user_id
      AND g.guard_user_id = sg.guard_user_id AND g.status = 'active'
    WHERE sg.tour_site_id = $2 AND sg.guard_user_id = $1
  )`;

export async function isAssigned(db: Db, userId: string, siteId: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(`SELECT ${ASSIGNED_SITE_SQL} AS ok`, [userId, siteId]);
  return rows[0]?.ok === true;
}

export async function isOwner(db: Db, userId: string, siteId: string): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM app.tour_site_tb WHERE tour_site_id = $2 AND owner_user_id = $1 AND deleted_date IS NULL`,
    [userId, siteId],
  );
  return rows.length > 0;
}

/**
 * สถานที่ที่ยามเห็น — ต้องมีทั้งแถวมอบหมาย และความสัมพันธ์กับเจ้าของยัง active
 * $1 = user_id
 */
export const GUARD_SITES_SQL = `
  SELECT s.*, o.display_name AS owner_name FROM app.tour_site_tb s
  JOIN app.user_tb o ON o.user_id = s.owner_user_id
  WHERE s.deleted_date IS NULL AND EXISTS (
    SELECT 1 FROM app.tour_site_guard_tb sg
    JOIN app.tour_guard_tb g ON g.owner_user_id = s.owner_user_id
      AND g.guard_user_id = sg.guard_user_id AND g.status = 'active'
    WHERE sg.tour_site_id = s.tour_site_id AND sg.guard_user_id = $1
  )`;

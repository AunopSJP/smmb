import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';

export interface TourLimits {
  sites: number;
  checkpoints: number;
  guards: number;
  routes: number;
  history_days: number;
}

export interface TourPlanInfo {
  plan_code: string;
  name: string;
  limits: TourLimits;
  features: Record<string, number | boolean>;
  /** ฟีเจอร์ที่แพ็กนี้ไม่รวม (แสดง 🔒) */
  locked: string[];
}

/** ค่าเริ่มต้นของแพ็กจุดตรวจฟรี (D-14) — ใช้เมื่อไม่พบแพ็ก active */
export const TOUR_FREE_LIMITS: TourLimits = { sites: 1, checkpoints: 30, guards: 5, routes: 1, history_days: 30 };

const num = (features: Record<string, unknown>, key: keyof TourLimits, fallback: number): number => {
  const v = Number(features[key]);
  return Number.isFinite(v) && v >= 0 ? Math.trunc(v) : fallback;
};

/**
 * แพ็กเกจจุดตรวจ: อ่านเพดานจาก `plan_tb.features` และบังคับที่ server (D-05 · D-06 · D-14 · R1-F2)
 * - 0 ใน guards/routes = ไม่จำกัด
 * - จำกัดแค่ "ความลึกของการดูผล" ไม่จำกัดการสแกน/ปิดรอบ
 */
@Injectable()
export class TourPlanService {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  /** แพ็ก tour ปัจจุบันของบัญชี (fallback = ฟรี) */
  async info(userId: string): Promise<TourPlanInfo> {
    const { rows } = await this.pool.query<{
      plan_code: string;
      name_th: string;
      name_en: string;
      features: Record<string, number | boolean>;
      lang: string | null;
    }>(
      `SELECT p.plan_code, p.name_th, p.name_en, p.features, u.prefs->>'lang' AS lang
       FROM app.user_plan_tb up
       JOIN app.plan_tb p ON p.plan_code = up.plan_code
       JOIN app.user_tb u ON u.user_id = up.user_id
       WHERE up.user_id = $1 AND up.product = 'tour' AND tstzrange(up.start_date, up.end_date) @> now()
       ORDER BY up.start_date DESC LIMIT 1`,
      [userId],
    );
    const r = rows[0];
    const features = (r?.features ?? {}) as Record<string, number | boolean>;
    const limits: TourLimits = {
      sites: num(features, 'sites', TOUR_FREE_LIMITS.sites),
      checkpoints: num(features, 'checkpoints', TOUR_FREE_LIMITS.checkpoints),
      guards: num(features, 'guards', TOUR_FREE_LIMITS.guards),
      routes: num(features, 'routes', TOUR_FREE_LIMITS.routes),
      history_days: Math.max(1, num(features, 'history_days', TOUR_FREE_LIMITS.history_days)),
    };
    const locked = Object.entries(features)
      .filter(([, v]) => v === false)
      .map(([k]) => k);
    return {
      plan_code: r?.plan_code ?? '',
      name: r ? (r.lang === 'en' ? r.name_en : r.name_th) : 'ฟรี',
      limits,
      features,
      locked,
    };
  }

  async limits(userId: string): Promise<TourLimits> {
    return (await this.info(userId)).limits;
  }

  async historyDays(userId: string): Promise<number> {
    return (await this.limits(userId)).history_days;
  }

  /** ฟีเจอร์ Pro ที่ยังไม่รวมในแพ็ก → 403 (client แสดง 🔒) */
  async requireFeature(userId: string, feature: string): Promise<void> {
    const info = await this.info(userId);
    if (info.features[feature] !== false) return;
    throw new AppError(HttpStatus.FORBIDDEN, 'PLAN_FEATURE_REQUIRED', 'this feature needs a higher plan', { feature });
  }

  async assertCanAddSite(userId: string): Promise<void> {
    const { limits } = await this.info(userId);
    if (!limits.sites) return;
    const { rows } = await this.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.tour_site_tb WHERE owner_user_id = $1 AND deleted_date IS NULL`,
      [userId],
    );
    if (rows[0].n >= limits.sites) {
      throw new AppError(HttpStatus.CONFLICT, 'PLAN_LIMIT_SITES', 'plan site limit reached', { limit: limits.sites, current: rows[0].n });
    }
  }

  async assertCanAddCheckpoint(userId: string, siteId: string): Promise<void> {
    const { limits } = await this.info(userId);
    if (!limits.checkpoints) return;
    const { rows } = await this.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.tour_checkpoint_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
      [siteId],
    );
    if (rows[0].n >= limits.checkpoints) {
      throw new AppError(HttpStatus.CONFLICT, 'PLAN_LIMIT_CHECKPOINTS', 'plan checkpoint limit reached', {
        limit: limits.checkpoints,
        current: rows[0].n,
      });
    }
  }

  async assertCanAddRoute(userId: string, siteId: string): Promise<void> {
    const { limits } = await this.info(userId);
    if (!limits.routes) return;
    const { rows } = await this.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM app.tour_route_tb WHERE tour_site_id = $1 AND deleted_date IS NULL`,
      [siteId],
    );
    if (rows[0].n >= limits.routes) {
      throw new AppError(HttpStatus.CONFLICT, 'PLAN_LIMIT_ROUTES', 'plan route limit reached', { limit: limits.routes, current: rows[0].n });
    }
  }

  /** เพดานยาม: นับยาม active + คำชวนที่ยัง pending (กันเชิญเกิน) */
  async assertCanAddGuard(userId: string): Promise<void> {
    const { limits } = await this.info(userId);
    if (!limits.guards) return;
    const { rows } = await this.pool.query<{ n: number }>(
      `SELECT (
         (SELECT count(*) FROM app.tour_guard_tb WHERE owner_user_id = $1 AND status = 'active') +
         (SELECT count(*) FROM app.tour_guard_invite_tb
          WHERE owner_user_id = $1 AND status = 'pending' AND expires_date > now())
       )::int AS n`,
      [userId],
    );
    if (rows[0].n >= limits.guards) {
      throw new AppError(HttpStatus.CONFLICT, 'PLAN_LIMIT_GUARDS', 'plan guard limit reached', { limit: limits.guards, current: rows[0].n });
    }
  }
}

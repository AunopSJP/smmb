import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import pg from 'pg';
import { AuditService } from '../common/audit.service.js';
import { PG_POOL } from '../db/db.module.js';
import { withTx } from '../db/tx.js';

const PLAN_CODE = /^[a-z][a-z0-9_]{1,30}$/;
const DEFAULT_PLAN_LOCK = 'smmb_default_plan';
const PLAN_TIME_ZONE = 'Asia/Bangkok';

export type AdminPlanProduct = 'box' | 'tour';

export interface AdminPlanDto {
  code: string;
  product: AdminPlanProduct;
  name_th: string;
  name_en: string;
  price_note: string | null;
  features: Record<string, number | boolean>;
  is_default: boolean;
  is_active: boolean;
  is_self_serve: boolean;
  price_amount: number;
  billing_period: 'month' | 'year' | null;
  owners_count: number;
}

/** feature ที่ระบบรู้จัก (เพิ่ม key ใหม่ต้องบังคับใช้จริงใน service ที่เกี่ยวข้อง) — enforcement อยู่ที่ R1-F2 */
export const PLAN_FEATURE_KEYS = [
  // ตู้
  'history_days',
  'family_members',
  'summary_monthly',
  'pdf',
  // จุดตรวจ (tour)
  'sites',
  'checkpoints',
  'guards',
  'routes',
  'trend_days',
  'daily_digest',
  'owner_viewer',
  'guard_report',
] as const;

export interface UserPlanDto {
  id: string;
  user_id: string;
  product: AdminPlanProduct;
  plan_code: string;
  starts_at: string;
  ends_at: string | null;
  note: string | null;
  set_by: string | null;
}

interface PlanRow extends Omit<AdminPlanDto, 'owners_count'> {
  owners_count: number;
}

@Injectable()
export class AdminPlanService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<AdminPlanDto[]> {
    const { rows } = await this.pool.query<PlanRow>(
      `SELECT p.plan_code AS code, p.product, p.name_th, p.name_en, p.price_note, p.features, p.is_default, p.is_active,
              p.is_self_serve, p.price_amount, p.billing_period,
              count(DISTINCT up.user_id) FILTER (WHERE tstzrange(up.start_date, up.end_date) @> now())::int AS owners_count
       FROM app.plan_tb p
       LEFT JOIN app.user_plan_tb up ON up.plan_code = p.plan_code
       GROUP BY p.plan_code, p.product
       ORDER BY p.product, p.sort_order, p.plan_code`,
    );
    return rows;
  }

  async create(input: { code: string; name_th: string; name_en: string; price_note?: string; product?: AdminPlanProduct }): Promise<AdminPlanDto> {
    const code = input.code.trim().toLowerCase();
    const nameTh = input.name_th.trim();
    const nameEn = input.name_en.trim();
    const product: AdminPlanProduct = input.product === 'tour' ? 'tour' : 'box';
    if (!PLAN_CODE.test(code)) throw new ConflictException({ code: 'PLAN_CODE_INVALID' });
    if (!nameTh || !nameEn) throw new ConflictException({ code: 'PLAN_NAME_REQUIRED' });
    try {
      await this.pool.query(
        `INSERT INTO app.plan_tb (plan_code, name_th, name_en, price_note, product, sort_order)
         VALUES ($1, $2, $3, $4, $5, (SELECT coalesce(max(sort_order), -1) + 1 FROM app.plan_tb WHERE product = $5))`,
        [code, nameTh, nameEn, input.price_note?.trim() || null, product],
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException({ code: 'PLAN_CODE_TAKEN' });
      throw error;
    }
    const plan = (await this.list()).find((item) => item.code === code);
    if (!plan) throw new NotFoundException();
    return plan;
  }

  async update(
    code: string,
    input: {
      is_default?: boolean;
      is_active?: boolean;
      is_self_serve?: boolean;
      name_th?: string;
      name_en?: string;
      price_note?: string | null;
      price_amount?: number;
      billing_period?: 'month' | 'year' | null;
      features?: Record<string, number | boolean>;
    },
    adminId?: string,
  ): Promise<AdminPlanDto> {
    await withTx(this.pool, async (db) => {
      await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [DEFAULT_PLAN_LOCK]);
      const { rows } = await db.query<{
        is_active: boolean;
        is_default: boolean;
        price_amount: number;
        billing_period: 'month' | 'year' | null;
        product: AdminPlanProduct;
      }>(
        `SELECT is_active, is_default, price_amount, billing_period, product FROM app.plan_tb WHERE plan_code = $1 FOR UPDATE`,
        [code],
      );
      const current = rows[0];
      if (!current) throw new NotFoundException();
      if (input.is_default === true && input.is_active === false) {
        throw new ConflictException({ code: 'PLAN_DEFAULT_MUST_BE_ACTIVE' });
      }
      if (input.is_default === true) {
        // default มีได้ผลิตภัณฑ์ละ 1 — ไม่กระทบ default ของอีกผลิตภัณฑ์
        await db.query(`UPDATE app.plan_tb SET is_default = false WHERE is_default = true AND product = $2 AND plan_code <> $1`, [code, current.product]);
        await db.query(`UPDATE app.plan_tb SET is_default = true, is_active = true WHERE plan_code = $1`, [code]);
      } else if (input.is_active === false) {
        if (current.is_default) throw new ConflictException({ code: 'PLAN_DEFAULT_MUST_BE_ACTIVE' });
        await db.query(`UPDATE app.plan_tb SET is_active = false WHERE plan_code = $1`, [code]);
      } else if (input.is_active === true) {
        await db.query(`UPDATE app.plan_tb SET is_active = true WHERE plan_code = $1`, [code]);
      } else if (input.is_default === false && current.is_default) {
        throw new ConflictException({ code: 'PLAN_DEFAULT_REQUIRED' });
      }
      // รายละเอียด (ชื่อ/ราคา) — อยู่ใน transaction เดียวกัน ถ้าเปลี่ยนสถานะไม่ผ่านจะไม่บันทึกอะไรเลย
      if ((input.name_th !== undefined && !input.name_th.trim()) || (input.name_en !== undefined && !input.name_en.trim())) {
        throw new ConflictException({ code: 'PLAN_NAME_REQUIRED' });
      }
      const sets: string[] = [];
      const args: unknown[] = [code];
      const set = (column: string, value: unknown): void => {
        args.push(value);
        sets.push(`${column} = $${args.length}`);
      };
      if (input.name_th !== undefined) set('name_th', input.name_th.trim());
      if (input.name_en !== undefined) set('name_en', input.name_en.trim());
      if (input.price_note !== undefined) set('price_note', input.price_note?.trim() || null);
      if (input.is_self_serve !== undefined) set('is_self_serve', input.is_self_serve);
      if (input.price_amount !== undefined) set('price_amount', input.price_amount);
      if (input.billing_period !== undefined) set('billing_period', input.billing_period);
      if (input.features !== undefined) set('features', JSON.stringify(validateFeatures(input.features)));
      // ราคา/รอบบิลต้องมาคู่กัน — ใช้ค่าที่จะบันทึกจริง (ค่าใหม่หรือค่าเดิม)
      const price = input.price_amount ?? current.price_amount;
      const period = input.billing_period !== undefined ? input.billing_period : current.billing_period;
      if ((price === 0) !== (period === null)) {
        throw new ConflictException({ code: 'PLAN_BILLING_PAIR_INVALID' });
      }
      if (sets.length) await db.query(`UPDATE app.plan_tb SET ${sets.join(', ')} WHERE plan_code = $1`, args);
    });
    if (adminId) {
      const fields = Object.keys(input).filter((k) => (input as Record<string, unknown>)[k] !== undefined);
      await this.audit.log(adminId, 'plan.update', 'plan', code, { fields });
    }
    const plan = (await this.list()).find((item) => item.code === code);
    if (!plan) throw new NotFoundException();
    return plan;
  }

  async userHistory(userId: string): Promise<UserPlanDto[]> {
    await this.assertPlanHolder(userId, this.pool);
    const { rows } = await this.pool.query<UserPlanDto>(
      `SELECT up.user_plan_id::text AS id, up.user_id, up.product, up.plan_code,
              to_char((up.start_date AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS starts_at,
              CASE WHEN up.end_date IS NULL THEN NULL
                   ELSE to_char(((up.end_date AT TIME ZONE $2)::date - 1), 'YYYY-MM-DD') END AS ends_at,
              up.note, setter.display_name AS set_by
       FROM app.user_plan_tb up
       LEFT JOIN app.user_tb setter ON setter.user_id = up.set_by
       WHERE up.user_id = $1
       ORDER BY up.product, up.start_date DESC, up.user_plan_id DESC`,
      [userId, PLAN_TIME_ZONE],
    );
    return rows;
  }

  async setUserPlan(
    adminId: string,
    userId: string,
    input: { plan_code: string; ends_at?: string; note?: string },
  ): Promise<UserPlanDto[]> {
    let productOut: AdminPlanProduct = 'box';
    try {
      await withTx(this.pool, async (db) => {
        const { rows: planRows } = await db.query<{ is_active: boolean; product: AdminPlanProduct }>(
          `SELECT is_active, product FROM app.plan_tb WHERE plan_code = $1 FOR SHARE`,
          [input.plan_code],
        );
        if (!planRows[0]) throw new NotFoundException();
        if (!planRows[0].is_active) throw new BadRequestException({ code: 'PLAN_INACTIVE' });
        const product = planRows[0].product;
        productOut = product;
        await this.assertPlanHolder(userId, db, true, product);
        if (input.ends_at) {
          const { rows: dates } = await db.query<{ is_future: boolean }>(
            `SELECT $1::date > (now() AT TIME ZONE $2)::date AS is_future`,
            [input.ends_at, PLAN_TIME_ZONE],
          );
          if (!dates[0]?.is_future) throw new BadRequestException({ code: 'PLAN_END_MUST_BE_FUTURE' });
        }

        const { rows: current } = await db.query<{ user_plan_id: string }>(
          `SELECT user_plan_id FROM app.user_plan_tb
           WHERE user_id = $1 AND product = $2 AND tstzrange(start_date, end_date) @> now() FOR UPDATE`,
          [userId, product],
        );
        if (current[0]) {
          await db.query(`UPDATE app.user_plan_tb SET end_date = now() WHERE user_plan_id = $1`, [current[0].user_plan_id]);
        }
        await db.query(
          `INSERT INTO app.user_plan_tb (user_id, plan_code, product, start_date, end_date, set_by, note)
           VALUES ($1, $2, $3, now(), CASE WHEN $4::date IS NULL THEN NULL ELSE (($4::date + 1)::timestamp AT TIME ZONE $5) END, $6, $7)`,
          [userId, input.plan_code, product, input.ends_at ?? null, PLAN_TIME_ZONE, adminId, input.note?.trim() || null],
        );
        await db.query(
          `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields)
           VALUES ($1, 'user', $2, '{plan}')`,
          [adminId, userId],
        );
      });
    } catch (error) {
      if (isExclusionViolation(error)) throw new ConflictException({ code: 'PLAN_OVERLAP' });
      throw error;
    }
    await this.audit.log(adminId, 'user.plan.set', 'user', userId, {
      plan_code: input.plan_code,
      product: productOut,
      ends_at: input.ends_at ?? null,
      note: input.note?.trim() || null,
    });
    return this.userHistory(userId);
  }

  private async assertPlanHolder(
    userId: string,
    db: pg.Pool | pg.PoolClient,
    lock = false,
    product?: AdminPlanProduct,
  ): Promise<void> {
    const lockClause = lock ? ' FOR UPDATE OF u' : '';
    const roleClause = product ? `AND r.role = $2` : `AND r.role IN ('owner', 'site_owner')`;
    const params: unknown[] = product ? [userId, product === 'tour' ? 'site_owner' : 'owner'] : [userId];
    const { rows } = await db.query<{ user_id: string }>(
      `SELECT u.user_id FROM app.user_tb u
       WHERE u.user_id = $1 AND u.deleted_date IS NULL
         AND EXISTS (SELECT 1 FROM app.user_role_tb r WHERE r.user_id = u.user_id ${roleClause})${lockClause}`,
      params,
    );
    if (!rows[0]) throw new BadRequestException({ code: 'NOT_OWNER' });
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
}

function isExclusionViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23P01';
}

/** ตรวจ feature ที่แอดมินแก้: รับเฉพาะ key ที่ระบบรู้จัก และค่าตัวเลข/บูลีนที่สมเหตุสมผล */
function validateFeatures(input: Record<string, number | boolean>): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {};
  for (const [key, value] of Object.entries(input ?? {})) {
    if (!(PLAN_FEATURE_KEYS as readonly string[]).includes(key)) {
      throw new ConflictException({ code: 'PLAN_FEATURES_INVALID' });
    }
    if (typeof value === 'boolean') {
      out[key] = value;
    } else if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100_000) {
      out[key] = Math.round(value);
    } else {
      throw new ConflictException({ code: 'PLAN_FEATURES_INVALID' });
    }
  }
  return out;
}

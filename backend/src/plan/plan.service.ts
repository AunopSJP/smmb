import { HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import pg from 'pg';
import { AuditService } from '../common/audit.service.js';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';
import { withTx, type Db } from '../db/tx.js';
import { MeService, type PlanInfo, type PlanProduct } from '../auth/me.service.js';
import { NotificationService } from '../push/notification.service.js';

export const SLIP_MAX_BYTES = 2_000_000;
export type SlipMime = 'image/jpeg' | 'image/png' | 'image/webp';

/** ตรวจหัวไฟล์จริง (ไม่เชื่อ Content-Type) */
export function sniffSlip(buf: Buffer): SlipMime | null {
  if (buf.length > 2 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export interface PaymentInfo {
  bank: string;
  account_no: string;
  account_name: string;
  promptpay: string;
  note: string;
}

export const EMPTY_PAYMENT: PaymentInfo = { bank: '', account_no: '', account_name: '', promptpay: '', note: '' };

export interface PlanOption {
  code: string;
  product: PlanProduct;
  name: string;
  price_note: string | null;
  price_amount: number;
  billing_period: 'month' | 'year' | null;
  features: Record<string, number | boolean>;
  is_current: boolean;
}

export interface PlanRequestRow {
  id: string;
  user_id: string;
  user_name: string;
  user_phone: string;
  product: PlanProduct;
  from_plan_code: string | null;
  to_plan_code: string;
  to_plan_name: string;
  price_amount: number;
  billing_period: 'month' | 'year';
  status: string;
  reason: string | null;
  has_slip: boolean;
  created_at: string;
  decided_at: string | null;
}

/** บทบาทที่ถือแพ็กของผลิตภัณฑ์นั้น ๆ (D-05) */
const PRODUCT_ROLE: Record<PlanProduct, 'owner' | 'site_owner'> = {
  box: 'owner',
  tour: 'site_owner',
};

/** ลิงก์ปลายทางเมื่อแพ็กหมดอายุ — tour ยังไม่มีหน้าจอแพ็กของตัวเอง (ระลอก 1) */
const planLink = (product: PlanProduct) => (product === 'tour' ? '/site' : '/home/settings/plan');

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

@Injectable()
export class PlanService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly me: MeService,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  // ── เจ้าของบ้าน ──────────────────────────────────────────────────────────

  async options(userId: string, product: PlanProduct = 'box'): Promise<{ current: PlanInfo; data: PlanOption[]; payment: PaymentInfo | null }> {
    await this.assertProductRole(this.pool, userId, product);
    const current = await this.me.plan(userId, product);
    const { rows } = await this.pool.query<{
      plan_code: string;
      product: PlanProduct;
      name_th: string;
      name_en: string;
      features: Record<string, number | boolean>;
      price_note: string | null;
      price_amount: number;
      billing_period: 'month' | 'year' | null;
      lang: string | null;
    }>(
      `SELECT p.plan_code, p.product, p.name_th, p.name_en, p.features, p.price_note, p.price_amount, p.billing_period,
              u.prefs->>'lang' AS lang
       FROM app.plan_tb p CROSS JOIN app.user_tb u
       WHERE u.user_id = $1 AND p.product = $2 AND p.is_active AND p.is_self_serve
       ORDER BY p.sort_order, p.plan_code`,
      [userId, product],
    );
    const data = rows.map<PlanOption>((r) => ({
      code: r.plan_code,
      product: r.product,
      name: r.lang === 'en' ? r.name_en : r.name_th,
      price_note: r.price_note,
      price_amount: r.price_amount,
      billing_period: r.billing_period,
      features: r.features,
      is_current: r.plan_code === current.code,
    }));
    const needsPayment = data.some((p) => p.price_amount > 0);
    return { current, data, payment: needsPayment ? await this.paymentInfo() : null };
  }

  /** เปลี่ยนเป็นแพ็กฟรี — มีผลทันที */
  async switchFree(userId: string, planCode: string): Promise<PlanInfo> {
    const out = await withTx(this.pool, async (db) => {
      const plan = await this.planOf(db, planCode);
      if (!plan || !plan.is_active || !plan.is_self_serve) throw new AppError(HttpStatus.CONFLICT, 'PLAN_NOT_SELECTABLE', 'plan is not available');
      if (plan.price_amount > 0) throw new AppError(HttpStatus.CONFLICT, 'PAYMENT_REQUIRED', 'this plan needs payment');
      await this.lockUserForProduct(db, userId, plan.product);
      const current = await this.currentPlan(db, userId, plan.product);
      if (current?.plan_code === planCode) throw new AppError(HttpStatus.CONFLICT, 'PLAN_ALREADY_ACTIVE', 'this plan is already active');
      const at = new Date();
      await this.closeCurrent(db, userId, plan.product, at);
      await db.query(
        `INSERT INTO app.user_plan_tb (user_id, plan_code, product, start_date, set_by) VALUES ($1,$2,$3,$4,$1)`,
        [userId, planCode, plan.product, at],
      );
      return plan.product;
    });
    await this.audit.log(userId, 'plan.switch', 'plan', planCode, { self_serve: true });
    return this.me.plan(userId, out);
  }

  /** แพ็กเสียเงิน: สร้างคำขอ + คืนข้อมูลโอน (ยังไม่เปลี่ยนแพ็ก) */
  async requestChange(userId: string, planCode: string): Promise<{ request: PlanRequestRow; payment: PaymentInfo }> {
    const out = await withTx(this.pool, async (db) => {
      const plan = await this.planOf(db, planCode);
      if (!plan || !plan.is_active || !plan.is_self_serve) throw new AppError(HttpStatus.CONFLICT, 'PLAN_NOT_SELECTABLE', 'plan is not available');
      if (plan.price_amount <= 0 || !plan.billing_period) throw new AppError(HttpStatus.CONFLICT, 'PLAN_IS_FREE', 'use the switch endpoint for free plans');
      await this.lockUserForProduct(db, userId, plan.product);
      const open = await db.query(
        `SELECT 1 FROM app.plan_change_request_tb WHERE user_id = $1 AND product = $2 AND status IN ('pending_payment','pending_review')`,
        [userId, plan.product],
      );
      if (open.rowCount) throw new AppError(HttpStatus.CONFLICT, 'PLAN_REQUEST_PENDING', 'a plan request is already waiting');
      const current = await this.currentPlan(db, userId, plan.product);
      const { rows } = await db.query<{ plan_change_request_id: string }>(
        `INSERT INTO app.plan_change_request_tb
           (user_id, product, from_plan_code, to_plan_code, price_amount, billing_period)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING plan_change_request_id`,
        [userId, plan.product, current?.plan_code ?? null, planCode, plan.price_amount, plan.billing_period],
      );
      return rows[0].plan_change_request_id;
    });
    const request = await this.requestJson(this.pool, out, userId);
    return { request, payment: await this.paymentInfo() };
  }

  async uploadSlip(userId: string, requestId: string, buf: Buffer): Promise<PlanRequestRow> {
    if (!buf.length || buf.length > SLIP_MAX_BYTES) {
      throw new AppError(HttpStatus.BAD_REQUEST, 'SLIP_INVALID', 'slip must be a JPEG/PNG/WebP image up to 2 MB');
    }
    const mime = sniffSlip(buf);
    if (!mime) throw new AppError(HttpStatus.BAD_REQUEST, 'SLIP_INVALID', 'slip must be a JPEG/PNG/WebP image up to 2 MB');

    await withTx(this.pool, async (db) => {
      const { rows } = await db.query<{ status: string; user_id: string }>(
        `SELECT status, user_id FROM app.plan_change_request_tb WHERE plan_change_request_id = $1 FOR UPDATE`,
        [requestId],
      );
      const r = rows[0];
      if (!r || r.user_id !== userId) throw new NotFoundException();
      if (r.status !== 'pending_payment' && r.status !== 'pending_review') {
        throw new AppError(HttpStatus.CONFLICT, 'PLAN_REQUEST_NOT_PENDING', 'request is not waiting for a slip');
      }
      await db.query(
        `INSERT INTO app.plan_payment_slip_tb (plan_change_request_id, mime, size, image, uploaded_by)
         VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (plan_change_request_id) DO UPDATE SET
           mime = EXCLUDED.mime, size = EXCLUDED.size, image = EXCLUDED.image,
           uploaded_by = EXCLUDED.uploaded_by, updated_date = now()`,
        [requestId, mime, buf.length, buf, userId],
      );
      await db.query(`UPDATE app.plan_change_request_tb SET status = 'pending_review' WHERE plan_change_request_id = $1`, [requestId]);
    });
    await this.notifyAdmins(requestId);
    return this.requestJson(this.pool, requestId, userId);
  }

  async myRequests(userId: string, product?: PlanProduct): Promise<PlanRequestRow[]> {
    const { rows } = await this.pool.query<{ plan_change_request_id: string }>(
      `SELECT plan_change_request_id FROM app.plan_change_request_tb
       WHERE user_id = $1 AND ($2::text IS NULL OR product = $2)
       ORDER BY created_date DESC LIMIT 20`,
      [userId, product ?? null],
    );
    return Promise.all(rows.map((r) => this.requestJson(this.pool, r.plan_change_request_id, userId)));
  }

  async mySlip(userId: string, requestId: string): Promise<{ mime: string; image: Buffer }> {
    const { rows } = await this.pool.query<{ mime: string; image: Buffer }>(
      `SELECT s.mime, s.image FROM app.plan_payment_slip_tb s
       JOIN app.plan_change_request_tb r ON r.plan_change_request_id = s.plan_change_request_id
       WHERE s.plan_change_request_id = $1 AND r.user_id = $2`,
      [requestId, userId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  async cancel(userId: string, requestId: string): Promise<{ ok: true }> {
    const { rowCount } = await this.pool.query(
      `UPDATE app.plan_change_request_tb SET status = 'cancelled', decided_date = now()
       WHERE plan_change_request_id = $1 AND user_id = $2 AND status IN ('pending_payment','pending_review')`,
      [requestId, userId],
    );
    if (!rowCount) throw new NotFoundException();
    return { ok: true };
  }

  // ── แอดมิน ───────────────────────────────────────────────────────────────

  async paymentInfo(): Promise<PaymentInfo> {
    const { rows } = await this.pool.query<{ value: PaymentInfo | string }>(
      `SELECT value FROM app.setting_tb WHERE setting_key = 'payment_info'`,
    );
    const raw = rows[0]?.value;
    const parsed = typeof raw === 'string' ? (JSON.parse(raw) as Partial<PaymentInfo>) : (raw ?? {});
    return { ...EMPTY_PAYMENT, ...parsed };
  }

  async setPaymentInfo(adminId: string, info: Partial<PaymentInfo>): Promise<PaymentInfo> {
    const value: PaymentInfo = {
      bank: String(info.bank ?? '').trim().slice(0, 80),
      account_no: String(info.account_no ?? '').trim().slice(0, 40),
      account_name: String(info.account_name ?? '').trim().slice(0, 80),
      promptpay: String(info.promptpay ?? '').trim().slice(0, 40),
      note: String(info.note ?? '').trim().slice(0, 300),
    };
    await this.pool.query(
      `INSERT INTO app.setting_tb (setting_key, value, updated_by) VALUES ('payment_info', $1, $2)
       ON CONFLICT (setting_key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by`,
      [JSON.stringify(value), adminId],
    );
    await this.audit.log(adminId, 'setting.update', 'plan', 'payment_info');
    return value;
  }

  async adminRequests(status: 'pending_review' | 'pending_payment' | 'approved' | 'rejected' | 'cancelled' = 'pending_review'): Promise<PlanRequestRow[]> {
    const { rows } = await this.pool.query<{ plan_change_request_id: string; user_id: string }>(
      `SELECT plan_change_request_id, user_id FROM app.plan_change_request_tb WHERE status = $1 ORDER BY created_date`,
      [status],
    );
    return Promise.all(rows.map((r) => this.requestJson(this.pool, r.plan_change_request_id)));
  }

  async adminSlip(adminId: string, requestId: string): Promise<{ mime: string; image: Buffer }> {
    const { rows } = await this.pool.query<{ mime: string; image: Buffer }>(
      `SELECT mime, image FROM app.plan_payment_slip_tb WHERE plan_change_request_id = $1`,
      [requestId],
    );
    if (!rows[0]) throw new NotFoundException();
    await this.pool.query(
      `INSERT INTO app.data_access_log_tb (actor_user_id, subject_kind, subject_id, fields)
       VALUES ($1, 'plan_request', $2, '{payment_slip}')`,
      [adminId, requestId],
    );
    return rows[0];
  }

  async approve(adminId: string, requestId: string): Promise<{ ok: true }> {
    const out = await withTx(this.pool, async (db) => {
      const { rows } = await db.query<{
        user_id: string;
        product: PlanProduct;
        from_plan_code: string | null;
        to_plan_code: string;
        price_amount: number;
        billing_period: 'month' | 'year';
        status: string;
        has_slip: boolean;
      }>(
        `SELECT r.user_id, r.product, r.from_plan_code, r.to_plan_code, r.price_amount, r.billing_period, r.status,
                EXISTS (SELECT 1 FROM app.plan_payment_slip_tb s WHERE s.plan_change_request_id = r.plan_change_request_id) AS has_slip
         FROM app.plan_change_request_tb r WHERE r.plan_change_request_id = $1 FOR UPDATE`,
        [requestId],
      );
      const r = rows[0];
      if (!r) throw new NotFoundException();
      if (r.status !== 'pending_review') throw new AppError(HttpStatus.CONFLICT, 'PLAN_REQUEST_NOT_PENDING', 'request is not waiting for review');
      if (!r.has_slip) throw new AppError(HttpStatus.CONFLICT, 'SLIP_REQUIRED', 'the owner has not uploaded a payment slip');

      const plan = await this.planOf(db, r.to_plan_code);
      if (!plan || !plan.is_active || !plan.is_self_serve) throw new AppError(HttpStatus.CONFLICT, 'PLAN_NOT_SELECTABLE', 'plan is not available');
      if (plan.product !== r.product) throw new AppError(HttpStatus.CONFLICT, 'PLAN_NOT_SELECTABLE', 'plan does not belong to the requested product');

      await this.lockUserForProduct(db, r.user_id, r.product);
      const current = await this.currentPlan(db, r.user_id, r.product);
      let start = new Date();
      if (current?.plan_code === r.to_plan_code && current.end_date && current.end_date.getTime() > Date.now()) {
        // ต่ออายุ: เริ่มต่อจากวันหมดอายุเดิม (ไม่ทับช่วง)
        start = current.end_date;
      } else {
        await this.closeCurrent(db, r.user_id, r.product, start);
      }
      const end = await this.endOf(db, start, r.billing_period);
      await db.query(
        `INSERT INTO app.user_plan_tb (user_id, plan_code, product, start_date, end_date, set_by, note)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [r.user_id, r.to_plan_code, r.product, start, end, adminId, `plan-request:${requestId}`],
      );
      await db.query(
        `UPDATE app.plan_change_request_tb
         SET status = 'approved', decided_by = $2, decided_date = now() WHERE plan_change_request_id = $1`,
        [requestId, adminId],
      );
      return { userId: r.user_id };
    });
    await this.notifications.notify([out.userId], {
      type: 'plan_change_result',
      data: { approved: true, reason: '' },
      link: '/home/settings/plan',
    });
    return { ok: true };
  }

  async reject(adminId: string, requestId: string, reason: string): Promise<{ ok: true }> {
    const out = await withTx(this.pool, async (db) => {
      const { rows } = await db.query<{ user_id: string; status: string }>(
        `SELECT user_id, status FROM app.plan_change_request_tb WHERE plan_change_request_id = $1 FOR UPDATE`,
        [requestId],
      );
      const r = rows[0];
      if (!r) throw new NotFoundException();
      if (r.status !== 'pending_review' && r.status !== 'pending_payment') {
        throw new AppError(HttpStatus.CONFLICT, 'PLAN_REQUEST_NOT_PENDING', 'request is not pending');
      }
      await db.query(
        `UPDATE app.plan_change_request_tb SET status = 'rejected', reason = $2, decided_by = $3, decided_date = now()
         WHERE plan_change_request_id = $1`,
        [requestId, reason.trim().slice(0, 300), adminId],
      );
      return { userId: r.user_id };
    });
    await this.notifications.notify([out.userId], {
      type: 'plan_change_result',
      data: { approved: false, reason: reason.trim() },
      link: '/home/settings/plan',
    });
    return { ok: true };
  }

  // ── หมดอายุ → กลับแพ็กฟรี ─────────────────────────────────────────────────

  /** เรียกจาก scheduler: แพ็กที่จบแล้วและไม่มีแพ็กใหม่ต่อเนื่อง → ต่อด้วยแพ็ก default ของผลิตภัณฑ์นั้น + แจ้งเจ้าของ */
  async revertExpired(now = new Date()): Promise<number> {
    const { rows } = await this.pool.query<{ user_plan_id: string; user_id: string; plan_code: string; product: PlanProduct; end_date: Date }>(
      `SELECT up.user_plan_id, up.user_id, up.plan_code, up.product, up.end_date
       FROM app.user_plan_tb up
       WHERE up.end_date IS NOT NULL AND up.end_date <= $1 AND up.reverted_date IS NULL
         AND up.end_date = (SELECT max(x.end_date) FROM app.user_plan_tb x WHERE x.user_id = up.user_id AND x.product = up.product AND x.end_date IS NOT NULL)
         AND NOT EXISTS (
           SELECT 1 FROM app.user_plan_tb x
           WHERE x.user_id = up.user_id AND x.product = up.product AND x.user_plan_id <> up.user_plan_id
             AND x.start_date >= up.end_date AND (x.end_date IS NULL OR x.end_date > $1)
         )`,
      [now],
    );
    if (!rows.length) return 0;
    let count = 0;
    for (const r of rows) {
      const { rows: defaults } = await this.pool.query<{ plan_code: string }>(
        `SELECT plan_code FROM app.plan_tb WHERE is_default AND product = $1`,
        [r.product],
      );
      const free = defaults[0];
      if (!free) continue;
      await withTx(this.pool, async (db) => {
        await db.query(
          `INSERT INTO app.user_plan_tb (user_id, plan_code, product, start_date, end_date, note)
           VALUES ($1,$2,$3,now(),NULL,'expired-revert')`,
          [r.user_id, free.plan_code, r.product],
        );
        await db.query(`UPDATE app.user_plan_tb SET reverted_date = now() WHERE user_plan_id = $1`, [r.user_plan_id]);
      });
      await this.notifications.notify([r.user_id], {
        type: 'plan_expired',
        data: { plan_code: r.plan_code, product: r.product },
        link: planLink(r.product),
        tag: `plan-expired-${r.user_plan_id}`,
      });
      count += 1;
    }
    return count;
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  /** ล็อกแถวบัญชี + ต้องมีบทบาทของผลิตภัณฑ์นั้น (box→owner · tour→site_owner) — ไม่มีสิทธิ์ = 404 ตามกฎข้อ 9 */
  private lockUserForProduct(db: Db, userId: string, product: PlanProduct): Promise<pg.QueryResult> {
    return db
      .query(
        `SELECT 1 FROM app.user_tb u
         WHERE u.user_id = $1 AND u.deleted_date IS NULL AND u.status = 'active'
           AND EXISTS (SELECT 1 FROM app.user_role_tb r WHERE r.user_id = u.user_id AND r.role = $2 AND r.status = 'active')
           FOR UPDATE`,
        [userId, PRODUCT_ROLE[product]],
      )
      .then((r) => {
        if (!r.rowCount) throw new NotFoundException();
        return r;
      });
  }

  private async assertProductRole(db: Db, userId: string, product: PlanProduct): Promise<void> {
    const { rowCount } = await db.query(
      `SELECT 1 FROM app.user_tb u
       WHERE u.user_id = $1 AND u.deleted_date IS NULL AND u.status = 'active'
         AND EXISTS (SELECT 1 FROM app.user_role_tb r WHERE r.user_id = u.user_id AND r.role = $2 AND r.status = 'active')`,
      [userId, PRODUCT_ROLE[product]],
    );
    if (!rowCount) throw new NotFoundException();
  }

  private async planOf(db: Db, code: string): Promise<{ plan_code: string; product: PlanProduct; price_amount: number; billing_period: 'month' | 'year' | null; is_active: boolean; is_self_serve: boolean } | null> {
    const { rows } = await db.query<{
      plan_code: string;
      product: PlanProduct;
      price_amount: number;
      billing_period: 'month' | 'year' | null;
      is_active: boolean;
      is_self_serve: boolean;
    }>(`SELECT plan_code, product, price_amount, billing_period, is_active, is_self_serve FROM app.plan_tb WHERE plan_code = $1`, [code]);
    return rows[0] ?? null;
  }

  private async currentPlan(db: Db, userId: string, product: PlanProduct): Promise<{ plan_code: string; end_date: Date | null } | null> {
    const { rows } = await db.query<{ plan_code: string; end_date: Date | null }>(
      `SELECT plan_code, end_date FROM app.user_plan_tb
       WHERE user_id = $1 AND product = $2 AND tstzrange(start_date, end_date) @> now()
       ORDER BY start_date DESC LIMIT 1`,
      [userId, product],
    );
    return rows[0] ?? null;
  }

  private async closeCurrent(db: Db, userId: string, product: PlanProduct, at: Date): Promise<void> {
    await db.query(
      `UPDATE app.user_plan_tb SET end_date = $3
       WHERE user_id = $1 AND product = $2 AND tstzrange(start_date, end_date) @> now() AND (end_date IS NULL OR end_date > $3)`,
      [userId, product, at],
    );
  }

  private async endOf(db: Db, start: Date, period: 'month' | 'year'): Promise<Date> {
    const { rows } = await db.query<{ end_date: Date }>(
      `SELECT ($1::timestamptz + CASE WHEN $2 = 'year' THEN interval '1 year' ELSE interval '1 month' END) AS end_date`,
      [start, period],
    );
    return rows[0].end_date;
  }

  private async requestJson(db: Db, requestId: string, userId?: string): Promise<PlanRequestRow> {
    const { rows } = await db.query<{
      plan_change_request_id: string;
      user_id: string;
      user_name: string;
      user_phone: string;
      product: PlanProduct;
      from_plan_code: string | null;
      to_plan_code: string;
      to_plan_name: string;
      price_amount: number;
      billing_period: 'month' | 'year';
      status: string;
      reason: string | null;
      has_slip: boolean;
      created_date: Date;
      decided_date: Date | null;
    }>(
      `SELECT r.plan_change_request_id, r.user_id, u.display_name AS user_name, u.phone AS user_phone,
              r.product, r.from_plan_code, r.to_plan_code, p.name_th AS to_plan_name,
              r.price_amount, r.billing_period, r.status, r.reason,
              EXISTS (SELECT 1 FROM app.plan_payment_slip_tb s WHERE s.plan_change_request_id = r.plan_change_request_id) AS has_slip,
              r.created_date, r.decided_date
       FROM app.plan_change_request_tb r
       JOIN app.plan_tb p ON p.plan_code = r.to_plan_code
       JOIN app.user_tb u ON u.user_id = r.user_id
       WHERE r.plan_change_request_id = $1 AND ($2::text IS NULL OR r.user_id = $2)`,
      [requestId, userId ?? null],
    );
    const r = rows[0];
    if (!r) throw new NotFoundException();
    return {
      id: r.plan_change_request_id,
      user_id: r.user_id,
      user_name: r.user_name,
      user_phone: r.user_phone,
      product: r.product,
      from_plan_code: r.from_plan_code,
      to_plan_code: r.to_plan_code,
      to_plan_name: r.to_plan_name,
      price_amount: r.price_amount,
      billing_period: r.billing_period,
      status: r.status,
      reason: r.reason,
      has_slip: r.has_slip,
      created_at: iso(r.created_date)!,
      decided_at: iso(r.decided_date),
    };
  }

  private async notifyAdmins(requestId: string): Promise<void> {
    const { rows } = await this.pool.query<{ user_id: string }>(`SELECT user_id FROM app.user_role_tb WHERE role = 'admin' AND status = 'active'`);
    const { rows: req } = await this.pool.query<{ product: PlanProduct }>(
      `SELECT product FROM app.plan_change_request_tb WHERE plan_change_request_id = $1`,
      [requestId],
    );
    await this.notifications.notify(rows.map((r) => r.user_id), {
      type: 'plan_payment_review',
      data: { request_id: requestId, product: req[0]?.product ?? 'box' },
      link: '/admin/plans',
      tag: `plan-review-${requestId}`,
    });
  }
}

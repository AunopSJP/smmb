import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { PG_POOL } from '../db/db.module.js';
import type { Db } from '../db/tx.js';
import type { RequiredRole } from './auth.decorators.js';
import { AccessService } from './access.service.js';
import { TermsService } from './terms.service.js';

/** api.md §4.5 `PlanInfo` — แพ็กเกจปัจจุบันของบัญชีเจ้าของบ้าน/เจ้าของสถานที่ */
export type PlanProduct = 'box' | 'tour';
export interface PlanInfo {
  code: string;
  /** ผลิตภัณฑ์ที่แพ็กนี้สังกัด (D-05: 1 บัญชีถือได้ผลิตภัณฑ์ละ 1 แพ็ก) */
  product: PlanProduct;
  /** แปลตามภาษาที่เลือกไว้กับบัญชี */
  name: string;
  price_note: string | null;
  /** ราคา (บาท · 0 = ฟรี) และรอบบิลของแพ็กที่ใช้อยู่ (ใช้แสดง/ต่ออายุ) */
  price_amount: number;
  billing_period: 'month' | 'year' | null;
  status: 'active' | 'expiring' | 'expired' | 'none';
  starts_at: string | null;
  ends_at: string | null;
  features: Record<string, number | boolean>;
}

/** เหลือกี่วันถึงเรียกว่า "ใกล้หมดอายุ" */
export const PLAN_EXPIRING_DAYS = 7;

export interface DeviceInfo {
  id: string;
  label: string;
  current: boolean;
  first_seen_at: string;
  last_seen_at: string;
}

export interface Prefs {
  theme: 'light' | 'dark' | 'system';
  lang: 'th' | 'en';
  text_size: 'normal' | 'large' | 'xlarge';
  simple_home: boolean;
  night_auto_dark: boolean;
  easy_mode: boolean;
  ui_mode: 'easy' | 'default' | 'advanced';
  /** type แจ้งเตือนที่ปิดรับ (ปิดได้เฉพาะ MUTABLE_NOTIFICATION_TYPES) */
  muted_types: string[];
}

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  lang: 'th',
  text_size: 'normal',
  simple_home: false,
  night_auto_dark: true,
  easy_mode: false,
  ui_mode: 'default',
  muted_types: [],
};

/** api.md §2 `Me` — ชื่อฟิลด์ของ API ไม่ใช่ชื่อคอลัมน์ */
export interface Me {
  id: string;
  roles: RequiredRole[];
  levels: Partial<Record<'owner' | 'officer' | 'admin' | 'technician' | 'site_owner' | 'guard' | 'tour_manager', number>>;
  status: 'active' | 'disabled';
  agency_status: 'pending' | 'active' | 'rejected' | 'disabled' | 'suspended' | null;
  name: string;
  display_name: string;
  phone: string;
  /** contact = ช่องทางที่หน่วยงานกรอกตอนสมัคร (ตั้งใจเปิดเผย) */
  agency: { id: string; name: string; type: string; is_head: boolean; contact: string | null } | null;
  prefs: Prefs;
  push: { subscribed: boolean };
  must_change_password: boolean;
  /** ข้อตกลงเปลี่ยนแล้วยังไม่กดยอมรับ → client ไปหน้า A13 (route อื่นตอบ 403 TERMS_UPDATE_REQUIRED) */
  terms_update_required: boolean;
  /** ข้อตกลงของแพ็กเกจจุดตรวจ (scope tour) ที่ยังไม่ยอมรับ — บล็อกเฉพาะพื้นที่ /site /guard */
  terms_tour_required: boolean;
  /** สถานะคำขอเปิดใช้แพ็กเกจจุดตรวจล่าสุด (P00) — null = ไม่เคยขอ */
  tour_request_status: 'pending' | 'approved' | 'rejected' | 'cancelled' | null;
  perm_version: number;
  /** true = session นี้ล็อกอินจากเครื่องกลางของจุดตรวจ (12 ชม. · D-19) */
  shared_device: boolean;
  /** รายละเอียดเพิ่มที่ผู้ใช้กรอกเอง (✅ 2026-11-06) — ของตัวเองเท่านั้น */
  profile: Record<string, unknown>;
}

const ROLE_ORDER: RequiredRole[] = ['owner', 'officer', 'head', 'admin', 'technician', 'site_owner', 'guard', 'tour_manager'];

@Injectable()
export class MeService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly access: AccessService,
    private readonly terms: TermsService,
  ) {}

  /**
   * แพ็กเกจปัจจุบัน = แถวที่คลุมเวลาตอนนี้ · ไม่มี → ใช้แถวล่าสุดที่หมดอายุแล้ว (`expired`) · ไม่เคยมีเลย → `none`
   * SOS และการตรวจตู้ไม่ขึ้นกับแพ็กเกจ (design §0 ข้อ 9)
   */
  async plan(userId: string, product: PlanProduct = 'box'): Promise<PlanInfo> {
    const { rows } = await this.pool.query<{
      plan_code: string;
      product: PlanProduct;
      name_th: string;
      name_en: string;
      price_note: string | null;
      features: Record<string, number | boolean>;
      price_amount: number;
      billing_period: 'month' | 'year' | null;
      start_date: Date;
      end_date: Date | null;
      lang: string | null;
      current: boolean;
    }>(
      `SELECT p.plan_code, p.product, p.name_th, p.name_en, p.price_note, p.features, p.price_amount, p.billing_period, up.start_date, up.end_date, u.prefs->>'lang' AS lang,
              (up.start_date <= now() AND (up.end_date IS NULL OR up.end_date > now())) AS current
       FROM app.user_plan_tb up
       JOIN app.plan_tb p ON p.plan_code = up.plan_code
       JOIN app.user_tb u ON u.user_id = up.user_id
       WHERE up.user_id = $1 AND up.product = $2 AND up.start_date <= now()
       ORDER BY (up.end_date IS NULL OR up.end_date > now()) DESC, up.start_date DESC
       LIMIT 1`,
      [userId, product],
    );
    const r = rows[0];
    if (!r) {
      return { code: '', product, name: '', price_note: null, price_amount: 0, billing_period: null, status: 'none', starts_at: null, ends_at: null, features: {} };
    }
    const left = r.end_date ? r.end_date.getTime() - Date.now() : null;
    const status: PlanInfo['status'] = !r.current ? 'expired' : left !== null && left <= PLAN_EXPIRING_DAYS * 86_400_000 ? 'expiring' : 'active';
    return {
      code: r.plan_code,
      product: r.product,
      name: r.lang === 'en' ? r.name_en : r.name_th,
      price_note: r.price_note,
      price_amount: r.price_amount,
      billing_period: r.billing_period,
      status,
      starts_at: r.start_date.toISOString(),
      ends_at: r.end_date?.toISOString() ?? null,
      features: r.features,
    };
  }

  /** เครื่องที่เคยเข้าสู่ระบบ (user_device_tb) — ไม่คืน hash เต็ม/ข้อมูลอ่อนไหว */
  async devices(userId: string, currentDeviceId?: string): Promise<{ data: DeviceInfo[] }> {
    const raw = currentDeviceId?.trim();
    const current = raw && /^[A-Za-z0-9-]{16,64}$/.test(raw) ? createHash('sha256').update(raw).digest('hex') : null;
    const { rows } = await this.pool.query<{ device_hash: string; user_agent: string | null; created_date: Date; last_seen_date: Date }>(
      `SELECT device_hash, user_agent, created_date, last_seen_date
       FROM app.user_device_tb WHERE user_id = $1 ORDER BY last_seen_date DESC LIMIT 20`,
      [userId],
    );
    return {
      data: rows.map((r) => ({
        id: r.device_hash.slice(0, 8),
        label: deviceLabel(r.user_agent),
        current: current !== null && r.device_hash === current,
        first_seen_at: r.created_date.toISOString(),
        last_seen_at: r.last_seen_date.toISOString(),
      })),
    };
  }

  /** แก้ชื่อที่แสดง / การแสดงผล — prefs รวมกับของเดิม (ส่งมาเฉพาะที่เปลี่ยน) · คืน Me ใหม่ */
  async update(userId: string, patch: { display_name?: string; prefs?: Partial<Prefs>; profile?: object }, sessionId?: string): Promise<Me> {
    const prefs = Object.fromEntries(Object.entries(patch.prefs ?? {}).filter(([, v]) => v !== undefined));
    await this.pool.query(
      `UPDATE app.user_tb SET prefs = prefs || $2::jsonb, display_name = coalesce($3, display_name), profile = profile || $4::jsonb WHERE user_id = $1`,
      [userId, JSON.stringify(prefs), patch.display_name ?? null, JSON.stringify(patch.profile ?? {})],
    );
    return this.build(userId, undefined, sessionId);
  }

  /** sessionId = เครื่องที่ถาม (ใช้ตอบ push.subscribed ของเครื่องนี้) */
  async build(userId: string, db: Db = this.pool, sessionId?: string): Promise<Me> {
    // ระบุคอลัมน์ทีละตัว — ห้าม SELECT * (CLAUDE.md กฎข้อ 12)
    const { rows } = await db.query<{
      user_id: string;
      status: 'active' | 'disabled';
      name: string;
      display_name: string;
      phone: string;
      prefs: Partial<Prefs>;
      must_change_password: boolean;
      perm_version: number;
      profile: Record<string, unknown>;
    }>(
      `SELECT user_id, status, name, display_name, phone, prefs, must_change_password, perm_version, profile
       FROM app.user_tb WHERE user_id = $1 AND deleted_date IS NULL`,
      [userId],
    );
    const u = rows[0];
    if (!u) throw new Error(`user ${userId} not found`);
    const access = await this.access.load(userId, db);
    const termsUpdateRequired = await this.terms.needsAcceptance(db, userId);
    const hasTourRole = access.roles.has('site_owner') || access.roles.has('guard') || access.roles.has('tour_manager');
    const termsTourRequired = hasTourRole ? await this.terms.needsAcceptance(db, userId, 'tour') : false;
    const { rows: tourReq } = await db.query<{ status: Me['tour_request_status'] }>(
      `SELECT status FROM app.tour_owner_request_tb WHERE user_id = $1 ORDER BY created_date DESC LIMIT 1`,
      [userId],
    );
    const subscribed = sessionId
      ? (
          await db.query(`SELECT 1 FROM app.push_subscription_tb WHERE session_id = $1 LIMIT 1`, [sessionId])
        ).rows.length > 0
      : false;
    const sharedDevice = sessionId
      ? (
          await db.query<{ shared_device: boolean }>(`SELECT shared_device FROM app.session_tb WHERE session_id = $1`, [sessionId])
        ).rows[0]?.shared_device ?? false
      : false;

    // เจ้าหน้าที่ที่หน่วยงานยังไม่อนุมัติ/ถูกปฏิเสธ → แสดงตามสถานะหน่วยงาน (L02 / L02-b)
    let agencyStatus: Me['agency_status'] = null;
    if (access.agency) {
      const { agencyStatus: as, membershipStatus: ms } = access.agency;
      agencyStatus =
        as === 'rejected' ? 'rejected' : as === 'pending' ? 'pending' : as === 'suspended' && ms === 'active' ? 'suspended' : ms;
    }

    return {
      id: u.user_id,
      roles: ROLE_ORDER.filter((r) => access.roles.has(r)),
      levels: access.levels,
      status: u.status,
      agency_status: agencyStatus,
      name: u.name,
      display_name: u.display_name,
      phone: u.phone,
      agency: access.agency
        ? { id: access.agency.id, name: access.agency.name, type: access.agency.type, is_head: access.agency.isHead, contact: access.agency.contact }
        : null,
      prefs: { ...DEFAULT_PREFS, ...u.prefs },
      push: { subscribed },
      must_change_password: u.must_change_password,
      terms_update_required: termsUpdateRequired,
      terms_tour_required: termsTourRequired,
      tour_request_status: tourReq[0]?.status ?? null,
      perm_version: u.perm_version,
      profile: u.profile ?? {},
      shared_device: sharedDevice,
    };
  }
}

function deviceLabel(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const os = /iPhone|iPad|iPod/i.test(userAgent) ? 'iOS' : /Android/i.test(userAgent) ? 'Android' : /Windows/i.test(userAgent) ? 'Windows' : /Macintosh|Mac OS/i.test(userAgent) ? 'macOS' : /Linux/i.test(userAgent) ? 'Linux' : 'Unknown';
  const browser = /Edg\//i.test(userAgent) ? 'Edge' : /Chrome\//i.test(userAgent) ? 'Chrome' : /Safari\//i.test(userAgent) ? 'Safari' : /Firefox\//i.test(userAgent) ? 'Firefox' : 'Browser';
  return browser + ' · ' + os;
}

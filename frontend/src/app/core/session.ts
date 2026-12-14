import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiError } from './api';
import { AppReset } from './app-reset';
import { PushNotifications } from './push-notifications';
import { DemoSession, type DemoRole } from './mock/demo-session';
import { screenUrl } from '../screens/registry';

import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';

/** แอดมินกรอกรหัสผ่านถูกแล้ว — ต้องยืนยัน passkey ก่อนได้ session (D-36) */
export interface PasskeyStart {
  ticket: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

export interface PasskeySetupStart {
  ticket: string;
  options: PublicKeyCredentialCreationOptionsJSON;
}

/** api.md §3 `Me` (เฉพาะที่หน้าเว็บใช้) */
export interface Me {
  id: string;
  roles: DemoRole[];
  agency_status: 'pending' | 'active' | 'rejected' | 'disabled' | 'suspended' | null;
  name: string;
  display_name: string;
  phone: string;
  agency: { id: string; name: string; type: string; is_head: boolean; contact: string | null } | null;
  push: { subscribed: boolean };
  /** การแสดงผลที่เก็บกับบัญชี — `lang` ใช้แปลข้อความแจ้งเตือนจาก server ด้วย */
  prefs: ServerPrefs;
  must_change_password: boolean;
  terms_update_required: boolean;
  /** ข้อตกลงของแพ็กเกจจุดตรวจ (scope tour) ที่ยังไม่ยอมรับ */
  terms_tour_required?: boolean;
  /** สถานะคำขอเปิดใช้แพ็กเกจจุดตรวจล่าสุด (P00) */
  tour_request_status?: 'pending' | 'approved' | 'rejected' | 'cancelled' | null;
  /** รายละเอียดเพิ่มที่ผู้ใช้กรอกเอง (api.md §3 · ✅ 2026-11-06) */
  profile?: Record<string, unknown>;
  /** true = session นี้ล็อกอินจากเครื่องกลางของจุดตรวจ (D-19) → มีปุ่ม "เปลี่ยนผู้ใช้" */
  shared_device?: boolean;
}

export interface ServerPrefs {
  theme: 'light' | 'dark' | 'system';
  lang: 'th' | 'en';
  text_size: 'normal' | 'large' | 'xlarge';
  simple_home: boolean;
  night_auto_dark: boolean;
  easy_mode: boolean;
  ui_mode?: 'easy' | 'default' | 'advanced';
  /** type แจ้งเตือนที่ปิดรับ (ปิดได้เฉพาะบางประเภท · api.md §3) */
  muted_types: string[];
}

/** หน้าแรกของแต่ละบทบาท */
export const ROLE_HOME: Record<DemoRole, string> = {
  owner: '/home',
  officer: '/officer',
  head: '/agency',
  admin: '/admin',
  technician: '/technician',
  site_owner: '/site',
  guard: '/guard',
  tour_manager: '/manager',
};

/** บัญชีที่ล็อกอินแล้วแต่ยังไม่มีบทบาทใช้งาน — ไปหน้ารอที่ตรงสถานะ (ห้าม fallback เป็น owner) */
function pendingPath(me: Me): string {
  // หน่วยงานถูกระงับ: หัวหน้าและลูกทีมใช้หน้าเดียวกัน
  if (me.agency_status === 'suspended') return `${screenUrl('A11')}?state=suspended`;
  const rejected = me.agency_status === 'rejected';
  if (me.agency?.is_head) return `${screenUrl('L02')}${rejected ? '?state=rejected' : ''}`;
  if (me.agency_status === 'pending' || rejected) return `${screenUrl('A11')}${rejected ? '?state=rejected' : ''}`;
  if (me.tour_request_status === 'pending' || me.tour_request_status === 'rejected') return screenUrl('P00');
  return screenUrl('A04');
}

/**
 * บัญชีที่ล็อกอินอยู่จริง (cookie `sid` · api.md §2–3)
 * ซิงก์ไปที่ DemoSession ด้วย เพื่อให้แท็บล่าง/หน้าที่ยังใช้ข้อมูลจำลองรู้บทบาทเดียวกัน
 */
@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  private readonly demo = inject(DemoSession);
  private readonly push = inject(PushNotifications);
  private readonly reset = inject(AppReset);
  readonly me = signal<Me | null>(null);
  /** true = ติดต่อเซิร์ฟเวอร์ไม่ได้ (network/5xx) — ห้ามตีความว่า "ยังไม่ล็อกอิน" */
  readonly offline = signal(false);
  private loaded: Promise<Me | null> | null = null;
  private syncing = false;

  /** โหลดครั้งเดียวต่อการเปิดแอป (guard เรียก) */
  ensure(): Promise<Me | null> {
    this.loaded ??= this.refresh();
    return this.loaded;
  }

  /**
   * ถามเซิร์ฟเวอร์ว่าตอนนี้ใครล็อกอินอยู่ — เรียกหลังสมัคร / เพิ่มบทบาท / ขอเข้าหน่วยงาน (cookie เพิ่งถูกตั้ง)
   * ต้องอัปเดต `loaded` ด้วย: ถ้า guard เคยเรียก ensure() ตอนยังไม่ล็อกอิน (เช่น เปิดลิงก์ที่ `/`) แล้ว
   * ค่า "ไม่ได้ล็อกอิน" จะค้างอยู่ และ guard ทุกตัวจะเด้งผู้ใช้ที่เพิ่งสมัครไปหน้าเข้าสู่ระบบทั้งที่ล็อกอินอยู่แล้ว
   */
  async refresh(): Promise<Me | null> {
    let me: Me | null = null;
    try {
      me = await firstValueFrom(this.http.get<Me>('/api/v1/me'));
      this.offline.set(false);
    } catch (err) {
      const e = apiError(err);
      if (e.status === 0 || e.status >= 500) {
        // เซิร์ฟเวอร์ล่ม/เน็ตหลุด — ไม่ใช่ "ไม่มี session": คงผู้ใช้เดิมไว้ (ถ้ามี) แล้วให้ guard พาไปหน้า offline
        this.offline.set(true);
        if (this.me()) return this.me();
      } else {
        this.offline.set(false);
      }
      me = null;
    }
    this.set(me);
    this.loaded = Promise.resolve(me);
    return me;
  }

  /** คืน code ของ error ถ้าไม่ผ่าน (INVALID_CREDENTIALS / ACCOUNT_LOCKED / ACCOUNT_DISABLED / …) */
  async signin(
    phone: string,
    password: string,
  ): Promise<{ ok: true; me: Me } | { ok: true; passkey: PasskeyStart } | { ok: false; code: string | null; status: number }> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: true; data?: Me; passkey?: PasskeyStart }>('/api/v1/auth/signin', { phone, password }),
      );
      if (res.passkey) return { ok: true, passkey: res.passkey };
      return this.finishSignin(res.data!);
    } catch (err) {
      const e = apiError(err);
      return { ok: false, code: e.code, status: e.status };
    }
  }

  /** แอดมินขั้นที่ 2: ยืนยัน passkey → ตั้ง cookie session 12 ชม. */
  async passkeySignin(ticket: string, response: unknown): Promise<{ ok: true; me: Me } | { ok: false; code: string | null; status: number }> {
    try {
      const res = await firstValueFrom(this.http.post<{ ok: true; data: Me }>('/api/v1/auth/passkey/signin', { ticket, response }));
      return this.finishSignin(res.data);
    } catch (err) {
      const e = apiError(err);
      return { ok: false, code: e.code, status: e.status };
    }
  }

  /** ตั้ง passkey ครั้งแรก/กู้คืน ด้วยรหัสใช้ครั้งเดียวจาก admin:create */
  async passkeySetupOptions(
    phone: string,
    password: string,
    code: string,
  ): Promise<{ ok: true; start: PasskeySetupStart } | { ok: false; code: string | null; status: number }> {
    try {
      const start = await firstValueFrom(
        this.http.post<PasskeySetupStart>('/api/v1/auth/passkey/setup/options', { phone, password, code }),
      );
      return { ok: true, start };
    } catch (err) {
      const e = apiError(err);
      return { ok: false, code: e.code, status: e.status };
    }
  }

  async passkeySetup(
    ticket: string,
    response: unknown,
    deviceName?: string,
  ): Promise<{ ok: true; me: Me; recoveryCode?: string } | { ok: false; code: string | null; status: number }> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: true; data: Me; recovery_code?: string }>('/api/v1/auth/passkey/setup', {
          ticket,
          response,
          ...(deviceName ? { device_name: deviceName } : {}),
        }),
      );
      const done = this.finishSignin(res.data);
      return { ...done, recoveryCode: res.recovery_code };
    } catch (err) {
      const e = apiError(err);
      return { ok: false, code: e.code, status: e.status };
    }
  }

  /** ล็อกอินบนเครื่องกลาง: แตะชื่อยาม + รหัส (D-19) — session 12 ชม. ฝั่ง server */
  async signinSharedGuard(
    guardUserId: string,
    password: string,
  ): Promise<{ ok: true; me: Me } | { ok: false; code: string | null; status: number }> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ ok: true; data: Me }>('/api/v1/tour/shared-device/signin', { guard_user_id: guardUserId, password }),
      );
      return this.finishSignin(res.data);
    } catch (err) {
      const e = apiError(err);
      return { ok: false, code: e.code, status: e.status };
    }
  }

  private finishSignin(me: Me): { ok: true; me: Me } {
    this.offline.set(false);
    this.set(me);
    this.loaded = Promise.resolve(me);
    // ผูกแจ้งเตือนเดิมกับ session นี้ — ไม่รอ: ห้ามให้การล็อกอินค้างเพราะ service worker
    void this.push.syncExisting().catch(() => undefined);
    return { ok: true, me };
  }

  async signout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/v1/auth/signout', {})).catch(() => undefined);
    this.reset.resetAll();
    this.set(null);
    this.loaded = Promise.resolve(null);
  }

  /** เลือกหน้าที่จะใช้ (บัญชีหลายบทบาท) — ไม่มี "โหมด" ที่ server */
  use(role: DemoRole): void {
    const me = this.me();
    if (me) this.demo.signIn(role, me.roles, me.phone);
  }

  /** session หมดอายุ/ถูกเพิกถอนจากเซิร์ฟเวอร์ — ล้างสถานะแล้วให้ App พาไปหน้าเข้าสู่ระบบ */
  invalidate(): void {
    this.reset.resetAll();
    this.set(null);
    this.loaded = Promise.resolve(null);
    this.offline.set(false);
  }

  private set(me: Me | null): void {
    this.me.set(me);
    if (!me) return;
    // เครื่องนี้เคยอนุญาตแจ้งเตือนแล้ว แต่ session ปัจจุบันยังไม่ถูกผูก (ล็อกอินใหม่ / เปิดแอปหลังเซสชันเก่าหมด) → ผูกให้เอง
    if (!me.push.subscribed && typeof Notification !== 'undefined' && Notification.permission === 'granted' && !this.syncing) {
      this.syncing = true;
      void this.push
        .syncExisting()
        .catch(() => undefined)
        .finally(() => (this.syncing = false));
    }
    const current = this.demo.role();
    const role = me.roles.includes(current) ? current : (me.roles.find((r) => r !== 'officer' || !me.roles.includes('head')) ?? me.roles[0] ?? 'owner');
    this.demo.signIn(role, me.roles, me.phone);
    this.demo.agencyPending.set(me.agency_status === 'pending');
  }
}

/**
 * หน้า core ที่ต้องล็อกอินจริง — ยังไม่ล็อกอิน → หน้าเข้าสู่ระบบ (แล้วกลับมาหน้าเดิม)
 * ไม่มีบทบาทนี้ → หน้าแรกของบทบาทที่มี · ต้องเปลี่ยนรหัส/ยอมรับข้อตกลงก่อน → หน้านั้น
 */
export function requireRole(role: DemoRole): CanActivateFn {
  return async (_route, state) => {
    const session = inject(Session);
    const router = inject(Router);
    const me = await session.ensure();
    if (session.offline() && !me) return router.createUrlTree(['/error/offline']);
    if (!me) return router.createUrlTree([screenUrl('A04')], { queryParams: { next: state.url } });
    if (me.must_change_password) return router.createUrlTree([screenUrl('A14')], { queryParams: { forced: 1 } });
    if (me.terms_update_required) return router.createUrlTree([screenUrl('A13')], { queryParams: { update: 1 } });
    if ((role === 'site_owner' || role === 'guard' || role === 'tour_manager') && me.terms_tour_required) {
      return router.createUrlTree([screenUrl('A13')], { queryParams: { scope: 'tour', update: 1, next: state.url } });
    }
    const ok = me.roles.includes(role) || (role === 'officer' && me.roles.includes('head'));
    if (!ok) {
      // กดเข้าพื้นที่เจ้าหน้าที่/หัวหน้าระหว่างหน่วยงานถูกระงับ → บอกเหตุ (บทบาทอื่นยังใช้ได้จากหน้านั้น)
      if ((role === 'officer' || role === 'head') && me.agency_status === 'suspended') return router.parseUrl(pendingPath(me));
      // ยังไม่มีบทบาทที่ใช้ได้ (รออนุมัติ) → หน้ารอของสถานะนั้น · มีบทบาทอื่น → หน้าแรกของบทบาทนั้น
      if (!me.roles.length) return router.parseUrl(pendingPath(me));
      // หัวหน้า (มีทั้ง officer+head) ไปหน้าหัวหน้า — ตรงกับ homeRedirect/guestOnly (เดิมใช้ roles[0] จึงไปหน้าเจ้าหน้าที่)
      const first = me.roles.includes('head') ? 'head' : me.roles[0];
      return router.createUrlTree([(first && ROLE_HOME[first]) || screenUrl('A04')]);
    }
    session.use(role === 'officer' && !me.roles.includes('officer') ? 'head' : role);
    return true;
  };
}

/** ต้องล็อกอินเท่านั้น (ยังไม่มีบทบาทก็เข้าได้ เช่น หัวหน้าที่หน่วยงานยังรออนุมัติ L02) */
export const requireSignedIn: CanActivateFn = async (_route, state) => {
  const session = inject(Session);
  const router = inject(Router);
  const me = await session.ensure();
  if (session.offline() && !me) return router.createUrlTree(['/error/offline']);
  return me ? true : router.createUrlTree([screenUrl('A04')], { queryParams: { next: state.url } });
};

/**
 * หน้าก่อนล็อกอิน (A01–A05) — ล็อกอินอยู่แล้วและพร้อมใช้งาน → ไปหน้าของบทบาท (หรือ ?next=)
 * กันกรณีล็อกอินเสร็จแล้วกดปุ่มย้อนกลับมาเจอฟอร์มเข้าสู่ระบบทั้งที่ล็อกอินอยู่
 */
export const guestOnly: CanActivateFn = async (route) => {
  const session = inject(Session);
  const router = inject(Router);
  const me = await session.ensure();
  if (session.offline() && !me) return router.createUrlTree(['/error/offline']);
  if (!me) return true; // ยังไม่ล็อกอิน — หน้าก่อนล็อกอินคือที่ที่ควรอยู่
  if (me.must_change_password) return router.createUrlTree([screenUrl('A14')], { queryParams: { forced: 1 } });
  if (me.terms_update_required) return router.createUrlTree([screenUrl('A13')], { queryParams: { update: 1 } });
  if (!me.roles.length) {
    // รออนุมัติ → หน้ารอ · ไม่มีที่ไปที่ปลอดภัย → ปล่อยให้หน้าเข้าสู่ระบบแสดง (ห้าม redirect วน)
    const pending = pendingPath(me);
    return pending === screenUrl('A04') ? true : router.parseUrl(pending);
  }
  const next = route.queryParamMap.get('next');
  if (next && next.startsWith('/') && !next.startsWith('//')) return router.parseUrl(next);
  const role = me.roles.includes('head') ? 'head' : me.roles[0];
  return router.createUrlTree([ROLE_HOME[role] ?? '/']);
};

/**
 * ลิงก์เข้าตรงของแต่ละบทบาท: /in/owner · /in/officer · /in/head · /in/admin · /in/technician
 * ล็อกอินอยู่ → หน้าแรกของบทบาทนั้น · ยังไม่ล็อกอิน → เข้าสู่ระบบ (บอกว่าเข้าในฐานะอะไร) แล้วไปหน้าแรกของบทบาทนั้น
 * (เป็นแค่ทางลัด — สิทธิ์ตัดสินที่ requireRole และ server)
 */
export const roleEntry: CanActivateFn = async (route) => {
  const session = inject(Session);
  const router = inject(Router);
  const role = route.paramMap.get('role') as DemoRole | null;
  if (!role || !Object.hasOwn(ROLE_HOME, role)) return router.createUrlTree(['/']);
  const me = await session.ensure();
  if (session.offline() && !me) return router.createUrlTree(['/error/offline']);
  if (me && !me.roles.length) return router.parseUrl(pendingPath(me));
  const home = ROLE_HOME[role];
  if (!me) return router.createUrlTree([screenUrl('A04')], { queryParams: { next: home, as: role } });
  return router.createUrlTree([home]);
};

/** หน้าแรก (/) — ล็อกอินอยู่ → หน้าแรกของบทบาท · ยังไม่ล็อกอิน → เข้าสู่ระบบ */
export const homeRedirect: CanActivateFn = async () => {
  // inject ก่อน await เสมอ (หลัง await ไม่อยู่ใน injection context แล้ว)
  const session = inject(Session);
  const router = inject(Router);
  const me = await session.ensure();
  if (session.offline() && !me) return router.createUrlTree(['/error/offline']);
  if (!me) return router.createUrlTree([screenUrl('A04')]);
  if (!me.roles.length) return router.parseUrl(pendingPath(me));
  const role = me.roles.includes('head') ? 'head' : (me.roles[0] ?? 'owner');
  return router.createUrlTree([ROLE_HOME[role]]);
};

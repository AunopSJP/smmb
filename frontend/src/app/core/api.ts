import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject, Injector } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, tap, throwError } from 'rxjs';
import { screenUrl } from '../screens/registry';
import { ClientErrors } from './client-errors';
import { ApiConfig } from './api-config';

export { ApiConfig } from './api-config';

/**
 * ใส่ apiBase หน้า `/api/...` + ส่ง cookie (`sid`) ไปด้วยทุกคำขอ
 * 403 PUSH_REQUIRED (เจ้าหน้าที่/หัวหน้ายังไม่เปิดแจ้งเตือน) → หน้า A12 ที่เดียว ไม่ต้องให้ทุกหน้าจัดการเอง
 */
/**
 * รหัสเครื่องสุ่มเก็บในเบราว์เซอร์ (ไม่ใช่ข้อมูลส่วนตัว) — server ใช้เทียบว่าเจ้าหน้าที่เข้าจากเครื่องใหม่ไหม (แจ้งหัวหน้า)
 * เก็บไม่ได้ (โหมดส่วนตัว) = สุ่มใหม่ทุกครั้งที่เปิดแอป
 */
let cachedDeviceId: string | null = null;
/** crypto.randomUUID มีเฉพาะ HTTPS/localhost — getRandomValues ใช้ได้ทุกที่ (เช่น ทดสอบผ่าน http บนวง LAN) */
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
export function deviceId(): string {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    cachedDeviceId = localStorage.getItem('smmb.device');
    if (!cachedDeviceId) {
      cachedDeviceId = randomId();
      localStorage.setItem('smmb.device', cachedDeviceId);
    }
  } catch {
    cachedDeviceId ??= randomId();
  }
  return cachedDeviceId;
}

export const apiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const router = inject(Router);
  const clientErrors = inject(ClientErrors);
  const injector = inject(Injector);
  const prepared = req.clone({ url: inject(ApiConfig).apiBase() + req.url, withCredentials: true, setHeaders: { 'X-Device-Id': deviceId() } });
  return next(prepared).pipe(
    tap({
      error: (err: unknown) => {
        // 5xx = ปัญหาฝั่งเซิร์ฟเวอร์/พร็อกซี — เก็บรวมกับ error ฝั่งผู้ใช้ (A4) · 4xx ไม่เก็บ (เป็นคำขอผิดปกติ)
        if (err instanceof HttpErrorResponse && err.status >= 500) clientErrors.reportServerError(err);
        if (isSessionExpiry(err, req.url)) {
          // session หมดอายุ/ถูกเพิกถอนกลางหน้า — ให้ App ล้าง Me แล้วพาไปล็อกอินพร้อม next
          const path = router.url;
          if (!path.startsWith('/auth/signin')) {
            window.dispatchEvent(new CustomEvent('smmb:session-expired', { detail: { next: path } }));
          }
        }
        if (err instanceof HttpErrorResponse && err.status === 403) {
          const code = (err.error as { code?: string } | null)?.code;
          if (code === 'PUSH_REQUIRED') void router.navigateByUrl(screenUrl('A12'));
          // session ที่ไม่ได้ล็อกอินผ่าน passkey (หรือเพิ่งรีเซ็ต) → กลับไปล็อกอินใหม่
          if (code === 'PASSKEY_REQUIRED') void router.navigateByUrl(screenUrl('A04'));
          // ถูกระงับระหว่างเปิดหน้าอยู่ → หน้าแจ้ง (หน้านั้นโหลด Me ใหม่เอง)
          if (code === 'AGENCY_SUSPENDED') void router.navigateByUrl(`${screenUrl('A11')}?state=suspended`);
        }
      },
    }),
    // งานอ่อนไหวของแอดมิน: 403 PASSKEY_REAUTH_REQUIRED → ยืนยัน passkey แล้วยิงคำขอเดิมซ้ำหนึ่งครั้ง
    catchError((err: unknown) => {
      const code = err instanceof HttpErrorResponse && err.error && typeof err.error === 'object' ? (err.error as { code?: unknown }).code : null;
      if (err instanceof HttpErrorResponse && err.status === 403 && code === 'PASSKEY_REAUTH_REQUIRED' && !req.headers.has('X-Reauth-Retry')) {
        return from(import('./passkey-reauth').then(({ PasskeyReauth }) => injector.get(PasskeyReauth).confirm())).pipe(
          switchMap((ok) => (ok ? next(prepared.clone({ setHeaders: { 'X-Reauth-Retry': '1' } })) : throwError(() => err))),
        );
      }
      return throwError(() => err);
    }),
  );
};

/** error จาก API (api.md §0) — ตัดสินจาก `code` เท่านั้น ห้ามดู message (กฎข้อ 10) */
export interface ApiError {
  status: number;
  code: string | null;
  /** ฟิลด์เพิ่มที่ server ส่งมา เช่น next_window */
  body: Record<string, unknown>;
}

export function apiError(err: unknown): ApiError {
  if (err instanceof HttpErrorResponse) {
    const body = (err.error && typeof err.error === 'object' ? err.error : {}) as Record<string, unknown>;
    return { status: err.status, code: typeof body['code'] === 'string' ? body['code'] : null, body };
  }
  return { status: 0, code: null, body: {} };
}

/**
 * 401 ที่แปลว่า "session หมดอายุ" (ให้เด้งไปล็อกอิน) — ไม่รวม 401 ของ /auth/* และ 401 `INVALID_CREDENTIALS`
 * (ยืนยันรหัสผ่านซ้ำผิด เช่น ลบบัญชี/เปลี่ยนรหัส: ผู้ใช้ยังล็อกอินอยู่ ต้องอยู่หน้าเดิมแล้วเห็นข้อความ · ตัดสินจาก code ตามกฎข้อ 10)
 */
export function isSessionExpiry(err: unknown, url: string): boolean {
  if (!(err instanceof HttpErrorResponse) || err.status !== 401 || url.startsWith('/api/v1/auth/')) return false;
  const code = err.error && typeof err.error === 'object' ? (err.error as { code?: unknown }).code : null;
  return code !== 'INVALID_CREDENTIALS';
}

/** เน็ตหลุด / server ไม่ตอบ (status 0) */
export const isOffline = (e: ApiError) => e.status === 0;

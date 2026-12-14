import { ErrorHandler, Injectable, inject } from '@angular/core';
import type { HttpErrorResponse } from '@angular/common/http';
import { ApiConfig } from './api-config';

type Kind = 'error' | 'rejection' | 'server';

interface Payload {
  kind: Kind;
  message: string;
  stack?: string;
  path?: string;
  status?: number;
  code?: string;
}

/** error ที่ไม่ใช่ bug ของเรา (เบราว์เซอร์ยกเลิกเอง/ส่วนขยาย) — ไม่ต้องเก็บ */
const IGNORE = /ResizeObserver loop|AbortError|The operation was aborted|Navigation cancelled|ChunkLoadError|Loading chunk/i;
/** ส่งซ้ำเรื่องเดียวกันเร็วสุดทุก 5 นาที · ทั้งหน้าส่งไม่เกิน 5 ครั้ง/นาที */
const SAME_ERROR_MS = 5 * 60_000;
const MAX_PER_MINUTE = 5;
const KEEP_KEYS = 50;

/**
 * เก็บ error ฝั่งผู้ใช้ส่งไปเซิร์ฟเวอร์ (D-30 · R1-A4)
 * - เรียกจาก ErrorHandler ของ Angular + `unhandledrejection` + 5xx ของ API
 * - ไม่ทำให้แอปช้า/ค้าง: fire-and-forget, จำกัดจำนวน, ไม่ส่งตอนออฟไลน์
 * - ข้อมูลส่วนตัวถูกตัดที่ server อีกชั้น (query string/เบอร์โทร)
 */
@Injectable({ providedIn: 'root' })
export class ClientErrors {
  private readonly config = inject(ApiConfig);
  private readonly recent = new Map<string, number>();
  private readonly sent: number[] = [];
  private installed = false;

  /** ติดตั้งตัวดักของเบราว์เซอร์ — เรียกครั้งเดียวตอนแอปเริ่ม */
  install(): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;
    window.addEventListener('unhandledrejection', (e) => {
      this.report('rejection', e.reason);
    });
    window.addEventListener('error', (e) => {
      // เฉพาะ error ของสคริปต์ (resource error ไม่มี e.error)
      if (e.error) this.report('error', e.error);
    });
  }

  report(kind: Exclude<Kind, 'server'>, error: unknown): void {
    const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
    if (!message || IGNORE.test(message)) return;
    this.send({
      kind,
      message: message.slice(0, 1000),
      stack: error instanceof Error && error.stack ? error.stack.slice(0, 8000) : undefined,
      path: location.pathname,
    });
  }

  /** 5xx จาก API — path ของคำขอ (ไม่รวม query) */
  reportServerError(err: HttpErrorResponse): void {
    if (err.status < 500 || err.url?.includes('/client-errors')) return;
    const body = err.error && typeof err.error === 'object' ? (err.error as { code?: unknown }) : null;
    let path = err.url ?? location.pathname;
    try {
      path = new URL(path, location.origin).pathname;
    } catch {
      // ใช้ค่าเดิม
    }
    this.send({
      kind: 'server',
      message: `HTTP ${err.status} ${err.statusText || 'Server error'}`.trim().slice(0, 1000),
      path,
      status: err.status,
      code: typeof body?.code === 'string' ? body.code.slice(0, 60) : undefined,
    });
  }

  private send(payload: Payload): void {
    if (typeof window === 'undefined' || navigator.onLine === false) return;
    const now = Date.now();
    const key = `${payload.kind}|${payload.status ?? ''}|${payload.code ?? ''}|${payload.message}|${payload.path ?? ''}`;
    if (now - (this.recent.get(key) ?? 0) < SAME_ERROR_MS) return;
    while (this.sent.length && now - this.sent[0] > 60_000) this.sent.shift();
    if (this.sent.length >= MAX_PER_MINUTE) return;
    this.sent.push(now);
    if (this.recent.size >= KEEP_KEYS) this.recent.clear();
    this.recent.set(key, now);

    void fetch(`${this.config.apiBase()}/api/v1/client-errors`, {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => undefined);
  }
}

/** แทน ErrorHandler ของ Angular — log ลง console เหมือนเดิม + ส่งขึ้นเซิร์ฟเวอร์ */
@Injectable()
export class ReportingErrorHandler implements ErrorHandler {
  private readonly errors = inject(ClientErrors);

  handleError(error: unknown): void {
    console.error(error);
    this.errors.report('error', error);
  }
}

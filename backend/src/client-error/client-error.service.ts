import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Request } from 'express';
import pg from 'pg';
import { PG_POOL } from '../db/db.module.js';

export type ClientErrorKind = 'error' | 'rejection' | 'server';
export type ClientErrorSource = 'client' | 'server';

export interface ClientErrorInput {
  kind: ClientErrorKind;
  source: ClientErrorSource;
  message: string;
  stack?: string | null;
  path?: string | null;
  method?: string | null;
  status?: number | null;
  code?: string | null;
  app_version?: string | null;
  user_agent?: string | null;
  user_id?: string | null;
}

/** ตัดข้อมูลส่วนตัวที่มักหลุดมากับ error: query string ใน URL/stack + เบอร์โทรไทย */
const PHONE = /(?<!\d)0[1-9]\d{7,8}(?!\d)/g;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function scrub(text: string, max: number): string {
  return text
    .replace(/([?&])[^\s"'`)]+/g, '$1…') // query string ทั้งก้อน (เก็บแค่ ?)
    .replace(PHONE, '0xxxxxxxxx')
    .replace(UUID, '…')
    .slice(0, max);
}

/** path เก็บเฉพาะ pathname — ตัด query/hash และแทนรหัสยาว/โทเคนใน path */
export function safePath(path: string | null | undefined): string | null {
  if (!path) return null;
  let value = path;
  try {
    value = new URL(path, 'http://local.invalid').pathname;
  } catch {
    value = path.split(/[?#]/, 1)[0];
  }
  // โทเคนลิงก์ (เช่น /p/<24 ตัว>, /g/<24 ตัว>) — เก็บแค่ชื่อเส้นทาง ไม่เก็บตัวโทเคน
  value = value
    .split('/')
    .map((seg) => (seg.length >= 20 ? '…' : seg))
    .join('/');
  return scrub(value, 300) || null;
}

export function normalizeMessage(message: unknown): string {
  const text = typeof message === 'string' ? message.trim() : '';
  return scrub(text || 'Unknown error', 1000);
}

/** fingerprint = hash ของสิ่งที่บอกว่า "เป็น error เดียวกัน" (ไม่เก็บข้อมูลดิบในคีย์) */
export function fingerprintOf(input: {
  kind: ClientErrorKind;
  source: ClientErrorSource;
  status?: number | null;
  code?: string | null;
  message: string;
  path?: string | null;
  app_version?: string | null;
}): string {
  return createHash('sha256')
    .update(
      [input.kind, input.source, input.status ?? '', input.code ?? '', input.message, input.path ?? '', input.app_version ?? ''].join('|'),
    )
    .digest('hex');
}

/**
 * เก็บ error ฝั่งผู้ใช้ + 5xx ของเซิร์ฟเวอร์ (D-30 · R1-A4)
 * - เขียนแบบไม่ทำให้คำขอหลักล้ม (log error ไว้แทน) เพราะเป็นเรื่อง observability
 * - ตรวจ/ตัดข้อมูลส่วนตัวก่อนเขียน (query string, เบอร์โทร)
 * - แถวเดียวต่อ fingerprint · ซ้ำ = count + 1, last_date = ปัจจุบัน
 */
@Injectable()
export class ClientErrorService {
  private readonly logger = new Logger('ClientError');

  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async record(input: ClientErrorInput): Promise<void> {
    const message = normalizeMessage(input.message);
    const path = safePath(input.path);
    const stack = input.stack ? scrub(input.stack, 8000) : null;
    const code = input.code ? scrub(input.code, 60) : null;
    const status = typeof input.status === 'number' && input.status >= 400 && input.status <= 599 ? input.status : null;
    const appVersion = input.app_version ? scrub(input.app_version, 40) : null;
    const userAgent = input.user_agent ? scrub(input.user_agent, 300) : null;
    const fingerprint = fingerprintOf({
      kind: input.kind,
      source: input.source,
      status,
      code,
      message,
      path,
      app_version: appVersion,
    });

    try {
      await this.pool.query(
        `INSERT INTO app.client_error_tb
           (kind, source, fingerprint, message, stack, path, method, status, code, app_version, user_agent, user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (fingerprint) DO UPDATE SET
           count = app.client_error_tb.count + 1,
           last_date = now(),
           message = EXCLUDED.message,
           stack = COALESCE(EXCLUDED.stack, app.client_error_tb.stack),
           user_agent = COALESCE(EXCLUDED.user_agent, app.client_error_tb.user_agent),
           user_id = COALESCE(EXCLUDED.user_id, app.client_error_tb.user_id)`,
        [
          input.kind,
          input.source,
          fingerprint,
          message,
          stack,
          path,
          input.method ? scrub(input.method.toUpperCase(), 10) : null,
          status,
          code,
          appVersion,
          userAgent,
          input.user_id ?? null,
        ],
      );
    } catch (err) {
      this.logger.warn(`could not store client error: ${(err as Error).message}`);
    }
  }

  /** เรียกจาก exception filter เมื่อเจอ 5xx — ใช้ path/method จริง + ผู้ใช้ที่ล็อกอินอยู่ */
  async recordServer(exception: unknown, req: Request, status: number): Promise<void> {
    const err = exception instanceof Error ? exception : new Error(String(exception));
    await this.record({
      kind: 'server',
      source: 'server',
      message: err.message || 'Internal server error',
      stack: err.stack ?? null,
      path: req.path,
      method: req.method,
      status,
      code: (exception as { code?: string } | null)?.code ?? null,
      user_id: (req as Request & { auth?: { userId?: string } }).auth?.userId ?? null,
    });
  }
}

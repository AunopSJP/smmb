import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { startAuthentication } from '@simplewebauthn/browser';
import { firstValueFrom } from 'rxjs';
import type { PasskeyStart } from './session';

/**
 * ยืนยัน passkey ซ้ำก่อนงานอ่อนไหวของแอดมิน (D-36 · อายุ 5 นาที)
 * - interceptor เรียกเองเมื่อเจอ 403 PASSKEY_REAUTH_REQUIRED แล้วยิงคำขอเดิมซ้ำหนึ่งครั้ง
 * - เรียกซ้อนพร้อมกันใช้คำขอเดียว (ผู้ใช้เห็นหน้าต่างยืนยันครั้งเดียว)
 */
@Injectable({ providedIn: 'root' })
export class PasskeyReauth {
  private readonly http = inject(HttpClient);
  private inflight: Promise<boolean> | null = null;

  confirm(): Promise<boolean> {
    this.inflight ??= this.run().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async run(): Promise<boolean> {
    try {
      const start = await firstValueFrom(this.http.post<PasskeyStart>('/api/v1/auth/passkey/reauth/options', {}));
      const response = await startAuthentication({ optionsJSON: start.options });
      await firstValueFrom(this.http.post('/api/v1/auth/passkey/reauth', { ticket: start.ticket, response }));
      return true;
    } catch {
      return false;
    }
  }
}

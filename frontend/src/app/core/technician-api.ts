import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { Job } from './admin-api';
import type { BoxToolsApi } from './box-tools';
import type { BoxStatus } from './owner-api';

export interface TechnicianBoxRow {
  id: string;
  house_no: string | null;
  bound: boolean;
  status: BoxStatus;
  last_seen_at: string | null;
  /** เวอร์ชันเฟิร์มแวร์ที่ตู้รายงานล่าสุด (null = ยังไม่เคยรายงาน) */
  fw: string | null;
  assigned_until: string;
}

export interface TechnicianBoxDetail extends TechnicianBoxRow {
  /** มีเฉพาะตอนตู้ยังไม่ผูกเจ้าของ */
  activation: { url: string; print_code: string } | null;
}

/** ช่างติดตั้ง — api.md §10 */
@Injectable({ providedIn: 'root' })
export class TechnicianApi implements BoxToolsApi {
  private readonly http = inject(HttpClient);

  private path(id: string, rest = ''): string {
    return `/api/v1/technician/boxes/${encodeURIComponent(id)}${rest}`;
  }
  boxes(): Promise<{ data: TechnicianBoxRow[] }> {
    return firstValueFrom(this.http.get<{ data: TechnicianBoxRow[] }>('/api/v1/technician/boxes'));
  }
  box(id: string): Promise<TechnicianBoxDetail> {
    return firstValueFrom(this.http.get<TechnicianBoxDetail>(this.path(id)));
  }
  revealSecret(id: string): Promise<{ box_id: string; device_secret: string }> {
    return firstValueFrom(this.http.post<{ box_id: string; device_secret: string }>(this.path(id, '/device-secret'), {}));
  }
  startTest(id: string): Promise<Job> {
    return firstValueFrom(this.http.post<Job>(this.path(id, '/test-jobs'), {}));
  }
  testJob(id: string, jobId: string): Promise<Job> {
    return firstValueFrom(this.http.get<Job>(this.path(id, `/test-jobs/${encodeURIComponent(jobId)}`)));
  }
  preview(id: string): Promise<{ job_id: string; at: string; jpeg_b64: string } | null> {
    return firstValueFrom(this.http.get<{ job_id: string; at: string; jpeg_b64: string } | null>(this.path(id, '/preview')));
  }
}

import { inject, InjectionToken } from '@angular/core';
import { AdminApi, type Job } from './admin-api';

/** คำสั่งหน้างานที่ปุ่ม "QR ตั้งค่าตู้" และ "ทดสอบปลุกตู้" ใช้ — แอดมินใช้ route ของแอดมิน หน้าช่างใส่ของช่างแทน */
export interface BoxToolsApi {
  revealSecret(id: string): Promise<{ box_id: string; device_secret: string }>;
  startTest(id: string): Promise<Job>;
  testJob(id: string, jobId: string): Promise<Job>;
  preview(id: string): Promise<{ job_id: string; at: string; jpeg_b64: string } | null>;
}

export const BOX_TOOLS = new InjectionToken<BoxToolsApi>('BOX_TOOLS', { providedIn: 'root', factory: () => inject(AdminApi) });

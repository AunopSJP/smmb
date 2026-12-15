import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import pg from 'pg';
import { PG_POOL } from '../db/db.module.js';
import { AdminBoxService } from './admin-box.service.js';
import type { BoxStatus } from './box-config.js';
import type { JobDto } from './box-job.service.js';
import { BoxPreviewService } from './box-preview.service.js';

/** ช่างเห็นแค่รหัสตู้ + บ้านเลขที่ — ไม่มีชื่อ เบอร์ ที่อยู่ หรือหมุดบ้าน (smmb-design.md §21) */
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
  /** QR เปิดใช้ตู้ — มีเฉพาะตอนตู้ยังไม่ผูกเจ้าของ */
  activation: { url: string; print_code: string } | null;
}

@Injectable()
export class TechnicianBoxService {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly boxes: AdminBoxService,
    private readonly previews: BoxPreviewService,
  ) {}

  async list(userId: string): Promise<{ data: TechnicianBoxRow[] }> {
    const rows = await this.boxes.assignedTo(userId);
    return { data: rows };
  }

  async detail(userId: string, boxId: string): Promise<TechnicianBoxDetail> {
    const row = await this.assigned(userId, boxId);
    const qr = row.bound ? undefined : (await this.boxes.detail(boxId)).qr.find((q) => q.slot === 'activate' && q.status === 'active');
    return { ...row, activation: qr ? { url: qr.url, print_code: qr.print_code } : null };
  }

  /** บันทึกการเปิดดูใน data_access_log_tb โดย actor = ช่าง */
  async revealSecret(userId: string, boxId: string): Promise<{ box_id: string; device_secret: string }> {
    await this.assigned(userId, boxId);
    return this.boxes.revealSecret(boxId, userId);
  }

  async createTestJob(userId: string, boxId: string): Promise<JobDto> {
    await this.assigned(userId, boxId);
    return this.boxes.createTestJob(boxId, userId);
  }

  /** เฉพาะงานทดสอบ — งานตรวจจริงมีข้อความ QR ประจำตัวเจ้าหน้าที่อยู่ในผลอ่าน */
  async testJob(userId: string, boxId: string, jobId: string): Promise<JobDto> {
    await this.assigned(userId, boxId);
    const job = await this.boxes.testJob(boxId, jobId);
    if (job.type !== 'test') throw new NotFoundException();
    return job;
  }

  async preview(userId: string, boxId: string): Promise<{ job_id: string; at: string; jpeg_b64: string } | null> {
    await this.assigned(userId, boxId);
    const frame = this.previews.latest(boxId);
    if (!frame) return null;
    const { rowCount } = await this.pool.query(`SELECT 1 FROM app.box_job_tb WHERE box_job_id = $1 AND box_id = $2 AND type = 'test'`, [frame.jobId, boxId]);
    return rowCount ? { job_id: frame.jobId, at: frame.at.toISOString(), jpeg_b64: frame.jpeg.toString('base64') } : null;
  }

  private async assigned(userId: string, boxId: string): Promise<TechnicianBoxRow> {
    const [row] = await this.boxes.assignedTo(userId, boxId);
    if (!row) throw new NotFoundException();
    return row;
  }
}

import { Controller, Get, HttpCode, HttpStatus, Param, Post, Res } from '@nestjs/common';
import { Matches } from 'class-validator';
import type { Response } from 'express';
import { Auth, RequireRole } from '../auth/auth.decorators.js';
import type { AuthContext } from '../auth/session.service.js';
import { TechnicianBoxService } from './technician-box.service.js';

class BoxIdParam {
  @Matches(/^BX-\d{5,10}$/) box_id!: string;
}
class TestJobParam extends BoxIdParam {
  @Matches(/^J-[0-9a-f]{6}$/) job_id!: string;
}

/** ช่างติดตั้ง (api.md §10) — เฉพาะตู้ที่ได้รับมอบหมายและยังไม่หมดอายุ นอกนั้น 404 */
@RequireRole('technician')
@Controller('api/v1/technician/boxes')
export class TechnicianBoxController {
  constructor(private readonly boxes: TechnicianBoxService) {}

  @Get()
  list(@Auth() auth: AuthContext) {
    return this.boxes.list(auth.userId);
  }

  @Get(':box_id')
  detail(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.detail(auth.userId, p.box_id);
  }

  @HttpCode(HttpStatus.OK)
  @Post(':box_id/device-secret')
  revealSecret(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.revealSecret(auth.userId, p.box_id);
  }

  @Post(':box_id/test-jobs')
  testJob(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.createTestJob(auth.userId, p.box_id);
  }

  @Get(':box_id/test-jobs/:job_id')
  viewTestJob(@Auth() auth: AuthContext, @Param() p: TestJobParam) {
    return this.boxes.testJob(auth.userId, p.box_id, p.job_id);
  }

  /** ภาพจากกล้องเฉพาะของงานทดสอบ — ภาพตอนตรวจจริง (โหมดดูภาพสดของแอดมิน) ช่างดูไม่ได้ */
  @Get(':box_id/preview')
  async preview(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Res({ passthrough: true }) res: Response) {
    const frame = await this.boxes.preview(auth.userId, p.box_id);
    res.setHeader('Cache-Control', 'no-store');
    if (!frame) {
      res.status(HttpStatus.NO_CONTENT);
      return;
    }
    return frame;
  }
}

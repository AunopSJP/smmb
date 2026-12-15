import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Inject, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import pg from 'pg';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Auth, RequireRole } from '../auth/auth.decorators.js';
import { RequireAdminReauth } from '../auth/admin-reauth.guard.js';
import type { AuthContext } from '../auth/session.service.js';
import { PG_POOL } from '../db/db.module.js';
import { CONFIG_LIMITS } from './box-config.js';
import { BoxConfigService } from './box-config.service.js';
import { AdminBoxService } from './admin-box.service.js';
import { BoxPreviewService } from './box-preview.service.js';
import { FirmwareService } from './firmware.service.js';
import { JobHub } from './job-hub.js';
import type { BeepPattern } from './box-protocol.service.js';

class BoxIdParam {
  @Matches(/^BX-\d{5,10}$/) box_id!: string;
}
class TestJobParam extends BoxIdParam {
  @Matches(/^J-[0-9a-f]{6}$/) job_id!: string;
}

class FirmwareVersionParam {
  @Matches(/^[0-9A-Za-z._+-]{1,32}$/) version!: string;
}

class FirmwareTargetDto {
  /** null = ยกเลิกงานอัปเดต */
  @IsOptional() @Matches(/^[0-9A-Za-z._+-]{1,32}$/) version?: string | null;
}

class RegisterBoxesDto {
  /** ลงทะเบียนครั้งละไม่เกิน 50 ตู้ */
  @IsInt() @Min(1) @Max(50) count!: number;
}

class TechnicianDto {
  /** null = ถอนการมอบหมาย */
  @ValidateIf((_o, v) => v !== null) @Matches(/^U-\d{1,12}$/) user_id!: string | null;
}

class SiteDto {
  /** null = ถอดตู้ออกจากสถานที่ */
  @ValidateIf((_o, v) => v !== null) @IsUUID() site_id!: string | null;
}

class ServiceDto {
  @IsBoolean() active!: boolean;
  /** เหตุผลที่ปิด (ไม่บังคับ · ตอนเปิดไม่ใช้) */
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
}

/** ค่าทับเฉพาะตู้ — ส่งเฉพาะที่จะทับ (ช่วงตัวเลขเดียวกับค่ากลาง) */
class BoxConfigOverrideDto {
  @IsOptional() @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) report_at?: string;
  @IsOptional() @IsInt() @Min(CONFIG_LIMITS.scan_timeout_s[0]) @Max(CONFIG_LIMITS.scan_timeout_s[1]) scan_timeout_s?: number;
  @IsOptional() @IsInt() @Min(CONFIG_LIMITS.max_attempts[0]) @Max(CONFIG_LIMITS.max_attempts[1]) max_attempts?: number;
  @IsOptional() @IsBoolean() flash_when_dark?: boolean;
  @IsOptional() @IsInt() @Min(CONFIG_LIMITS.longpoll_wait_s[0]) @Max(CONFIG_LIMITS.longpoll_wait_s[1]) longpoll_wait_s?: number;
  /** ประหยัดไฟ Wi-Fi ของตู้นี้ (ค่ากลางเป็นปิดเสมอ — ตั้งเฉพาะตู้ที่สัญญาณดี) */
  @IsOptional() @IsBoolean() wifi_power_save?: boolean;
  /** หลับลึกนอกเวลาตรวจ (ประหยัดไฟมาก · นอกเวลาตรวจตู้รับคำสั่งแอดมินไม่ได้) */
  @IsOptional() @IsBoolean() sleep_outside_window?: boolean;
  /** เพดานเวลาตรวจรวมต่อวันของตู้นี้ (ชม. · เช่น ตู้เดโมขยายเป็น 24) */
  @IsOptional() @IsInt() @Min(1) @Max(24) patrol_hours_limit?: number;
}

class UnbindDto {
  /** เหตุผล (บันทึกไว้ในประวัติแอดมิน) เช่น "ขายบ้าน" */
  @IsString() @Length(1, 200) reason!: string;
  /** true = สั่งตู้ลืม Wi-Fi แล้วกลับโหมดตั้งค่าด้วย (ตู้ต้องออนไลน์ถึงจะรับคำสั่ง · หมดอายุ 24 ชม.) */
  @IsOptional() @IsBoolean() reset_wifi?: boolean;
}

class BeepDto {
  /** รูปแบบเสียง: ready(สั้น1) pass(สั้น2) retry(ยาว1) fail(ยาว3) error(ยาว1+สั้น2) wifi(สั้น3) */
  @IsIn(['ready', 'pass', 'retry', 'fail', 'error', 'wifi']) pattern!: BeepPattern;
}

class ReissueQrDto {
  @IsArray() @ArrayNotEmpty() @ArrayUnique() @IsIn([1, 2], { each: true }) slots!: (1 | 2)[];
  @IsUUID() request_id!: string;
}

class ListBoxesQuery {
  @IsOptional() @IsString() @MaxLength(50) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) per_page = 20;
}

/** api.md §9.5 BoxConfigDefaults — ช่วงตัวเลขตาม §0 */
class BoxConfigDto {
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) report_at!: string;
  @IsInt() @Min(CONFIG_LIMITS.scan_timeout_s[0]) @Max(CONFIG_LIMITS.scan_timeout_s[1]) scan_timeout_s!: number;
  @IsInt() @Min(CONFIG_LIMITS.max_attempts[0]) @Max(CONFIG_LIMITS.max_attempts[1]) max_attempts!: number;
  @IsBoolean() flash_when_dark!: boolean;
  @IsInt() @Min(CONFIG_LIMITS.longpoll_wait_s[0]) @Max(CONFIG_LIMITS.longpoll_wait_s[1]) longpoll_wait_s!: number;
  /** หลับลึกนอกเวลาตรวจ (ค่ากลาง) — ไม่ส่ง = คงค่าเดิม */
  @IsOptional() @IsBoolean() sleep_outside_window?: boolean;
}

/** แอดมิน: ตู้ (api.md §9.4) + ค่าตั้งค่าตู้ (§9.5) */
@RequireRole('admin')
@Controller('api/v1/admin')
export class AdminBoxController {
  constructor(
    private readonly boxes: AdminBoxService,
    private readonly configs: BoxConfigService,
    private readonly preview: BoxPreviewService,
    private readonly firmware: FirmwareService,
    private readonly jobs: JobHub,
    @Inject(PG_POOL) private readonly pool: pg.Pool,
  ) {}

  /** ลงทะเบียนตู้ตอนผลิต → รหัสลับประจำตู้ (ได้ครั้งเดียว) + QR ชุดแรก */
  @Post('boxes')
  register(@Auth() auth: AuthContext, @Body() body: RegisterBoxesDto) {
    return this.boxes.register(body.count, auth.userId);
  }

  @Get('boxes')
  list(@Query() q: ListBoxesQuery) {
    return this.boxes.list({ q: q.q?.trim() || undefined, page: q.page, perPage: q.per_page });
  }

  /** W-17: ดู long-poll waiter + งานที่ยังไม่จบ (debug ตู้ตื่นหรือยัง) */
  @Get('diagnostics/box-jobs')
  async boxJobs() {
    const { rows } = await this.pool.query<{
      box_job_id: string;
      box_id: string;
      type: string;
      created_date: Date;
      expire_date: Date;
      delivered_date: Date | null;
      ready_date: Date | null;
    }>(
      `SELECT box_job_id, box_id, type, created_date, expire_date, delivered_date, ready_date
       FROM app.box_job_tb
       WHERE result IS NULL AND expire_date > now()
       ORDER BY created_date DESC
       LIMIT 100`,
    );
    return {
      waiting: this.jobs.waiting,
      waiting_by_box: this.jobs.snapshot(),
      open_jobs: rows.map((r) => ({
        id: r.box_job_id,
        box_id: r.box_id,
        type: r.type,
        created_at: r.created_date.toISOString(),
        expires_at: r.expire_date.toISOString(),
        delivered_at: r.delivered_date?.toISOString() ?? null,
        ready_at: r.ready_date?.toISOString() ?? null,
      })),
    };
  }

  @RequireAdminReauth()
  @Get('boxes/:box_id')
  detail(@Param() p: BoxIdParam) {
    return this.boxes.detail(p.box_id);
  }

  @Post('boxes/:box_id/qr/reissue')
  reissueQr(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: ReissueQrDto) {
    return this.boxes.reissueQr(p.box_id, body.slots, body.request_id, auth.userId);
  }

  /** มอบหมายตู้ให้ช่างติดตั้ง (หมดเองใน 7 วัน) / ถอน (api.md §10) */
  @Put('boxes/:box_id/technician')
  assignTechnician(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: TechnicianDto) {
    return this.boxes.assignTechnician(p.box_id, body.user_id, auth.userId);
  }

  /** ผูก/ถอดตู้กับสถานที่ของแพ็กเกจจุดตรวจ (D-07) */
  @Put('boxes/:box_id/site')
  assignSite(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: SiteDto) {
    return this.boxes.assignSite(p.box_id, body.site_id, auth.userId);
  }

  /** เปิด/ปิดบริการตู้ (api.md §9.4) */
  @Patch('boxes/:box_id/service')
  setService(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: ServiceDto) {
    return this.boxes.setService(p.box_id, body.active, body.reason ?? null, auth.userId);
  }

  /** ยกเลิกการผูกตู้ (ขายบ้าน / ย้ายออก) → ออก QR เปิดใช้ตู้ใบใหม่ (api.md §9.4) */
  @Post('boxes/:box_id/unbind')
  @HttpCode(HttpStatus.OK)
  unbind(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: UnbindDto) {
    return this.boxes.unbind(p.box_id, body.reason, auth.userId, body.reset_wifi ?? false);
  }

  /** ทดสอบเสียง buzzer ของตู้ */
  @Post('boxes/:box_id/beep')
  @HttpCode(HttpStatus.OK)
  requestBeep(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: BeepDto) {
    return this.boxes.requestBeep(p.box_id, body.pattern, auth.userId);
  }

  /** กลับสแตนบาย: ตู้ถือ long-poll ตลอด พร้อมรับการสแกน QR ทันที */
  @Post('boxes/:box_id/standby')
  @HttpCode(HttpStatus.OK)
  requestStandby(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.requestStandby(p.box_id, auth.userId);
  }

  /** สั่งตู้ลืม Wi-Fi แล้วกลับโหมดตั้งค่า */
  @Post('boxes/:box_id/wifi-reset')
  @HttpCode(HttpStatus.OK)
  requestWifiReset(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.requestWifiReset(p.box_id, auth.userId);
  }

  /** ยกเลิกคำสั่งลืม Wi-Fi ที่ตู้ยังไม่ได้รับ */
  @Delete('boxes/:box_id/wifi-reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancelWifiReset(@Auth() auth: AuthContext, @Param() p: BoxIdParam): Promise<void> {
    await this.boxes.cancelWifiReset(p.box_id, auth.userId);
  }

  /** ตั้งค่าทับเฉพาะตู้ (แทนที่ทั้งชุด · ส่ง {} = ใช้ค่ากลางทั้งหมด) */
  @Put('boxes/:box_id/config')
  setBoxConfig(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: BoxConfigOverrideDto) {
    return this.configs.setBoxConfig(p.box_id, { ...body }, auth.userId);
  }

  @Delete('boxes/:box_id/config')
  resetConfig(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.configs.resetBoxConfig(p.box_id, auth.userId);
  }

  @Delete('boxes/:box_id')
  remove(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.remove(p.box_id, auth.userId);
  }

  /** งานทดสอบ (ปลุกตู้ + กล้อง) — ตู้ต้องถือ long-poll อยู่ ไม่งั้นงานหมดอายุใน 60 วิ */
  /** เปิดดูรหัสลับประจำตู้อีกครั้ง (เขียนลงบอร์ด) — บันทึกการเปิดดูทุกครั้ง */
  @RequireAdminReauth()
  @HttpCode(HttpStatus.OK)
  @Post('boxes/:box_id/device-secret')
  revealSecret(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.revealSecret(p.box_id, auth.userId);
  }

  @Post('boxes/:box_id/test-jobs')
  testJob(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.createTestJob(p.box_id, auth.userId);
  }

  @Get('boxes/:box_id/test-jobs/:job_id')
  viewTestJob(@Param() p: TestJobParam) {
    return this.boxes.testJob(p.box_id, p.job_id);
  }

  /** โหมดดูภาพสดตอนเจ้าหน้าที่ตรวจจริง: สถานะ / เปิด 15 นาที / ปิด (บันทึกใน data_access_log_tb) */
  @Get('boxes/:box_id/live-view')
  liveView(@Param() p: BoxIdParam) {
    return this.boxes.liveView(p.box_id);
  }

  @Post('boxes/:box_id/live-view')
  @HttpCode(HttpStatus.OK)
  liveViewOn(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.setLiveView(p.box_id, true, auth.userId);
  }

  @Delete('boxes/:box_id/live-view')
  liveViewOff(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.boxes.setLiveView(p.box_id, false, auth.userId);
  }

  /** ภาพล่าสุดจากกล้องตอนทดสอบ (หน้า D04) — ไม่มีภาพ/เก่าเกิน 30 วิ → 204 */
  @Get('boxes/:box_id/preview')
  previewFrame(@Param() p: BoxIdParam, @Res({ passthrough: true }) res: Response) {
    const frame = this.preview.latest(p.box_id);
    res.setHeader('Cache-Control', 'no-store');
    if (!frame) {
      res.status(HttpStatus.NO_CONTENT);
      return;
    }
    return { job_id: frame.jobId, at: frame.at.toISOString(), jpeg_b64: frame.jpeg.toString('base64') };
  }

  /** เฟิร์มแวร์ที่อัปโหลดไว้ (ล่าสุดก่อน) */
  @Get('firmware')
  listFirmware() {
    return this.firmware.list();
  }

  /** อัปเดตอัตโนมัติ: เวอร์ชันที่ตู้ทุกใบต้องใช้ (null = ปิด) */
  @Get('firmware/auto')
  getFirmwareAuto() {
    return this.firmware.getAuto();
  }

  /** เปิด/เปลี่ยน/ปิด (version = null) การอัปเดตอัตโนมัติให้ตู้ทุกใบ */
  @Put('firmware/auto')
  setFirmwareAuto(@Auth() auth: AuthContext, @Body() body: FirmwareTargetDto) {
    return this.firmware.setAuto(body.version ?? null, auth.userId);
  }

  /** อัปโหลดไฟล์ .bin (body = ไบต์ดิบ) ตั้งชื่อเวอร์ชันเอง — ต้องตรงกับ FW_VERSION ในไฟล์ ไม่งั้นตู้จะอัปเดตซ้ำ */
  @Post('firmware/:version')
  uploadFirmware(@Auth() auth: AuthContext, @Param() p: FirmwareVersionParam, @Req() req: Request) {
    if (!Buffer.isBuffer(req.body)) throw new BadRequestException('send the .bin file as the raw request body');
    return this.firmware.upload(p.version, req.body, auth.userId);
  }

  @HttpCode(HttpStatus.NO_CONTENT)
  @Delete('firmware/:version')
  async removeFirmware(@Param() p: FirmwareVersionParam): Promise<void> {
    await this.firmware.remove(p.version);
  }

  /** สั่งตู้อัปเดต (หรือยกเลิกด้วย version = null) — ตู้รับตอน long-poll แล้วโหลดไปลงเอง */
  @HttpCode(HttpStatus.NO_CONTENT)
  @Put('boxes/:box_id/firmware')
  async setFirmwareTarget(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: FirmwareTargetDto): Promise<void> {
    await this.firmware.setTarget(p.box_id, body.version ?? null, auth.userId);
  }

  @Get('box-config')
  getConfig() {
    return this.configs.defaultsDto();
  }

  /** แก้ค่ากลาง → config_ver ของทุกตู้เปลี่ยน → ตู้รับค่าใหม่ตอน boot/รายงานรายวันครั้งถัดไป */
  @Put('box-config')
  setConfig(@Auth() auth: AuthContext, @Body() body: BoxConfigDto) {
    const { report_at, scan_timeout_s, max_attempts, flash_when_dark, longpoll_wait_s, sleep_outside_window } = body;
    return this.configs.setDefaults(
      {
        report_at,
        scan_timeout_s,
        max_attempts,
        flash_when_dark,
        longpoll_wait_s,
        ...(sleep_outside_window === undefined ? {} : { sleep_outside_window }),
      },
      auth.userId,
    );
  }
}

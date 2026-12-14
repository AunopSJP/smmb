import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import type { Request, Response } from 'express';
import { Auth, RequireRole } from '../auth/auth.decorators.js';
import { RequireAdminReauth } from '../auth/admin-reauth.guard.js';
import type { AuthContext } from '../auth/session.service.js';
import { PlanService } from './plan.service.js';

class PlanCodeDto {
  @IsString() @Length(2, 31) @Matches(/^[a-z][a-z0-9_]{1,30}$/) plan_code!: string;
}
class RejectDto {
  @IsString() @Length(1, 300) reason!: string;
}
class PaymentInfoDto {
  @IsOptional() @IsString() @MaxLength(80) bank?: string;
  @IsOptional() @IsString() @MaxLength(40) account_no?: string;
  @IsOptional() @IsString() @MaxLength(80) account_name?: string;
  @IsOptional() @IsString() @MaxLength(40) promptpay?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
class RequestsQuery {
  @IsOptional() @IsIn(['pending_review', 'pending_payment', 'approved', 'rejected', 'cancelled']) status?:
    | 'pending_review'
    | 'pending_payment'
    | 'approved'
    | 'rejected'
    | 'cancelled';
}
class ProductQuery {
  @IsOptional() @IsIn(['box', 'tour']) product?: 'box' | 'tour';
}

const sendImage = (res: Response, p: { mime: string; image: Buffer }) => {
  res.set({ 'Content-Type': p.mime, 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' });
  return new StreamableFile(p.image);
};

/** เจ้าของบ้าน/เจ้าของสถานที่: ดูตัวเลือก/เปลี่ยนแพ็ก/คำขอ+สลิป (แยกตามผลิตภัณฑ์ box/tour) */
@RequireRole('owner', 'site_owner')
@Controller('api/v1/me/plan')
export class PlanController {
  constructor(private readonly plans: PlanService) {}

  @Get('options')
  options(@Auth() auth: AuthContext, @Query() q: ProductQuery) {
    return this.plans.options(auth.userId, q.product ?? 'box');
  }

  /** แพ็กฟรีเปลี่ยนทันที · แพ็กเสียเงินต้องขอที่ POST /me/plan-requests */
  @HttpCode(HttpStatus.OK)
  @Put()
  switch(@Auth() auth: AuthContext, @Body() dto: PlanCodeDto) {
    return this.plans.switchFree(auth.userId, dto.plan_code);
  }
}

@RequireRole('owner', 'site_owner')
@Controller('api/v1/me/plan-requests')
export class PlanRequestController {
  constructor(private readonly plans: PlanService) {}

  @Post()
  create(@Auth() auth: AuthContext, @Body() dto: PlanCodeDto) {
    return this.plans.requestChange(auth.userId, dto.plan_code);
  }

  @Get()
  list(@Auth() auth: AuthContext, @Query() q: ProductQuery) {
    return this.plans.myRequests(auth.userId, q.product);
  }

  /** อัปโหลดสลิปเป็นไบต์ดิบ (JPEG/PNG/WebP ≤ 2 MB) */
  @Post(':id/slip')
  @HttpCode(HttpStatus.OK)
  async upload(@Auth() auth: AuthContext, @Param('id') id: string, @Req() req: Request) {
    if (!Buffer.isBuffer(req.body)) {
      throw new BadRequestException('slip must be sent as raw image bytes');
    }
    return this.plans.uploadSlip(auth.userId, id, req.body);
  }

  @Get(':id/slip')
  async slip(@Auth() auth: AuthContext, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    return sendImage(res, await this.plans.mySlip(auth.userId, id));
  }

  @HttpCode(HttpStatus.OK)
  @Post(':id/cancel')
  cancel(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.plans.cancel(auth.userId, id);
  }
}

/** แอดมิน: บัญชีรับโอน + คิวตรวจสลิป */
@RequireRole('admin')
@Controller('api/v1/admin')
export class PlanAdminController {
  constructor(private readonly plans: PlanService) {}

  @Get('settings/payment-info')
  paymentInfo() {
    return this.plans.paymentInfo();
  }

  @Put('settings/payment-info')
  setPaymentInfo(@Auth() auth: AuthContext, @Body() dto: PaymentInfoDto) {
    return this.plans.setPaymentInfo(auth.userId, dto);
  }

  @Get('plan-requests')
  requests(@Query() q: RequestsQuery) {
    return this.plans.adminRequests(q.status ?? 'pending_review');
  }

  @RequireAdminReauth()
  @Get('plan-requests/:id/slip')
  async slip(@Auth() auth: AuthContext, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    return sendImage(res, await this.plans.adminSlip(auth.userId, id));
  }

  @RequireAdminReauth()
  @HttpCode(HttpStatus.OK)
  @Post('plan-requests/:id/approve')
  approve(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.plans.approve(auth.userId, id);
  }

  @HttpCode(HttpStatus.OK)
  @Post('plan-requests/:id/reject')
  reject(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: RejectDto) {
    return this.plans.reject(auth.userId, id, dto.reason);
  }
}

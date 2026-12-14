import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import type { Role } from '../auth/account.service.js';
import { Auth, RequireRole } from '../auth/auth.decorators.js';
import { RequireAdminReauth } from '../auth/admin-reauth.guard.js';
import { normalizePhone } from '../auth/phone.js';
import type { AuthContext } from '../auth/session.service.js';
import { RateLimit } from '../rate-limit/rate-limit.guard.js';
import { AdminAgencyService } from './admin-agency.service.js';
import { SupportService } from '../support/support.service.js';
import { AdminUsersService } from './admin-users.service.js';
import { ADMIN_LOG_TYPES, AdminLogsService, type AdminLogType } from './admin-logs.service.js';
import { TechnicianRequestService, type TechnicianRequestStatus } from '../box/technician-request.service.js';
import { AdminOverviewService } from './admin-overview.service.js';
import { MyDataService } from '../auth/my-data.service.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class AgencyIdParam {
  @IsUUID() id!: string;
}
class UserIdParam {
  @Matches(/^U-\d{1,12}$/) id!: string;
}
class UserRoleParam extends UserIdParam {
  @IsIn(['admin', 'owner', 'officer', 'technician', 'site_owner', 'guard']) role!: Role;
}

class ListAgenciesQuery {
  @IsOptional() @IsIn(['pending', 'approved', 'rejected', 'suspended']) status?: 'pending' | 'approved' | 'rejected' | 'suspended';
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

class RejectAgencyDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) reason?: string;
}

class SuspendAgencyDto {
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString() @Length(3, 300) reason!: string;
}

class HeadInfo {
  @Transform(trim) @IsString() @Length(1, 100) name!: string;
  @Transform(({ value }) => normalizePhone(value) ?? value)
  @IsString()
  @Matches(/^0[1-9]\d{8}$/, { message: 'phone must be a Thai mobile number like 0812345678' })
  phone!: string;
}
class CreateAgencyDto {
  @Transform(trim) @IsString() @Length(1, 200) name!: string;
  @IsIn(['police', 'guard', 'other']) type!: 'police' | 'guard' | 'other';
  @Transform(trim) @IsString() @Length(3, 200) contact!: string;
  @ValidateNested() @Type(() => HeadInfo) head!: HeadInfo;
}

class CreateTechnicianDto extends HeadInfo {}

class SupportContactDto {
  @Transform(trim) @IsString() @Length(1, 500) contact!: string;
}

class ListUsersQuery {
  @IsOptional() @IsIn(['admin', 'owner', 'officer', 'head', 'technician', 'site_owner', 'guard']) role?: Role | 'head';
  @IsOptional() @IsIn(['active', 'disabled']) status?: 'active' | 'disabled';
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  /** `pending` = บัญชีที่ผู้ใช้ขอลบและยังอยู่ในช่วงพัก 7 วัน (กู้ได้) */
  @IsOptional() @IsIn(['pending']) deleted?: 'pending';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) per_page: number = 20;
}

class SetUserStatusDto {
  @IsIn(['active', 'disabled']) status!: 'active' | 'disabled';
}

class PutRoleDto {
  @IsOptional() @IsInt() @Min(0) @Max(100) level?: number;
  @IsOptional() @IsIn(['active', 'disabled']) status?: 'active' | 'disabled';
}

class ListLogsQuery {
  @IsOptional() @Transform(({ value }) => typeof value === 'string' ? value.split(',') : value) @IsArray() @IsIn(ADMIN_LOG_TYPES, { each: true }) type?: AdminLogType[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) per_page = 100;
}

class TechnicianRequestsQuery {
  @IsOptional() @IsIn(['open', 'scheduled', 'done', 'cancelled']) status?: TechnicianRequestStatus;
}

class UpdateTechnicianRequestDto {
  @IsIn(['open', 'scheduled', 'done']) status!: 'open' | 'scheduled' | 'done';
  @ValidateIf((dto: UpdateTechnicianRequestDto) => dto.status === 'scheduled') @IsDateString() scheduled_at?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}

class TechnicianRequestIdParam {
  @IsUUID() id!: string;
}

// docs/api.md §9 — แอดมินเท่านั้น
@RequireRole('admin')
@Controller('api/v1/admin')
export class AdminController {
  constructor(
    private readonly agencies: AdminAgencyService,
    private readonly users: AdminUsersService,
    private readonly support: SupportService,
    private readonly logs: AdminLogsService,
    private readonly technicianRequests: TechnicianRequestService,
    private readonly overview: AdminOverviewService,
    private readonly myData: MyDataService,
  ) {}

  // ── §9.2 หน่วยงาน ──────────────────────────────────────────────────────

  @Get('overview')
  getOverview() {
    return this.overview.get();
  }

  @Get('agencies')
  listAgencies(@Query() q: ListAgenciesQuery) {
    return this.agencies.list(q);
  }

  @RequireAdminReauth()
  @Get('agencies/:id')
  getAgency(@Auth() auth: AuthContext, @Param() p: AgencyIdParam) {
    return this.agencies.get(auth.userId, p.id);
  }

  @HttpCode(HttpStatus.OK)
  @Post('agencies/:id/approve')
  approveAgency(@Auth() auth: AuthContext, @Param() p: AgencyIdParam) {
    return this.agencies.approve(auth.userId, p.id);
  }

  @HttpCode(HttpStatus.OK)
  @Post('agencies/:id/reject')
  async rejectAgency(@Auth() auth: AuthContext, @Param() p: AgencyIdParam, @Body() dto: RejectAgencyDto) {
    await this.agencies.reject(auth.userId, p.id, dto.reason || undefined);
    return { ok: true };
  }

  @HttpCode(HttpStatus.OK)
  @Post('agencies/:id/suspend')
  async suspendAgency(@Auth() auth: AuthContext, @Param() p: AgencyIdParam, @Body() dto: SuspendAgencyDto) {
    await this.agencies.suspend(auth.userId, p.id, dto.reason);
    return { ok: true };
  }

  @HttpCode(HttpStatus.OK)
  @Post('agencies/:id/restore')
  async restoreAgency(@Auth() auth: AuthContext, @Param() p: AgencyIdParam) {
    await this.agencies.restore(auth.userId, p.id);
    return { ok: true };
  }

  @Post('agencies')
  createAgency(@Auth() auth: AuthContext, @Body() dto: CreateAgencyDto) {
    return this.agencies.create(auth.userId, dto);
  }

  // ── §3.1 ช่องทางติดต่อผู้ดูแล ─────────────────────────────────────────

  @Put('settings/support-contact')
  setSupportContact(@Auth() auth: AuthContext, @Body() dto: SupportContactDto) {
    return this.support.set(auth.userId, dto.contact);
  }

  // ── §9.3 ผู้ใช้ ────────────────────────────────────────────────────────

  @Get('logs')
  listLogs(@Query() q: ListLogsQuery) {
    return this.logs.list({ types: q.type, page: q.page, perPage: q.per_page });
  }

  @Get('technician-requests')
  listTechnicianRequests(@Query() q: TechnicianRequestsQuery) {
    return this.technicianRequests.adminList(q.status);
  }

  @Patch('technician-requests/:id')
  updateTechnicianRequest(@Param() p: TechnicianRequestIdParam, @Body() body: UpdateTechnicianRequestDto) {
    return this.technicianRequests.update(p.id, body);
  }

  /** สร้างบัญชีช่างติดตั้ง (เบอร์ที่มีบัญชีแล้ว = เพิ่มบทบาท ไม่แตะรหัส) */
  @Post('technicians')
  createTechnician(@Auth() auth: AuthContext, @Body() dto: CreateTechnicianDto) {
    return this.users.createTechnician(auth.userId, dto);
  }

  /** ทางสำรอง: แอดมินสร้างเจ้าของสถานที่ตรง ๆ (ปกติลูกค้าสมัครเองแล้วอนุมัติที่ D18) */
  @Post('site-owners')
  createSiteOwner(@Auth() auth: AuthContext, @Body() dto: CreateTechnicianDto) {
    return this.users.createSiteOwner(auth.userId, dto);
  }

  @RequireAdminReauth()
  @Get('users')
  listUsers(@Query() q: ListUsersQuery) {
    return this.users.list({ role: q.role, status: q.status, q: q.q, deleted: q.deleted, page: q.page, perPage: q.per_page });
  }

  @RequireAdminReauth()
  @Get('users/:id')
  getUser(@Auth() auth: AuthContext, @Param() p: UserIdParam) {
    return this.users.get(auth.userId, p.id);
  }

  @Patch('users/:id')
  async setUserStatus(@Auth() auth: AuthContext, @Param() p: UserIdParam, @Body() dto: SetUserStatusDto) {
    await this.users.setStatus(auth.userId, p.id, dto.status);
    return { ok: true };
  }

  @Put('users/:id/roles/:role')
  async putRole(@Auth() auth: AuthContext, @Param() p: UserRoleParam, @Body() dto: PutRoleDto) {
    await this.users.putRole(auth.userId, p.id, p.role, dto);
    return { ok: true };
  }

  @Delete('users/:id/roles/:role')
  async deleteRole(@Auth() auth: AuthContext, @Param() p: UserRoleParam) {
    await this.users.deleteRole(auth.userId, p.id, p.role);
    return { ok: true };
  }

  /** รหัสชั่วคราวแสดงครั้งเดียว — ไม่เก็บ ไม่ log */
  @RequireAdminReauth()
  @RateLimit({ limit: 10, windowSec: 60 })
  @HttpCode(HttpStatus.OK)
  @Post('users/:id/reset-password')
  resetPassword(@Auth() auth: AuthContext, @Param() p: UserIdParam) {
    return this.users.resetPassword(auth.userId, p.id);
  }

  /** กู้บัญชีที่ผู้ใช้ขอลบ (ภายในช่วงพัก 7 วัน · ยังไม่ anonymize) — api.md §3.2 */
  @RateLimit({ limit: 10, windowSec: 60 })
  @HttpCode(HttpStatus.OK)
  @Post('users/:id/restore')
  restoreUser(@Auth() auth: AuthContext, @Param() p: UserIdParam) {
    return this.myData.restore(auth.userId, p.id);
  }
}

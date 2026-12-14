import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { Auth, RequireRole } from '../auth/auth.decorators.js';
import type { AuthContext } from '../auth/session.service.js';
import { InstallRequestService, type InstallStatus } from './install-request.service.js';

class CreateInstallDto {
  @IsOptional() @Matches(/^BX-\d{5,10}$/) box_id?: string;
  @IsOptional() @IsUUID() site_id?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(20) quantity!: number;
  @Matches(/^0[0-9]{9}$/) phone!: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

class InstallQuery {
  @IsOptional() @IsIn(['pending', 'contacted', 'scheduled', 'done', 'cancelled']) status?: InstallStatus;
}

class UpdateInstallDto {
  @IsIn(['pending', 'contacted', 'scheduled', 'done', 'cancelled']) status!: InstallStatus;
  @IsOptional() @IsString() @MaxLength(1000) admin_note?: string;
  @IsOptional() @Matches(/^U-\d{1,12}$/) technician_user_id?: string | null;
}

class InstallIdParam {
  @IsUUID() id!: string;
}

@Controller('api/v1/me/install-requests')
export class OwnerInstallRequestController {
  constructor(private readonly installs: InstallRequestService) {}

  @RequireRole('owner', 'site_owner')
  @Post()
  create(@Auth() auth: AuthContext, @Body() dto: CreateInstallDto) {
    return this.installs.create(auth.userId, dto);
  }

  @RequireRole('owner', 'site_owner')
  @Get()
  list(@Auth() auth: AuthContext) {
    return this.installs.listMine(auth.userId);
  }
}

@Controller('api/v1/admin/install-requests')
@RequireRole('admin')
export class AdminInstallRequestController {
  constructor(private readonly installs: InstallRequestService) {}

  @Get()
  list(@Query() q: InstallQuery) {
    return this.installs.adminList(q.status);
  }

  @HttpCode(HttpStatus.OK)
  @Patch(':id')
  update(@Auth() auth: AuthContext, @Param() p: InstallIdParam, @Body() dto: UpdateInstallDto) {
    return this.installs.update(auth.userId, p.id, dto);
  }
}

import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { AccessService } from '../auth/access.service.js';
import { Auth, RequireRole } from '../auth/auth.decorators.js';
import type { AuthContext } from '../auth/session.service.js';
import { ZoneRequestService } from './zone-request.service.js';
import { ZoneService, type ZoneFilter } from './zone.service.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

class ZoneIdParam {
  @IsUUID() id!: string;
}

class ZoneListQuery {
  /** ตัวกรอง ไม่ใช่สิทธิ์ — หัวหน้าเห็นได้ทุกโซนของหน่วยงาน (design §18) */
  @IsOptional() @IsIn(['mine', 'all']) zone?: ZoneFilter;
}

class AreaFields {
  /** จังหวัด + เขต/อำเภอ ต้องมาคู่กัน (แขวง/ตำบลไม่บังคับ) · ส่ง "" ทั้งหมด = ล้างพื้นที่ */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) province?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) district?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) subdistrict?: string;
}

class CreateZoneDto extends AreaFields {
  @Transform(trim) @IsString() @Length(1, 50) name!: string;
  /** [["06:00","09:00"], …] — ตรวจละเอียดใน normalizeWindows (400 WINDOWS_INVALID) */
  @IsArray() windows!: unknown[];
}

class UpdateZoneDto extends AreaFields {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 50) name?: string;
  @IsOptional() @IsArray() windows?: unknown[];
}

class SetHousesDto {
  @IsArray() @ArrayMaxSize(2000) @Matches(/^BX-\d{5,10}$/, { each: true }) box_ids!: string[];
}

class HouseSearchQuery {
  /** ไม่ส่ง/ว่าง = รายการบ้านที่ยังไม่มีหน่วยงานไหนดูแล (ไว้ไล่เพิ่มเข้าโซน) */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(50) q?: string;
  /** ✅ 2026-11-04 '1' = เฉพาะบ้านที่ยังไม่มีหน่วยงานไหนดูแล · '0' = ทุกบ้าน (ไม่ส่ง = ตามคำค้น: ว่าง → ยังไม่มีใครดูแล) */
  @IsOptional() @IsIn(['0', '1']) unzoned?: '0' | '1';
  /** '1' = เฉพาะตู้ที่ออนไลน์ตอนนี้ */
  @IsOptional() @IsIn(['0', '1']) online?: '0' | '1';
  /** ระบุโซนที่กำลังเพิ่มบ้าน → เห็นเฉพาะบ้านที่อยู่ในพื้นที่ของโซนนั้น · โซนไม่ใช่ของหน่วยงาน 404 */
  @IsOptional() @IsUUID() zone?: string;
  /** ✅ 2026-11-16 '1' = บ้านแนะนำของโซน (ต้องส่ง zone) — ข้อมูลครบ อยู่ในพื้นที่โซน ยังไม่อยู่ในโซนนี้ · บ้านที่ยังไม่มีใครดูแลขึ้นก่อน */
  @IsOptional() @IsIn(['0', '1']) suggest?: '0' | '1';
}

class SetOfficersDto {
  @IsArray() @ArrayMaxSize(500) @Matches(/^U-\d{1,12}$/, { each: true }) user_ids!: string[];
}

// docs/api.md §8.3 — ค้นบ้านเพื่อเพิ่มเข้าโซน (/agency/houses/search)
@Controller('api/v1/agency/houses')
export class HouseController {
  constructor(
    private readonly zones: ZoneService,
    private readonly access: AccessService,
  ) {}

  @RequireRole('head')
  @Get('search')
  async search(@Auth() auth: AuthContext, @Query() q: HouseSearchQuery, @Res({ passthrough: true }) res: Response) {
    const result = await this.zones.searchHouses(await this.access.load(auth.userId).then((a) => a.agency!.id), q.q, {
      unzoned: q.unzoned === undefined ? undefined : q.unzoned === '1',
      online: q.online === '1',
      zoneId: q.zone,
      suggest: q.suggest === '1',
    });
    // body ยังเป็น array ตามสัญญาเดิม — จำนวนทั้งหมดส่งใน header (ไม่ตัด 20 แล้วหลอกว่า "พบ 20")
    res.setHeader('X-Total-Count', String(result.total));
    return result.data;
  }
}

// docs/api.md §8.3 — หัวหน้าจัดการทุกโซนของหน่วยงานตัวเอง
@Controller('api/v1/agency/zones')
export class ZoneController {
  constructor(
    private readonly zones: ZoneService,
    private readonly access: AccessService,
  ) {}

  private async agencyId(auth: AuthContext): Promise<string> {
    return (await this.access.load(auth.userId)).agency!.id;
  }

  @RequireRole('head')
  @Get()
  async list(@Auth() auth: AuthContext, @Query() q: ZoneListQuery) {
    return this.zones.list(await this.agencyId(auth), auth.userId, q.zone);
  }

  @RequireRole('head')
  @Post()
  async create(@Auth() auth: AuthContext, @Body() dto: CreateZoneDto) {
    return this.zones.create(await this.agencyId(auth), auth.userId, dto.name, dto.windows, { province: dto.province, district: dto.district, subdistrict: dto.subdistrict });
  }

  @RequireRole('head')
  @Get(':id')
  async get(@Auth() auth: AuthContext, @Param() p: ZoneIdParam) {
    return this.zones.get(await this.agencyId(auth), auth.userId, p.id);
  }

  @RequireRole('head')
  @Patch(':id')
  async update(@Auth() auth: AuthContext, @Param() p: ZoneIdParam, @Body() dto: UpdateZoneDto) {
    const touchesArea = dto.province !== undefined || dto.district !== undefined || dto.subdistrict !== undefined;
    return this.zones.update(await this.agencyId(auth), auth.userId, p.id, {
      name: dto.name,
      windows: dto.windows,
      area: touchesArea ? { province: dto.province, district: dto.district, subdistrict: dto.subdistrict } : undefined,
    });
  }

  @RequireRole('head')
  @Put(':id/houses')
  async setHouses(@Auth() auth: AuthContext, @Param() p: ZoneIdParam, @Body() dto: SetHousesDto) {
    return this.zones.setHouses(await this.agencyId(auth), p.id, dto.box_ids, auth.userId);
  }

  @RequireRole('head')
  @Put(':id/officers')
  async setOfficers(@Auth() auth: AuthContext, @Param() p: ZoneIdParam, @Body() dto: SetOfficersDto) {
    return this.zones.setOfficers(await this.agencyId(auth), p.id, dto.user_ids);
  }

  @RequireRole('head')
  @HttpCode(HttpStatus.OK)
  @Delete(':id')
  async remove(@Auth() auth: AuthContext, @Param() p: ZoneIdParam) {
    await this.zones.remove(await this.agencyId(auth), p.id);
    return { ok: true };
  }
}

class RequestIdParam {
  @IsUUID() id!: string;
}

class BoxIdParam {
  @Matches(/^BX-\d{5,10}$/) box_id!: string;
}

class BoxAgencyParam extends BoxIdParam {
  @IsUUID() agency_id!: string;
}

class RequestAgencyDto {
  @IsUUID() agency_id!: string;
}

class DecideAgencyRequestDto {
  @IsBoolean() accept!: boolean;
  @IsOptional() @IsUUID() zone_id?: string;
}

// docs/api.md §4.7 — เจ้าของบ้านดูและเลิกรับการดูแลจากหน่วยงาน
@Controller('api/v1/boxes/:box_id/agencies')
export class OwnerBoxAgencyController {
  constructor(private readonly requests: ZoneRequestService) {}

  @RequireRole('owner')
  @Get()
  list(@Auth() auth: AuthContext, @Param() p: BoxIdParam) {
    return this.requests.listAgencies(auth.userId, p.box_id);
  }

  @RequireRole('owner')
  @Delete(':agency_id')
  leave(@Auth() auth: AuthContext, @Param() p: BoxAgencyParam) {
    return this.requests.leave(auth.userId, p.box_id, p.agency_id);
  }

  /** D-09: เจ้าของเลือกหน่วยงานจาก H16 แล้วส่งคำขอให้ดูแลบ้าน */
  @RequireRole('owner')
  @HttpCode(HttpStatus.CREATED)
  @Post('requests')
  request(@Auth() auth: AuthContext, @Param() p: BoxIdParam, @Body() body: RequestAgencyDto) {
    return this.requests.requestAgency(auth.userId, p.box_id, body.agency_id);
  }
}

// docs/api.md §4.6 — ✅ 2026-11-04 เจ้าของบ้านยอมรับ/ปฏิเสธคำขอให้หน่วยงานดูแลบ้าน
@Controller('api/v1/me/zone-requests')
export class OwnerZoneRequestController {
  constructor(private readonly requests: ZoneRequestService) {}

  @RequireRole('owner')
  @Get()
  list(@Auth() auth: AuthContext) {
    return this.requests.listForOwner(auth.userId);
  }

  @RequireRole('owner')
  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  accept(@Auth() auth: AuthContext, @Param() p: RequestIdParam) {
    return this.requests.decide(auth.userId, p.id, true);
  }

  @RequireRole('owner')
  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(@Auth() auth: AuthContext, @Param() p: RequestIdParam) {
    return this.requests.decide(auth.userId, p.id, false);
  }
}

// docs/api.md §4.6 — D-09: หัวหน้ารับคำขอที่เจ้าของเลือกหน่วยงานเอง
@Controller('api/v1/agency/agency-requests')
export class AgencyRequestController {
  constructor(
    private readonly requests: ZoneRequestService,
    private readonly access: AccessService,
  ) {}

  private async agencyId(auth: AuthContext): Promise<string> {
    return (await this.access.load(auth.userId)).agency!.id;
  }

  @RequireRole('head')
  @Get()
  async list(@Auth() auth: AuthContext) {
    return this.requests.listAgencyRequests(await this.agencyId(auth));
  }

  @RequireRole('head')
  @Post(':id/decide')
  @HttpCode(HttpStatus.OK)
  async decide(@Auth() auth: AuthContext, @Param() p: RequestIdParam, @Body() body: DecideAgencyRequestDto) {
    return this.requests.decideAgencyRequest(auth.userId, await this.agencyId(auth), p.id, body.accept, body.zone_id);
  }
}

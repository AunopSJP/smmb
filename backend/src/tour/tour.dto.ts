import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const TIME_OR_24 = /^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$/;

export class CreateSiteDto {
  @IsString() @Length(1, 80) name!: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(20) @Max(5000) radius_m?: number;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.5) @Max(12) every_h?: number;
  @IsOptional() @Matches(TIME) from?: string;
  @IsOptional() @Matches(TIME_OR_24) to?: string;
}

export class UpdateSiteDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(20) @Max(5000) radius_m?: number;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.5) @Max(12) every_h?: number;
  @IsOptional() @Matches(TIME) from?: string;
  @IsOptional() @Matches(TIME_OR_24) to?: string;
  /** ยืนยันเมื่อย่อขอบเขตจนมีจุดหลุดออกนอกวง · ไม่ส่ง = ถือว่ายกเลิก */
  @IsOptional() @IsBoolean() confirm?: boolean;
}

export class CreateCheckpointDto {
  @IsString() @Length(1, 80) name!: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng!: number;
  /** null = ไม่เช็กรัศมีจุด */
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(500) radius_m?: number | null;
}

export class UpdateCheckpointDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(500) radius_m?: number | null;
}

export class InviteGuardDto {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(9, 20) phone!: string;
}

export class AssignGuardsDto {
  @IsArray() @IsString({ each: true }) @Length(1, 40, { each: true }) guard_ids!: string[];
}

export class ScanDto {
  @IsOptional() @IsString() @MaxLength(200) qr_text?: string;
  @IsOptional() @IsString() @MaxLength(20) code?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100000) accuracy?: number | null;
}

export class ReportIssueDto {
  @IsString() @Length(1, 500) note!: string;
}

export class OwnerSignupDto {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(9, 20) phone!: string;
  @IsString() @Length(8, 72) password!: string;
  @IsOptional() @IsString() @Length(1, 80) site_name?: string;
  @IsString() @Length(1, 40) terms_version!: string;
}

export class OwnerRequestDto {
  @IsOptional() @IsString() @Length(1, 80) site_name?: string;
  @IsString() @Length(1, 40) terms_version!: string;
}

export class AcceptInviteDto {
  @IsString() @Length(1, 40) terms_version!: string;
}

/** ยามเบอร์ใหม่สมัครผ่านลิงก์คำชวน (ตั้งรหัสเอง) */
export class GuardSignupDto {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(8, 72) password!: string;
  @IsString() @Length(1, 40) terms_version!: string;
}

export class ResetRequestDto {
  @IsString() @Length(9, 20) phone!: string;
}

export class DecideOwnerRequestDto {
  @IsBoolean() approve!: boolean;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class LogsQuery {
  @IsOptional() @IsIn(['issues', 'rounds', 'scans']) tab?: 'issues' | 'rounds' | 'scans';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) per_page: number = 20;
}

export class GuardSiteParam {
  @IsUUID() id!: string;
}

export class TokenParam {
  @IsString() @Length(16, 64) token!: string;
}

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
  ValidateNested,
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
  /** จุดในอาคาร: GPS อ่อน · ไม่มีพิกัด = ผ่านแบบไม่มีพิกัดยืนยัน (D-18) */
  @IsOptional() @IsBoolean() is_indoor?: boolean;
}

export class UpdateCheckpointDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(500) radius_m?: number | null;
  @IsOptional() @IsBoolean() is_indoor?: boolean;
}

/** เส้นทางตรวจ (D-17) — 1 สถานที่มีหลายเส้นทางได้ · ฟรี 1 / Pro ไม่จำกัด (บังคับที่ R1-F2) */
export class CreateRouteDto {
  @IsString() @Length(1, 80) name!: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.5) @Max(12) every_h?: number;
  @IsOptional() @Matches(TIME) from?: string;
  @IsOptional() @Matches(TIME_OR_24) to?: string;
  /** ไม่ส่ง = ทุกจุดที่ยังใช้งาน */
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true }) checkpoint_ids?: string[];
}

export class UpdateRouteDto {
  @IsOptional() @IsString() @Length(1, 80) name?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.5) @Max(12) every_h?: number;
  @IsOptional() @Matches(TIME) from?: string;
  @IsOptional() @Matches(TIME_OR_24) to?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true }) checkpoint_ids?: string[];
}

/**
 * พรีวิวจำนวนสแกนของวันนี้ก่อนบันทึก (D-17a · R1-E2)
 * `exclude_route_id` = เส้นทางที่กำลังแก้ (ไม่นับซ้ำตอนพรีวิว)
 */
export class RoutePreviewDto {
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0.5) @Max(12) every_h?: number;
  @IsOptional() @Matches(TIME) from?: string;
  @IsOptional() @Matches(TIME_OR_24) to?: string;
  /** ไม่ส่ง = ทุกจุดที่ยังใช้งาน */
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true }) checkpoint_ids?: string[];
  @IsOptional() @IsUUID('4') exclude_route_id?: string;
}

/** ล็อกอินบนเครื่องกลาง (D-19) — แตะชื่อยาม + รหัส ไม่ใช้เบอร์ */
export class SharedDeviceSigninDto {
  /** user_id ของยาม (รูปแบบ U-xxxx ของระบบ) */
  @IsString() @Length(1, 40) guard_user_id!: string;
  @IsString() @Length(8, 72) password!: string;
}

/** เข้าเวร (D-40) — ไม่ส่ง site_id ได้เมื่อยามมีสถานที่เดียว */
export class ShiftStartDto {
  @IsOptional() @IsString() @Length(1, 40) site_id?: string;
}

/** ช่วงลองใช้ (D-33) — days = 0 = เปิดใช้งานจริง */
export class TrialDto {
  @Type(() => Number) @IsInt() @Min(0) @Max(30) days!: number;
}

// ── โหมดเดินติดตั้ง (D-22 · R1-E10) ─────────────────────────────────────────

export class CreateBlankQrDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) count?: number;
}

export class GrantInstallerDto {
  @IsString() @Length(9, 20) phone!: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(14) days?: number;
}

export class InstallSampleDto {
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat!: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng!: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100000) accuracy?: number | null;
}

export class InstallBindDto {
  @IsOptional() @IsString() @MaxLength(200) qr_text?: string;
  @IsOptional() @IsString() @MaxLength(20) code?: string;
  @IsString() @Length(1, 80) name!: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100000) accuracy?: number | null;
  @IsOptional() @IsBoolean() is_indoor?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(500) radius_m?: number | null;
  /** ตัวอย่างพิกัดช่วงเก็บค่าเฉลี่ย (~10 วิ) — ส่งมาก็ใช้ค่าเฉลี่ยแทน lat/lng */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(60) @ValidateNested({ each: true }) @Type(() => InstallSampleDto)
  samples?: InstallSampleDto[];
}

export class BindDeviceDto {
  @IsOptional() @IsString() @Length(1, 80) label?: string;
}

export class SharedDeviceToggleDto {
  @IsBoolean() enabled!: boolean;
}

/** ผู้ดูแลสถานที่ (D-34) — เชิญด้วยลิงก์แบบยาม */
export class InviteManagerDto {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(9, 20) phone!: string;
}

export class ManagerSignupDto {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(8, 72) password!: string;
  @IsString() @Length(1, 40) terms_version!: string;
}

export class AcceptManagerInviteDto {
  @IsString() @Length(1, 40) terms_version!: string;
}

/** ตั้งค่าการแจ้งเตือนต่อสถานที่ (D-21 · D-39) */
export class NotifySettingsDto {
  @IsOptional() @IsBoolean() urgent_to_manager?: boolean;
  @IsOptional() @IsBoolean() owner_daily_digest?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10) owner_urgent_after_consecutive_missed?: number;
  @IsOptional() @Matches(TIME) quiet_from?: string;
  @IsOptional() @Matches(TIME) quiet_to?: string;
  @IsOptional() @Matches(TIME) digest_time?: string;
  @IsOptional() @IsBoolean() digest_enabled?: boolean;
}

export class InviteGuardDto {
  @IsString() @Length(1, 80) name!: string;
  @IsString() @Length(9, 20) phone!: string;
  /** D-11: รหัสกลุ่มหน่วยงาน — ใส่แล้วยามจะถูกเพิ่มเป็นสมาชิก (pending) ให้หัวหน้าอนุมัติ */
  @IsOptional() @IsString() @Length(4, 32) group_code?: string;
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

/** แจ้งว่าเข้าระบบไม่ได้ (D-35) — ไม่ต้องล็อกอิน */
export class LoginHelpDto {
  @IsString() @Length(9, 20) phone!: string;
  @IsOptional() @IsString() @Length(1, 40) site_id?: string;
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

/** โต้แย้งจุดพลาด (D-41 · R1-E14a) */
export class CreateDisputeDto {
  @IsString() @Length(5, 1000) reason!: string;
}

export class ResolveDisputeDto {
  @IsIn(['accepted', 'rejected']) status!: 'accepted' | 'rejected';
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class AdminDisputeQuery {
  @IsOptional() @IsIn(['open', 'accepted', 'rejected']) status?: 'open' | 'accepted' | 'rejected';
}

/** รายงานนำร่อง (D-41 · R1-E14b) */
export class PilotQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(7) @Max(90) days: number = 28;
}

export class GuardSiteParam {
  @IsUUID() id!: string;
}

export class TokenParam {
  @IsString() @Length(16, 64) token!: string;
}

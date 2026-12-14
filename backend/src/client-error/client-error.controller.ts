import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import type { Request } from 'express';
import { Public } from '../auth/auth.decorators.js';
import { RateLimit } from '../rate-limit/rate-limit.guard.js';
import { ClientErrorService } from './client-error.service.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** ฝั่งเว็บส่งเท่านี้ · 5xx ของเซิร์ฟเวอร์เก็บเองที่ exception filter */
class ClientErrorDto {
  @IsIn(['error', 'rejection']) kind!: 'error' | 'rejection';

  @Transform(trim) @IsString() @Length(1, 1000) message!: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(8000) stack?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(300) path?: string;

  @IsOptional() @IsInt() @Min(400) @Max(599) status?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(60) code?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(40) app_version?: string;
}

/**
 * รับ error จากเบราว์เซอร์ของผู้ใช้ (D-30 · R1-A4 · api.md §9.8)
 * - สาธารณะ: ต้องรับได้แม้ session หมดอายุ/ยังไม่ล็อกอิน (error เกิดตอนล็อกอินก็สำคัญ)
 * - จำกัด 30 ครั้ง/นาที/IP · ตอบ 202 เสมอ ไม่ให้หน้าเว็บรอ
 * - ข้อมูลที่เก็บถูกตัด query string/เบอร์โทรที่ service ก่อนเขียน
 */
@Controller('api/v1/client-errors')
export class ClientErrorController {
  constructor(private readonly errors: ClientErrorService) {}

  @Public()
  @RateLimit({ limit: 30, windowSec: 60 })
  @HttpCode(HttpStatus.ACCEPTED)
  @Post()
  async report(@Req() req: Request, @Body() dto: ClientErrorDto): Promise<{ ok: true }> {
    await this.errors.record({
      kind: dto.kind,
      source: 'client',
      message: dto.message,
      stack: dto.stack ?? null,
      path: dto.path ?? null,
      status: dto.status ?? null,
      code: dto.code ?? null,
      app_version: dto.app_version ?? null,
      user_agent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
    });
    return { ok: true };
  }
}

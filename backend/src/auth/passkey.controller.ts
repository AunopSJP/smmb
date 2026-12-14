import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { Auth, Public, RequireRole } from './auth.decorators.js';
import type { ClientMeta } from './auth.service.js';
import { PasskeyAssertionDto, PasskeySetupFinishDto, PasskeySetupOptionsDto } from './passkey.dto.js';
import { PasskeyService } from './passkey.service.js';
import { SessionService, type AuthContext } from './session.service.js';
import { RateLimit } from '../rate-limit/rate-limit.guard.js';

const meta = (req: Request): ClientMeta => ({ ip: req.ip, userAgent: req.get('user-agent'), deviceId: req.get('x-device-id') });
const PASSKEY_LIMIT = { limit: 10, windowSec: 60 };

/**
 * WebAuthn ของแอดมิน (D-36 · R1-A6 · api.md §2.4)
 * - signin/setup เป็น public เพราะยังไม่มี session (ยืนยันด้วยรหัสผ่าน + รหัสใช้ครั้งเดียว)
 * - reauth ต้องเป็นแอดมินที่ล็อกอินอยู่
 */
@Controller('api/v1/auth/passkey')
export class PasskeyController {
  constructor(
    private readonly passkeys: PasskeyService,
    private readonly sessions: SessionService,
  ) {}

  @Public()
  @RateLimit(PASSKEY_LIMIT)
  @HttpCode(HttpStatus.OK)
  @Post('signin')
  async signin(@Body() dto: PasskeyAssertionDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.passkeys.finishSignin(dto.ticket, dto.response as unknown as AuthenticationResponseJSON, meta(req));
    this.sessions.setCookie(res, result.token, result.ttlMs);
    return { ok: true, data: result.me };
  }

  @Public()
  @RateLimit(PASSKEY_LIMIT)
  @HttpCode(HttpStatus.OK)
  @Post('setup/options')
  setupOptions(@Body() dto: PasskeySetupOptionsDto) {
    return this.passkeys.setupOptions(dto);
  }

  @Public()
  @RateLimit(PASSKEY_LIMIT)
  @HttpCode(HttpStatus.OK)
  @Post('setup')
  async setup(@Body() dto: PasskeySetupFinishDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.passkeys.finishSetup(
      dto.ticket,
      dto.response as unknown as RegistrationResponseJSON,
      meta(req),
      dto.device_name,
    );
    this.sessions.setCookie(res, result.token, result.ttlMs);
    return { ok: true, data: result.me, ...(result.recoveryCode ? { recovery_code: result.recoveryCode } : {}) };
  }

  @RequireRole('admin')
  @RateLimit(PASSKEY_LIMIT)
  @HttpCode(HttpStatus.OK)
  @Post('reauth/options')
  reauthOptions(@Auth() auth: AuthContext) {
    return this.passkeys.reauthOptions(auth.userId, auth.sessionId);
  }

  @RequireRole('admin')
  @RateLimit(PASSKEY_LIMIT)
  @HttpCode(HttpStatus.OK)
  @Post('reauth')
  async reauth(@Auth() auth: AuthContext, @Body() dto: PasskeyAssertionDto) {
    await this.passkeys.finishReauth(dto.ticket, dto.response as unknown as AuthenticationResponseJSON, auth);
    return { ok: true };
  }
}

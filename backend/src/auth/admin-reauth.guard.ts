import { CanActivate, ExecutionContext, HttpStatus, Injectable, NotFoundException, SetMetadata } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AppError } from '../common/http-exception.filter.js';
import type { Env } from '../config/env.js';
import type { AuthedRequest } from './auth.decorators.js';
import { PASSKEY_REAUTH_MS } from './passkey.service.js';

export const ADMIN_REAUTH = 'adminReauth';

/** งานอ่อนไหวของแอดมิน — ต้องยืนยัน passkey ซ้ำภายใน 5 นาที (D-36) */
export const RequireAdminReauth = () => SetMetadata(ADMIN_REAUTH, true);

@Injectable()
export class AdminReauthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService<Env, true>,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const needs = this.reflector.getAllAndOverride<boolean>(ADMIN_REAUTH, [ctx.getHandler(), ctx.getClass()]);
    if (!needs) return true;
    if (!this.config.get('PASSKEY_ENFORCE', { infer: true })) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.auth) throw new NotFoundException();
    const at = req.auth.passkeyVerifiedAt;
    if (!at || Date.now() - at.getTime() > PASSKEY_REAUTH_MS) {
      throw new AppError(HttpStatus.FORBIDDEN, 'PASSKEY_REAUTH_REQUIRED', 'confirm your passkey to continue');
    }
    return true;
  }
}

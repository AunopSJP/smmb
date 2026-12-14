import { CanActivate, ExecutionContext, HttpStatus, Inject, Injectable } from '@nestjs/common';
import pg from 'pg';
import { AccessService } from '../auth/access.service.js';
import type { AuthedRequest } from '../auth/auth.decorators.js';
import { TermsService } from '../auth/terms.service.js';
import { AppError } from '../common/http-exception.filter.js';
import { PG_POOL } from '../db/db.module.js';

/**
 * ข้อตกลงของแพ็กเกจจุดตรวจ (scope tour) — บล็อกเฉพาะผู้ที่มีบทบาท tour และยังไม่กดยอมรับ
 * ใช้เฉพาะ controller ของ /tour (ไม่กระทบพื้นที่บทบาทอื่น)
 */
@Injectable()
export class TourTermsGuard implements CanActivate {
  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly terms: TermsService,
    private readonly access: AccessService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    if (!req.auth) return true;
    const access = await this.access.load(req.auth.userId);
    if (!access.roles.has('site_owner') && !access.roles.has('guard') && !access.roles.has('tour_manager')) return true;
    if (await this.terms.needsAcceptance(this.pool, req.auth.userId, 'tour')) {
      throw new AppError(HttpStatus.FORBIDDEN, 'TERMS_UPDATE_REQUIRED', 'accept the guard-tour terms to continue', {
        scope: 'tour',
      });
    }
    return true;
  }
}

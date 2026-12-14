import { HttpStatus } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminReauthGuard } from './admin-reauth.guard.js';
import { AppError } from '../common/http-exception.filter.js';

function guard(needs: boolean, enforce: boolean, verifiedAgoMs: number | null) {
  const reflector = { getAllAndOverride: () => needs };
  const config = { get: () => enforce };
  const g = new AdminReauthGuard(reflector as never, config as never);
  const ctx = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({
      getRequest: () => ({
        auth: verifiedAgoMs === null ? {} : { passkeyVerifiedAt: new Date(Date.now() - verifiedAgoMs) },
      }),
    }),
  };
  return { g, ctx: ctx as never };
}

const codeOf = (fn: () => unknown): string | null => {
  try {
    fn();
    return null;
  } catch (err) {
    return err instanceof AppError && err.getStatus() === HttpStatus.FORBIDDEN ? err.code : 'other';
  }
};

describe('AdminReauthGuard (A6)', () => {
  it('allows routes that do not need step-up', () => {
    const { g, ctx } = guard(false, true, null);
    expect(g.canActivate(ctx)).toBe(true);
  });

  it('requires a passkey confirmation no older than 5 minutes', () => {
    expect(codeOf(() => guard(true, true, 4 * 60_000).g.canActivate(guard(true, true, 4 * 60_000).ctx))).toBeNull();
    const stale = guard(true, true, 6 * 60_000);
    expect(codeOf(() => stale.g.canActivate(stale.ctx))).toBe('PASSKEY_REAUTH_REQUIRED');
    const never = guard(true, true, null);
    expect(codeOf(() => never.g.canActivate(never.ctx))).toBe('PASSKEY_REAUTH_REQUIRED');
  });

  it('is disabled only when PASSKEY_ENFORCE is off (tests/dev)', () => {
    const off = guard(true, false, 60 * 60_000);
    expect(off.g.canActivate(off.ctx)).toBe(true);
  });
});

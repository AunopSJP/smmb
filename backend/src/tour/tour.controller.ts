import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { Auth, Public, RequireRole } from '../auth/auth.decorators.js';
import type { AuthContext } from '../auth/session.service.js';
import { RateLimit } from '../rate-limit/rate-limit.guard.js';
import {
  AcceptInviteDto,
  AssignGuardsDto,
  CreateCheckpointDto,
  CreateSiteDto,
  DecideOwnerRequestDto,
  GuardSignupDto,
  InviteGuardDto,
  LogsQuery,
  OwnerRequestDto,
  OwnerSignupDto,
  ReportIssueDto,
  ResetRequestDto,
  ScanDto,
  UpdateCheckpointDto,
  UpdateSiteDto,
} from './tour.dto.js';
import { TourGuardService } from './tour-guard.service.js';
import { TourScanService } from './tour-scan.service.js';
import { TourService } from './tour.service.js';
import { TourTermsGuard } from './tour-terms.guard.js';

const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent') });

@Controller('api/v1/tour')
@UseGuards(TourTermsGuard)
export class TourController {
  constructor(
    private readonly sites: TourService,
    private readonly guards: TourGuardService,
    private readonly scans: TourScanService,
  ) {}

  // ── public ────────────────────────────────────────────────────────────────

  /** สมัครเจ้าของสถานที่ (2026-12-11) — รอแอดมินอนุมัติ */
  @Public()
  @RateLimit({ limit: 10, windowSec: 60 })
  @Post('owner-signup')
  signup(@Body() dto: OwnerSignupDto, @Req() req: Request) {
    return this.guards.signupOwner(dto, meta(req));
  }

  /** ขอลืมรหัสของยาม — ไม่บอกว่าเบอร์มีหรือไม่ */
  @Public()
  @RateLimit({ limit: 10, windowSec: 60 })
  @HttpCode(HttpStatus.OK)
  @Post('reset-request')
  resetRequest(@Body() dto: ResetRequestDto) {
    return this.guards.requestReset(dto.phone);
  }

  /** ข้อมูลคำชวน (ก่อนล็อกอิน) — ไม่เปิดเผยเบอร์เต็ม/ไม่บอกสถานที่ถ้าไม่ใช่ยาม */
  @Public()
  @Get('invites/:token')
  inviteInfo(@Param('token') token: string) {
    return this.guards.inviteInfo(token);
  }

  /** ยามเบอร์ใหม่สมัครผ่านลิงก์คำชวน (ไม่ต้องล็อกอิน) */
  @Public()
  @RateLimit({ limit: 10, windowSec: 60 })
  @Post('invites/:token/signup')
  inviteSignup(@Param('token') token: string, @Body() dto: GuardSignupDto, @Req() req: Request) {
    return this.guards.acceptInviteNewAccount(token, dto, meta(req));
  }

  // ── ผู้ใช้ที่ล็อกอิน (ยังไม่มีบทบาท tour) ────────────────────────────────

  @Post('me/owner-request')
  requestOwnerRole(@Auth() auth: AuthContext, @Body() dto: OwnerRequestDto, @Req() req: Request) {
    return this.guards.requestOwnerRole(auth.userId, dto, meta(req));
  }

  @Get('me/owner-request')
  ownerRequestStatus(@Auth() auth: AuthContext) {
    return this.guards.ownerRequestStatus(auth.userId);
  }

  @Get('my/invites')
  myInvites(@Auth() auth: AuthContext) {
    return this.guards.myInvites(auth.userId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('my/invites/:id/accept')
  acceptById(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: AcceptInviteDto, @Req() req: Request) {
    return this.guards.acceptInvite(auth.userId, { id }, dto.terms_version, meta(req));
  }

  @HttpCode(HttpStatus.OK)
  @Post('my/invites/:id/decline')
  declineById(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.guards.declineInvite(auth.userId, { id });
  }

  @HttpCode(HttpStatus.OK)
  @Post('invites/:token/accept')
  acceptByToken(@Auth() auth: AuthContext, @Param('token') token: string, @Body() dto: AcceptInviteDto, @Req() req: Request) {
    return this.guards.acceptInvite(auth.userId, { token }, dto.terms_version, meta(req));
  }

  @HttpCode(HttpStatus.OK)
  @Post('invites/:token/decline')
  declineByToken(@Auth() auth: AuthContext, @Param('token') token: string) {
    return this.guards.declineInvite(auth.userId, { token });
  }

  // ── ยาม ──────────────────────────────────────────────────────────────────

  @RequireRole('guard')
  @Get('my/sites')
  mySites(@Auth() auth: AuthContext) {
    return this.scans.mySites(auth.userId);
  }

  @RequireRole('guard')
  @Get('my/sites/:id')
  mySite(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.scans.mySite(auth.userId, id);
  }

  @RequireRole('guard')
  @RateLimit({ limit: 30, windowSec: 60 })
  @Post('scan')
  scan(@Auth() auth: AuthContext, @Body() dto: ScanDto, @Req() req: Request) {
    return this.scans.scan(auth.userId, dto, req.ip ?? '');
  }

  @RequireRole('guard')
  @Post('scans/:id/issue')
  reportIssue(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: ReportIssueDto) {
    return this.scans.reportIssue(auth.userId, id, dto.note);
  }

  @RequireRole('guard')
  @Get('my/owners')
  myOwners(@Auth() auth: AuthContext) {
    return this.guards.myOwners(auth.userId);
  }

  @RequireRole('guard')
  @HttpCode(HttpStatus.OK)
  @Post('my/owners/:id/leave')
  leave(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.guards.leaveOwner(auth.userId, id);
  }

  // ── เจ้าของสถานที่ ───────────────────────────────────────────────────────

  @RequireRole('site_owner')
  @Get('sites')
  listSites(@Auth() auth: AuthContext) {
    return this.sites.listSites(auth.userId);
  }

  @RequireRole('site_owner')
  @Post('sites')
  createSite(@Auth() auth: AuthContext, @Body() dto: CreateSiteDto) {
    return this.sites.createSite(auth.userId, dto);
  }

  @RequireRole('site_owner')
  @Get('sites/:id')
  getSite(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.getSite(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Patch('sites/:id')
  updateSite(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: UpdateSiteDto) {
    return this.sites.updateSite(auth.userId, id, dto);
  }

  @RequireRole('site_owner')
  @Delete('sites/:id')
  deleteSite(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.deleteSite(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Post('sites/:id/checkpoints')
  addCheckpoint(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: CreateCheckpointDto) {
    return this.sites.addCheckpoint(auth.userId, id, dto);
  }

  @RequireRole('site_owner')
  @Patch('checkpoints/:id')
  updateCheckpoint(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: UpdateCheckpointDto) {
    return this.sites.updateCheckpoint(auth.userId, id, dto);
  }

  @RequireRole('site_owner')
  @Delete('checkpoints/:id')
  deleteCheckpoint(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.deleteCheckpoint(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Post('checkpoints/:id/reissue')
  reissueCheckpoint(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.reissueCheckpoint(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Post('sites/:id/reissue-all')
  reissueAll(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.reissueSite(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Get('sites/:id/qr-sheet')
  qrSheet(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.qrSheet(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Get('sites/:id/logs')
  logs(@Auth() auth: AuthContext, @Param('id') id: string, @Query() q: LogsQuery) {
    return this.sites.logs(auth.userId, id, q);
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Post('issues/:id/resolve')
  resolveIssue(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.resolveIssue(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Get('guards')
  listGuards(@Auth() auth: AuthContext) {
    return this.guards.listGuards(auth.userId);
  }

  @RequireRole('site_owner')
  @Post('guards')
  inviteGuard(@Auth() auth: AuthContext, @Body() dto: InviteGuardDto) {
    return this.guards.invite(auth.userId, dto);
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Post('invites/:id/revoke')
  revokeInvite(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.guards.revokeInvite(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Put('sites/:id/guards')
  assignGuards(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: AssignGuardsDto) {
    return this.guards.assignSites(auth.userId, id, dto);
  }
}

@Controller('api/v1/admin/tour')
@RequireRole('admin')
export class TourAdminController {
  constructor(private readonly guards: TourGuardService) {}

  @Get('owner-requests')
  ownerRequests(@Query('status') status?: 'pending' | 'approved' | 'rejected' | 'cancelled') {
    return this.guards.adminOwnerRequests(status ?? 'pending');
  }

  @HttpCode(HttpStatus.OK)
  @Post('owner-requests/:id/decide')
  decide(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: DecideOwnerRequestDto) {
    return this.guards.decideOwnerRequest(auth.userId, id, dto.approve, dto.reason);
  }

  @Get('reset-requests')
  resetRequests() {
    return this.guards.adminResetRequests();
  }

  @HttpCode(HttpStatus.OK)
  @Post('reset-requests/:id/resolve')
  resolveReset(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.guards.resolveReset(auth.userId, id);
  }
}

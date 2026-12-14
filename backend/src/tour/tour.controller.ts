import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Auth, Public, RequireRole } from '../auth/auth.decorators.js';
import { SHARED_SESSION_TTL_MS, SessionService } from '../auth/session.service.js';
import type { AuthContext } from '../auth/session.service.js';
import { RateLimit } from '../rate-limit/rate-limit.guard.js';
import {
  AcceptInviteDto,
  AcceptManagerInviteDto,
  AdminDisputeQuery,
  AssignGuardsDto,
  BindDeviceDto,
  CreateCheckpointDto,
  CreateBlankQrDto,
  CreateDisputeDto,
  CreateRouteDto,
  CreateSiteDto,
  DecideOwnerRequestDto,
  GuardSignupDto,
  GrantInstallerDto,
  InstallBindDto,
  InviteGuardDto,
  InviteManagerDto,
  LoginHelpDto,
  LogsQuery,
  ManagerSignupDto,
  NotifySettingsDto,
  OwnerRequestDto,
  OwnerSignupDto,
  PilotQuery,
  ReportIssueDto,
  ResetRequestDto,
  ResolveDisputeDto,
  RoutePreviewDto,
  ScanDto,
  SharedDeviceSigninDto,
  SharedDeviceToggleDto,
  ShiftStartDto,
  TrialDto,
  UpdateCheckpointDto,
  UpdateRouteDto,
  UpdateSiteDto,
} from './tour.dto.js';
import { TourDeviceService } from './tour-device.service.js';
import { TourDigestService } from './tour-digest.service.js';
import { TourDisputeService } from './tour-dispute.service.js';
import { TourGuardService } from './tour-guard.service.js';
import { TourInstallService } from './tour-install.service.js';
import { TourManagerService } from './tour-manager.service.js';
import { TourPilotService } from './tour-pilot.service.js';
import { TourPlanService } from './tour-plan.service.js';
import { TourScanService } from './tour-scan.service.js';
import { TourService } from './tour.service.js';
import { TourShiftService } from './tour-shift.service.js';
import { TourTermsGuard } from './tour-terms.guard.js';

const meta = (req: Request) => ({ ip: req.ip, userAgent: req.get('user-agent'), deviceId: req.get('x-device-id') ?? undefined });
const deviceIdOf = (req: Request) => req.get('x-device-id') ?? undefined;

@Controller('api/v1/tour')
@UseGuards(TourTermsGuard)
export class TourController {
  constructor(
    private readonly sites: TourService,
    private readonly guards: TourGuardService,
    private readonly scans: TourScanService,
    private readonly devices: TourDeviceService,
    private readonly shifts: TourShiftService,
    private readonly managers: TourManagerService,
    private readonly digest: TourDigestService,
    private readonly install: TourInstallService,
    private readonly plans: TourPlanService,
    private readonly sessions: SessionService,
    private readonly disputes: TourDisputeService,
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

  /** แจ้งว่าเข้าระบบไม่ได้ (D-35) — ใช้ได้โดยไม่ต้องล็อกอิน · rate limit เข้ม */
  @Public()
  @RateLimit({ limit: 5, windowSec: 600 })
  @HttpCode(HttpStatus.OK)
  @Post('login-help')
  loginHelp(@Body() dto: LoginHelpDto) {
    return this.guards.requestLoginHelp(dto.phone, dto.site_id);
  }

  // ── เครื่องกลาง (D-19 · public เฉพาะเครื่องที่ผูกกับสถานที่แล้ว) ─────────────

  /** ชื่อสถานที่ + รายชื่อยามให้แตะเลือก (ใช้ X-Device-Id) */
  @Public()
  @RateLimit({ limit: 60, windowSec: 60 })
  @Get('shared-device/context')
  sharedDeviceContext(@Req() req: Request) {
    return this.devices.context(deviceIdOf(req));
  }

  /** ล็อกอินเครื่องกลาง: แตะชื่อยาม + รหัส → session 12 ชม. */
  @Public()
  @RateLimit({ limit: 20, windowSec: 60 })
  @HttpCode(HttpStatus.OK)
  @Post('shared-device/signin')
  async sharedDeviceSignin(
    @Body() dto: SharedDeviceSigninDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, me } = await this.devices.signin(deviceIdOf(req), dto.guard_user_id, dto.password, meta(req));
    this.sessions.setCookie(res, token, SHARED_SESSION_TTL_MS);
    return { ok: true, data: me };
  }

  // ── ผู้ดูแลสถานที่: ลิงก์คำชวน (D-34) ──────────────────────────────────────

  @Public()
  @RateLimit({ limit: 30, windowSec: 60 })
  @Get('manager-invites/:token')
  managerInviteInfo(@Param('token') token: string) {
    return this.managers.inviteInfo(token);
  }

  @Public()
  @RateLimit({ limit: 10, windowSec: 60 })
  @Post('manager-invites/:token/signup')
  managerInviteSignup(@Param('token') token: string, @Body() dto: ManagerSignupDto, @Req() req: Request) {
    return this.managers.acceptNewAccount(token, dto, meta(req));
  }

  /** บัญชีเดิมกดรับคำชวน (ต้องล็อกอินด้วยเบอร์ที่ถูกเชิญ) */
  @HttpCode(HttpStatus.OK)
  @Post('manager-invites/:token/accept')
  managerInviteAccept(@Auth() auth: AuthContext, @Param('token') token: string, @Body() dto: AcceptManagerInviteDto, @Req() req: Request) {
    return this.managers.acceptExisting(auth.userId, token, dto.terms_version, meta(req));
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

  // ── เข้าเวร/ออกเวร (D-40) ─────────────────────────────────────────────────

  @RequireRole('guard')
  @Get('my/shift')
  myShift(@Auth() auth: AuthContext) {
    return this.shifts.current(auth.userId);
  }

  @RequireRole('guard')
  @Post('my/shift/start')
  startShift(@Auth() auth: AuthContext, @Body() dto: ShiftStartDto) {
    return this.shifts.start(auth.userId, dto.site_id);
  }

  @RequireRole('guard')
  @HttpCode(HttpStatus.OK)
  @Post('my/shift/end')
  endShift(@Auth() auth: AuthContext) {
    return this.shifts.end(auth.userId);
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

  /** แพ็ก/เพดานของจุดตรวจ (D-14 · R1-F2) — client แสดง 🔒 จาก `locked` */
  @RequireRole('site_owner')
  @Get('my/plan')
  myPlan(@Auth() auth: AuthContext) {
    return this.plans.info(auth.userId);
  }

  // ── ผู้ดูแลสถานที่ (D-34 · R1-E6 — อ่านอย่างเดียว) ─────────────────────────

  @RequireRole('tour_manager')
  @Get('my/managed-sites')
  managedSites(@Auth() auth: AuthContext) {
    return this.sites.managedSites(auth.userId);
  }

  @RequireRole('tour_manager')
  @Get('my/managed-sites/:id')
  managedSite(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.managedSite(auth.userId, id);
  }

  @RequireRole('tour_manager')
  @Get('my/managed-sites/:id/logs')
  managedLogs(@Auth() auth: AuthContext, @Param('id') id: string, @Query() q: LogsQuery) {
    return this.sites.managedLogs(auth.userId, id, q);
  }

  /** สรุปเมื่อคืน (D-39) — เจ้าของ/เจ้าของสถานที่/ผู้ดูแล · บันทึกว่าเปิดสรุปวันนี้ (D-41) */
  @RequireRole('owner', 'site_owner', 'tour_manager')
  @Get('digest')
  async digestSummary(@Auth() auth: AuthContext) {
    const out = await this.digest.summary(auth.userId);
    await this.digest.markOpen(auth.userId).catch(() => undefined);
    return out;
  }

  // ── โต้แย้งจุดพลาด (D-41 · R1-E14a) ───────────────────────────────────────

  /** เจ้าของหรือผู้ดูแลยื่นโต้แย้งรอบที่พลาดจุด — ภายใน 7 วันหลังรอบจบ */
  @RequireRole('site_owner', 'tour_manager')
  @Post('rounds/:id/disputes')
  createDispute(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: CreateDisputeDto) {
    return this.disputes.create(auth.userId, id, dto.reason);
  }

  @RequireRole('site_owner', 'tour_manager')
  @Get('sites/:id/disputes')
  listDisputes(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.disputes.listForSite(auth.userId, id);
  }

  /** เจ้าของสถานที่ตัดสิน (รับ/ปฏิเสธ) — ทำได้ครั้งเดียว */
  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Post('disputes/:id/resolve')
  resolveDispute(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: ResolveDisputeDto) {
    return this.disputes.resolve(auth.userId, id, dto.status, dto.note);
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

  // ── เส้นทางตรวจ (D-17) ────────────────────────────────────────────────────

  @RequireRole('site_owner')
  @Get('sites/:id/routes')
  listRoutes(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.listRoutes(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Post('sites/:id/routes')
  createRoute(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: CreateRouteDto) {
    return this.sites.createRoute(auth.userId, id, dto);
  }

  /** พรีวิว "วันนี้ต้องสแกนรวมกี่ครั้ง" ก่อนบันทึก (D-17a · R1-E2) */
  @RequireRole('site_owner')
  @Post('sites/:id/rounds-preview')
  previewRoute(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: RoutePreviewDto) {
    return this.sites.previewRoute(auth.userId, id, dto);
  }

  @RequireRole('site_owner')
  @Patch('routes/:id')
  updateRoute(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: UpdateRouteDto) {
    return this.sites.updateRoute(auth.userId, id, dto);
  }

  @RequireRole('site_owner')
  @Delete('routes/:id')
  deleteRoute(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.sites.deleteRoute(auth.userId, id);
  }

  // ── เครื่องกลาง (D-19) ────────────────────────────────────────────────────

  @RequireRole('site_owner')
  @Get('sites/:id/shared-device')
  sharedDevices(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.devices.list(auth.userId, id);
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Put('sites/:id/shared-device')
  setSharedDevice(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: SharedDeviceToggleDto) {
    return this.devices.setEnabled(auth.userId, id, dto.enabled);
  }

  /** ผูกเครื่องที่กำลังใช้อยู่ (เบราว์เซอร์นี้) กับสถานที่ */
  @RequireRole('site_owner')
  @Post('sites/:id/shared-device/bind')
  bindSharedDevice(@Auth() auth: AuthContext, @Param('id') id: string, @Req() req: Request, @Body() dto: BindDeviceDto) {
    return this.devices.bind(auth.userId, id, deviceIdOf(req), dto.label);
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Delete('sites/:id/shared-device/bind')
  unbindSharedDevice(@Auth() auth: AuthContext, @Param('id') id: string, @Req() req: Request) {
    return this.devices.unbind(auth.userId, id, deviceIdOf(req));
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Delete('sites/:id/shared-device/:bindingId')
  unbindSharedDeviceById(@Auth() auth: AuthContext, @Param('id') id: string, @Param('bindingId') bindingId: string) {
    return this.devices.unbindById(auth.userId, id, bindingId);
  }

  // ── ผู้ดูแลสถานที่ + ตั้งค่าแจ้งเตือน (D-34) ───────────────────────────────

  @RequireRole('site_owner')
  @Get('sites/:id/managers')
  siteManagers(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.managers.list(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Post('sites/:id/managers')
  inviteManager(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: InviteManagerDto) {
    return this.managers.invite(auth.userId, id, dto);
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Delete('sites/:id/managers/invites/:inviteId')
  revokeManagerInvite(@Auth() auth: AuthContext, @Param('id') id: string, @Param('inviteId') inviteId: string) {
    return this.managers.revoke(auth.userId, id, inviteId);
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Delete('sites/:id/managers/:managerId')
  removeManager(@Auth() auth: AuthContext, @Param('id') id: string, @Param('managerId') managerId: string) {
    return this.managers.remove(auth.userId, id, managerId);
  }

  @RequireRole('site_owner')
  @Get('sites/:id/notify-settings')
  notifySettings(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.managers.notifySettings(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Put('sites/:id/notify-settings')
  setNotifySettings(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: NotifySettingsDto) {
    return this.managers.setNotifySettings(auth.userId, id, dto);
  }

  /** เริ่ม/จบช่วงลองใช้ (D-33) — days = 0 คือเปิดใช้งานจริง */
  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Put('sites/:id/trial')
  setTrial(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: TrialDto) {
    return this.sites.setTrial(auth.userId, id, dto.days);
  }

  // ── โหมดเดินติดตั้ง: QR เปล่า + สิทธิ์ผู้ติดตั้ง (D-22) ──────────────────────

  @RequireRole('site_owner')
  @Get('sites/:id/blank-qr')
  blankQrs(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.install.blankQrs(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Post('sites/:id/blank-qr')
  createBlankQrs(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: CreateBlankQrDto) {
    return this.install.createBlank(auth.userId, id, dto.count ?? 10);
  }

  @RequireRole('site_owner')
  @Get('sites/:id/installers')
  installers(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.install.listGrants(auth.userId, id);
  }

  @RequireRole('site_owner')
  @Post('sites/:id/installers')
  grantInstaller(@Auth() auth: AuthContext, @Param('id') id: string, @Body() dto: GrantInstallerDto) {
    return this.install.grant(auth.userId, id, dto.phone, dto.days ?? 3);
  }

  @RequireRole('site_owner')
  @HttpCode(HttpStatus.OK)
  @Delete('sites/:id/installers/:grantId')
  revokeInstaller(@Auth() auth: AuthContext, @Param('id') id: string, @Param('grantId') grantId: string) {
    return this.install.revokeGrant(auth.userId, id, grantId);
  }

  // ── ผู้ติดตั้ง (เจ้าของหรือผู้ได้รับสิทธิ์ที่ยังไม่หมดอายุ) ───────────────────

  @Get('install/grants')
  myInstallGrants(@Auth() auth: AuthContext) {
    return this.install.myGrants(auth.userId);
  }

  @Get('install/sites/:id')
  installSummary(@Auth() auth: AuthContext, @Param('id') id: string) {
    return this.install.installSummary(auth.userId, id);
  }

  @HttpCode(HttpStatus.CREATED)
  @Post('install/bind')
  installBind(@Auth() auth: AuthContext, @Body() dto: InstallBindDto) {
    return this.install.bind(auth.userId, dto);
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
  constructor(
    private readonly guards: TourGuardService,
    private readonly sites: TourService,
    private readonly disputes: TourDisputeService,
    private readonly pilot: TourPilotService,
  ) {}

  @Get('owner-requests')
  ownerRequests(@Query('status') status?: 'pending' | 'approved' | 'rejected' | 'cancelled') {
    return this.guards.adminOwnerRequests(status ?? 'pending');
  }

  /** รายงานนำร่อง 5 ตัวชี้วัด (D-41 · R1-E14b) */
  @Get('pilot')
  pilotReport(@Query() q: PilotQuery) {
    return this.pilot.report(q.days);
  }

  /** รายการโต้แย้งจุดพลาดทุกสถานที่ (D-41) — แอดมินดูได้อย่างเดียว */
  @Get('disputes')
  disputeList(@Query() q: AdminDisputeQuery) {
    return this.disputes.adminList(q.status);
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

  /** เริ่ม/จบช่วงลองใช้ให้สถานที่ (D-33) — days = 0 คือเปิดใช้งานจริง */
  @HttpCode(HttpStatus.OK)
  @Put('sites/:id/trial')
  setTrial(@Param('id') id: string, @Body() dto: TrialDto) {
    return this.sites.setTrial(undefined, id, dto.days);
  }
}

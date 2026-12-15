import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** ชนิดข้อมูลของแพ็กเกจจุดตรวจ — ตรงกับ backend/src/tour (api.md §16) */
export interface TourSchedule {
  days: number[];
  every_h: number;
  from: string;
  to: string;
}

export interface TourRoundInfo {
  start_at: string;
  end_at: string;
  done?: number;
  total?: number;
}

/** เส้นทางตรวจ (D-17) — สถานที่หนึ่งมีได้หลายเส้นทาง */
export interface TourRouteSchedule {
  days: number[];
  every_h: number;
  from: string;
  to: string;
}

export interface TourRoute {
  id: string;
  name: string;
  is_default: boolean;
  schedule: TourRouteSchedule;
  checkpoint_count: number;
  checkpoint_ids: string[];
}

/** แพ็ก/เพดานของจุดตรวจ (D-14 · R1-F2) */
export interface TourPlanInfo {
  plan_code: string;
  name: string;
  limits: { sites: number; checkpoints: number; guards: number; routes: number; history_days: number };
  features: Record<string, number | boolean>;
  locked: string[];
}

export interface RoutePreview {
  rounds_today: number;
  scans_today: number;
}

/** ข้อมูลที่ส่งไปสร้าง/แก้เส้นทาง (api.md §16) — ช่องที่ไม่ส่ง = คงค่าเดิม/ค่าเริ่มต้น */
export interface RouteDraft {
  name?: string;
  days?: number[];
  every_h?: number;
  from?: string;
  to?: string;
  /** ไม่ส่ง = ทุกจุดที่ยังใช้งาน */
  checkpoint_ids?: string[];
}

export interface TourToday {
  rounds_ended: number;
  rounds_recorded: number;
  rounds_missed: number;
  current: TourRoundInfo | null;
}

export interface TourSite {
  id: string;
  name: string;
  center: { lat: number; lng: number };
  radius_m: number;
  schedule: TourSchedule;
  /** เส้นทางตรวจ (D-17) — มีเส้นทาง "ทุกจุด" เป็นค่าเริ่มต้นเสมอ */
  routes?: TourRoute[];
  /** D-19 — สถานที่นี้ใช้เครื่องกลาง */
  shared_device?: boolean;
  /** ช่วงลองใช้ (D-33) */
  trial_until?: string | null;
  trial_active?: boolean;
  progress: { done: number; total: number };
  current_round: TourRoundInfo | null;
  next_round: TourRoundInfo | null;
  missed_24h: number;
  open_issues: number;
  /** จำนวนยามที่ยังเปิดเวรอยู่ (เฉพาะรายละเอียดสถานที่) */
  guards_on_shift?: number;
  created_at: string;
  today?: TourToday;
}

export interface TourManagerList {
  managers: { id: string; user_id: string; name: string; phone: string; created_at: string }[];
  invites: { id: string; name: string; phone_masked: string; status: string; expires_at: string }[];
}

export interface TourManagerInviteInfo {
  id: string;
  site_name: string;
  owner_name: string;
  manager_name: string;
  phone_masked: string;
  status: string;
  expires_at: string;
  existing_account: boolean;
}

export interface TourNotifySettings {
  urgent_to_manager: boolean;
  owner_daily_digest: boolean;
  owner_urgent_after_consecutive_missed: number;
  quiet_from: string;
  quiet_to: string;
  digest_time: string;
  digest_enabled: boolean;
}

export interface TourDigestSite {
  id: string;
  name: string;
  rounds: number;
  rounds_complete: number;
  rounds_zero_scan: number;
  total: number;
  done: number;
  missed_points: number;
  issues_open: number;
  anomalies: number;
  login_help: number;
  disputes_open: number;
  guards: string[];
  percent: number;
  avg_7d: number | null;
}

/** คำโต้แย้งจุดพลาด (D-41 · R1-E14a) */
export interface TourDispute {
  id: string;
  round_id: string;
  site_id: string;
  disputed_by_name: string;
  reason: string;
  status: 'open' | 'accepted' | 'rejected';
  created_at: string;
  resolved_at: string | null;
  resolved_by_name: string | null;
  resolution_note: string | null;
  site_name?: string;
}

/** รายงานนำร่อง 5 ตัวชี้วัด (D-41 · R1-E14b) */
export interface TourPilotSite {
  site_id: string;
  site_name: string;
  owner_name: string;
  rounds: number;
  first_attempts: number;
  first_passes: number;
  first_pass_pct: number | null;
  missed_points: number;
  confirmed_points: number;
  confirmed_pct: number | null;
  digest_days_by_week: number[];
  digest_ok_weeks: number;
  digest_ok: boolean;
}
export interface TourPilotReport {
  period: { days: number; from: string; to: string };
  thresholds: { first_pass_pct: number; confirmed_pct: number; urgent_seconds: number; digest_days_per_week: number; digest_weeks: number };
  sites: TourPilotSite[];
  summary: {
    first_attempts: number;
    first_passes: number;
    first_pass_pct: number | null;
    missed_points: number;
    confirmed_points: number;
    confirmed_pct: number | null;
    urgent: { count: number; median_seconds: number | null; max_seconds: number | null; over_60: number };
    digest_ok_sites: number;
    digest_sites: number;
  };
  pass: { first_pass: boolean | null; confirmed: boolean | null; urgent: boolean | null; digest: boolean | null };
  uptime: { source: 'uptime_robot'; value: null };
}

export interface TourDigest {
  date: string;
  sites: TourDigestSite[];
  attention: number;
  line: string;
}

// ── โหมดเดินติดตั้ง (D-22) ──────────────────────────────────────────────────

export interface BlankQr {
  id: string;
  token: string;
  url: string;
  print_code: string;
  created_at?: string;
}

export interface InstallGrant {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  expires_at: string | null;
}

export interface MyInstallSite {
  site_id: string;
  name: string;
  owner: boolean;
  expires_at: string | null;
}

export interface InstallSummary {
  site: { id: string; name: string; center: { lat: number; lng: number }; radius_m: number };
  blank_qrs: { id: string; token: string; url: string; print_code: string }[];
  points: number;
  points_without_qr: number;
  avg_accuracy_m: number | null;
}

export interface TourCheckpoint {
  id: string;
  name: string;
  note: string | null;
  lat: number;
  lng: number;
  radius_m: number | null;
  /** จุดในอาคาร — ไม่ต้องใช้ GPS แม่น (D-18) */
  is_indoor?: boolean;
  status: 'todo' | 'done' | 'issue';
  last_scan_at: string | null;
  last_guard_name: string | null;
  qr_active?: boolean;
  qr_print_code?: string | null;
}

export interface TourSiteDetail {
  site: TourSite;
  checkpoints: TourCheckpoint[];
}

export interface TourQrSheet {
  site: { id: string; name: string };
  checkpoints: { id: string; name: string; url: string; print_code: string }[];
}

export interface TourScanResult {
  id: string;
  at: string;
  /** pass_no_gps = ผ่านแต่ไม่มีพิกัดยืนยัน (จุดในอาคาร) */
  result: 'pass' | 'pass_no_gps' | 'fail' | 'retry';
  reason: string | null;
  site_name: string | null;
  checkpoint_name: string | null;
  progress: { done: number; total: number };
  distance_site_m: number | null;
  distance_point_m: number | null;
  /** ธงผิดปกติเมื่อเคลื่อนที่เร็วเกินระยะระหว่างจุด (เห็นเฉพาะเจ้าของ) */
  anomaly_flag?: boolean;
  can_report: boolean;
  /** รอบถัดไปของสถานที่ (ใช้แสดง "รอบหน้าเริ่ม …" เมื่ออยู่นอกรอบ) */
  next_round?: TourRoundInfo | null;
}

export interface GuardPendingCheckpoint {
  id: string;
  name: string;
  lat?: number;
  lng?: number;
  status: 'todo' | 'issue';
}

export interface GuardSite {
  id: string;
  name: string;
  /** เจ้าของสถานที่ (สำหรับบริบทบนหน้าหลัก) */
  owner_name?: string;
  progress: { done: number; total: number };
  current_round: TourRoundInfo | null;
  next_round: TourRoundInfo | null;
  /** จุดที่ยังไม่ผ่านในรอบนี้ (ไม่เกิน 3 จุด) */
  pending_checkpoints?: GuardPendingCheckpoint[];
}

export interface GuardSiteDetail extends GuardSite {
  center: { lat: number; lng: number };
  radius_m: number;
  checkpoints: TourCheckpoint[];
}

export interface TourGuardList {
  guards: { id: string; name: string; phone: string; status: 'active'; sites: { id: string; name: string }[] }[];
  invites: { id: string; name: string; phone_masked: string; status: string; expires_at: string }[];
}

export interface TourInviteInfo {
  id: string;
  owner_name: string;
  guard_name: string;
  phone_masked: string;
  status: string;
  expires_at: string;
  site_count: number;
}

export interface TourOwnerRequest {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  site_name: string | null;
  status: string;
  reason: string | null;
  created_at: string;
}

export interface TourResetRequest {
  id: string;
  user_id: string;
  name: string;
  phone: string;
  owners: string[];
  kind?: 'reset' | 'login_help';
  reason?: string | null;
  site?: { id: string; name: string } | null;
  created_at: string;
}

export interface TourSharedDevices {
  enabled: boolean;
  devices: { id: string; label: string | null; created_at: string }[];
}

export interface TourSharedContext {
  site: { id: string; name: string };
  guards: { id: string; name: string }[];
}

/** เวรของยาม (D-40) */
export interface TourShift {
  id: string;
  site_id: string;
  site_name: string;
  started_at: string;
  start_source: 'manual' | 'scan';
}

export interface Page<T> {
  data: T[];
  page: number;
  per_page: number;
  total: number;
}

/** แพ็กเกจจุดตรวจ — ใช้ API จริงเท่านั้น (ห้ามใช้ mock) */
@Injectable({ providedIn: 'root' })
export class TourApi {
  private readonly http = inject(HttpClient);

  // ── public / บัญชี ────────────────────────────────────────────────────────
  terms(scope: 'global' | 'tour' = 'global'): Promise<{ version: string; body_md: string; published_at: string }> {
    return firstValueFrom(this.http.get<{ version: string; body_md: string; published_at: string }>(`/api/v1/terms/current?scope=${scope}`));
  }
  signupOwner(body: { name: string; phone: string; password: string; site_name?: string; terms_version: string }) {
    return firstValueFrom(this.http.post<{ request_status: string }>('/api/v1/tour/owner-signup', body));
  }
  requestOwnerRole(body: { site_name?: string; terms_version: string }) {
    return firstValueFrom(this.http.post<{ request_status: string }>('/api/v1/tour/me/owner-request', body));
  }
  ownerRequestStatus(): Promise<{ id: string; site_name: string | null; status: string; reason: string | null; created_at: string; decided_at: string | null } | null> {
    return firstValueFrom(this.http.get<any>('/api/v1/tour/me/owner-request'));
  }
  /** ช่องทางติดต่อผู้ดูแลระบบ (public) — ใช้ที่หน้า P00 */
  supportContact(): Promise<{ contact: string | null }> {
    return firstValueFrom(this.http.get<{ contact: string | null }>('/api/v1/support')).catch(() => ({ contact: null }));
  }

  // ── เจ้าของสถานที่ ────────────────────────────────────────────────────────
  sites(): Promise<TourSite[]> {
    return firstValueFrom(this.http.get<TourSite[]>('/api/v1/tour/sites'));
  }
  site(id: string): Promise<TourSiteDetail> {
    return firstValueFrom(this.http.get<TourSiteDetail>(`/api/v1/tour/sites/${id}`));
  }
  createSite(body: Record<string, unknown>): Promise<{ id: string }> {
    return firstValueFrom(this.http.post<{ id: string }>('/api/v1/tour/sites', body));
  }
  updateSite(id: string, body: Record<string, unknown>): Promise<{ ok: true }> {
    return firstValueFrom(this.http.patch<{ ok: true }>(`/api/v1/tour/sites/${id}`, body));
  }
  deleteSite(id: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/sites/${id}`));
  }
  addCheckpoint(siteId: string, body: Record<string, unknown>): Promise<{ id: string }> {    return firstValueFrom(this.http.post<{ id: string }>(`/api/v1/tour/sites/${siteId}/checkpoints`, body));
  }
  updateCheckpoint(id: string, body: Record<string, unknown>): Promise<{ ok: true }> {
    return firstValueFrom(this.http.patch<{ ok: true }>(`/api/v1/tour/checkpoints/${id}`, body));
  }
  deleteCheckpoint(id: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/checkpoints/${id}`));
  }
  reissueCheckpoint(id: string): Promise<{ url: string; print_code: string }> {
    return firstValueFrom(this.http.post<{ url: string; print_code: string }>(`/api/v1/tour/checkpoints/${id}/reissue`, {}));
  }
  reissueAll(siteId: string): Promise<{ count: number }> {
    return firstValueFrom(this.http.post<{ count: number }>(`/api/v1/tour/sites/${siteId}/reissue-all`, {}));
  }
  qrSheet(siteId: string): Promise<TourQrSheet> {
    return firstValueFrom(this.http.get<TourQrSheet>(`/api/v1/tour/sites/${siteId}/qr-sheet`));
  }

  // ── เส้นทางตรวจ (D-17 · D-17a · R1-E2) ───────────────────────────────────

  routes(siteId: string): Promise<{ data: TourRoute[] }> {
    return firstValueFrom(this.http.get<{ data: TourRoute[] }>(`/api/v1/tour/sites/${siteId}/routes`));
  }
  createRoute(siteId: string, body: RouteDraft): Promise<{ id: string }> {
    return firstValueFrom(this.http.post<{ id: string }>(`/api/v1/tour/sites/${siteId}/routes`, body));
  }
  updateRoute(routeId: string, body: RouteDraft): Promise<{ ok: true }> {
    return firstValueFrom(this.http.patch<{ ok: true }>(`/api/v1/tour/routes/${routeId}`, body));
  }
  deleteRoute(routeId: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/routes/${routeId}`));
  }
  /** พรีวิว "วันนี้ต้องสแกนรวมกี่ครั้ง" ก่อนบันทึก (ไม่เขียนฐานข้อมูล) */
  previewRoute(siteId: string, body: RouteDraft & { exclude_route_id?: string }): Promise<RoutePreview> {
    return firstValueFrom(this.http.post<RoutePreview>(`/api/v1/tour/sites/${siteId}/rounds-preview`, body));
  }
  /** แพ็ก/เพดานจุดตรวจ — 0 ใน guards/routes = ไม่จำกัด */
  myPlan(): Promise<TourPlanInfo> {
    return firstValueFrom(this.http.get<TourPlanInfo>('/api/v1/tour/my/plan'));
  }

  // ── เครื่องกลาง (D-19) ────────────────────────────────────────────────────

  /** หน้า login บนเครื่องกลาง — null เมื่อเครื่องนี้ยังไม่ถูกผูก (404) */
  sharedDeviceContext(): Promise<TourSharedContext | null> {
    return firstValueFrom(this.http.get<TourSharedContext>('/api/v1/tour/shared-device/context')).catch(() => null);
  }
  sharedDevices(siteId: string): Promise<TourSharedDevices> {
    return firstValueFrom(this.http.get<TourSharedDevices>(`/api/v1/tour/sites/${siteId}/shared-device`));
  }
  setSharedDevice(siteId: string, enabled: boolean): Promise<{ ok: true; enabled: boolean }> {
    return firstValueFrom(this.http.put<{ ok: true; enabled: boolean }>(`/api/v1/tour/sites/${siteId}/shared-device`, { enabled }));
  }  bindSharedDevice(siteId: string, label?: string): Promise<{ id: string }> {
    return firstValueFrom(this.http.post<{ id: string }>(`/api/v1/tour/sites/${siteId}/shared-device/bind`, { label }));
  }
  unbindSharedDevice(siteId: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/sites/${siteId}/shared-device/bind`));
  }
  unbindSharedDeviceById(siteId: string, bindingId: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/sites/${siteId}/shared-device/${bindingId}`));
  }

  // ── เข้าเวร/ออกเวร (D-40) ─────────────────────────────────────────────────

  myShift(): Promise<{ shift: TourShift | null }> {
    return firstValueFrom(this.http.get<{ shift: TourShift | null }>('/api/v1/tour/my/shift'));
  }
  startShift(siteId?: string): Promise<TourShift> {
    return firstValueFrom(this.http.post<TourShift>('/api/v1/tour/my/shift/start', { site_id: siteId }));
  }
  endShift(): Promise<{ ok: true; ended: boolean }> {
    return firstValueFrom(this.http.post<{ ok: true; ended: boolean }>('/api/v1/tour/my/shift/end', {}));
  }

  // ── ผู้ดูแลสถานที่ (D-34) ─────────────────────────────────────────────────

  managerInviteInfo(token: string): Promise<TourManagerInviteInfo> {
    return firstValueFrom(this.http.get<TourManagerInviteInfo>(`/api/v1/tour/manager-invites/${token}`));
  }
  managerInviteSignup(token: string, body: { name: string; password: string; terms_version: string }): Promise<{ ok: true; phone: string }> {
    return firstValueFrom(this.http.post<{ ok: true; phone: string }>(`/api/v1/tour/manager-invites/${token}/signup`, body));
  }
  managerInviteAccept(token: string, termsVersion: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.post<{ ok: true }>(`/api/v1/tour/manager-invites/${token}/accept`, { terms_version: termsVersion }));
  }
  managedSites(): Promise<TourSite[]> {
    return firstValueFrom(this.http.get<TourSite[]>('/api/v1/tour/my/managed-sites'));
  }
  managedSite(id: string): Promise<TourSiteDetail> {
    return firstValueFrom(this.http.get<TourSiteDetail>(`/api/v1/tour/my/managed-sites/${id}`));
  }
  managedLogs(id: string, tab: 'issues' | 'rounds' | 'scans', page = 1): Promise<Page<any>> {
    return firstValueFrom(this.http.get<Page<any>>(`/api/v1/tour/my/managed-sites/${id}/logs?tab=${tab}&page=${page}`));
  }
  siteManagers(siteId: string): Promise<TourManagerList> {
    return firstValueFrom(this.http.get<TourManagerList>(`/api/v1/tour/sites/${siteId}/managers`));
  }
  inviteManager(siteId: string, body: { name: string; phone: string }): Promise<{ id: string; kind: string; url: string; expires_at: string }> {
    return firstValueFrom(
      this.http.post<{ id: string; kind: string; url: string; expires_at: string }>(`/api/v1/tour/sites/${siteId}/managers`, body),
    );
  }
  revokeManagerInvite(siteId: string, inviteId: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/sites/${siteId}/managers/invites/${inviteId}`));
  }
  removeManager(siteId: string, managerId: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/sites/${siteId}/managers/${managerId}`));
  }
  notifySettings(siteId: string): Promise<TourNotifySettings> {
    return firstValueFrom(this.http.get<TourNotifySettings>(`/api/v1/tour/sites/${siteId}/notify-settings`));
  }
  setNotifySettings(siteId: string, body: Partial<TourNotifySettings>): Promise<TourNotifySettings> {
    return firstValueFrom(this.http.put<TourNotifySettings>(`/api/v1/tour/sites/${siteId}/notify-settings`, body));
  }
  digest(): Promise<TourDigest> {
    return firstValueFrom(this.http.get<TourDigest>('/api/v1/tour/digest'));
  }

  // ── โต้แย้งจุดพลาด (D-41) ────────────────────────────────────────────────
  disputeRound(roundId: string, reason: string): Promise<TourDispute> {
    return firstValueFrom(this.http.post<TourDispute>(`/api/v1/tour/rounds/${roundId}/disputes`, { reason }));
  }
  siteDisputes(siteId: string): Promise<{ data: TourDispute[] }> {
    return firstValueFrom(this.http.get<{ data: TourDispute[] }>(`/api/v1/tour/sites/${siteId}/disputes`));
  }
  resolveDispute(id: string, status: 'accepted' | 'rejected', note?: string): Promise<TourDispute> {
    return firstValueFrom(this.http.post<TourDispute>(`/api/v1/tour/disputes/${id}/resolve`, { status, note }));
  }
  adminDisputes(status?: 'open' | 'accepted' | 'rejected'): Promise<{ data: TourDispute[] }> {
    const q = status ? `?status=${status}` : '';
    return firstValueFrom(this.http.get<{ data: TourDispute[] }>(`/api/v1/admin/tour/disputes${q}`));
  }
  adminPilot(days = 28): Promise<TourPilotReport> {
    return firstValueFrom(this.http.get<TourPilotReport>(`/api/v1/admin/tour/pilot?days=${days}`));
  }
  /** ช่วงลองใช้ (D-33) — days = 0 เปิดใช้งานจริง */
  setTrial(siteId: string, days: number): Promise<{ trial_until: string | null }> {
    return firstValueFrom(this.http.put<{ trial_until: string | null }>(`/api/v1/tour/sites/${siteId}/trial`, { days }));
  }

  // ── โหมดเดินติดตั้ง (D-22) ────────────────────────────────────────────────

  blankQrs(siteId: string): Promise<{ data: BlankQr[] }> {
    return firstValueFrom(this.http.get<{ data: BlankQr[] }>(`/api/v1/tour/sites/${siteId}/blank-qr`));
  }
  createBlankQrs(siteId: string, count = 10): Promise<{ data: BlankQr[] }> {
    return firstValueFrom(this.http.post<{ data: BlankQr[] }>(`/api/v1/tour/sites/${siteId}/blank-qr`, { count }));
  }
  installers(siteId: string): Promise<{ data: InstallGrant[] }> {
    return firstValueFrom(this.http.get<{ data: InstallGrant[] }>(`/api/v1/tour/sites/${siteId}/installers`));
  }
  grantInstaller(siteId: string, phone: string, days = 3): Promise<InstallGrant> {
    return firstValueFrom(this.http.post<InstallGrant>(`/api/v1/tour/sites/${siteId}/installers`, { phone, days }));
  }
  revokeInstaller(siteId: string, grantId: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.delete<{ ok: true }>(`/api/v1/tour/sites/${siteId}/installers/${grantId}`));
  }
  myInstallGrants(): Promise<{ data: MyInstallSite[] }> {
    return firstValueFrom(this.http.get<{ data: MyInstallSite[] }>('/api/v1/tour/install/grants'));
  }
  installSummary(siteId: string): Promise<InstallSummary> {
    return firstValueFrom(this.http.get<InstallSummary>(`/api/v1/tour/install/sites/${siteId}`));
  }
  installBind(body: {
    qr_text?: string;
    code?: string;
    name: string;
    note?: string;
    lat?: number;
    lng?: number;
    accuracy?: number | null;
    is_indoor?: boolean;
    radius_m?: number | null;
    samples?: { lat: number; lng: number; accuracy?: number | null }[];
  }): Promise<{ checkpoint_id: string; lat: number; lng: number; accuracy_m: number | null }> {
    return firstValueFrom(this.http.post<{ checkpoint_id: string; lat: number; lng: number; accuracy_m: number | null }>('/api/v1/tour/install/bind', body));
  }
  logs(siteId: string, tab: 'issues' | 'rounds' | 'scans', page = 1): Promise<Page<any>> {
    return firstValueFrom(this.http.get<Page<any>>(`/api/v1/tour/sites/${siteId}/logs?tab=${tab}&page=${page}`));
  }
  resolveIssue(id: string) {
    return firstValueFrom(this.http.post(`/api/v1/tour/issues/${id}/resolve`, {}));
  }
  guards(): Promise<TourGuardList> {
    return firstValueFrom(this.http.get<TourGuardList>('/api/v1/tour/guards'));
  }
  inviteGuard(name: string, phone: string, groupCode?: string): Promise<{ id: string; kind: 'invited' | 'link'; url: string; expires_at: string }> {
    return firstValueFrom(this.http.post<any>('/api/v1/tour/guards', { name, phone, ...(groupCode ? { group_code: groupCode } : {}) }));
  }
  revokeInvite(id: string) {
    return firstValueFrom(this.http.post(`/api/v1/tour/invites/${id}/revoke`, {}));
  }
  assignGuards(siteId: string, guardIds: string[]) {
    return firstValueFrom(this.http.put(`/api/v1/tour/sites/${siteId}/guards`, { guard_ids: guardIds }));
  }

  // ── ยาม ──────────────────────────────────────────────────────────────────
  mySites(): Promise<GuardSite[]> {
    return firstValueFrom(this.http.get<GuardSite[]>('/api/v1/tour/my/sites'));
  }
  mySite(id: string): Promise<GuardSiteDetail> {
    return firstValueFrom(this.http.get<GuardSiteDetail>(`/api/v1/tour/my/sites/${id}`));
  }
  scan(body: { qr_text?: string; code?: string; lat?: number; lng?: number; accuracy?: number }): Promise<TourScanResult> {
    return firstValueFrom(this.http.post<TourScanResult>('/api/v1/tour/scan', body));
  }
  reportIssue(scanId: string, note: string): Promise<{ id: string }> {
    return firstValueFrom(this.http.post<{ id: string }>(`/api/v1/tour/scans/${scanId}/issue`, { note }));
  }
  myInvites(): Promise<{ id: string; owner_name: string; expires_at: string }[]> {
    return firstValueFrom(this.http.get<{ id: string; owner_name: string; expires_at: string }[]>('/api/v1/tour/my/invites'));
  }
  inviteInfo(token: string): Promise<TourInviteInfo> {
    return firstValueFrom(this.http.get<TourInviteInfo>(`/api/v1/tour/invites/${encodeURIComponent(token)}`));
  }
  inviteSignup(token: string, body: { name: string; password: string; terms_version: string }): Promise<{ ok: true; phone: string }> {
    return firstValueFrom(this.http.post<{ ok: true; phone: string }>(`/api/v1/tour/invites/${encodeURIComponent(token)}/signup`, body));
  }
  acceptInvite(input: { token?: string; id?: string }, termsVersion: string): Promise<{ ok: true; owner_name: string }> {
    const path = input.token ? `/api/v1/tour/invites/${encodeURIComponent(input.token)}/accept` : `/api/v1/tour/my/invites/${input.id}/accept`;
    return firstValueFrom(this.http.post<{ ok: true; owner_name: string }>(path, { terms_version: termsVersion }));
  }
  declineInvite(input: { token?: string; id?: string }) {
    const path = input.token ? `/api/v1/tour/invites/${encodeURIComponent(input.token)}/decline` : `/api/v1/tour/my/invites/${input.id}/decline`;
    return firstValueFrom(this.http.post(path, {}));
  }
  myOwners(): Promise<{ id: string; name: string; since: string; sites?: { id: string; name: string }[] }[]> {
    return firstValueFrom(this.http.get<any[]>('/api/v1/tour/my/owners'));
  }
  leaveOwner(id: string) {
    return firstValueFrom(this.http.post(`/api/v1/tour/my/owners/${id}/leave`, {}));
  }
  resetRequest(phone: string) {
    return firstValueFrom(this.http.post('/api/v1/tour/reset-request', { phone }));
  }
  /** แจ้งว่าเข้าระบบไม่ได้ (D-35) — ไม่ต้องล็อกอิน */
  loginHelp(phone: string, siteId?: string) {
    return firstValueFrom(this.http.post<{ ok: true }>('/api/v1/tour/login-help', { phone, site_id: siteId }));
  }

  // ── แอดมิน ───────────────────────────────────────────────────────────────
  adminOwnerRequests(status = 'pending'): Promise<TourOwnerRequest[]> {
    return firstValueFrom(this.http.get<TourOwnerRequest[]>(`/api/v1/admin/tour/owner-requests?status=${status}`));
  }
  decideOwnerRequest(id: string, approve: boolean, reason?: string) {
    return firstValueFrom(this.http.post(`/api/v1/admin/tour/owner-requests/${id}/decide`, { approve, reason }));
  }
  adminResetRequests(): Promise<TourResetRequest[]> {
    return firstValueFrom(this.http.get<TourResetRequest[]>('/api/v1/admin/tour/reset-requests'));
  }
  resolveReset(id: string): Promise<{ temp_password: string }> {
    return firstValueFrom(this.http.post<{ temp_password: string }>(`/api/v1/admin/tour/reset-requests/${id}/resolve`, {}));
  }
}

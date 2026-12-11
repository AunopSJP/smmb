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
  progress: { done: number; total: number };
  current_round: TourRoundInfo | null;
  next_round: TourRoundInfo | null;
  missed_24h: number;
  open_issues: number;
  created_at: string;
  today?: TourToday;
}

export interface TourCheckpoint {
  id: string;
  name: string;
  note: string | null;
  lat: number;
  lng: number;
  radius_m: number | null;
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
  result: 'pass' | 'fail' | 'retry';
  reason: string | null;
  site_name: string | null;
  checkpoint_name: string | null;
  progress: { done: number; total: number };
  distance_site_m: number | null;
  distance_point_m: number | null;
  can_report: boolean;
}

export interface GuardSite {
  id: string;
  name: string;
  progress: { done: number; total: number };
  current_round: TourRoundInfo | null;
  next_round: TourRoundInfo | null;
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
  created_at: string;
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
  ownerRequestStatus(): Promise<{ id: string; status: string; reason: string | null; created_at: string; decided_at: string | null } | null> {
    return firstValueFrom(this.http.get<any>('/api/v1/tour/me/owner-request'));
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
  addCheckpoint(siteId: string, body: Record<string, unknown>): Promise<{ id: string }> {
    return firstValueFrom(this.http.post<{ id: string }>(`/api/v1/tour/sites/${siteId}/checkpoints`, body));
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
  logs(siteId: string, tab: 'issues' | 'rounds' | 'scans', page = 1): Promise<Page<any>> {
    return firstValueFrom(this.http.get<Page<any>>(`/api/v1/tour/sites/${siteId}/logs?tab=${tab}&page=${page}`));
  }
  resolveIssue(id: string) {
    return firstValueFrom(this.http.post(`/api/v1/tour/issues/${id}/resolve`, {}));
  }
  guards(): Promise<TourGuardList> {
    return firstValueFrom(this.http.get<TourGuardList>('/api/v1/tour/guards'));
  }
  inviteGuard(name: string, phone: string): Promise<{ id: string; kind: 'invited' | 'link'; url: string; expires_at: string }> {
    return firstValueFrom(this.http.post<any>('/api/v1/tour/guards', { name, phone }));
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
    return firstValueFrom(this.http.get<any[]>('/api/v1/tour/my/invites'));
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
  myOwners(): Promise<{ id: string; name: string; since: string }[]> {
    return firstValueFrom(this.http.get<any[]>('/api/v1/tour/my/owners'));
  }
  leaveOwner(id: string) {
    return firstValueFrom(this.http.post(`/api/v1/tour/my/owners/${id}/leave`, {}));
  }
  resetRequest(phone: string) {
    return firstValueFrom(this.http.post('/api/v1/tour/reset-request', { phone }));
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

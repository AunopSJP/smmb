import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { BoxStatus } from './owner-api';

// แอดมิน (+ ช่างติดตั้ง ใช้บัญชีแอดมิน) — api.md §9

export type QrSlotName = 1 | 2 | 'activate';

export interface PrintableQr {
  slot: QrSlotName;
  url: string;
  print_code: string;
}

export interface ReissuedQr extends PrintableQr {
  id: string;
  version: number;
}

/** POST /admin/boxes — รหัสลับประจำตู้ได้ตอนนี้ (หรือเปิดดูใหม่แบบมีบันทึก) */
export interface RegisteredBox {
  box_id: string;
  device_secret: string;
  qr: PrintableQr[];
}

export interface AdminBoxRow {
  id: string;
  house_no: string | null;
  name: string | null;
  bound: boolean;
  status: BoxStatus;
  last_seen_at: string | null;
  last_poll_at: string | null;
  fw: string | null;
  /** เวอร์ชันเฟิร์มแวร์ที่สั่งให้ตู้อัปเดต (ตู้ยังไม่ได้รัน) */
  fw_target: string | null;
  /** ตู้โหลดไฟล์แล้วแต่ยังรายงานเวอร์ชันเดิม */
  fw_stuck: boolean;
  /** ทดสอบเสียง buzzer */
  buzzer: { status: 'pending' | 'expired' | 'done' | null; pattern: BeepPattern | null; requested_at: string | null; done_at: string | null };
  /** คำสั่งให้ตู้ลืม Wi-Fi แล้วกลับโหมดตั้งค่า */
  wifi_reset: { status: 'pending' | 'expired' | 'done' | null; ap_name: string; requested_at: string | null; done_at: string | null };
  /** กลับสแตนบาย (ถือ long-poll รอสแกน QR) */
  standby: { status: 'pending' | 'expired' | 'done' | null; requested_at: string | null; done_at: string | null };
}

export type BeepPattern = 'ready' | 'pass' | 'retry' | 'fail' | 'error' | 'wifi';

/** สถานะโหมดดูภาพสดตอนตรวจจริง */
export interface LiveViewState {
  active: boolean;
  expires_at: string | null;
}

export interface FirmwareInfo {
  version: string;
  sha256: string;
  size: number;
  uploaded_at: string;
}

export interface AdminOverview {
  boxes: { total: number; online: number; offline: number; sleeping: number; service_closed: number; unbound: number };
  agencies_pending: number;
  qr_issues: { total: number; by_health: Record<'damaged' | 'suspicious' | 'maybe_fake' | 'expiring', number> };
  sos_open: number;
  sos_unclaimed: number;
  technician_requests_open: number;
  owners_by_plan: { plan_code: string; owners_count: number }[];
  /** 7 วันล่าสุด (เวลาไทย เก่า→ใหม่) */
  activity_7d: { date: string; inspections: number; problems: number; deliveries: number; sos: number }[];
  /** ตรวจวันนี้ (เวลาไทย) */
  inspections_today?: { passed: number; failed: number };
  /** สลิปรอตรวจ + เวลาที่เก่าสุด */
  plan_slips_pending?: { count: number; oldest_at: string | null };
  /** คำขอแพ็กเกจจุดตรวจรออนุมัติ */
  tour_requests_pending?: number;
  /** คำขอติดตั้งตู้ใหม่รอจัดการ (D-16) */
  install_requests_pending?: number;
  /** ตู้ที่ต้องดู (เรียงตามเวลาเริ่มนานสุดก่อน) */
  boxes_need_attention?: { box_id: string; house_no: string | null; issue: 'offline' | 'silent' | 'scan_failed'; since: string }[];
  boxes_need_attention_total?: number;
}

/** ค่าทับเฉพาะตู้ (ไม่ตั้ง = ใช้ค่ากลาง) */
export interface BoxConfigOverride {
  report_at: string;
  scan_timeout_s: number;
  max_attempts: number;
  flash_when_dark: boolean;
  longpoll_wait_s: number;
  /** ประหยัดไฟ Wi-Fi ของตู้นี้ (ไม่ตั้ง = ปิด) */
  wifi_power_save: boolean;
  /** หลับลึกนอกเวลาตรวจ (ไม่ตั้ง = เปิดตามค่ากลาง) */
  sleep_outside_window: boolean;
  /** เพดานเวลาตรวจรวมต่อวันของตู้นี้ (ชม. · ไม่ตั้ง = ค่ากลางของระบบ) */
  patrol_hours_limit: number;
}

export interface BoxConfig {
  report_at: string;
  scan_timeout_s: number;
  max_attempts: number;
  flash_when_dark: boolean;
  longpoll_wait_s: number;
  wifi_power_save?: boolean;
  sleep_outside_window?: boolean;
  windows?: [string, string][];
}

export interface AdminBoxDetail extends AdminBoxRow {
  can_delete: boolean;
  /** ช่างที่ได้รับมอบหมายและยังไม่หมดอายุ */
  technician: { id: string; display_name: string; expires_at: string } | null;
  site_id: string | null;
  service_active: boolean;
  /** เหตุผลที่ปิดบริการ (เปิดอยู่ = null) */
  service_reason?: string | null;
  registered_at: string;
  config: { config_ver: number; config: BoxConfig; box_config_ver: number | null; in_sync: boolean; override: Partial<BoxConfigOverride> };
  qr: (PrintableQr & { id: string; version: number; status: string; health: string; issued_at: string })[];
  reports: { kind: 'boot' | 'report' | 'event'; at: string; body: Record<string, unknown> }[];
  camera_diagnostics: CameraDiagnostics | null;
  auth_failures: { reason: string; at: string }[];
}

export type AdminLogType = 'inspection' | 'delivery' | 'sos' | 'sos_return' | 'box_problem' | 'scan' | 'data_access' | 'terms' | 'client_error';
export interface AdminLog {
  id: string;
  type: AdminLogType;
  box_id: string | null;
  house_no: string | null;
  actor_name: string | null;
  qr_slot: string | null;
  method: string | null;
  result: string | null;
  details: string | null;
  created_at: string;
  fail: boolean;
}

export interface CameraDiagnostics {
  state: 'started' | 'ready' | 'scan_result' | 'error';
  at: string;
  job_id: string | null;
  width: number | null;
  height: number | null;
  attempt: number | null;
  frames: number | null;
  qr_shapes: number | null;
  read_ok: boolean | null;
  read_ms: number | null;
}

export type JobStatus = 'waiting' | 'delivered' | 'ready' | 'passed' | 'failed' | 'expired';

export interface Job {
  id: string;
  box_id: string;
  type: 'inspect' | 'test';
  status: JobStatus;
  created_at: string;
  expires_at: string;
  delivered_at: string | null;
  ready_at: string | null;
  wake_ms: number | null;
  attempts: { attempt: number; read_ok: boolean; verdict: string; reason: string | null; at: string }[];
  max_attempts?: number;
}

export interface AdminAgency {
  id: string;
  name: string;
  type: 'police' | 'guard' | 'other';
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  group_code: string | null;
  created_at: string;
  /** ✅ 2026-11-04 '' = ไม่ได้กรอก */
  address: string;
  registration_no: string;
  heads: { id: string; display_name: string }[];
}

export interface AdminAgencyDetail extends AdminAgency {
  /** ช่องทางติดต่อของหน่วยงาน ('' = ไม่ได้กรอก) */
  contact: string;
  phone: string;
  email: string;
  contact_person: string;
  reject_reason: string | null;
  approved_at: string | null;
  suspend_reason: string | null;
  suspended_at: string | null;
  heads_contact: { id: string; name: string; display_name: string; phone: string }[];
  counts: { members_active: number; members_pending: number; zones: number; houses: number };
}

export interface AdminUser {
  id: string;
  name: string;
  display_name: string;
  phone: string;
  status: 'active' | 'disabled';
  roles: { role: 'admin' | 'owner' | 'officer' | 'technician' | 'site_owner' | 'guard' | 'tour_manager'; level: number; status: 'active' | 'disabled' }[];
  agency: { id: string; name: string; status: string; is_head: boolean } | null;
  created_at: string;
  /** มีค่าเฉพาะบัญชีที่ผู้ใช้ขอลบและยังอยู่ในช่วงพัก (เรียกด้วย `deleted=pending`) */
  deleted_at?: string | null;
}

export interface Paged<T> {
  data: T[];
  page: number;
  per_page: number;
  total: number;
}

export interface AdminTechnicianRequest {
  id: string;
  box_id: string;
  house_no: string | null;
  owner_name: string;
  owner_phone: string;
  reason: 'wifi_change' | 'repair' | 'other';
  note: string | null;
  status: 'open' | 'scheduled' | 'done' | 'cancelled';
  created_at: string;
  scheduled_at: string | null;
  admin_note: string | null;
  cancelled_at: string | null;
}

export interface AdminInstallRequest {
  id: string;
  box_id: string | null;
  site_id: string | null;
  quantity: number;
  phone: string;
  note: string | null;
  status: 'pending' | 'contacted' | 'scheduled' | 'done' | 'cancelled';
  admin_note: string | null;
  created_at: string;
}

export type AdminQrHealth = 'damaged' | 'suspicious' | 'maybe_fake' | 'expiring';
export type AdminQrFix = 'swap' | 'reissue' | 'fake';
export type AdminQrIssueStatus = 'open' | 'owner_notified' | 'owner_confirmed' | 'qr_reissued' | 'technician_dispatched' | 'resolved';
export interface AdminQrIssue {
  id: string;
  box_id: string;
  house_no: string;
  slot: 1 | 2;
  health: AdminQrHealth;
  health_reasons: string[];
  last_scanned_at: string | null;
  backup_used: boolean;
  fix: AdminQrFix | null;
  status: AdminQrIssueStatus;
  step: number;
  resolved: boolean;
  created_at: string;
  updated_at: string;
  delivery_method: 'post' | 'technician' | null;
  /** ใครยืนยันว่าใบสำรองขึ้นหน้าตู้แล้ว (เฉพาะเคส swap) */
  confirmed_by: 'owner' | 'inspection' | null;
  confirmed_at: string | null;
}

export interface AdminPlan {
  code: string;
  product: 'box' | 'tour';
  name_th: string;
  name_en: string;
  price_note: string | null;
  features: Record<string, number | boolean>;
  is_default: boolean;
  is_active: boolean;
  is_self_serve: boolean;
  price_amount: number;
  billing_period: 'month' | 'year' | null;
  owners_count: number;
}

export interface AdminUserPlan {
  id: string;
  user_id: string;
  product: 'box' | 'tour';
  plan_code: string;
  starts_at: string;
  ends_at: string | null;
  note: string | null;
  set_by: string | null;
}

@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);

  private overviewCache: { at: number; promise: Promise<AdminOverview> } | null = null;

  /**
   * ภาพรวมระบบ — cache 15 วิ + รวมคำขอที่เกิดพร้อมกัน
   * (sidebar กับหน้า D01 เรียกพร้อมกันตอนเปิดหน้า; endpoint นี้คำนวณหนัก)
   */
  overview(force = false): Promise<AdminOverview> {
    const now = Date.now();
    if (!force && this.overviewCache && now - this.overviewCache.at < 15_000) return this.overviewCache.promise;
    const promise = this.get<AdminOverview>('/api/v1/admin/overview');
    this.overviewCache = { at: now, promise };
    void promise.catch(() => {
      if (this.overviewCache?.promise === promise) this.overviewCache = null;
    });
    return promise;
  }

  private get<T>(url: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(url));
  }
  private post<T>(url: string, body: unknown = {}): Promise<T> {
    return firstValueFrom(this.http.post<T>(url, body));
  }

  // ตู้ §9.4
  boxes(q = '', page = 1): Promise<Paged<AdminBoxRow>> {
    return this.get(`/api/v1/admin/boxes?per_page=100&page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  }
  box(id: string): Promise<AdminBoxDetail> {
    return this.get(`/api/v1/admin/boxes/${encodeURIComponent(id)}`);
  }
  /** ตั้งค่าทับเฉพาะตู้ — แทนที่ทั้งชุด (ส่ง {} = ใช้ค่ากลางทั้งหมด) */
  setBoxConfig(id: string, override: Partial<BoxConfigOverride>): Promise<unknown> {
    return firstValueFrom(this.http.put(`/api/v1/admin/boxes/${encodeURIComponent(id)}/config`, override));
  }
  resetBoxConfig(id: string): Promise<{ box_id: string; config_ver: number; config: BoxConfig }> {
    return firstValueFrom(this.http.delete<{ box_id: string; config_ver: number; config: BoxConfig }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/config`));
  }
  reissueQr(id: string, slots: (1 | 2)[], requestId: string): Promise<{ box_id: string; qr: ReissuedQr[] }> {
    return this.post(`/api/v1/admin/boxes/${encodeURIComponent(id)}/qr/reissue`, { slots, request_id: requestId });
  }
  deleteBox(id: string): Promise<{ box_id: string; deleted: true }> {
    return firstValueFrom(this.http.delete<{ box_id: string; deleted: true }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}`));
  }
  registerBoxes(count: number): Promise<RegisteredBox[]> {
    return this.post('/api/v1/admin/boxes', { count });
  }
  revealSecret(id: string): Promise<{ box_id: string; device_secret: string }> {
    return this.post(`/api/v1/admin/boxes/${encodeURIComponent(id)}/device-secret`);
  }
  /** ยกเลิกการผูกตู้ (ขายบ้าน/ย้ายออก) → ได้ QR เปิดใช้ตู้ใบใหม่ */
  unbind(id: string, reason: string, resetWifi = false): Promise<{ box_id: string; wifi_reset: boolean; ap_name: string }> {
    return firstValueFrom(
      this.http.post<{ box_id: string; wifi_reset: boolean; ap_name: string }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/unbind`, { reason, reset_wifi: resetWifi }),
    );
  }
  /** กลับสแตนบาย: ตู้ถือ long-poll ตลอดและพร้อมรับการสแกน QR (ตู้ต้องออนไลน์ · หมดอายุใน 10 นาที) */
  requestStandby(id: string): Promise<{ expires_in_s: number }> {
    return firstValueFrom(this.http.post<{ expires_in_s: number }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/standby`, {}));
  }
  /** ทดสอบเสียง buzzer ของตู้ (ตู้ต้องออนไลน์ · หมดอายุใน 2 นาที) */
  requestBeep(id: string, pattern: BeepPattern): Promise<{ pattern: BeepPattern; expires_in_s: number }> {
    return firstValueFrom(this.http.post<{ pattern: BeepPattern; expires_in_s: number }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/beep`, { pattern }));
  }
  /** สั่งตู้ลืม Wi-Fi แล้วกลับโหมดตั้งค่า (ตู้ต้องออนไลน์ถึงจะรับ) */
  requestWifiReset(id: string): Promise<{ ap_name: string }> {
    return firstValueFrom(this.http.post<{ ap_name: string }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/wifi-reset`, {}));
  }
  /** ยกเลิกคำสั่งลืม Wi-Fi ที่ตู้ยังไม่ได้รับ */
  cancelWifiReset(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/v1/admin/boxes/${encodeURIComponent(id)}/wifi-reset`));
  }
  /** เปิด/ปิดบริการตู้ (ปิดแล้วตรวจตู้ไม่ได้ · แจ้งเจ้าของบ้าน) */
  setService(id: string, active: boolean, reason?: string): Promise<{ box_id: string; service_active: boolean }> {
    return firstValueFrom(this.http.patch<{ box_id: string; service_active: boolean }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/service`, { active, reason: reason || undefined }));
  }
  firmwareList(): Promise<FirmwareInfo[]> {
    return this.get('/api/v1/admin/firmware');
  }
  /** อัปโหลดไฟล์ .bin ของเฟิร์มแวร์ตู้ (ส่งเป็นไบต์ดิบ) */
  uploadFirmware(version: string, file: File): Promise<FirmwareInfo> {
    return firstValueFrom(
      this.http.post<FirmwareInfo>(`/api/v1/admin/firmware/${encodeURIComponent(version)}`, file, { headers: { 'Content-Type': 'application/octet-stream' } }),
    );
  }
  deleteFirmware(version: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/v1/admin/firmware/${encodeURIComponent(version)}`));
  }
  /** สั่งตู้อัปเดตเฟิร์มแวร์ (null = ยกเลิก) · ตู้รับตอน long-poll แล้วโหลดไปลงเอง */
  setFirmwareTarget(id: string, version: string | null): Promise<unknown> {
    return firstValueFrom(this.http.put(`/api/v1/admin/boxes/${encodeURIComponent(id)}/firmware`, { version }));
  }
  /** เวอร์ชันที่ตู้ทุกใบอัปเดตอัตโนมัติ (null = ปิด) */
  firmwareAuto(): Promise<{ version: string | null }> {
    return this.get('/api/v1/admin/firmware/auto');
  }
  setFirmwareAuto(version: string | null): Promise<{ version: string | null }> {
    return firstValueFrom(this.http.put<{ version: string | null }>('/api/v1/admin/firmware/auto', { version }));
  }
  startTest(id: string): Promise<Job> {
    return this.post(`/api/v1/admin/boxes/${encodeURIComponent(id)}/test-jobs`);
  }
  /** ภาพล่าสุดจากกล้องตู้ระหว่างงานทดสอบ (204 = ยังไม่มีภาพ) */
  preview(id: string): Promise<{ job_id: string; at: string; jpeg_b64: string } | null> {
    return this.get(`/api/v1/admin/boxes/${encodeURIComponent(id)}/preview`);
  }
  /** โหมดดูภาพสดตอนเจ้าหน้าที่ตรวจจริง (เปิดได้ครั้งละ 15 นาที · บันทึกการเปิด/ปิด) */
  liveView(id: string): Promise<LiveViewState> {
    return this.get(`/api/v1/admin/boxes/${encodeURIComponent(id)}/live-view`);
  }
  setLiveView(id: string, on: boolean): Promise<LiveViewState> {
    return on
      ? this.post(`/api/v1/admin/boxes/${encodeURIComponent(id)}/live-view`)
      : firstValueFrom(this.http.delete<LiveViewState>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/live-view`));
  }
  testJob(id: string, jobId: string): Promise<Job> {
    return this.get(`/api/v1/admin/boxes/${encodeURIComponent(id)}/test-jobs/${encodeURIComponent(jobId)}`);
  }
  config(): Promise<{ config_ver: number; config: BoxConfig }> {
    return this.get('/api/v1/admin/box-config');
  }
  setConfig(c: BoxConfig): Promise<unknown> {
    return firstValueFrom(this.http.put('/api/v1/admin/box-config', c));
  }
  logs(page = 1): Promise<Paged<AdminLog>> {
    return this.get(`/api/v1/admin/logs?page=${page}&per_page=100`);
  }
  technicianRequests(status?: AdminTechnicianRequest['status']): Promise<AdminTechnicianRequest[]> {
    return this.get(`/api/v1/admin/technician-requests${status ? `?status=${status}` : ''}`);
  }
  updateTechnicianRequest(id: string, input: { status: 'open' | 'scheduled' | 'done'; scheduled_at?: string; note?: string }): Promise<AdminTechnicianRequest> {
    return firstValueFrom(this.http.patch<AdminTechnicianRequest>(`/api/v1/admin/technician-requests/${encodeURIComponent(id)}`, input));
  }
  installRequests(status?: AdminInstallRequest['status']): Promise<AdminInstallRequest[]> {
    return this.get(`/api/v1/admin/install-requests${status ? `?status=${status}` : ''}`);
  }
  updateInstallRequest(
    id: string,
    input: { status: AdminInstallRequest['status']; admin_note?: string; technician_user_id?: string | null },
  ): Promise<AdminInstallRequest> {
    return firstValueFrom(this.http.patch<AdminInstallRequest>(`/api/v1/admin/install-requests/${encodeURIComponent(id)}`, input));
  }
  qrIssues(health?: AdminQrHealth[]): Promise<AdminQrIssue[]> {
    const query = health?.length ? `?health=${health.join(',')}` : '';
    return this.get(`/api/v1/admin/qr${query}`);
  }
  qrIssue(id: string): Promise<AdminQrIssue> {
    return this.get(`/api/v1/admin/qr/${encodeURIComponent(id)}`);
  }
  chooseQrFix(id: string, fix: AdminQrFix): Promise<AdminQrIssue> {
    return this.post(`/api/v1/admin/qr/${encodeURIComponent(id)}/fix`, { fix });
  }
  requestBackupSwap(id: string): Promise<AdminQrIssue> {
    return this.post(`/api/v1/admin/qr/${encodeURIComponent(id)}/request-backup-swap`);
  }
  recordQrReissue(id: string, slots: (1 | 2)[], deliveryMethod?: 'post' | 'technician'): Promise<AdminQrIssue> {
    return this.post(`/api/v1/admin/qr/${encodeURIComponent(id)}/reissue`, { slots, ...(deliveryMethod ? { delivery_method: deliveryMethod } : {}) });
  }
  dispatchQrTechnician(id: string): Promise<AdminQrIssue> {
    return this.post(`/api/v1/admin/qr/${encodeURIComponent(id)}/dispatch-technician`);
  }
  resolveQrIssue(id: string): Promise<AdminQrIssue> {
    return this.post(`/api/v1/admin/qr/${encodeURIComponent(id)}/resolve`);
  }

  plans(): Promise<AdminPlan[]> {
    return this.get('/api/v1/admin/plans');
  }
  createPlan(input: { code: string; name_th: string; name_en: string; price_note?: string }): Promise<AdminPlan> {
    return this.post('/api/v1/admin/plans', input);
  }
  updatePlan(
    code: string,
    input: {
      is_default?: boolean;
      is_active?: boolean;
      is_self_serve?: boolean;
      name_th?: string;
      name_en?: string;
      price_note?: string | null;
      price_amount?: number;
      billing_period?: 'month' | 'year' | null;
      features?: Record<string, number | boolean>;
    },
  ): Promise<AdminPlan> {
    return firstValueFrom(this.http.patch<AdminPlan>(`/api/v1/admin/plans/${encodeURIComponent(code)}`, input));
  }
  userPlans(id: string): Promise<AdminUserPlan[]> {
    return this.get(`/api/v1/admin/users/${encodeURIComponent(id)}/plans`);
  }
  setUserPlan(id: string, input: { plan_code: string; ends_at?: string; note?: string }): Promise<AdminUserPlan[]> {
    return firstValueFrom(this.http.put<AdminUserPlan[]>(`/api/v1/admin/users/${encodeURIComponent(id)}/plan`, input));
  }

  // ช่างติดตั้ง §10
  createTechnician(name: string, phone: string): Promise<{ id: string; existing_account: boolean; temp_password: string | null }> {
    return this.post('/api/v1/admin/technicians', { name, phone });
  }
  /** มอบหมายตู้ให้ช่าง (หมดเองใน 7 วัน) · null = ถอน */
  assignTechnician(id: string, userId: string | null): Promise<{ technician: AdminBoxDetail['technician'] }> {
    return firstValueFrom(this.http.put<{ technician: AdminBoxDetail['technician'] }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/technician`, { user_id: userId }));
  }
  assignBoxSite(id: string, siteId: string | null): Promise<{ site_id: string | null }> {
    return firstValueFrom(this.http.put<{ site_id: string | null }>(`/api/v1/admin/boxes/${encodeURIComponent(id)}/site`, { site_id: siteId }));
  }

  // หน่วยงาน §9.2
  agencies(status?: 'pending' | 'approved' | 'rejected'): Promise<AdminAgency[]> {
    return this.get(`/api/v1/admin/agencies${status ? `?status=${status}` : ''}`);
  }
  agency(id: string): Promise<AdminAgencyDetail> {
    return this.get(`/api/v1/admin/agencies/${id}`);
  }
  approveAgency(id: string): Promise<unknown> {
    return this.post(`/api/v1/admin/agencies/${id}/approve`);
  }
  rejectAgency(id: string, reason?: string): Promise<unknown> {
    return this.post(`/api/v1/admin/agencies/${id}/reject`, reason ? { reason } : {});
  }

  suspendAgency(id: string, reason: string): Promise<unknown> {
    return this.post(`/api/v1/admin/agencies/${id}/suspend`, { reason });
  }
  restoreAgency(id: string): Promise<unknown> {
    return this.post(`/api/v1/admin/agencies/${id}/restore`);
  }

  // ผู้ใช้ §9.3
  users(q = '', role?: string, page = 1, deleted?: 'pending'): Promise<Paged<AdminUser>> {
    const p = new URLSearchParams({ per_page: '100', page: String(page) });
    if (q) p.set('q', q);
    if (role) p.set('role', role);
    if (deleted) p.set('deleted', deleted);
    return this.get(`/api/v1/admin/users?${p}`);
  }
  /** กู้บัญชีที่ผู้ใช้ขอลบ (ภายในช่วงพัก 7 วัน) — เลยช่วงแล้ว 409 NOT_RESTORABLE */
  restoreUser(id: string): Promise<{ ok: true }> {
    return this.post(`/api/v1/admin/users/${id}/restore`);
  }
  setUserStatus(id: string, status: 'active' | 'disabled'): Promise<unknown> {
    return firstValueFrom(this.http.patch(`/api/v1/admin/users/${id}`, { status }));
  }
  resetPassword(id: string): Promise<{ temp_password: string }> {
    return this.post(`/api/v1/admin/users/${id}/reset-password`);
  }
}


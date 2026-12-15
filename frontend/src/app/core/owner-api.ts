import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';

export type BoxStatus = 'online' | 'offline' | 'sleeping' | 'service_closed' | 'unbound';
export type SosStage = 'zone' | 'agency' | 'call_yourself';
export type SosStatus = 'open' | 'accepted' | 'closed' | 'cancelled';

/** api.md §4.5 */
export interface PlanInfo {
  code: string;
  name: string;
  price_note: string | null;
  price_amount?: number;
  billing_period?: 'month' | 'year' | null;
  status: 'active' | 'expiring' | 'expired' | 'none';
  starts_at: string | null;
  ends_at: string | null;
  features: Record<string, number | boolean>;
}

export interface BoxSummary {
  id: string;
  name: string;
  house_no: string;
  /** หมู่บ้าน/ย่าน ('' = ไม่ได้ระบุ) */
  area: string;
  /** ที่อยู่บ้าน ('' = ไม่ได้กรอก · ✅ 2026-11-04) */
  address: BoxAddress;
  /** หมุดบ้าน (null = ยังไม่ปัก) — เจ้าหน้าที่เห็นเฉพาะตอน SOS */
  location: { lat: number; lng: number } | null;
  status: BoxStatus;
}

export interface BoxAddress {
  line: string;
  subdistrict: string;
  district: string;
  province: string;
}

export interface BoxEvent {
  message?: string;
  id: string;
  type: 'inspected' | 'delivered';
  at: string;
  officer?: { agency_type: string; agency_name: string; display_name: string };
  qr_slot?: 1 | 2;
  method?: 'scan' | 'code';
  /** มีรูปยืนยันตัวเจ้าหน้าที่ (เก็บ 30 วัน) */
  has_photo?: boolean;
}

/** api.md §4.6 คำขอให้หน่วยงานดูแลบ้าน (รอเจ้าของบ้านยอมรับ) */
/** หน่วยงานที่ดูแลบ้าน (api.md §4.7) */
export interface BoxAgency {
  id: string;
  name: string;
  type: string;
  zone_names: string[];
  /** ถูกระงับอยู่ — ยังไม่ได้ดูแลจนกว่าจะเปิดคืน */
  suspended: boolean;
  /** หน่วยงานสุดท้าย — เลิกแล้วไม่มีใครรับ SOS */
  last: boolean;
}

export interface ZoneRequest {
  id: string;
  box: { id: string; name: string; house_no: string };
  agency: { name: string; type: string };
  zone_name: string;
  requested_at: string;
}

export interface InstallRequest {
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

export interface TechnicianRequest {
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
  owner_result: 'ok' | 'still_broken' | null;
  owner_confirmed_at: string | null;
  cancelled_at: string | null;
}

/** api.md §4.4 — คำสั่ง "เปลี่ยน Wi-Fi" ที่สั่งผ่านเว็บ */
export interface WifiReset {
  status: 'idle' | 'pending' | 'done' | 'expired';
  requested_at: string | null;
  done_at: string | null;
  ap_name: string;
}

/** api.md §4.2 (ฉบับย่อ) */
export interface BoxDetail extends BoxSummary {
  wifi_reset: WifiReset;
  last_seen_at: string | null;
  coverage: { has_officer: boolean; agency_names: string[] };
  patrol: { in_window: boolean; windows: [string, string][]; tz: string };
  latest_events: BoxEvent[];
  /** เวลาตรวจผ่านล่าสุด (ไม่จำกัด 5 เหตุการณ์) — backend รุ่นใหม่ส่งมา */
  last_inspected_at?: string | null;
  /** จำนวนของมาส่งวันนี้ (เวลาไทย) — backend รุ่นใหม่ส่งมา */
  deliveries_today?: number;
  open_sos: { id: string; stage: SosStage; status: SosStatus } | null;
  qr_task: { case_id: string; health: string; requested_at: string } | null;
}

/** api.md §7.1 */
export interface Sos {
  id: string;
  box: { id: string; house_no: string };
  status: SosStatus;
  stage: SosStage;
  created_at: string;
  stage_changed_at: string;
  accepted_by: { display_name: string; agency_name: string; phone: string | null; at: string } | null;
  close_note: string | null;
  /** กลับมารอคนรับเพราะเจ้าหน้าที่คืนเรื่อง (null = ไม่ใช่) */
  returned_at: string | null;
}

/** api.md §7.2 */
export interface SosCard {
  id: string;
  status: SosStatus;
  stage: SosStage;
  created_at: string;
  house_no: string;
  owner: { name: string; phone: string } | null;
  /** ที่อยู่ + หมุดบ้าน — มีเฉพาะตอน SOS ยังเปิดอยู่ (✅ 2026-11-04) */
  house: {
    address: string;
    area: string;
    location: { lat: number; lng: number } | null;
    /** รายละเอียดบ้านที่เจ้าของกรอก (✅ 2026-11-06 · เห็นเฉพาะตอน SOS เปิด) */
    details?: { house_type: string | null; village: string | null; residents: number | null; care: string[]; landmark: string | null; emergency_relation: string | null; contact_time: string | null };
  } | null;
  accepted_by: { display_name: string; agency_name: string } | null;
  mine: boolean;
  returned_at: string | null;
  returned_by_me: boolean;
}

/** ตู้ของเจ้าของบ้าน + SOS (api.md §4, §7) */
@Injectable({ providedIn: 'root' })
export class OwnerApi {
  private readonly http = inject(HttpClient);

  boxes(): Promise<BoxSummary[]> {
    return firstValueFrom(this.http.get<BoxSummary[]>('/api/v1/boxes'));
  }
  box(id: string): Promise<BoxDetail> {
    return firstValueFrom(this.http.get<BoxDetail>(`/api/v1/boxes/${encodeURIComponent(id)}`));
  }
  /** เจ้าของยกเลิกการผูกตู้เอง (ขายบ้าน/ย้ายออก) — มี SOS ค้าง → 409 SOS_OPEN */
  releaseBox(id: string, resetWifi = true): Promise<{ box_id: string; wifi_reset: boolean }> {
    return firstValueFrom(this.http.post<{ box_id: string; wifi_reset: boolean }>(`/api/v1/boxes/${encodeURIComponent(id)}/unbind`, { reset_wifi: resetWifi }));
  }
  requestWifiReset(id: string, force = false): Promise<WifiReset> {
    return firstValueFrom(this.http.post<WifiReset>(`/api/v1/boxes/${encodeURIComponent(id)}/wifi-reset`, force ? { force: true } : {}));
  }
  cancelWifiReset(id: string): Promise<WifiReset> {
    return firstValueFrom(this.http.delete<WifiReset>(`/api/v1/boxes/${encodeURIComponent(id)}/wifi-reset`));
  }
  rename(id: string, name: string): Promise<unknown> {
    return firstValueFrom(this.http.patch('/api/v1/boxes/' + encodeURIComponent(id), { name }));
  }
  plan(): Promise<PlanInfo> {
    return firstValueFrom(this.http.get<PlanInfo>('/api/v1/me/plan'));
  }
  /** ตั้งย่าน/หมู่บ้านของบ้าน ('' = ล้าง) */
  /** PATCH /boxes/:id ที่อยู่ + หมุด (location null = ล้างหมุด) */
  setAddress(id: string, a: BoxAddress, location: { lat: number; lng: number } | null): Promise<unknown> {
    return firstValueFrom(
      this.http.patch('/api/v1/boxes/' + encodeURIComponent(id), {
        address_line: a.line.trim(),
        subdistrict: a.subdistrict.trim(),
        district: a.district.trim(),
        province: a.province.trim(),
        ...(location ? { lat: location.lat, lng: location.lng } : { clear_location: true }),
      }),
    );
  }

  zoneRequests(): Promise<ZoneRequest[]> {
    return firstValueFrom(this.http.get<ZoneRequest[]>('/api/v1/me/zone-requests'));
  }

  decideZoneRequest(id: string, accept: boolean): Promise<unknown> {
    return firstValueFrom(this.http.post(`/api/v1/me/zone-requests/${encodeURIComponent(id)}/${accept ? 'accept' : 'reject'}`, {}));
  }

  boxAgencies(boxId: string): Promise<BoxAgency[]> {
    return firstValueFrom(this.http.get<BoxAgency[]>(`/api/v1/boxes/${encodeURIComponent(boxId)}/agencies`));
  }

  leaveAgency(boxId: string, agencyId: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/v1/boxes/${encodeURIComponent(boxId)}/agencies/${encodeURIComponent(agencyId)}`));
  }

  /** D-09: ขอให้หน่วยงานดูแลบ้าน (เจ้าของเลือกจาก H16) */
  requestAgency(boxId: string, agencyId: string): Promise<{ id: string; status: 'pending' }> {
    return firstValueFrom(
      this.http.post<{ id: string; status: 'pending' }>(`/api/v1/boxes/${encodeURIComponent(boxId)}/agencies/requests`, { agency_id: agencyId }),
    );
  }

  setArea(id: string, area: string): Promise<unknown> {
    return firstValueFrom(this.http.patch('/api/v1/boxes/' + encodeURIComponent(id), { area }));
  }
  technicianRequests(id: string): Promise<TechnicianRequest[]> {
    return firstValueFrom(this.http.get<TechnicianRequest[]>(`/api/v1/boxes/${encodeURIComponent(id)}/technician-requests`));
  }

  /** D-16: ขอติดตั้งตู้ใหม่ (เลือกบ้าน/สถานที่ หรือไม่ระบุ) */
  requestInstall(input: { box_id?: string; site_id?: string; quantity: number; phone: string; note?: string }): Promise<InstallRequest> {
    return firstValueFrom(this.http.post<InstallRequest>('/api/v1/me/install-requests', input));
  }
  installRequests(): Promise<InstallRequest[]> {
    return firstValueFrom(this.http.get<InstallRequest[]>('/api/v1/me/install-requests'));
  }
  confirmQrBackupPlaced(id: string): Promise<{ box_id: string; status: 'owner_confirmed' | 'qr_reissued' }> {
    return firstValueFrom(this.http.post<{ box_id: string; status: 'owner_confirmed' | 'qr_reissued' }>(`/api/v1/boxes/${encodeURIComponent(id)}/qr-backup-placed`, {}));
  }
  requestTechnician(id: string, reason: TechnicianRequest['reason'], note: string): Promise<TechnicianRequest> {
    return firstValueFrom(this.http.post<TechnicianRequest>(`/api/v1/boxes/${encodeURIComponent(id)}/technician-requests`, { reason, ...(note ? { note } : {}) }));
  }

  cancelTechnician(id: string, requestId: string): Promise<TechnicianRequest> {
    return firstValueFrom(this.http.post<TechnicianRequest>(`/api/v1/boxes/${encodeURIComponent(id)}/technician-requests/${encodeURIComponent(requestId)}/cancel`, {}));
  }

  confirmTechnician(id: string, requestId: string, result: 'ok' | 'still_broken'): Promise<TechnicianRequest> {
    return firstValueFrom(this.http.post<TechnicianRequest>(`/api/v1/boxes/${encodeURIComponent(id)}/technician-requests/${encodeURIComponent(requestId)}/confirm`, { result }));
  }
  /** from/to = YYYY-MM-DD ตามเวลาไทย (รวมวันนั้น) — เซิร์ฟเวอร์กรองให้ ไม่ใช่กรองเฉพาะหน้าที่โหลดมา */
  events(id: string, page = 1, range: { from?: string; to?: string } = {}): Promise<{ data: BoxEvent[]; page: number; per_page: number }> {
    const q = new URLSearchParams({ page: String(page) });
    if (range.from) q.set('from', range.from);
    if (range.to) q.set('to', range.to);
    return firstValueFrom(this.http.get<{ data: BoxEvent[]; page: number; per_page: number }>(`/api/v1/boxes/${encodeURIComponent(id)}/events?${q}`));
  }
  /** 201 Sos · 200 { code: SOS_NO_COVERAGE } · 409 SOS_ALREADY_OPEN (body.sos) */
  startSos(boxId: string): Promise<Sos | { code: 'SOS_NO_COVERAGE'; call: string[]; admin_alerted: boolean }> {
    return firstValueFrom(this.http.post<Sos | { code: 'SOS_NO_COVERAGE'; call: string[]; admin_alerted: boolean }>('/api/v1/sos', { box_id: boxId }));
  }
  sos(id: string): Promise<Sos> {
    return firstValueFrom(this.http.get<Sos>(`/api/v1/sos/${encodeURIComponent(id)}`));
  }
  cancelSos(id: string, reason: 'safe' | 'mistake'): Promise<Sos> {
    return firstValueFrom(this.http.post<Sos>(`/api/v1/sos/${encodeURIComponent(id)}/cancel`, { reason }));
  }
}

/** SOS ฝั่งเจ้าหน้าที่ (api.md §7.2) */
@Injectable({ providedIn: 'root' })
export class OfficerSosApi {
  private readonly http = inject(HttpClient);

  list(status: 'open' | 'mine' | 'closed'): Promise<SosCard[]> {
    return firstValueFrom(this.http.get<SosCard[]>(`/api/v1/sos?status=${status}`));
  }
  card(id: string): Promise<SosCard> {
    return firstValueFrom(this.http.get<SosCard>(`/api/v1/sos/${encodeURIComponent(id)}/card`));
  }
  accept(id: string): Promise<SosCard> {
    return firstValueFrom(this.http.post<SosCard>(`/api/v1/sos/${encodeURIComponent(id)}/accept`, {}));
  }
  /** คืนเรื่อง (ยืนยันแล้ว) · 409 SOS_NOT_YOURS | SOS_CLOSED · 410 SOS_CANCELLED */
  giveBack(id: string): Promise<SosCard> {
    return firstValueFrom(this.http.post<SosCard>(`/api/v1/sos/${encodeURIComponent(id)}/return`, {}));
  }
  close(id: string, note: string): Promise<SosCard> {
    return firstValueFrom(this.http.post<SosCard>(`/api/v1/sos/${encodeURIComponent(id)}/close`, { note }));
  }
}

/** วินาทีตั้งแต่ iso */
export const secondsSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
export const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
/** "5 นาทีที่แล้ว" แบบสั้น (นาที) */
export const minutesAgo = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)) : null);

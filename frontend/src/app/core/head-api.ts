import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { BoxStatus } from './owner-api';

// หัวหน้าหน่วยงาน — api.md §8 (ทุก route ทำกับหน่วยงานของตัวเองเท่านั้น)

export type AgencyType = 'police' | 'guard' | 'other';
export type MemberStatus = 'pending' | 'active' | 'disabled';

/** api.md §8.1 */
export interface Agency {
  id: string;
  name: string;
  type: AgencyType;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  group_code: string | null;
  reject_reason: string | null;
  suspend_reason?: string | null;
  contact: string | null;
  /** ข้อมูลละเอียด (✅ 2026-11-06) */
  profile?: {
    address: string | null;
    subdistrict: string | null;
    district: string | null;
    province: string | null;
    postal_code: string | null;
    phone: string | null;
    email: string | null;
    contact_person: string | null;
    coverage_note: string | null;
    registration_no: string | null;
    lat: number | null;
    lng: number | null;
  };
  heads: { id: string; display_name: string }[];
}

/** api.md §8.2 */
export interface Member {
  id: string;
  name: string;
  display_name: string;
  phone: string;
  status: MemberStatus;
  is_head: boolean;
  /** ตำแหน่ง/ยศ · เลขประจำตัว ('' = ไม่ได้กรอก) */
  position: string;
  staff_no: string;
  zones: { id: string; name: string }[];
  joined_at: string;
  last_inspection_at: string | null;
}

export interface ZoneAreaInput {
  province?: string;
  district?: string;
  subdistrict?: string;
}

/** D-09: คำขอจากเจ้าของบ้านให้หน่วยงานดูแล */
export interface AgencyRequest {
  id: string;
  box: { id: string; house_no: string; name: string };
  owner_name: string;
  created_at: string;
}

/** api.md §8.3 */
export interface Zone {
  id: string;
  name: string;
  windows: [string, string][];
  tz: string;
  houses_count: number;
  /** คำขอเพิ่มบ้านที่รอเจ้าของยืนยัน */
  pending_count: number;
  officers_count: number;
  /** พื้นที่ที่โซนดูแล (null = ยังไม่ตั้ง → ค้นบ้านไม่ได้) */
  area: { province: string; district: string; subdistrict: string | null } | null;
  is_mine: boolean;
  /** เพดานเวลาตรวจรวมต่อวันต่อตู้ (ชม.) */
  patrol_limit_hours?: number;
  updated_at: string;
}

export interface ZoneHouse {
  box_id: string;
  house_no: string | null;
  box_name: string | null;
  area: string | null;
  box_status: BoxStatus;
  /** รอเจ้าของบ้านกดยอมรับ (ยังไม่อยู่ในโซน · ✅ 2026-11-04) */
  pending: boolean;
  /** พิกัดบ้าน (null = ยังไม่ปักหมุด) */
  lat?: number | null;
  lng?: number | null;
}

export interface ZoneDetail extends Zone {
  houses: ZoneHouse[];
  officers: Member[];
}

export interface HouseHit {
  box_id: string;
  house_no: string | null;
  box_name: string | null;
  /** หมู่บ้าน/ย่านที่เจ้าของระบุ */
  area: string | null;
  /** แขวง/ตำบล เขต/อำเภอ ('' = ไม่ได้กรอก) */
  locality: string;
  /** หน่วยงานเรามีคำขอรอเจ้าของบ้านอยู่ */
  pending_mine: boolean;
  box_status: BoxStatus;
  /** โซนที่บ้านนี้อยู่แล้ว · mine = ของหน่วยงานเรา */
  zones: { agency_name: string; zone_name: string; mine: boolean }[];
  /** พิกัดบ้าน (null = ยังไม่ปักหมุด) */
  lat?: number | null;
  lng?: number | null;
  /** ✅ 2026-11-16 ข้อมูลบ้านครบ (ที่อยู่ + จังหวัด/เขต/แขวงตรงรายชื่อมาตรฐาน + หมุด) — ไม่ครบเพิ่มเข้าโซนไม่ได้ */
  complete?: boolean;
  /** สิ่งที่ยังขาด: address = ที่อยู่ซอย/ถนน · place = จังหวัด/เขต/แขวง · pin = หมุดบ้าน */
  missing?: ('address' | 'place' | 'pin')[];
}

export const AGENCY_TYPE_LABEL: Record<AgencyType, { th: string; en: string }> = {
  police: { th: 'ตำรวจ', en: 'Police' },
  guard: { th: 'รปภ.', en: 'Guards' },
  other: { th: 'อื่น ๆ', en: 'Other' },
};

/** แสดงรหัสกลุ่มแบบอ่านง่าย PX7K-2MQ9 (ตอนส่งตัด - ออก) */
export const showGroupCode = (c: string | null) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : (c ?? ''));

@Injectable({ providedIn: 'root' })
export class HeadApi {
  private readonly http = inject(HttpClient);
  /** หน่วยงานล่าสุดที่โหลด (หัวหน้าทุกหน้าใช้ชื่อ/รหัสกลุ่มร่วมกัน) */
  readonly agency = signal<Agency | null>(null);

  private get<T>(url: string): Promise<T> {
    return firstValueFrom(this.http.get<T>(url));
  }

  async loadAgency(): Promise<Agency> {
    const a = await this.get<Agency>('/api/v1/agency');
    this.agency.set(a);
    return a;
  }
  async setContact(contact: string): Promise<void> {
    await firstValueFrom(this.http.patch('/api/v1/agency', { contact }));
    await this.loadAgency();
  }
  async rotateCode(): Promise<void> {
    await firstValueFrom(this.http.post('/api/v1/agency/group-code/rotate', {}));
    await this.loadAgency();
  }

  members(status?: MemberStatus): Promise<Member[]> {
    return this.get<Member[]>('/api/v1/agency/members' + (status ? `?status=${status}` : ''));
  }
  approve(id: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`/api/v1/agency/members/${id}/approve`, {}));
  }
  reject(id: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`/api/v1/agency/members/${id}/reject`, {}));
  }
  setActive(id: string, isActive: boolean): Promise<unknown> {
    return firstValueFrom(this.http.patch(`/api/v1/agency/members/${id}/status`, { is_active: isActive }));
  }
  makeHead(id: string): Promise<unknown> {
    return firstValueFrom(this.http.post(`/api/v1/agency/members/${id}/make-head`, {}));
  }
  removeHead(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/v1/agency/members/${id}/head`));
  }
  /** รหัสชั่วคราว แสดงครั้งเดียว */
  resetPassword(id: string): Promise<{ temp_password: string }> {
    return firstValueFrom(this.http.post<{ temp_password: string }>(`/api/v1/agency/members/${id}/reset-password`, {}));
  }

  zones(filter: 'mine' | 'all' = 'all'): Promise<Zone[]> {
    return this.get<Zone[]>(`/api/v1/agency/zones?zone=${filter}`);
  }
  agencyRequests(): Promise<AgencyRequest[]> {
    return this.get<AgencyRequest[]>('/api/v1/agency/agency-requests');
  }
  decideAgencyRequest(id: string, accept: boolean, zoneId?: string): Promise<{ id: string; status: string }> {
    return firstValueFrom(
      this.http.post<{ id: string; status: string }>(`/api/v1/agency/agency-requests/${encodeURIComponent(id)}/decide`, {
        accept,
        ...(zoneId ? { zone_id: zoneId } : {}),
      }),
    );
  }
  zone(id: string): Promise<ZoneDetail> {
    return this.get<ZoneDetail>(`/api/v1/agency/zones/${encodeURIComponent(id)}`);
  }
  createZone(name: string, windows: [string, string][], area: ZoneAreaInput = {}): Promise<Zone> {
    return firstValueFrom(this.http.post<Zone>('/api/v1/agency/zones', { name, windows, ...area }));
  }
  updateZone(id: string, patch: { name?: string; windows?: [string, string][] } & ZoneAreaInput): Promise<Zone> {
    return firstValueFrom(this.http.patch<Zone>(`/api/v1/agency/zones/${encodeURIComponent(id)}`, patch));
  }
  setHouses(id: string, boxIds: string[]): Promise<ZoneHouse[]> {
    return firstValueFrom(this.http.put<ZoneHouse[]>(`/api/v1/agency/zones/${encodeURIComponent(id)}/houses`, { box_ids: boxIds }));
  }
  setOfficers(id: string, userIds: string[]): Promise<Member[]> {
    return firstValueFrom(this.http.put<Member[]>(`/api/v1/agency/zones/${encodeURIComponent(id)}/officers`, { user_ids: userIds }));
  }
  removeZone(id: string): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/v1/agency/zones/${encodeURIComponent(id)}`));
  }
  /** ไม่ใส่คำค้น = บ้านที่ยังไม่มีหน่วยงานไหนดูแล */
  /** unzoned: เฉพาะบ้านที่ยังไม่มีใครดูแล · online: เฉพาะตู้ออนไลน์ (api.md §8.3) */
  searchHouses(q = '', opt: { unzoned?: boolean; online?: boolean; zone?: string; suggest?: boolean } = {}): Promise<{ data: HouseHit[]; total: number }> {
    const p = new URLSearchParams();
    if (opt.zone) p.set('zone', opt.zone);
    if (q) p.set('q', q);
    if (opt.unzoned !== undefined) p.set('unzoned', opt.unzoned ? '1' : '0');
    if (opt.online) p.set('online', '1');
    if (opt.suggest) p.set('suggest', '1');
    const qs = p.toString();
    return firstValueFrom(this.http.get<HouseHit[]>(`/api/v1/agency/houses/search${qs ? `?${qs}` : ''}`, { observe: 'response' })).then((r) => ({
      data: r.body ?? [],
      // จำนวนทั้งหมดก่อนตัด 20 — ถ้า header หาย ใช้จำนวนที่โหลดมา
      total: Number(r.headers.get('X-Total-Count')) || (r.body?.length ?? 0),
    }));
  }
}

/** โซนยังตรวจไม่ได้เพราะขาดอะไร (✅ 2026-11-27) · ว่าง = พร้อมตรวจ · tab = แท็บในหน้า L07 ที่ไปแก้ */
export function zoneMissing(z: Pick<Zone, 'windows' | 'officers_count' | 'houses_count' | 'pending_count'>): { tab: 'settings' | 'officers' | 'houses'; th: string; en: string }[] {
  const out: ReturnType<typeof zoneMissing> = [];
  if (!z.windows.length) out.push({ tab: 'settings', th: 'ไม่มีเวลาตรวจ', en: 'no patrol hours' });
  if (!z.officers_count) out.push({ tab: 'officers', th: 'ไม่มีเจ้าหน้าที่', en: 'no officers' });
  if (!z.houses_count) {
    out.push(
      z.pending_count
        ? { tab: 'houses', th: `รอเจ้าของยืนยัน ${z.pending_count} หลัง`, en: `${z.pending_count} awaiting owners` }
        : { tab: 'houses', th: 'ไม่มีบ้าน', en: 'no houses' },
    );
  }
  return out;
}

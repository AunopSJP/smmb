import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PlanInfo } from './owner-api';

export interface PaymentInfo {
  bank: string;
  account_no: string;
  account_name: string;
  promptpay: string;
  note: string;
}

export interface PlanOption {
  code: string;
  name: string;
  price_note: string | null;
  price_amount: number;
  billing_period: 'month' | 'year' | null;
  features: Record<string, number | boolean>;
  is_current: boolean;
}

export interface PlanOptions {
  current: PlanInfo;
  data: PlanOption[];
  payment: PaymentInfo | null;
}

export interface PlanRequest {
  id: string;
  user_id: string;
  user_name: string;
  user_phone: string;
  from_plan_code: string | null;
  to_plan_code: string;
  to_plan_name: string;
  price_amount: number;
  billing_period: 'month' | 'year';
  status: 'pending_payment' | 'pending_review' | 'approved' | 'rejected' | 'cancelled';
  reason: string | null;
  has_slip: boolean;
  created_at: string;
  decided_at: string | null;
}

/** แพ็กเกจของเจ้าของบ้าน + คิวสลิปของแอดมิน (api.md §17) */
@Injectable({ providedIn: 'root' })
export class PlanApi {
  private readonly http = inject(HttpClient);

  // ── เจ้าของบ้าน ──────────────────────────────────────────────────────────
  options(): Promise<PlanOptions> {
    return firstValueFrom(this.http.get<PlanOptions>('/api/v1/me/plan/options'));
  }
  switchFree(planCode: string): Promise<PlanInfo> {
    return firstValueFrom(this.http.put<PlanInfo>('/api/v1/me/plan', { plan_code: planCode }));
  }
  requestChange(planCode: string): Promise<{ request: PlanRequest; payment: PaymentInfo }> {
    return firstValueFrom(this.http.post<{ request: PlanRequest; payment: PaymentInfo }>('/api/v1/me/plan-requests', { plan_code: planCode }));
  }
  myRequests(): Promise<PlanRequest[]> {
    return firstValueFrom(this.http.get<PlanRequest[]>('/api/v1/me/plan-requests'));
  }
  cancel(id: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.post<{ ok: true }>(`/api/v1/me/plan-requests/${id}/cancel`, {}));
  }
  uploadSlip(id: string, file: File | Blob): Promise<PlanRequest> {
    return firstValueFrom(
      this.http.post<PlanRequest>(`/api/v1/me/plan-requests/${id}/slip`, file, {
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      }),
    );
  }
  mySlip(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`/api/v1/me/plan-requests/${id}/slip`, { responseType: 'blob' }));
  }

  // ── แอดมิน ───────────────────────────────────────────────────────────────
  paymentInfo(): Promise<PaymentInfo> {
    return firstValueFrom(this.http.get<PaymentInfo>('/api/v1/admin/settings/payment-info'));
  }
  setPaymentInfo(info: Partial<PaymentInfo>): Promise<PaymentInfo> {
    return firstValueFrom(this.http.put<PaymentInfo>('/api/v1/admin/settings/payment-info', info));
  }
  adminRequests(status: PlanRequest['status'] = 'pending_review'): Promise<PlanRequest[]> {
    return firstValueFrom(this.http.get<PlanRequest[]>(`/api/v1/admin/plan-requests?status=${status}`));
  }
  approve(id: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.post<{ ok: true }>(`/api/v1/admin/plan-requests/${id}/approve`, {}));
  }
  reject(id: string, reason: string): Promise<{ ok: true }> {
    return firstValueFrom(this.http.post<{ ok: true }>(`/api/v1/admin/plan-requests/${id}/reject`, { reason }));
  }
  adminSlip(id: string): Promise<Blob> {
    return firstValueFrom(this.http.get(`/api/v1/admin/plan-requests/${id}/slip`, { responseType: 'blob' }));
  }
}

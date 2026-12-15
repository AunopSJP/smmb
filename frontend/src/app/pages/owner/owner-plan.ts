import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { PlanApi, type PaymentInfo, type PlanOption, type PlanRequest, type PlanOptions } from '../../core/plan-api';
import { Session } from '../../core/session';
import { fmtWhen } from '../../core/time';
import { PageHeader } from '../../shared/page-header';
import { Icon } from '../../shared/icon';
const STATUS: Record<PlanRequest['status'], Tr> = {
  pending_payment: { th: 'รอชำระเงิน/แนบสลิป', en: 'Waiting for payment/slip' },
  pending_review: { th: 'รอแอดมินตรวจสลิป', en: 'Waiting for slip review' },
  approved: { th: 'อนุมัติแล้ว', en: 'Approved' },
  rejected: { th: 'ไม่ผ่าน', en: 'Rejected' },
  cancelled: { th: 'ยกเลิกแล้ว', en: 'Cancelled' },
};

/** H13-e · เปลี่ยนแพ็กเกจ (เจ้าของบ้าน) */
@Component({
  selector: 'app-owner-plan',
  imports: [PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .plan-page {
      padding-block-end: 24px;
    }
    .plan-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .plan-current strong {
      font-size: var(--fs-lg);
      font-weight: 600;
    }
    .plan-name {
      display: block;
      font-size: var(--fs-lg);
      font-weight: 600;
    }
    .plan-price {
      margin-block-start: 2px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .plan-price .num {
      font-size: var(--fs-xl);
      color: var(--text);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .plan-features {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: 8px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .plan-features li {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .plan-features app-icon {
      color: var(--ok);
      flex: none;
    }
    .plan-cta {
      inline-size: 100%;
      margin-block-start: 2px;
    }
    .pay-box {
      display: grid;
      gap: 10px;
    }
    .pay-amount {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 14px;
      background: var(--ui-b300, var(--icon-bg));
    }
    .pay-amount strong {
      font-size: var(--fs-lg);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  `,
  template: `
    <app-page-header [title]="i18n.t({ th: 'แพ็กเกจ', en: 'Plan' })" back="/home/settings" />
    <div class="stack plan-page">
      @if (options(); as o) {
        <div class="m-section">{{ i18n.t({ th: 'แพ็กที่ใช้อยู่', en: 'Current plan' }) }}</div>
        <section class="card plan-current">
          <div class="plan-head">
            <div class="min-w-0">
              <strong>{{ o.current.name || '—' }}</strong>
              <p class="muted small m-0!">
                @if (o.current.price_amount) { {{ o.current.price_amount }} {{ i18n.t({ th: 'บาท', en: 'THB' }) }} / {{ periodLabel(o.current.billing_period) }} }
                @else { {{ i18n.t({ th: 'ฟรี', en: 'Free' }) }} }
              </p>
            </div>
            <span class="chip ok">{{ i18n.t({ th: 'ใช้อยู่', en: 'Current' }) }}</span>
          </div>
          @if (o.current.ends_at) { <p class="muted small m-0!">{{ i18n.t({ th: 'ใช้ได้ถึง', en: 'Valid until' }) }} {{ when(o.current.ends_at) }}</p> }
          <p class="muted small m-0! easy-hide">{{ i18n.t({ th: 'SOS และการตรวจตู้ใช้ได้เสมอ ไม่ขึ้นกับแพ็กเกจ', en: 'SOS and inspections always work, whatever the plan' }) }}</p>
        </section>

        <div class="m-section">{{ i18n.t({ th: 'เปลี่ยนแพ็กเกจ', en: 'Change plan' }) }}</div>
        @for (p of o.data; track p.code) {
          <section class="card plan-card" [class.current]="p.is_current">
            <div class="plan-head">
              <div class="min-w-0">
                <strong class="plan-name">{{ p.name }}</strong>
                <p class="plan-price m-0!">
                  @if (p.price_amount) {
                    <b class="num">{{ p.price_amount }}</b> {{ i18n.t({ th: 'บาท', en: 'THB' }) }} / {{ periodLabel(p.billing_period) }}
                  } @else { {{ i18n.t({ th: 'ฟรี', en: 'Free' }) }} }
                </p>
              </div>
              @if (p.is_current) { <span class="chip ok">{{ i18n.t({ th: 'ใช้อยู่', en: 'Current' }) }}</span> }
            </div>
            @if (p.price_note) { <p class="muted small m-0!">{{ p.price_note }}</p> }
            <ul class="plan-features">
              @for (f of featureList(p); track f.key) { <li><app-icon name="check" [size]="15" />{{ f.text }}</li> }
            </ul>
            @if (!p.is_current) {
              @if (p.price_amount > 0) {
                <button class="btn plan-cta" [disabled]="busy()" (click)="request(p)">{{ i18n.t({ th: 'ขอเปลี่ยนแพ็กนี้', en: 'Request this plan' }) }}</button>
              } @else {
                <button class="btn secondary plan-cta" [disabled]="busy()" (click)="switchFree(p)">{{ i18n.t({ th: 'ใช้แพ็กนี้', en: 'Use this plan' }) }}</button>
              }
            }
          </section>
        }

        @if (payment(); as pay) {
          <section class="card pay-box">
            <h2 class="text-base m-0!">{{ i18n.t({ th: 'ชำระโดยโอนเงิน', en: 'Pay by bank transfer' }) }}</h2>
            @if (pay.bank) { <p class="small">{{ i18n.t({ th: 'ธนาคาร', en: 'Bank' }) }}: {{ pay.bank }}</p> }
            @if (pay.account_no) { <p class="small">{{ i18n.t({ th: 'เลขบัญชี', en: 'Account no.' }) }}: <span class="mono">{{ pay.account_no }}</span></p> }
            @if (pay.account_name) { <p class="small">{{ i18n.t({ th: 'ชื่อบัญชี', en: 'Account name' }) }}: {{ pay.account_name }}</p> }
            @if (pay.promptpay) { <p class="small">PromptPay: <span class="mono">{{ pay.promptpay }}</span></p> }
            @if (pay.note) { <p class="muted small">{{ pay.note }}</p> }
            @if (activeRequest(); as r) {
              <div class="pay-amount">
                <span>{{ i18n.t({ th: 'ยอดที่ต้องโอน', en: 'Amount' }) }}</span>
                <strong>{{ r.price_amount }} {{ i18n.t({ th: 'บาท', en: 'THB' }) }}</strong>
              </div>
              <label class="field">
                <span>{{ i18n.t({ th: 'แนบสลิป (JPG/PNG/WebP ไม่เกิน 2 MB)', en: 'Attach slip (JPG/PNG/WebP up to 2 MB)' }) }}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" (change)="pickSlip($event)" />
              </label>
              @if (r.has_slip) { <p class="ok-text small">{{ i18n.t({ th: 'แนบสลิปแล้ว — รอแอดมินตรวจ', en: 'Slip attached — waiting for review' }) }}</p> }
              <p class="m-foot">{{ i18n.t({ th: 'ผู้ดูแลระบบตรวจสลิปแล้วเปิดใช้ให้ ระหว่างรอยังใช้แพ็กเดิม', en: 'An admin checks the slip and enables the plan — your current plan stays active meanwhile' }) }}</p>
              <button class="btn secondary small mt-1" (click)="cancel(r)">{{ i18n.t({ th: 'ยกเลิกคำขอ', en: 'Cancel request' }) }}</button>
            }
          </section>
        }

        @if (requests().length) {
          <section class="card">
            <h2 class="text-base">{{ i18n.t({ th: 'คำขอของฉัน', en: 'My requests' }) }}</h2>
            @for (r of requests(); track r.id) {
              <div class="row">
                <div class="min-w-0">
                  <strong>{{ r.to_plan_name }}</strong>
                  <p class="muted small">{{ i18n.t(STATUS[r.status]) }} · {{ when(r.created_at) }}</p>
                  @if (r.reason) { <p class="danger-text small">{{ r.reason }}</p> }
                </div>
                @if (r.has_slip) { <button class="btn secondary small" (click)="viewSlip(r)">{{ i18n.t({ th: 'ดูสลิป', en: 'View slip' }) }}</button> }
              </div>
            }
          </section>
        }
      } @else {
        <p class="muted">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
      }
      @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
      @if (msg(); as m) { <p class="ok-text small" role="status">{{ i18n.t(m) }}</p> }
    </div>
  `,
})
export class OwnerPlan implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(PlanApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly STATUS = STATUS;
  protected readonly options = signal<PlanOptions | null>(null);
  protected readonly requests = signal<PlanRequest[]>([]);
  protected readonly payment = signal<PaymentInfo | null>(null);
  protected readonly activeRequest = signal<PlanRequest | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);
  protected readonly msg = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    try {
      const o = await this.api.options();
      this.options.set(o);
      const requests = await this.api.myRequests();
      this.requests.set(requests);
      const active = requests.find((r) => r.status === 'pending_payment' || r.status === 'pending_review') ?? null;
      this.activeRequest.set(active);
      this.payment.set(active ? (o.payment ?? null) : null);
    } catch {
      this.error.set({ th: 'โหลดแพ็กเกจไม่สำเร็จ', en: 'Could not load plans' });
    }
  }

  protected periodLabel(p: 'month' | 'year' | null | undefined): string {
    return p === 'year' ? this.i18n.t({ th: 'ปี', en: 'year' }) : this.i18n.t({ th: 'เดือน', en: 'month' });
  }

  protected featureList(p: PlanOption): { key: string; text: string }[] {
    const out: { key: string; text: string }[] = [];
    const days = p.features['history_days'];
    if (typeof days === 'number') out.push({ key: 'history_days', text: this.i18n.t({ th: `ดูย้อนหลัง ${days} วัน`, en: `History for ${days} days` }) });
    const family = p.features['family_members'];
    if (typeof family === 'number' && family > 0) out.push({ key: 'family_members', text: this.i18n.t({ th: `สมาชิกในบ้าน ${family} คน`, en: `${family} family members` }) });
    return out;
  }

  protected async switchFree(p: PlanOption): Promise<void> {
    if (!confirm(this.i18n.t({ th: `เปลี่ยนเป็นแพ็ก ${p.name} ทันที?`, en: `Switch to ${p.name} now?` }))) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.switchFree(p.code);
      await this.session.refresh();
      this.msg.set({ th: 'เปลี่ยนแพ็กเกจแล้ว', en: 'Plan changed' });
      await this.load();
    } catch (err) {
      this.error.set(this.mapError(apiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  protected async request(p: PlanOption): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const out = await this.api.requestChange(p.code);
      this.payment.set(out.payment);
      this.activeRequest.set(out.request);
      this.msg.set({ th: 'สร้างคำขอแล้ว — โอนเงินและแนบสลิปด้านล่าง', en: 'Request created — pay and attach the slip below' });
      await this.load();
    } catch (err) {
      this.error.set(this.mapError(apiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  protected async pickSlip(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    const req = this.activeRequest();
    if (!file || !req) return;
    if (file.size > 2_000_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.error.set({ th: 'สลิปต้องเป็น JPG/PNG/WebP ไม่เกิน 2 MB', en: 'Slip must be JPG/PNG/WebP up to 2 MB' });
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.uploadSlip(req.id, file);
      this.msg.set({ th: 'แนบสลิปแล้ว — รอแอดมินตรวจ', en: 'Slip attached — waiting for review' });
      await this.load();
    } catch (err) {
      this.error.set(this.mapError(apiError(err).code));
    } finally {
      this.busy.set(false);
    }
  }

  protected async cancel(r: PlanRequest): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ยกเลิกคำขอนี้?', en: 'Cancel this request?' }))) return;
    await this.api.cancel(r.id);
    await this.load();
  }

  protected async viewSlip(r: PlanRequest): Promise<void> {
    try {
      const blob = await this.api.mySlip(r.id);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      this.error.set({ th: 'เปิดสลิปไม่สำเร็จ', en: 'Could not open the slip' });
    }
  }

  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  private mapError(code: string | null): Tr {
    if (code === 'PLAN_REQUEST_PENDING') return { th: 'มีคำขอรออยู่แล้ว — แนบสลิปหรือยกเลิกก่อน', en: 'A request is already waiting — attach a slip or cancel it' };
    if (code === 'PLAN_ALREADY_ACTIVE') return { th: 'แพ็กนี้ใช้อยู่แล้ว', en: 'This plan is already active' };
    if (code === 'PLAN_NOT_SELECTABLE') return { th: 'แพ็กนี้ไม่เปิดให้เลือกแล้ว', en: 'This plan is no longer offered' };
    if (code === 'PAYMENT_REQUIRED') return { th: 'แพ็กนี้ต้องชำระเงินก่อน', en: 'This plan needs payment first' };
    if (code === 'SLIP_INVALID') return { th: 'สลิปไม่ถูกต้อง/ใหญ่เกิน 2 MB', en: 'Invalid slip or larger than 2 MB' };
    return { th: 'ดำเนินการไม่สำเร็จ ลองอีกครั้ง', en: 'Action failed — try again' };
  }
}

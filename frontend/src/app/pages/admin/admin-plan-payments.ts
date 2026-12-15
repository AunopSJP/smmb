import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { PlanApi, type PaymentInfo, type PlanRequest } from '../../core/plan-api';
import { Toast } from '../../core/toast';
import { Icon } from '../../shared/icon';

/** ส่วน “บัญชีรับโอน + คิวตรวจสลิป” ในหน้า D14 */
@Component({
  selector: 'app-admin-plan-payments',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'admin-payments' },
  styles: `
    :host { display: grid; gap: 16px; }
  `,
  template: `
    <section class="card stack payment-panel" data-testid="admin-d14-payment-account">
      <h2 class="text-base">{{ i18n.t({ th: 'บัญชีรับโอน', en: 'Payment account' }) }}</h2>
      <div class="grid grid-cols-2 gap-2">
        <label class="field"><span>{{ i18n.t({ th: 'ธนาคาร', en: 'Bank' }) }}</span><input maxlength="80" [value]="bank()" (input)="bank.set($any($event.target).value)" /></label>
        <label class="field"><span>{{ i18n.t({ th: 'เลขบัญชี', en: 'Account no.' }) }}</span><input maxlength="40" [value]="accountNo()" (input)="accountNo.set($any($event.target).value)" /></label>
      </div>
      <label class="field"><span>{{ i18n.t({ th: 'ชื่อบัญชี', en: 'Account name' }) }}</span><input maxlength="80" [value]="accountName()" (input)="accountName.set($any($event.target).value)" /></label>
      <label class="field"><span>PromptPay</span><input maxlength="40" [value]="promptpay()" (input)="promptpay.set($any($event.target).value)" /></label>
      <label class="field easy-hide"><span>{{ i18n.t({ th: 'ข้อความวิธีโอน', en: 'Payment note' }) }}</span><textarea maxlength="300" rows="2" [value]="note()" (input)="note.set($any($event.target).value)"></textarea></label>
      <button type="button" class="btn secondary" data-testid="admin-d14-payment-save" [disabled]="saving()" (click)="savePayment()">{{ i18n.t({ th: 'บันทึกบัญชีรับโอน', en: 'Save payment account' }) }}</button>
    </section>

    <section class="card stack payment-panel" data-testid="admin-d14-slips">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-base">{{ i18n.t({ th: 'สลิปรอตรวจ', en: 'Slips to review' }) }} ({{ requests().length }})</h2>
        <button type="button" class="btn secondary small" (click)="loadRequests()">{{ i18n.t({ th: 'รีเฟรช', en: 'Refresh' }) }}</button>
      </div>
      @if (!requests().length) { <p class="muted small">{{ i18n.t({ th: 'ไม่มีสลิปรอตรวจ', en: 'No slips waiting' }) }}</p> }
      @for (r of requests(); track r.id) {
        <div class="row slip-row" data-testid="admin-d14-slip-row">
          <span class="slip-thumb" aria-hidden="true"><app-icon name="list" [size]="18" /></span>
          <div class="min-w-0 flex-1">
            <strong>{{ r.user_name }} · {{ r.to_plan_name }}</strong>
            <p class="muted small">{{ r.user_phone }} · {{ r.price_amount }} {{ i18n.t({ th: 'บาท', en: 'THB' }) }} · {{ when(r.created_at) }}</p>
          </div>
          <div class="flex flex-wrap gap-1">
            <button type="button" class="btn secondary small" data-testid="admin-d14-slip-view" (click)="viewSlip(r)">{{ i18n.t({ th: 'ดูสลิป', en: 'Slip' }) }}</button>
            <button type="button" class="btn small" data-testid="admin-d14-slip-approve" [disabled]="busy()" (click)="approve(r)">{{ i18n.t({ th: 'อนุมัติ', en: 'Approve' }) }}</button>
            <button type="button" class="btn secondary small danger-text" data-testid="admin-d14-slip-reject" [disabled]="busy()" (click)="reject(r)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Reject' }) }}</button>
          </div>
        </div>
      }
      <div class="mw-note">{{ i18n.t({ th: 'สลิปเก็บ 365 วัน · ราคาเป็นค่าตอนขอ', en: 'Slips kept 365 days · price is snapshotted at request time' }) }}</div>
    </section>
    @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
  `,
})
export class AdminPlanPayments implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(PlanApi);
  private readonly toast = inject(Toast);
  protected readonly bank = signal('');
  protected readonly accountNo = signal('');
  protected readonly accountName = signal('');
  protected readonly promptpay = signal('');
  protected readonly note = signal('');
  protected readonly requests = signal<PlanRequest[]>([]);
  protected readonly saving = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadPayment(), this.loadRequests()]);
  }

  protected async loadPayment(): Promise<void> {
    try {
      const p: PaymentInfo = await this.api.paymentInfo();
      this.bank.set(p.bank);
      this.accountNo.set(p.account_no);
      this.accountName.set(p.account_name);
      this.promptpay.set(p.promptpay);
      this.note.set(p.note);
    } catch {
      this.error.set({ th: 'โหลดบัญชีรับโอนไม่สำเร็จ', en: 'Could not load the payment account' });
    }
  }

  protected async loadRequests(): Promise<void> {
    try {
      this.requests.set(await this.api.adminRequests('pending_review'));
    } catch {
      this.error.set({ th: 'โหลดสลิปไม่สำเร็จ', en: 'Could not load slips' });
    }
  }

  protected async savePayment(): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.api.setPaymentInfo({
        bank: this.bank(),
        account_no: this.accountNo(),
        account_name: this.accountName(),
        promptpay: this.promptpay(),
        note: this.note(),
      });
      this.toast.show({ th: 'บันทึกบัญชีรับโอนแล้ว', en: 'Payment account saved' });
    } catch {
      this.error.set({ th: 'บันทึกไม่สำเร็จ', en: 'Could not save' });
    } finally {
      this.saving.set(false);
    }
  }

  protected async viewSlip(r: PlanRequest): Promise<void> {
    try {
      const blob = await this.api.adminSlip(r.id);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      this.error.set({ th: 'เปิดสลิปไม่สำเร็จ', en: 'Could not open the slip' });
    }
  }

  protected async approve(r: PlanRequest): Promise<void> {
    if (!confirm(this.i18n.t({ th: `ตรวจสลิปแล้ว อนุมัติ ${r.user_name} → ${r.to_plan_name}?`, en: `Slip checked — approve ${r.user_name} → ${r.to_plan_name}?` }))) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.approve(r.id);
      this.toast.show({ th: 'อนุมัติและเปลี่ยนแพ็กแล้ว', en: 'Approved — plan changed' });
      await this.loadRequests();
    } catch (err) {
      const c = apiError(err).code;
      this.error.set(
        c === 'SLIP_REQUIRED'
          ? { th: 'ยังไม่มีสลิป', en: 'No slip attached' }
          : c === 'PLAN_NOT_SELECTABLE'
            ? { th: 'แพ็กนี้ถูกปิดไปแล้ว', en: 'This plan is no longer offered' }
            : { th: 'อนุมัติไม่สำเร็จ', en: 'Approval failed' },
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async reject(r: PlanRequest): Promise<void> {
    const reason = prompt(this.i18n.t({ th: 'เหตุผลที่ปฏิเสธ', en: 'Reason for rejection' }));
    if (reason === null) return;
    this.busy.set(true);
    try {
      await this.api.reject(r.id, reason);
      this.toast.show({ th: 'ปฏิเสธคำขอแล้ว', en: 'Request rejected' });
      await this.loadRequests();
    } catch {
      this.error.set({ th: 'ปฏิเสธไม่สำเร็จ', en: 'Could not reject' });
    } finally {
      this.busy.set(false);
    }
  }

  protected when(iso: string): string {
    return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
  }
}

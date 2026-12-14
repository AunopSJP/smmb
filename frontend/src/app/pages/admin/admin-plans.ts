import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, type OnInit } from '@angular/core';
import { apiError } from '../../core/api';
import { AdminApi, type AdminPlan, type AdminUserPlan } from '../../core/admin-api';
import { I18n, type Tr } from '../../core/i18n';
import { showDate, type PlanError, type PlanStatus } from '../../core/mock/plan-demo';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { PageHeader } from '../../shared/page-header';
import { LoadingRows } from '../../shared/state-view';
import { AdminPlanPayments } from './admin-plan-payments';

// แพ็กเกจ (แอดมิน) — api.md §9.7 · design §17 · ไม่มีการชำระเงิน แอดมินเป็นคนตั้ง

export const PLAN_STATUS: Record<PlanStatus, { label: Tr; tone: '' | 'ok' | 'warn' | 'danger' }> = {
  active: { label: { th: 'ใช้อยู่', en: 'Active' }, tone: 'ok' },
  expiring: { label: { th: 'ใกล้หมดอายุ', en: 'Expiring' }, tone: 'warn' },
  expired: { label: { th: 'หมดอายุ', en: 'Expired' }, tone: 'danger' },
  none: { label: { th: 'ไม่มีแพ็ก', en: 'No plan' }, tone: 'danger' },
};

const PLAN_ERROR: Record<PlanError, Tr> = {
  PLAN_INACTIVE: { th: 'แพ็กนี้ปิดให้เลือกแล้ว', en: 'This plan is no longer offered' },
  NOT_OWNER: { th: 'บัญชีนี้ไม่มีบทบาทของผลิตภัณฑ์นั้น', en: 'This account does not have the role for that product' },
  CODE_TAKEN: { th: 'รหัสแพ็กนี้มีแล้ว', en: 'This plan code already exists' },
  CODE_INVALID: { th: 'รหัสใช้ a–z, 0–9, _ ขึ้นต้นด้วยตัวอักษร (2–31 ตัว)', en: 'Code: a–z, 0–9, _ starting with a letter (2–31 chars)' },
  NAME_REQUIRED: { th: 'ใส่ชื่อทั้งไทยและอังกฤษ', en: 'Enter both Thai and English names' },
  BAD_END: { th: 'วันหมดอายุต้องหลังวันนี้', en: 'The end date must be after today' },
};

function todayInBangkok(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// ── ส่วนแพ็กเกจในหน้าผู้ใช้ D09 ─────────────────────────────

@Component({
  selector: 'app-user-plan',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card plan flex flex-col gap-2.5">
      <div class="head flex items-center gap-2">
        <strong class="flex-1">{{ i18n.t({ th: 'แพ็กเกจ', en: 'Plan' }) }}</strong>
        <span class="chip" [class.ok]="st().tone === 'ok'" [class.warn]="st().tone === 'warn'" [class.danger]="st().tone === 'danger'">{{ i18n.t(st().label) }}</span>
      </div>
      <div class="segmented" role="tablist">
        <button type="button" role="tab" [attr.aria-selected]="product() === 'box'" [class.on]="product() === 'box'" (click)="switchProduct('box')">{{ i18n.t({ th: 'แพ็กตู้', en: 'Mailbox' }) }}</button>
        <button type="button" role="tab" [attr.aria-selected]="product() === 'tour'" [class.on]="product() === 'tour'" (click)="switchProduct('tour')">{{ i18n.t({ th: 'แพ็กจุดตรวจ', en: 'Guard tour' }) }}</button>
      </div>
      @if (current(); as c) {
        <p>
          <strong>{{ planName(c.plan_code) }}</strong> · {{ i18n.t({ th: 'ตั้งแต่ ', en: 'since ' }) }}{{ date(c.starts_at) }}
          <br /><span class="muted small">{{ c.ends_at ? i18n.t({ th: 'ใช้ได้ถึง ', en: 'until ' }) + date(c.ends_at) : i18n.t({ th: 'ไม่มีวันหมดอายุ', en: 'No end date' }) }}</span>
        </p>
      } @else {
        <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีแพ็กของผลิตภัณฑ์นี้', en: 'No plan for this product yet' }) }}</p>
      }

      @if (product() === 'tour' && current() && current()!.plan_code !== 'tour_free') {
        <button type="button" class="btn secondary danger-text easy-hide" [disabled]="saving()" (click)="revokePro()">{{ i18n.t({ th: 'ถอน Pro · กลับแพ็กฟรี', en: 'Remove Pro · back to free' }) }}</button>
      }

      @if (editing()) {
        <fieldset class="options">
          <legend>{{ i18n.t({ th: 'เปลี่ยนเป็น', en: 'Change to' }) }}</legend>
          @for (p of activePlans(); track p.code) {
            <label><input type="radio" name="plan" [checked]="code() === p.code" (change)="code.set(p.code)" /> {{ i18n.t(name(p)) }}</label>
          }
        </fieldset>
        <label class="field">
          <span>{{ i18n.t({ th: 'ใช้ได้ถึง (ไม่ใส่ = ไม่หมดอายุ)', en: 'Ends on (empty = no end)' }) }}</span>
          <input type="date" [min]="tomorrow()" [value]="ends()" (input)="ends.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span>{{ i18n.t({ th: 'หมายเหตุ (ไม่บังคับ)', en: 'Note (optional)' }) }}</span>
          <textarea maxlength="200" [value]="note()" (input)="note.set($any($event.target).value)"></textarea>
        </label>
        @if (error(); as e) {
          <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
        }
        <p class="muted small">{{ i18n.t({ th: 'เริ่มใช้วันนี้ · แพ็กเดิมของผลิตภัณฑ์นี้ปิดวันนี้และเก็บไว้ในประวัติ', en: 'Starts today · the old plan for this product ends today and stays in the history' }) }}</p>
        <div class="two grid grid-cols-[1fr_1fr] gap-2.5">
          <button type="button" class="btn secondary" [disabled]="saving()" (click)="editing.set(false)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
          <button type="button" class="btn" [disabled]="saving()" (click)="save()">{{ i18n.t({ th: saving() ? 'กำลังบันทึก…' : 'บันทึก', en: saving() ? 'Saving…' : 'Save' }) }}</button>
        </div>
      } @else {
        <button type="button" class="btn secondary easy-hide" (click)="edit()">{{ i18n.t({ th: 'เปลี่ยนแพ็กเกจ', en: 'Change plan' }) }}</button>
      }

      <details class="easy-hide">
        <summary class="cursor-pointer font-strong min-h-11">{{ i18n.t({ th: 'ประวัติแพ็กเกจ', en: 'Plan history' }) }} ({{ productHistory().length }})</summary>
        <ul class="history list-none mt-2 mx-0 mb-0 p-0 flex flex-col gap-2">
          @for (h of productHistory(); track $index) {
            <li>
              <strong>{{ planName(h.plan_code) }}</strong> · {{ date(h.starts_at) }} – {{ h.ends_at ? date(h.ends_at) : i18n.t({ th: 'ปัจจุบัน', en: 'now' }) }}
              <span class="muted small block">{{ i18n.t({ th: 'โดย ', en: 'by ' }) }}{{ h.set_by ?? i18n.t({ th: 'ระบบ', en: 'System' }) }}{{ h.note ? ' · ' + h.note : '' }}</span>
            </li>
          }
        </ul>
      </details>
      <p class="muted small">{{ product() === 'tour' ? i18n.t({ th: 'การสแกน/ปิดรอบ/แจ้งเตือนไม่ขึ้นกับแพ็ก · แพ็กจำกัดแค่ความลึกของการดูผล', en: 'Scanning, rounds and alerts never depend on the plan — plans only limit reporting depth' }) : i18n.t({ th: 'SOS และการตรวจตู้ใช้ได้เสมอ ไม่ขึ้นกับแพ็กเกจ', en: 'SOS and inspections always work, whatever the plan' }) }}</p>
    </section>
  `,
})
export class UserPlan {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  readonly userId = input.required<string>();

  protected readonly plans = signal<AdminPlan[]>([]);
  protected readonly history = signal<AdminUserPlan[]>([]);
  /** ผลิตภัณฑ์ที่กำลังดู — แพ็กต่อผลิตภัณฑ์ (D-05) */
  protected readonly product = signal<'box' | 'tour'>('box');
  protected readonly productHistory = computed(() => this.history().filter((row) => row.product === this.product()));
  protected readonly current = computed(() => {
    const today = todayInBangkok();
    return this.productHistory().find((row) => row.starts_at <= today && (row.ends_at === null || today <= row.ends_at));
  });
  protected readonly st = computed(() => {
    const current = this.current();
    if (!current) return PLAN_STATUS[this.productHistory().length ? 'expired' : 'none'];
    if (!current.ends_at) return PLAN_STATUS.active;
    const remaining = (Date.parse(`${current.ends_at}T00:00:00Z`) - Date.parse(`${todayInBangkok()}T00:00:00Z`)) / 86_400_000;
    return PLAN_STATUS[remaining <= 7 ? 'expiring' : 'active'];
  });
  protected readonly activePlans = computed(() => this.plans().filter((plan) => plan.is_active && plan.product === this.product()));
  protected readonly editing = signal(false);
  protected readonly code = signal('free');
  protected readonly ends = signal('');
  protected readonly note = signal('');
  protected readonly error = signal<Tr | null>(null);
  protected readonly tomorrow = computed(() => {
    const date = new Date(`${todayInBangkok()}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10);
  });
  protected readonly saving = signal(false);
  private requestSequence = 0;

  constructor() {
    effect(() => {
      const id = this.userId();
      const request = ++this.requestSequence;
      void this.load(id, request);
    });
  }

  private async load(userId: string, request: number): Promise<void> {
    try {
      const [plans, history] = await Promise.all([this.api.plans(), this.api.userPlans(userId)]);
      if (request !== this.requestSequence) return;
      this.plans.set(plans);
      this.history.set(history);
    } catch {
      if (request === this.requestSequence) this.toast.show({ th: 'โหลดประวัติแพ็กไม่สำเร็จ — เลือกผู้ใช้ใหม่หรือรีเฟรชหน้า', en: 'Could not load plan history — pick the user again or refresh' });
    }
  }

  protected date(iso: string): string {
    return showDate(iso, this.i18n.lang());
  }

  protected planName(code: string): string {
    const plan = this.plans().find((item) => item.code === code);
    return plan ? this.i18n.t({ th: plan.name_th, en: plan.name_en }) : code;
  }

  protected name(plan: AdminPlan): Tr {
    return { th: plan.name_th, en: plan.name_en };
  }

  protected edit(): void {
    this.code.set(this.current()?.plan_code ?? (this.product() === 'tour' ? 'tour_free' : 'free'));
    this.ends.set('');
    this.note.set('');
    this.error.set(null);
    this.editing.set(true);
  }

  protected switchProduct(product: 'box' | 'tour'): void {
    this.product.set(product);
    this.editing.set(false);
    this.error.set(null);
  }

  /** ถอน Pro → กลับแพ็กฟรีของผลิตภัณฑ์นั้น (F3) */
  protected async revokePro(): Promise<void> {
    if (this.saving()) return;
    if (!confirm(this.i18n.t({ th: 'ถอนแพ็ก Pro แล้วกลับเป็นแพ็กฟรี?', en: 'Remove Pro and return to the free plan?' }))) return;
    this.saving.set(true);
    this.error.set(null);
    try {
      this.history.set(
        await this.api.setUserPlan(this.userId(), { plan_code: this.product() === 'tour' ? 'tour_free' : 'free', note: 'revoke Pro' }),
      );
      this.editing.set(false);
      this.toast.show({ th: 'ถอน Pro แล้ว — กลับเป็นแพ็กฟรี', en: 'Pro removed — back on the free plan' });
    } catch {
      this.toast.show({ th: 'ถอน Pro ไม่สำเร็จ — โหลดใหม่แล้วลองอีกครั้ง', en: 'Could not remove Pro — reload and try again' });
    } finally {
      this.saving.set(false);
    }
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    const endsAt = this.ends();
    if (endsAt && endsAt <= todayInBangkok()) {
      this.error.set(PLAN_ERROR.BAD_END);
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      this.history.set(await this.api.setUserPlan(this.userId(), {
        plan_code: this.code(),
        ...(endsAt ? { ends_at: endsAt } : {}),
        ...(this.note().trim() ? { note: this.note().trim() } : {}),
      }));
      this.editing.set(false);
      this.toast.show({ th: 'เปลี่ยนแพ็กเกจแล้ว', en: 'Plan changed' });
    } catch (err) {
      const code = apiError(err).code;
      this.error.set(code === 'NOT_OWNER' ? PLAN_ERROR.NOT_OWNER : code === 'PLAN_INACTIVE' ? PLAN_ERROR.PLAN_INACTIVE : code === 'PLAN_END_MUST_BE_FUTURE' ? PLAN_ERROR.BAD_END : { th: 'เปลี่ยนแพ็กเกจไม่สำเร็จ · โหลดข้อมูลใหม่', en: 'Could not change the plan · reload and try again' });
    } finally {
      this.saving.set(false);
    }
  }
}

// ── D14 · แพ็กเกจ (ไม่มีใน wireframe) ──────────────────────────

@Component({
  selector: 'app-admin-plans',
  imports: [PageHeader, LoadingRows, AdminPlanPayments],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'แอดมิน', en: 'Admin' })" [title]="i18n.t({ th: 'แพ็กเกจ', en: 'Plans' })" [back]="url('D16')" />
    <div class="stack">
      @if (loading()) {
        <app-loading-rows [rows]="4" [label]="i18n.t({ th: 'กำลังโหลดแพ็กเกจ', en: 'Loading plans' })" />
      } @else if (loadFailed()) {
        <section class="card stack" role="alert">
          <p>{{ i18n.t({ th: 'โหลดแพ็กเกจไม่สำเร็จ', en: 'Could not load plans' }) }}</p>
          <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) }}</button>
        </section>
      }
      <!-- โหมดง่าย (AdmPlans_E): เฉพาะแพ็กเริ่มต้น + จำนวนบัญชี -->
      @if (defaultPlan(); as d) {
        <section class="card easy-only easy-plan flex flex-col gap-1.5 text-center py-6! px-5!">
          <strong class="text-2xl leading-[1.3]">{{ i18n.t(name(d)) }}</strong>
          <span class="text-base text-text-muted">{{ i18n.t({ th: 'แพ็กเริ่มต้น · ผู้ใช้ ', en: 'Default plan · ' }) }}{{ d.owners_count }} {{ i18n.t({ th: 'บัญชี', en: 'accounts' }) }}</span>
        </section>
      }
      <p class="muted small easy-only">{{ i18n.t({ th: 'แพ็กฟรีเลือกเองได้ทันที · แพ็กเสียเงินโอน+แนบสลิปแล้วรอแอดมินอนุมัติ · SOS และการตรวจตู้ใช้ได้ทุกแพ็ก', en: 'Free plans switch instantly · paid plans use bank transfer + slip review · SOS and inspections work on every plan' }) }}</p>
      <app-admin-plan-payments />
      <div class="plans easy-hide grid grid-cols-[repeat(auto-fill,minmax(260px,320px))] justify-start gap-3.5">
        @for (p of plans(); track p.code) {
          @if (editingCode() === p.code) {
            <form class="plan-card stack edit flex flex-col gap-2! py-[18px] px-5 border border-line-strong rounded-card bg-surface min-w-0" (submit)="$event.preventDefault(); saveEdit(p.code)">
              <strong>{{ i18n.t({ th: 'แก้ไขแพ็กเกจ', en: 'Edit plan' }) }} · <span class="mono">{{ p.code }}</span></strong>
              <label class="field">
                <span>{{ i18n.t({ th: 'ชื่อ (ไทย)', en: 'Name (Thai)' }) }}</span>
                <input maxlength="80" [value]="nameTh()" (input)="nameTh.set($any($event.target).value)" />
              </label>
              <label class="field">
                <span>{{ i18n.t({ th: 'ชื่อ (อังกฤษ)', en: 'Name (English)' }) }}</span>
                <input maxlength="80" [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" />
              </label>
              <label class="field">
                <span>{{ i18n.t({ th: 'ข้อความราคา (แสดงผลเท่านั้น · เว้นว่างเพื่อล้าง)', en: 'Price note (display only · leave empty to clear)' }) }}</span>
                <input maxlength="200" [value]="price()" (input)="price.set($any($event.target).value)" />
              </label>
              <div class="grid grid-cols-2 gap-2">
                <label class="field">
                  <span>{{ i18n.t({ th: 'ราคา (บาท · 0 = ฟรี)', en: 'Price (THB · 0 = free)' }) }}</span>
                  <input type="number" min="0" max="1000000" [value]="priceAmount()" (input)="priceAmount.set(+$any($event.target).value)" />
                </label>
                <label class="field">
                  <span>{{ i18n.t({ th: 'รอบบิล', en: 'Billing' }) }}</span>
                  <select [value]="billingPeriod()" (change)="billingPeriod.set($any($event.target).value)">
                    <option value="">{{ i18n.t({ th: 'ไม่มี (ฟรี)', en: 'None (free)' }) }}</option>
                    <option value="month">{{ i18n.t({ th: 'รายเดือน', en: 'Monthly' }) }}</option>
                    <option value="year">{{ i18n.t({ th: 'รายปี', en: 'Yearly' }) }}</option>
                  </select>
                </label>
              </div>
              <label class="row">
                <input type="checkbox" [checked]="selfServe()" (change)="selfServe.set($any($event.target).checked)" />
                <span>{{ i18n.t({ th: 'ให้เจ้าของบ้านเลือกแพ็กนี้เอง', en: 'Let homeowners choose this plan' }) }}</span>
              </label>
              <label class="field">
                <span>{{ i18n.t({ th: 'features (JSON)', en: 'features (JSON)' }) }}</span>
                <input class="mono" [value]="featuresJson()" (input)="featuresJson.set($any($event.target).value)" placeholder='{"history_days":30,"family_members":0}' />
              </label>
              <p class="muted small">{{ i18n.t({ th: 'รหัสแพ็กแก้ไม่ได้ · การแก้ชื่อมีผลกับทุกคนที่ใช้แพ็กนี้ทันที', en: 'The code cannot change · renaming applies to everyone on this plan right away' }) }}</p>
              @if (error(); as e) {
                <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
              }
              <div class="two grid grid-cols-[1fr_1fr] gap-2.5">
                <button type="button" class="btn secondary" [disabled]="busy() !== null" (click)="cancelEdit()">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                <button type="submit" class="btn" [disabled]="busy() !== null">{{ busy() === p.code ? i18n.t({ th: 'กำลังบันทึก…', en: 'Saving…' }) : i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
              </div>
            </form>
          } @else {
          <article class="plan-card flex flex-col gap-2 py-[18px] px-5 border border-line-strong rounded-card bg-surface min-w-0 [&.default]:border-ok [&.default]:[box-shadow:inset_0_0_0_1px_var(--ok)]" [class.default]="p.is_default">
            <header class="flex items-center justify-between gap-2.5">
              <strong class="text-md">{{ i18n.t(name(p)) }}</strong>
              @if (p.is_default) {
                <span class="chip ok">{{ i18n.t({ th: 'เริ่มต้น', en: 'Default' }) }}</span>
              } @else if (!p.is_active) {
                <span class="chip">{{ i18n.t({ th: 'ปิดให้เลือก', en: 'Not offered' }) }}</span>
              } @else {
                <span class="chip">{{ i18n.t({ th: 'เปิดให้เลือก', en: 'Offered' }) }}</span>
              }
            </header>
            @if (p.price_note) {
              <p class="price m-0 text-text-muted text-sm">{{ p.price_note }}</p>
            }
            <p class="muted small m-0">
              {{ p.price_amount > 0 ? (p.price_amount + ' บาท/' + (p.billing_period === 'year' ? 'ปี' : 'เดือน')) : 'ฟรี' }}
              · {{ p.is_self_serve ? 'ให้เจ้าของเลือก' : 'แอดมินตั้งให้' }}
            </p>
            <p class="muted small m-0">{{ featuresText(p) }}</p>
            <p class="owners mt-1 mx-0 mb-0.5 text-text-muted text-sm"><b class="text-xl text-text tabular-nums">{{ p.owners_count }}</b> {{ i18n.t({ th: 'เจ้าของบ้าน', en: 'owners' }) }}</p>
            <div class="actions flex flex-wrap gap-1.5 items-center mt-auto pt-1.5">
              <button type="button" class="mini min-h-11 px-3 py-1 rounded-sheet border-[1.5px] border-line bg-surface text-text [font:inherit] text-sm! font-strong! cursor-pointer whitespace-nowrap lg:border-[1px] [@media(min-width:1024px)_and_(hover:hover)]:[&:hover:not([disabled])]:bg-icon-bg" [disabled]="busy() !== null" (click)="startEdit(p)">{{ i18n.t({ th: 'แก้ไข', en: 'Edit' }) }}</button>
              @if (!p.is_default && p.is_active) {
                <button type="button" class="mini min-h-11 px-3 py-1 rounded-sheet border-[1.5px] border-line bg-surface text-text [font:inherit] text-sm! font-strong! cursor-pointer whitespace-nowrap lg:border-[1px] [@media(min-width:1024px)_and_(hover:hover)]:[&:hover:not([disabled])]:bg-icon-bg" [disabled]="busy() !== null" (click)="setDefault(p.code)">{{ i18n.t({ th: 'ตั้งเป็นเริ่มต้น', en: 'Make default' }) }}</button>
              }
              @if (!p.is_default) {
                <button type="button" class="mini min-h-11 px-3 py-1 rounded-sheet border-[1.5px] border-line bg-surface text-text [font:inherit] text-sm! font-strong! cursor-pointer whitespace-nowrap lg:border-[1px] [@media(min-width:1024px)_and_(hover:hover)]:[&:hover:not([disabled])]:bg-icon-bg" [disabled]="busy() !== null" (click)="toggle(p.code, !p.is_active)">
                  {{ p.is_active ? i18n.t({ th: 'ปิดให้เลือก', en: 'Stop offering' }) : i18n.t({ th: 'เปิดให้เลือก', en: 'Offer again' }) }}
                </button>
              }
            </div>
          </article>
          }
        }
      </div>

      @if (adding()) {
        <form class="card stack easy-hide" (submit)="$event.preventDefault(); add()">
          <strong>{{ i18n.t({ th: 'เพิ่มแพ็กเกจ', en: 'New plan' }) }}</strong>
          <label class="field">
            <span>{{ i18n.t({ th: 'รหัส (แก้ทีหลังไม่ได้)', en: 'Code (cannot change later)' }) }}</span>
            <input autocapitalize="off" spellcheck="false" placeholder="plus" [value]="code()" (input)="code.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span>{{ i18n.t({ th: 'ชื่อ (ไทย)', en: 'Name (Thai)' }) }}</span>
            <input [value]="nameTh()" (input)="nameTh.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span>{{ i18n.t({ th: 'ชื่อ (อังกฤษ)', en: 'Name (English)' }) }}</span>
            <input [value]="nameEn()" (input)="nameEn.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span>{{ i18n.t({ th: 'ข้อความราคา (ใช้แสดงผลเท่านั้น ไม่มีการชำระเงิน)', en: 'Price note (display only — no payments)' }) }}</span>
            <input [value]="price()" (input)="price.set($any($event.target).value)" />
          </label>
          <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีการชำระเงิน · รายการแพ็กเป็นข้อมูลกำกับและยังไม่เปลี่ยนสิทธิ์ฟีเจอร์ในระบบ', en: 'Payments are not enabled · plan entries are informational and do not change feature access' }) }}</p>
          @if (error(); as e) {
            <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
          }
          <div class="two grid grid-cols-[1fr_1fr] gap-2.5">
            <button type="button" class="btn secondary" [disabled]="busy() !== null" (click)="adding.set(false)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
            <button type="submit" class="btn" [disabled]="busy() !== null">{{ i18n.t({ th: busy() === 'create' ? 'กำลังบันทึก…' : 'เพิ่ม', en: busy() === 'create' ? 'Saving…' : 'Add' }) }}</button>
          </div>
        </form>
      } @else {
        <button type="button" class="btn secondary easy-hide" (click)="startAdd()">{{ i18n.t({ th: 'เพิ่มแพ็กเกจ', en: 'Add a plan' }) }}</button>
      }
    </div>
  `,
})
export class AdminPlans implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  protected readonly url = screenUrl;
  protected readonly plans = signal<AdminPlan[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busy = signal<string | null>(null);
  protected readonly adding = signal(false);
  /** รหัสแพ็กที่กำลังแก้ไขอยู่ (null = ไม่ได้แก้) */
  protected readonly editingCode = signal<string | null>(null);
  protected readonly code = signal('');
  protected readonly nameTh = signal('');
  protected readonly nameEn = signal('');
  protected readonly price = signal('');
  protected readonly priceAmount = signal(0);
  protected readonly billingPeriod = signal<'' | 'month' | 'year'>('');
  protected readonly selfServe = signal(false);
  protected readonly featuresJson = signal('');
  protected readonly error = signal<Tr | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.plans.set(await this.api.plans());
      this.loadFailed.set(false);
    } catch {
      this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected name(plan: AdminPlan): Tr {
    return { th: plan.name_th, en: plan.name_en };
  }

  protected readonly defaultPlan = computed(() => this.plans().find((p) => p.is_default) ?? this.plans()[0] ?? null);

  protected featuresText(plan: AdminPlan): string {
    const entries = Object.entries(plan.features ?? {});
    return entries.length ? entries.map(([k, v]) => `${k}=${v}`).join(', ') : '—';
  }

  protected startEdit(plan: AdminPlan): void {
    this.adding.set(false);
    this.nameTh.set(plan.name_th);
    this.nameEn.set(plan.name_en);
    this.price.set(plan.price_note ?? '');
    this.priceAmount.set(plan.price_amount ?? 0);
    this.billingPeriod.set(plan.billing_period ?? '');
    this.selfServe.set(plan.is_self_serve);
    this.featuresJson.set(JSON.stringify(plan.features ?? {}));
    this.error.set(null);
    this.editingCode.set(plan.code);
  }

  protected cancelEdit(): void {
    this.editingCode.set(null);
    this.error.set(null);
  }

  protected async saveEdit(code: string): Promise<void> {
    if (this.busy() !== null) return;
    const nameTh = this.nameTh().trim();
    const nameEn = this.nameEn().trim();
    if (!nameTh || !nameEn) {
      this.error.set(PLAN_ERROR.NAME_REQUIRED);
      return;
    }
    this.busy.set(code);
    this.error.set(null);
    let features: Record<string, number | boolean>;
    try {
      features = JSON.parse(this.featuresJson() || '{}') as Record<string, number | boolean>;
    } catch {
      this.busy.set(null);
      this.error.set({ th: 'features ต้องเป็น JSON เช่น {"history_days":30}', en: 'features must be JSON, e.g. {"history_days":30}' });
      return;
    }
    try {
      await this.api.updatePlan(code, {
        name_th: nameTh,
        name_en: nameEn,
        price_note: this.price().trim() || null,
        price_amount: this.priceAmount(),
        billing_period: this.billingPeriod() || null,
        is_self_serve: this.selfServe(),
        features,
      });
      this.editingCode.set(null);
      await this.load();
      this.toast.show({ th: 'บันทึกรายละเอียดแพ็กเกจแล้ว', en: 'Plan details saved' });
    } catch (err) {
      const c = apiError(err).code;
      this.error.set(
        c === 'PLAN_NAME_REQUIRED'
          ? PLAN_ERROR.NAME_REQUIRED
          : c === 'PLAN_BILLING_PAIR_INVALID'
            ? { th: 'ราคา 0 ต้องไม่มีรอบบิล · ราคา > 0 ต้องมีรอบบิล', en: 'Free plans have no billing period; paid plans need one' }
            : c === 'PLAN_FEATURES_INVALID'
              ? { th: 'features ไม่ถูกต้อง (history_days, family_members)', en: 'Invalid features (history_days, family_members)' }
              : { th: 'บันทึกไม่สำเร็จ ลองอีกครั้ง', en: 'Could not save. Try again.' },
      );
    } finally {
      this.busy.set(null);
    }
  }

  protected startAdd(): void {
    this.editingCode.set(null);
    this.code.set('');
    this.nameTh.set('');
    this.nameEn.set('');
    this.price.set('');
    this.error.set(null);
    this.adding.set(true);
  }

  protected async add(): Promise<void> {
    const note = this.price().trim();
    this.busy.set('create');
    this.error.set(null);
    try {
      await this.api.createPlan({ code: this.code(), name_th: this.nameTh(), name_en: this.nameEn(), ...(note ? { price_note: note } : {}) });
      this.adding.set(false);
      await this.load();
      this.toast.show({ th: 'เพิ่มแพ็กเกจแล้ว', en: 'Plan added' });
    } catch (err) {
      const code = apiError(err).code;
      this.error.set(code === 'PLAN_CODE_TAKEN' ? PLAN_ERROR.CODE_TAKEN : code === 'PLAN_CODE_INVALID' ? PLAN_ERROR.CODE_INVALID : code === 'PLAN_NAME_REQUIRED' ? PLAN_ERROR.NAME_REQUIRED : { th: 'เพิ่มแพ็กเกจไม่สำเร็จ · ตรวจสอบข้อมูลแล้วลองอีกครั้ง', en: 'Could not add the plan · check the details and try again' });
    } finally {
      this.busy.set(null);
    }
  }

  protected async setDefault(code: string): Promise<void> {
    this.busy.set(code);
    try {
      await this.api.updatePlan(code, { is_default: true });
      await this.load();
      this.toast.show({ th: 'ตั้งเป็นแพ็กเริ่มต้นแล้ว', en: 'Now the default plan' });
    } catch {
      this.toast.show({ th: 'ตั้งแพ็กเริ่มต้นไม่สำเร็จ — รีเฟรชหน้าแล้วลองอีกครั้ง', en: 'Could not set the default plan — refresh and try again' });
    } finally {
      this.busy.set(null);
    }
  }

  protected async toggle(code: string, active: boolean): Promise<void> {
    this.busy.set(code);
    try {
      await this.api.updatePlan(code, { is_active: active });
      await this.load();
      this.toast.show(active ? { th: 'เปิดให้เลือกแล้ว', en: 'Offered again' } : { th: 'ปิดให้เลือกแล้ว', en: 'No longer offered' });
    } catch {
      this.toast.show({ th: 'เปลี่ยนสถานะแพ็กไม่สำเร็จ — รีเฟรชหน้าแล้วลองอีกครั้ง', en: 'Could not change the plan status — refresh and try again' });
    } finally {
      this.busy.set(null);
    }
  }
}

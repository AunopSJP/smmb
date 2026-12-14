import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { AdminApi, type AdminInstallRequest, type AdminTechnicianRequest } from '../../core/admin-api';
import { apiError } from '../../core/api';
import { DisplaySettings } from '../../core/display-settings';
import { I18n } from '../../core/i18n';
import { fmtWhen } from '../../core/time';
import { Toast } from '../../core/toast';
import { Confirm } from '../../shared/confirm-dialog';
import { PageHeader } from '../../shared/page-header';
import { screenUrl } from '../../screens/registry';

@Component({
  selector: 'app-admin-technician-requests',
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'แอดมิน', en: 'Admin' })" [title]="i18n.t({ th: 'คำขอช่าง', en: 'Technician requests' })" [back]="url('D16')" />
    <div class="stack">
      @if (installs().length) {
        <section class="card stack">
          <h2 class="text-base m-0!">{{ i18n.t({ th: 'คำขอติดตั้งตู้', en: 'Mailbox install requests' }) }}</h2>
          @for (r of installs(); track r.id) {
            <div class="row">
              <div class="min-w-0 flex-1">
                <strong>{{ r.quantity }} {{ i18n.t({ th: 'ใบ', en: 'box(es)' }) }} · {{ r.phone }}</strong>
                <p class="muted small m-0!">{{ dateTime(r.created_at) }}{{ r.note ? ' · ' + r.note : '' }}</p>
                <span class="chip warn">{{ r.status }}</span>
              </div>
              <button type="button" class="btn secondary small" [disabled]="installBusy() === r.id" (click)="updateInstall(r, 'contacted')">{{ i18n.t({ th: 'ติดต่อแล้ว', en: 'Contacted' }) }}</button>
              <button type="button" class="btn small" [disabled]="installBusy() === r.id" (click)="updateInstall(r, 'done')">{{ i18n.t({ th: 'ติดตั้งเสร็จ', en: 'Installed' }) }}</button>
            </div>
          }
        </section>
      }
      <div class="toolbar easy-hide">
        <div class="segmented chips flex-wrap!" role="group" [attr.aria-label]="i18n.t({ th: 'สถานะคำขอ', en: 'Request status' })">
          @for (option of filters; track option.value) {
            <button type="button" [attr.aria-pressed]="filter() === option.value" (click)="filter.set(option.value); load()">{{ i18n.t(option.label) }}</button>
          }
        </div>
      </div>
      @if (error()) {
        <section class="panel" role="alert">
          <p class="danger-text small">{{ i18n.t({ th: 'โหลดหรือบันทึกคำขอไม่สำเร็จ', en: 'Could not load or save requests.' }) }}</p>
          <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองใหม่', en: 'Try again' }) }}</button>
        </section>
      }
      <div class="reqs grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1100px]:grid-cols-[repeat(2,minmax(0,1fr))] [&>.panel:only-child]:[grid-column:1/-1]">
        @for (request of visible(); track request.id) {
          <article class="panel request">
            <div class="flex-1 min-w-0">
              <header class="rhead flex items-center justify-between gap-[8px] [margin-block-end:4px]">
                <strong>{{ request.box_id }} · {{ request.house_no ?? i18n.t({ th: 'ยังไม่ระบุบ้าน', en: 'No house number' }) }}</strong>
                <span class="chip" [class.warn]="request.status === 'open'" [class.ok]="request.status === 'scheduled'">{{ i18n.t(statusLabel(request.status)) }}</span>
              </header>
              <span class="muted small block">{{ request.owner_name }} · {{ request.owner_phone }}</span>
              <a class="btn secondary easy-only call w-auto! self-start my-1.5!" [href]="'tel:' + request.owner_phone">{{ i18n.t({ th: 'โทรหาเจ้าของ', en: 'Call the owner' }) }}</a>
              <span class="small block">{{ reasonLabel(request.reason) }}</span>
              <span class="muted small block">{{ dateTime(request.created_at) }}</span>
              @if (request.note) { <p class="request-note my-2 [white-space:pre-wrap] [overflow-wrap:break-word]">{{ request.note }}</p> }
              @if (request.status === 'cancelled') {
                <p class="small">{{ i18n.t({ th: 'เจ้าของบ้านยกเลิกเมื่อ ', en: 'Cancelled by the owner ' }) }}{{ dateTime(request.cancelled_at) }}</p>
                @if (request.scheduled_at) {
                  <p class="small">{{ i18n.t({ th: 'นัดที่ถูกยกเลิก ', en: 'Cancelled visit ' }) }}{{ dateTime(request.scheduled_at) }}</p>
                }
                @if (request.admin_note) { <p class="muted small">{{ request.admin_note }}</p> }
              } @else if (request.status === 'open') {
                <label class="field">
                  <span>{{ i18n.t({ th: 'เวลานัดหมาย (เวลาไทย)', en: 'Appointment time (Thailand time)' }) }}</span>
                  <input type="datetime-local" [value]="scheduleValue(request.id)" (input)="setSchedule(request.id, $event)" />
                </label>
                <label class="field">
                  <span>{{ i18n.t({ th: 'ข้อความถึงเจ้าของ (ถ้ามี)', en: 'Message to owner (optional)' }) }}</span>
                  <input maxlength="500" [value]="noteValue(request.id)" (input)="setNote(request.id, $event)" />
                </label>
                <button type="button" class="btn" [disabled]="saving() === request.id || !scheduleValue(request.id)" (click)="schedule(request)">{{ i18n.t({ th: 'บันทึกนัดหมายและแจ้งเจ้าของ', en: 'Schedule and notify owner' }) }}</button>
              } @else if (request.status === 'scheduled') {
                <p class="small">{{ i18n.t({ th: 'นัด ', en: 'Scheduled ' }) }}{{ dateTime(request.scheduled_at) }}</p>
                <label class="field">
                  <span>{{ i18n.t({ th: 'เลื่อนนัด (เวลาไทย)', en: 'Reschedule (Thailand time)' }) }}</span>
                  <input type="datetime-local" [value]="scheduleValue(request.id)" (input)="setSchedule(request.id, $event)" />
                </label>
                @if (scheduleValue(request.id)) {
                  <button type="button" class="btn secondary" [disabled]="saving() === request.id" (click)="schedule(request)">{{ i18n.t({ th: 'เลื่อนนัดและแจ้งเจ้าของ', en: 'Reschedule and notify owner' }) }}</button>
                }
                <label class="field">
                  <span>{{ i18n.t({ th: 'ข้อความถึงเจ้าของ (ถ้ามี)', en: 'Message to owner (optional)' }) }}</span>
                  <input maxlength="500" [value]="noteValue(request.id)" (input)="setNote(request.id, $event)" />
                </label>
                <button type="button" class="btn secondary" [disabled]="saving() === request.id" (click)="cancel(request)">{{ i18n.t({ th: 'ยกเลิกนัด', en: 'Cancel appointment' }) }}</button>
                <button type="button" class="btn secondary" [disabled]="saving() === request.id" (click)="complete(request)">{{ i18n.t({ th: 'ปิดงานช่าง', en: 'Complete request' }) }}</button>
              } @else if (request.admin_note) {
                <p class="muted small">{{ request.admin_note }}</p>
              }
            </div>
          </article>
        } @empty {
          @if (!error()) {
            <section class="panel">
              <p class="muted">{{ i18n.t({ th: 'ไม่มีคำขอช่างในสถานะนี้', en: 'No requests in this status' }) }}</p>
            </section>
          }
        }
      </div>
    </div>
  `,
  styles: `
    .field { display: grid; gap: 6px; margin: 10px 0; }
    .field input { min-inline-size: 0; min-block-size: 44px; padding: 8px; border: 1px solid var(--line); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); font: inherit; }
  `,
})
export class AdminTechnicianRequests implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  private readonly display = inject(DisplaySettings);
  private readonly confirm = inject(Confirm);
  protected readonly url = screenUrl;
  /** เวลานัด/ส่งคำขอ — fix TZ ไทย + ภาษา */
  protected dateTime(iso: string | null | undefined): string {
    if (!iso) return '';
    return fmtWhen(iso, this.i18n.lang());
  }
  protected readonly rows = signal<AdminTechnicianRequest[]>([]);
  protected readonly installs = signal<AdminInstallRequest[]>([]);
  protected readonly installBusy = signal<string | null>(null);
  protected readonly filter = signal<AdminTechnicianRequest['status']>('open');
  protected readonly schedules = signal<Record<string, string>>({});
  protected readonly notes = signal<Record<string, string>>({});
  protected readonly saving = signal<string | null>(null);
  protected readonly error = signal(false);
  /** โหมดง่าย: ไม่แสดงงานที่ปิดแล้ว เพื่อให้เห็นเฉพาะงานที่ต้องทำ */
  protected readonly visible = computed(() => (this.display.easyMode() ? this.rows().filter((r) => r.status === 'open' || r.status === 'scheduled') : this.rows()));
  protected readonly filters = [
    { value: 'open' as const, label: { th: 'รอจัดการ', en: 'Open' } },
    { value: 'scheduled' as const, label: { th: 'นัดแล้ว', en: 'Scheduled' } },
    { value: 'done' as const, label: { th: 'เสร็จแล้ว', en: 'Done' } },
    { value: 'cancelled' as const, label: { th: 'ยกเลิกแล้ว', en: 'Cancelled' } },
  ];

  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    try {
      // โหมดง่าย: เห็นทั้งรอจัดการและนัดแล้วพร้อมกัน (ไม่มีตัวกรองให้กด)
      this.rows.set(await this.api.technicianRequests(this.display.easyMode() ? undefined : this.filter()));
      this.installs.set(await this.api.installRequests('pending').catch(() => []));
      this.error.set(false);
    } catch { this.error.set(true); }
  }

  protected async updateInstall(r: AdminInstallRequest, status: AdminInstallRequest['status']): Promise<void> {
    this.installBusy.set(r.id);
    try {
      await this.api.updateInstallRequest(r.id, { status });
      await this.load();
    } finally {
      this.installBusy.set(null);
    }
  }

  protected reasonLabel(reason: AdminTechnicianRequest['reason']): string {
    return this.i18n.t({
      wifi_change: { th: 'เปลี่ยน Wi-Fi บ้าน', en: 'Change home Wi-Fi' },
      repair: { th: 'ตู้ชำรุด / ไม่ออนไลน์', en: 'Repair / mailbox offline' },
      other: { th: 'เรื่องอื่น', en: 'Other' },
    }[reason]);
  }

  protected statusLabel(status: AdminTechnicianRequest['status']) {
    return { open: { th: 'รอจัดการ', en: 'Open' }, scheduled: { th: 'นัดแล้ว', en: 'Scheduled' }, done: { th: 'เสร็จแล้ว', en: 'Done' }, cancelled: { th: 'ยกเลิกแล้ว', en: 'Cancelled' } }[status];
  }

  protected scheduleValue(id: string): string { return this.schedules()[id] ?? ''; }
  protected noteValue(id: string): string { return this.notes()[id] ?? ''; }
  protected setSchedule(id: string, event: Event): void { this.schedules.update((values) => ({ ...values, [id]: (event.target as HTMLInputElement).value })); }
  protected setNote(id: string, event: Event): void { this.notes.update((values) => ({ ...values, [id]: (event.target as HTMLInputElement).value })); }

  protected async schedule(request: AdminTechnicianRequest): Promise<void> {
    const localDate = this.scheduleValue(request.id);
    if (!localDate) return;
    // datetime-local ไม่มี TZ — ตีความเป็นเวลาไทย (ICT, +07:00) ไม่ใช่ TZ ของเครื่อง
    const scheduledAt = new Date(localDate.length === 16 ? `${localDate}:00+07:00` : `${localDate}+07:00`);
    if (Number.isNaN(scheduledAt.getTime())) return;
    await this.update(request, { status: 'scheduled', scheduled_at: scheduledAt.toISOString(), note: this.noteValue(request.id).trim() });
  }

  protected async complete(request: AdminTechnicianRequest): Promise<void> {
    const ok = await this.confirm.ask({
      title: { th: 'ปิดงานช่าง?', en: 'Complete this request?' },
      body: { th: 'เจ้าของบ้านจะได้รับแจ้งว่าช่างทำเสร็จแล้วและต้องยืนยันว่าใช้งานได้ปกติ · ปิดแล้วเปิดกลับไม่ได้', en: 'The owner will be told the work is done and asked to confirm it works. It cannot be reopened.' },
      confirm: { th: 'ปิดงาน', en: 'Complete' },
      danger: true,
    });
    if (!ok) return;
    await this.update(request, { status: 'done', ...(this.noteValue(request.id).trim() ? { note: this.noteValue(request.id).trim() } : {}) });
  }

  protected async cancel(request: AdminTechnicianRequest): Promise<void> {
    const ok = await this.confirm.ask({
      title: { th: 'ยกเลิกนัดช่าง?', en: 'Cancel the technician appointment?' },
      body: { th: 'เจ้าของบ้านจะได้รับแจ้งว่านัดถูกยกเลิก และคำขอจะกลับไปสถานะรอจัดการ', en: 'The owner will be told the appointment is cancelled and the request goes back to open.' },
      confirm: { th: 'ยกเลิกนัด', en: 'Cancel appointment' },
      danger: true,
    });
    if (!ok) return;
    await this.update(request, { status: 'open', note: this.noteValue(request.id).trim() || undefined });
  }

  private async update(request: AdminTechnicianRequest, input: { status: 'open' | 'scheduled' | 'done'; scheduled_at?: string; note?: string }): Promise<void> {
    this.saving.set(request.id);
    try {
      await this.api.updateTechnicianRequest(request.id, input);
      await this.load();
      this.toast.show({ th: 'อัปเดตคำขอแล้ว และแจ้งเจ้าของบ้านแล้ว', en: 'Request updated and owner notified' });
    } catch (err) {
      if (apiError(err).code === 'TECHNICIAN_REQUEST_CANCELLED') {
        await this.load();
        this.toast.show({ th: 'เจ้าของบ้านยกเลิกคำขอนี้แล้ว', en: 'The owner has cancelled this request' });
      } else this.error.set(true);
    }
    finally { this.saving.set(null); }
  }
}

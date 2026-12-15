import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { AdminApi, type AdminInstallRequest, type AdminTechnicianRequest } from '../../core/admin-api';
import { apiError } from '../../core/api';
import { DisplaySettings } from '../../core/display-settings';
import { I18n } from '../../core/i18n';
import { fmtWhen } from '../../core/time';
import { Toast } from '../../core/toast';
import { Confirm } from '../../shared/confirm-dialog';
import { screenUrl } from '../../screens/registry';

@Component({
  selector: 'app-admin-technician-requests',
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page" data-testid="admin-d15">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'คำขอช่าง', en: 'Technician requests' }) }}</h1>
          <p>{{ i18n.t({ th: 'โทรนัดเจ้าของบ้านก่อน แล้วมอบหมายช่าง (สิทธิ์หมดเองใน 7 วัน)', en: 'Call the owner first, then assign an installer (access expires in 7 days)' }) }}</p>
        </div>
      </div>
      @if (installs().length) {
        <section class="mw-card" data-testid="admin-d15-installs">
          <div class="ch"><b>{{ i18n.t({ th: 'คำขอติดตั้งตู้', en: 'Mailbox install requests' }) }}</b><span>D-16</span></div>
          <table class="mw-tbl">
            <thead><tr><th>{{ i18n.t({ th: 'จำนวน / เบอร์', en: 'Qty / phone' }) }}</th><th>{{ i18n.t({ th: 'เมื่อ', en: 'When' }) }}</th><th>{{ i18n.t({ th: 'หมายเหตุ', en: 'Note' }) }}</th><th></th></tr></thead>
            <tbody>
            @for (r of installs(); track r.id) {
              <tr [attr.data-testid]="'admin-d15-install-row-' + r.id">
                <td><strong>{{ r.quantity }} {{ i18n.t({ th: 'ใบ', en: 'box(es)' }) }}</strong> · {{ r.phone }}</td>
                <td>{{ dateTime(r.created_at) }}</td>
                <td>{{ r.note || '—' }}</td>
                <td class="r">
                  <button type="button" class="mw-btn sm" [disabled]="installBusy() === r.id" (click)="updateInstall(r, 'contacted')">{{ i18n.t({ th: 'ติดต่อแล้ว', en: 'Contacted' }) }}</button>
                  <button type="button" class="mw-btn sm primary" [disabled]="installBusy() === r.id" (click)="updateInstall(r, 'done')">{{ i18n.t({ th: 'ติดตั้งเสร็จ', en: 'Installed' }) }}</button>
                </td>
              </tr>
            }
            </tbody>
          </table>
        </section>
      }
      <div class="toolbar">
        <div class="mw-seg" role="group" [attr.aria-label]="i18n.t({ th: 'สถานะคำขอ', en: 'Request status' })">
          @for (option of filters; track option.value) {
            <button type="button" [attr.data-testid]="'admin-d15-filter-' + option.value" [attr.aria-pressed]="filter() === option.value" (click)="filter.set(option.value); load()">{{ i18n.t(option.label) }}</button>
          }
        </div>
      </div>
      @if (error()) {
        <section class="panel" role="alert">
          <p class="danger-text small">{{ i18n.t({ th: 'โหลดหรือบันทึกคำขอไม่สำเร็จ', en: 'Could not load or save requests.' }) }}</p>
          <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองใหม่', en: 'Try again' }) }}</button>
        </section>
      }
      <section class="mw-card">
        <div class="ch"><b>{{ i18n.t({ th: 'รายการคำขอ', en: 'Requests' }) }}</b><span>{{ visible().length }}</span></div>
        <table class="mw-tbl" data-testid="admin-d15-table">
          <thead>
            <tr>
              <th>{{ i18n.t({ th: 'บ้าน', en: 'House' }) }}</th>
              <th>{{ i18n.t({ th: 'ตู้', en: 'Box' }) }}</th>
              <th>{{ i18n.t({ th: 'ปัญหา', en: 'Issue' }) }}</th>
              <th>{{ i18n.t({ th: 'สะดวก / เมื่อ', en: 'When' }) }}</th>
              <th>{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
          @for (request of visible(); track request.id) {
            <tr [attr.data-testid]="'admin-d15-row-' + request.id">
              <td><strong>{{ request.house_no ?? i18n.t({ th: 'ยังไม่ระบุบ้าน', en: 'No house number' }) }}</strong><span class="muted small block">{{ request.owner_name }}</span></td>
              <td class="mono">{{ request.box_id }}</td>
              <td>{{ reasonLabel(request.reason) }}@if (request.note) {<span class="muted small block">{{ request.note }}</span>}</td>
              <td>{{ dateTime(request.created_at) }}<a class="muted small block" [href]="'tel:' + request.owner_phone">{{ request.owner_phone }}</a></td>
              <td><span class="chip" [class.warn]="request.status === 'open'" [class.ok]="request.status === 'scheduled'">{{ i18n.t(statusLabel(request.status)) }}</span></td>
              <td class="r">
                @if (request.status === 'open') {
                  <button type="button" class="mw-btn sm primary" [disabled]="saving() === request.id || !scheduleValue(request.id)" (click)="schedule(request)">{{ i18n.t({ th: 'บันทึกนัด', en: 'Schedule' }) }}</button>
                } @else if (request.status === 'scheduled') {
                  <button type="button" class="mw-btn sm" [disabled]="saving() === request.id" (click)="complete(request)">{{ i18n.t({ th: 'ปิดงานช่าง', en: 'Complete' }) }}</button>
                  <button type="button" class="mw-btn sm" [disabled]="saving() === request.id || !scheduleValue(request.id)" (click)="schedule(request)">{{ i18n.t({ th: 'เลื่อนนัด', en: 'Reschedule' }) }}</button>
                  <button type="button" class="mw-btn sm" [disabled]="saving() === request.id" (click)="cancel(request)">{{ i18n.t({ th: 'ยกเลิกนัด', en: 'Cancel' }) }}</button>
                }
              </td>
            </tr>
            @if (request.status === 'open' || request.status === 'scheduled' || request.status === 'cancelled') {
              <tr class="detail-row" [attr.data-testid]="'admin-d15-detail-' + request.id">
                <td colspan="6">
                  @if (request.status === 'cancelled') {
                    <p class="small">{{ i18n.t({ th: 'เจ้าของบ้านยกเลิกเมื่อ ', en: 'Cancelled by the owner ' }) }}{{ dateTime(request.cancelled_at) }}</p>
                    @if (request.scheduled_at) {
                      <p class="small">{{ i18n.t({ th: 'นัดที่ถูกยกเลิก ', en: 'Cancelled visit ' }) }}{{ dateTime(request.scheduled_at) }}</p>
                    }
                    @if (request.admin_note) { <p class="muted small">{{ request.admin_note }}</p> }
                  } @else if (request.status === 'open') {
                    <div class="detail-grid">
                      <label class="field">
                        <span>{{ i18n.t({ th: 'เวลานัดหมาย (เวลาไทย)', en: 'Appointment time (Thailand time)' }) }}</span>
                        <input type="datetime-local" [value]="scheduleValue(request.id)" (input)="setSchedule(request.id, $event)" />
                      </label>
                      <label class="field">
                        <span>{{ i18n.t({ th: 'ข้อความถึงเจ้าของ (ถ้ามี)', en: 'Message to owner (optional)' }) }}</span>
                        <input maxlength="500" [value]="noteValue(request.id)" (input)="setNote(request.id, $event)" />
                      </label>
                    </div>
                  } @else {
                    <p class="small">{{ i18n.t({ th: 'นัด ', en: 'Scheduled ' }) }}{{ dateTime(request.scheduled_at) }}</p>
                    <div class="detail-grid">
                      <label class="field">
                        <span>{{ i18n.t({ th: 'เลื่อนนัด (เวลาไทย)', en: 'Reschedule (Thailand time)' }) }}</span>
                        <input type="datetime-local" [value]="scheduleValue(request.id)" (input)="setSchedule(request.id, $event)" />
                      </label>
                      <label class="field">
                        <span>{{ i18n.t({ th: 'ข้อความถึงเจ้าของ (ถ้ามี)', en: 'Message to owner (optional)' }) }}</span>
                        <input maxlength="500" [value]="noteValue(request.id)" (input)="setNote(request.id, $event)" />
                      </label>
                    </div>
                    @if (request.admin_note) { <p class="muted small">{{ request.admin_note }}</p> }
                  }
                </td>
              </tr>
            }
          } @empty {
            <tr>
              <td colspan="6" class="muted">{{ error() ? '' : i18n.t({ th: 'ไม่มีคำขอช่างในสถานะนี้', en: 'No requests in this status' }) }}</td>
            </tr>
          }
          </tbody>
        </table>
      </section>
    </div>
  `,
  styles: `
    .detail-row td { background: var(--icon-bg); padding-block: 12px; }
    .detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
    @media (max-width: 720px) { .detail-grid { grid-template-columns: minmax(0, 1fr); } }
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

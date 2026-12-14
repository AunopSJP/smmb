import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { I18n, type Tr } from '../core/i18n';
import { Session } from '../core/session';
import { SosAlarm } from '../core/sos-alarm';
import { DisplaySettings } from '../core/display-settings';
import { fmtDate } from '../core/time';
import { screenUrl } from '../screens/registry';
import { Icon } from '../shared/icon';
import { PageHeader } from '../shared/page-header';
import { PushStatus } from '../shared/push-status';
import { EmptyState } from '../shared/state-view';

interface Option {
  type: string;
  label: Tr;
  hint: Tr;
}

/**
 * ตั้งค่าการแจ้งเตือน — หน้าเดียวใช้ได้ทุกบทบาท (ตามแคนวาส NotifSettings.dc.html)
 * ชนิดที่ปิดได้ต้องตรงกับ MUTABLE_NOTIFICATION_TYPES ของ backend · ที่เหลือเป็นความปลอดภัย ปิดไม่ได้
 */
@Component({
  selector: 'app-notif-settings',
  imports: [RouterLink, Icon, PageHeader, PushStatus, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'settings-page block p-[16px_16px_calc(20px_+_env(safe-area-inset-bottom))] max-w-[720px] mx-auto' },
  template: `
    <app-page-header [caption]="caption()" [title]="i18n.t({ th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' })" [back]="back()" />

    <div class="stack flex-1 min-w-0">
      <app-push-status [required]="required()" [deviceLabel]="role()" />
      <a class="btn secondary" routerLink="/settings/device-check">{{ i18n.t({ th: 'ตรวจความพร้อมเครื่อง (กล้อง · GPS · แบต)', en: 'Check this device (camera · GPS · battery)' }) }}</a>

      <section class="card stack easy-hide">
        <h2 class="head flex items-center gap-2 text-base"><app-icon name="shield" [size]="20" />{{ i18n.t({ th: 'เครื่องที่เข้าสู่ระบบ', en: 'Signed-in devices' }) }} ({{ devices().length }})</h2>
        <!-- เพดานความสูง + เลื่อนในกรอบ: เครื่องสะสมได้ถึง 20 แถว (LIMIT ที่ API) ไม่ให้หน้า settings ยาวจนหาเมนูอื่นไม่เจอ -->
        <div class="device-list [max-block-size:248px] [overflow-y:auto] [overscroll-behavior:contain]">
          @for (d of devices(); track d.id) {
            <div class="device flex items-center gap-3 py-2 [.device+&]:border-t [.device+&]:border-line">
              <span class="flex-1 min-w-0">
                <strong>{{ d.label }}</strong>
                <span class="muted small block [display:block]">{{ i18n.t({ th: 'เข้าเมื่อ ', en: 'First seen ' }) }}{{ day(d.first_seen_at) }} · {{ i18n.t({ th: 'ล่าสุด ', en: 'last ' }) }}{{ day(d.last_seen_at) }}</span>
              </span>
              @if (d.current) {
                <span class="chip ok justify-self-start">{{ i18n.t({ th: 'เครื่องนี้', en: 'This device' }) }}</span>
              }
            </div>
          } @empty {
            @if (devicesFailed()) {
              <app-empty-state kind="error" compact (retry)="loadDevices()" />
            } @else if (devicesLoaded()) {
              <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มีข้อมูลเครื่อง', en: 'No device records yet' })" [hint]="i18n.t({ th: 'เข้าสู่ระบบจากเบราว์เซอร์อื่นอีกครั้งเพื่อเพิ่ม', en: 'Sign in from another browser to add one' })" />
            }
          }
        </div>
      </section>

      @if (mutable().length) {
        <section class="card stack">
          <h2 class="head flex items-center gap-2 text-base"><app-icon name="bell" [size]="20" />{{ i18n.t({ th: 'ชนิดที่อยากรับ', en: 'What to receive' }) }}</h2>
          @for (n of mutable(); track n.type) {
            <label class="toggle flex items-center gap-3 py-2 [.toggle+&]:border-t [.toggle+&]:border-line">
              <span class="flex-1 min-w-0">
                <strong>{{ i18n.t(n.label) }}</strong>
                <span class="muted small block [display:block] easy-hide">{{ i18n.t(n.hint) }}</span>
              </span>
              <input
                type="checkbox"
                class="switch"
                role="switch"
                [checked]="!display.isMuted(n.type)"
                (change)="display.setMuted(n.type, !$any($event.target).checked)"
              />
            </label>
          }
        </section>
      }

      <section class="card stack always border-brand-text">
        <h2 class="head flex items-center gap-2 text-base"><app-icon name="shield" [size]="20" />{{ i18n.t({ th: 'เกี่ยวกับความปลอดภัย', en: 'Safety alerts' }) }}</h2>
        <p>{{ i18n.t({ th: 'SOS · ตู้มีปัญหา/หลุด · QR ไม่ใช่ของระบบ · คำขอเข้าหน่วยงาน', en: 'SOS · mailbox problems/offline · non-system QR · agency join requests' }) }}</p>
        <span class="chip ok justify-self-start">{{ i18n.t({ th: 'เปิดเสมอ · ปิดไม่ได้', en: 'Always on · cannot disable' }) }}</span>
      </section>

      @if (hasAlarm()) {
        <section class="card stack">
          <h2 class="head flex items-center gap-2 text-base"><app-icon name="alert" [size]="20" />{{ i18n.t({ th: 'เสียงเตือน SOS ในแอป', en: 'In-app SOS alarm' }) }}</h2>
          <p>{{ i18n.t({ th: 'ขณะเปิดแอปอยู่ ถ้ามี SOS ที่ยังไม่มีคนรับ แอปจะส่งเสียงและสั่น', en: 'While the app is open, an unaccepted SOS sirens and vibrates' }) }}</p>
          @if (!alarm.supported) {
            <p class="muted small">{{ i18n.t({ th: 'เบราว์เซอร์นี้เล่นเสียงเตือนไม่ได้ จะได้แค่แจ้งเตือน', en: 'This browser can’t play the alarm — notifications only' }) }}</p>
          } @else {
            <button type="button" class="btn secondary" (click)="alarm.test()">{{ i18n.t({ th: 'ทดสอบเสียงเตือน (2–3 วินาที)', en: 'Test the alarm (2–3 s)' }) }}</button>
            @if (alarm.unlocked()) {
              <span class="chip ok justify-self-start">{{ i18n.t({ th: 'เปิดเสียงแล้วในเครื่องนี้', en: 'Sound enabled on this device' }) }}</span>
            }
          }
          <p class="muted small">{{ i18n.t({ th: 'เปิดเสียงมือถือไว้ด้วย · iPhone จะมีแค่เสียง ไม่สั่น', en: 'Keep the phone volume up · iPhone has sound only, no vibration' }) }}</p>
        </section>
      }

      <a class="btn secondary push-end" [routerLink]="back()">{{ i18n.t({ th: 'กลับไปหน้าตั้งค่า', en: 'Back to settings' }) }}</a>
    </div>
  `,
})
export class NotifSettings {
  protected readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  protected readonly display = inject(DisplaySettings);
  protected readonly alarm = inject(SosAlarm);
  protected readonly hasAlarm = computed(() => this.role() === 'officer' || this.role() === 'head');
  protected readonly devices = signal<{ id: string; label: string; current: boolean; first_seen_at: string; last_seen_at: string }[]>([]);

  protected readonly devicesLoaded = signal(false);
  protected readonly devicesFailed = signal(false);

  constructor() {
    this.loadDevices();
  }

  protected loadDevices(): void {
    this.devicesFailed.set(false);
    void firstValueFrom(this.http.get<{ data: { id: string; label: string; current: boolean; first_seen_at: string; last_seen_at: string }[] }>('/api/v1/me/devices'))
      .then((r) => {
        this.devices.set(r.data);
        this.devicesLoaded.set(true);
      })
      .catch(() => this.devicesFailed.set(true));
  }

  protected day(iso: string): string {
    return fmtDate(iso, this.i18n.lang());
  }

  protected readonly role = computed<'owner' | 'officer' | 'head' | 'admin' | 'site_owner' | 'guard'>(() => {
    const roles = this.session.me()?.roles ?? [];
    if (roles.includes('admin')) return 'admin';
    if (roles.includes('head')) return 'head';
    if (roles.includes('officer')) return 'officer';
    if (roles.includes('owner')) return 'owner';
    if (roles.includes('site_owner')) return 'site_owner';
    return 'guard';
  });

  protected readonly roleLabel = computed<Tr>(() => {
    switch (this.role()) {
      case 'admin':
        return { th: 'ผู้ดูแลระบบ', en: 'Administrator' };
      case 'head':
        return { th: 'หัวหน้าหน่วยงาน', en: 'Agency head' };
      case 'officer':
        return { th: 'เจ้าหน้าที่', en: 'Officer' };
      case 'site_owner':
        return { th: 'เจ้าของสถานที่', en: 'Site owner' };
      case 'guard':
        return { th: 'ยาม', en: 'Guard' };
      default:
        return { th: 'เจ้าของบ้าน', en: 'Homeowner' };
    }
  });

  /** หัวหน้า/เจ้าหน้าที่: บรรทัดบนเป็นชื่อหน่วยงาน เหมือน L11/O13 */
  protected readonly caption = computed(() => (this.role() === 'head' || this.role() === 'officer' ? this.session.me()?.agency?.name : null) ?? this.i18n.t(this.roleLabel()));

  protected readonly required = computed(() => this.role() === 'officer' || this.role() === 'head');
  protected readonly back = computed(() =>
    screenUrl(this.role() === 'admin' ? 'D16' : this.role() === 'head' ? 'L11' : this.role() === 'officer' ? 'O13' : this.role() === 'site_owner' ? 'P08' : this.role() === 'guard' ? 'G07' : 'H13'),
  );

  private readonly all: Option[] = [
    { type: 'inspected', label: { th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer inspection' }, hint: { th: 'ทุกครั้งที่ตรวจผ่านหน้าตู้', en: 'Each time the mailbox is checked' } },
    { type: 'delivered', label: { th: 'มีของมาส่ง', en: 'Parcel delivered' }, hint: { th: 'เมื่อไรเดอร์แจ้งส่งของที่ตู้', en: 'When a rider reports a drop-off' } },
    { type: 'low_battery', label: { th: 'แบตเตอรี่ตู้ใกล้หมด', en: 'Low mailbox battery' }, hint: { th: 'เตือนก่อนตู้ดับ', en: 'Warning before the box goes dark' } },
    { type: 'sos_taken', label: { th: 'มีเจ้าหน้าที่รับ SOS แล้ว', en: 'SOS taken by another officer' }, hint: { th: 'แจ้งเมื่อเพื่อนร่วมโซนรับเรื่องไปแล้ว', en: 'When a teammate has taken the case' } },
    { type: 'qr_health', label: { th: 'สุขภาพ QR รายวัน', en: 'Daily QR health' }, hint: { th: 'สรุป QR ที่ต้องดูแล', en: 'Summary of QR issues' } },
    { type: 'technician_scheduled', label: { th: 'นัดช่างแล้ว', en: 'Technician scheduled' }, hint: { th: 'วันเวลาที่ช่างจะมา', en: 'When the technician will visit' } },
    { type: 'technician_done', label: { th: 'ช่างทำงานเสร็จ', en: 'Technician finished' }, hint: { th: 'ผลการซ่อมหรือติดตั้ง', en: 'Repair or install result' } },
    { type: 'plan_expiring', label: { th: 'แพ็กเกจใกล้หมดอายุ', en: 'Plan expiring' }, hint: { th: 'เตือนก่อนหมด 7 วัน', en: '7 days before it ends' } },
    { type: 'box_service_opened', label: { th: 'ตู้เปิดให้บริการอีกครั้ง', en: 'Mailbox service resumed' }, hint: { th: 'หลังหยุดให้บริการชั่วคราว', en: 'After a temporary pause' } },
    { type: 'box_service_closed', label: { th: 'ตู้หยุดให้บริการ', en: 'Mailbox service paused' }, hint: { th: 'เมื่อผู้ดูแลระบบปิดตู้ชั่วคราว', en: 'When an admin pauses the box' } },
    { type: 'tour_missed', label: { th: 'รอบตรวจมีจุดพลาด', en: 'Missed checkpoints' }, hint: { th: 'เมื่อจบรอบแล้วยังมีจุดที่ไม่มีใครสแกน', en: 'When a round ends with unscanned checkpoints' } },
    { type: 'tour_issue', label: { th: 'ยามแจ้งปัญหา', en: 'Guard reported a problem' }, hint: { th: 'ข้อความจากยามหลังตรวจผ่าน', en: 'A note from a guard after a scan' } },
  ];

  protected readonly mutable = computed<Option[]>(() => {
    const types = new Set(
      this.role() === 'owner'
        ? ['inspected', 'delivered', 'low_battery', 'technician_scheduled', 'technician_done', 'plan_expiring', 'box_service_opened', 'box_service_closed']
        : this.role() === 'officer'
          ? ['sos_taken']
          : this.role() === 'head'
            ? ['sos_taken', 'qr_health', 'technician_scheduled', 'technician_done']
            : this.role() === 'site_owner'
              ? ['tour_missed', 'tour_issue']
              : this.role() === 'guard'
                ? []
                : ['qr_health', 'technician_scheduled', 'technician_done', 'plan_expiring', 'box_service_opened', 'box_service_closed'],
    );
    return this.all.filter((o) => types.has(o.type));
  });
}

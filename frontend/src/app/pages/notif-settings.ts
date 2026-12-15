import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n, type Tr } from '../core/i18n';
import { Session } from '../core/session';
import { screenUrl } from '../screens/registry';
import { SosAlarm } from '../core/sos-alarm';
import { DisplaySettings } from '../core/display-settings';
import { Icon } from '../shared/icon';
import { PageHeader } from '../shared/page-header';
import { PushStatus } from '../shared/push-status';

interface Option {
  type: string;
  label: Tr;
  hint: Tr;
}

/**
 * ตั้งค่าการแจ้งเตือน — หน้าเดียวใช้ได้ทุกบทบาท (ตามต้นแบบ ui-direction-v1 หมวดหน้าร่วม)
 * ชนิดที่ปิดได้ต้องตรงกับ MUTABLE_NOTIFICATION_TYPES ของ backend · ที่เหลือเป็นความปลอดภัย ปิดไม่ได้
 */
@Component({
  selector: 'app-notif-settings',
  imports: [RouterLink, Icon, PageHeader, PushStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'settings-page block p-[8px_16px_calc(20px_+_env(safe-area-inset-bottom))] max-w-[720px] mx-auto' },
  template: `
    <app-page-header
      [title]="i18n.t({ th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' })"
      [back]="back()"
      [navbar]="true"
      [backLabel]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })"
    />

    <div class="stack flex-1 min-w-0">
      <app-push-status
        variant="device"
        [required]="required()"
        [deviceLabel]="role()"
        [showAlarmTest]="hasAlarm() && alarm.supported"
        (alarmTest)="alarm.test()"
      />

      <h2 class="m-section">{{ i18n.t({ th: 'รับแจ้งเรื่อง', en: 'Notify me about' }) }}</h2>
      <div class="ios-group" role="group" [attr.aria-label]="i18n.t({ th: 'รับแจ้งเรื่อง', en: 'Notify me about' })">
        @for (n of mutable(); track n.type) {
          <label class="row" [attr.data-testid]="'notif-row-' + n.type">
            <span class="grow">
              {{ i18n.t(n.label) }}
              <span class="sub easy-hide">{{ i18n.t(n.hint) }}</span>
            </span>
            <input
              type="checkbox"
              class="switch"
              role="switch"
              [attr.aria-label]="i18n.t(n.label)"
              [checked]="!display.isMuted(n.type)"
              (change)="display.setMuted(n.type, !$any($event.target).checked)"
            />
          </label>
        }
        <div class="row">
          <span class="grow">
            {{ i18n.t({ th: 'SOS และตู้มีปัญหา', en: 'SOS and mailbox problems' }) }}
            <span class="sub">{{ i18n.t({ th: 'ปิดไม่ได้', en: 'Can’t be turned off' }) }}</span>
          </span>
          <input
            type="checkbox"
            class="switch"
            role="switch"
            checked
            disabled
            [attr.aria-label]="i18n.t({ th: 'SOS และตู้มีปัญหา · ปิดไม่ได้', en: 'SOS and mailbox problems · always on' })"
          />
        </div>
      </div>

      <button type="button" class="link-btn" data-testid="notif-diagnose" (click)="pushStatus().diagnose()">
        {{ i18n.t({ th: 'ตรวจแจ้งเตือน (ละเอียด)', en: 'Check notifications (detailed)' }) }}
      </button>

      <div class="ios-group">
        <a class="row" routerLink="/settings/device-check">
          <span class="ico" aria-hidden="true"><app-icon name="shield" [size]="18" /></span>
          <span class="grow">
            {{ i18n.t({ th: 'ตรวจความพร้อมเครื่อง', en: 'Check this device' }) }}
            <span class="sub">{{ i18n.t({ th: 'กล้อง · GPS · การแจ้งเตือน', en: 'Camera · GPS · notifications' }) }}</span>
          </span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      </div>

      @if (hasAlarm()) {
        @if (!alarm.supported) {
          <p class="m-foot">{{ i18n.t({ th: 'เสียงเตือน SOS ในแอป: เบราว์เซอร์นี้เล่นเสียงเตือนไม่ได้ จะได้แค่แจ้งเตือน', en: 'In-app SOS alarm: this browser can’t play the alarm — notifications only' }) }}</p>
        } @else {
          <p class="m-foot">{{ i18n.t({ th: 'เสียงเตือน SOS ในแอปทำงานขณะเปิดแอปอยู่ ถ้ามี SOS ที่ยังไม่มีคนรับ แอปจะส่งเสียงและสั่น · เปิดเสียงมือถือไว้ด้วย · iPhone จะมีแค่เสียง ไม่สั่น', en: 'The in-app SOS alarm sounds while the app is open and an SOS is still unaccepted · keep your phone volume up · iPhone has sound only, no vibration' }) }}</p>
        }
        @if (alarm.unlocked()) {
          <span class="chip ok justify-self-start">{{ i18n.t({ th: 'เปิดเสียงแล้วในเครื่องนี้', en: 'Sound enabled on this device' }) }}</span>
        }
      }
    </div>
  `,
})
export class NotifSettings {
  protected readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  protected readonly display = inject(DisplaySettings);
  protected readonly alarm = inject(SosAlarm);
  protected readonly pushStatus = viewChild.required(PushStatus);
  protected readonly hasAlarm = computed(() => this.role() === 'officer' || this.role() === 'head');

  protected readonly role = computed<'owner' | 'officer' | 'head' | 'admin' | 'site_owner' | 'guard'>(() => {
    const roles = this.session.me()?.roles ?? [];
    if (roles.includes('admin')) return 'admin';
    if (roles.includes('head')) return 'head';
    if (roles.includes('officer')) return 'officer';
    if (roles.includes('owner')) return 'owner';
    if (roles.includes('site_owner')) return 'site_owner';
    return 'guard';
  });

  protected readonly required = computed(() => this.role() === 'officer' || this.role() === 'head');
  protected readonly back = computed(() =>
    screenUrl(this.role() === 'admin' ? 'D16' : this.role() === 'head' ? 'L11' : this.role() === 'officer' ? 'O13' : this.role() === 'site_owner' ? 'P08' : this.role() === 'guard' ? 'G07' : 'H13'),
  );

  private readonly all: Option[] = [
    { type: 'inspected', label: { th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer inspection' }, hint: { th: 'ทุกครั้งที่ตรวจผ่านหน้าตู้', en: 'Each time the mailbox is checked' } },
    { type: 'delivered', label: { th: 'มีของมาส่ง', en: 'Parcel delivered' }, hint: { th: 'เมื่อไรเดอร์แจ้งส่งของที่ตู้', en: 'When a rider reports a drop-off' } },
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
        ? ['inspected', 'delivered', 'technician_scheduled', 'technician_done', 'plan_expiring', 'box_service_opened', 'box_service_closed']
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

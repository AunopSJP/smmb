import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiError } from '../core/api';
import { I18n, type Tr } from '../core/i18n';
import { devicePlatformLabel, isBrave, PushBlockedError, PushNotifications, PushStuckError, STUCK_TEXT, type DiagStep, type PushBlocker, type PushServerStatus } from '../core/push-notifications';
import { Session } from '../core/session';
import { fmtWhenSec } from '../core/time';
import { isSnoozed, PUSH_NUDGE_KEY, PUSH_NUDGE_SNOOZE_HOURS, snoozeUntil } from '../core/snooze';
import { Toast } from '../core/toast';
import { screenUrl } from '../screens/registry';
import { Icon } from './icon';

const readStored = (): string | null => {
  try {
    return localStorage.getItem(PUSH_NUDGE_KEY);
  } catch {
    return null;
  }
};
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

/**
 * สถานะแจ้งเตือนของ "เครื่องนี้" + ปุ่มเปิด/ปิด/ทดสอบ — ใช้หน้าแจ้งเตือนและตั้งค่าของเจ้าของบ้าน
 * (subscription ผูกกับ session ของเครื่องนี้ เปลี่ยนเครื่อง/ล็อกอินใหม่ต้องเปิดอีกครั้ง)
 */
@Component({
  selector: 'app-push-status',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (variant() === 'device') {
      <section class="card device-card" [class.off]="!on()" data-testid="push-device-card">
        <div class="device-head">
          <strong>{{ i18n.t({ th: 'เครื่องนี้', en: 'This device' }) }}</strong>
          @if (on()) {
            <span class="chip ok"><span class="dot" aria-hidden="true"></span>{{ i18n.t({ th: 'เปิดอยู่', en: 'On' }) }}</span>
          } @else if (!snoozed()) {
            <span class="chip warn"><span class="dot" aria-hidden="true"></span>{{ i18n.t({ th: 'ยังไม่เปิด', en: 'Off' }) }}</span>
          }
        </div>
        <span class="device-sub">{{ i18n.t(platform()) }}</span>
        @if (on()) {
          <div class="device-actions">
            <button type="button" class="btn secondary" [disabled]="busy()" (click)="test()">{{ i18n.t({ th: 'ส่งทดสอบ', en: 'Send a test' }) }}</button>
            @if (showAlarmTest()) {
              <button type="button" class="btn secondary" (click)="alarmTest.emit()"><app-icon name="volume" [size]="18" />{{ i18n.t({ th: 'ทดสอบเสียง SOS', en: 'Test SOS alarm' }) }}</button>
            }
          </div>
          @if (!required()) {
            <button type="button" class="link-btn" [disabled]="busy()" (click)="turnOff()">{{ i18n.t({ th: 'ปิดบนเครื่องนี้', en: 'Turn off here' }) }}</button>
          }
        } @else if (!snoozed()) {
          <div class="device-warn">
            <div class="warn-head flex items-start gap-[8px]">
              <strong class="lead inline-flex items-center gap-2"><app-icon name="alert" [size]="18" />{{ i18n.t({ th: 'เครื่องนี้ยังไม่ได้รับแจ้งเตือน', en: 'This device is not getting notifications' }) }}</strong>
              @if (dismissible() && !required()) {
                <button type="button" class="x flex-none min-w-11 min-h-11 [margin:-10px_-10px_0_0] border-0 bg-transparent text-text-muted text-md cursor-pointer" (click)="snooze()" [attr.aria-label]="i18n.t({ th: 'ปิดไว้ก่อน จะเตือนอีกครั้งใน ', en: 'Dismiss for now — reminds again in ' }) + hours + i18n.t({ th: ' ชั่วโมง', en: ' hours' })">✕</button>
              }
            </div>
            @if (blocker() === 'unsupported' && !required()) {
            } @else if (required()) {
              <small>{{ i18n.t({ th: 'เจ้าหน้าที่ต้องเปิดไว้ จึงจะใช้งานและรับ SOS ได้', en: 'Officers must keep this on — otherwise the app is locked and you will miss SOS alerts' }) }}</small>
            } @else if (deviceLabel() === 'admin') {
              <small class="easy-hide">{{ i18n.t({ th: 'จะไม่รู้เมื่อตู้มีปัญหา มีคำขอช่าง หรือมีเคส QR ที่ต้องดูแล จนกว่าจะเปิด', en: 'You will not know about mailbox problems, technician requests or QR cases until you turn it on' }) }}</small>
            } @else {
              <small class="easy-hide">{{ i18n.t({ th: 'จะไม่รู้เมื่อมีเจ้าหน้าที่มาตรวจ ของมาส่ง หรือ SOS จนกว่าจะเปิด', en: 'You will not know about patrol checks, deliveries or SOS until you turn it on' }) }}</small>
            }
            @switch (blocker()) {
              @case ('line-browser') {
                <small>{{ i18n.t({ th: 'เปิดผ่าน LINE ไม่ได้ — คัดลอกลิงก์ไปเปิดใน Safari หรือ Chrome', en: 'Not possible inside LINE — copy the link and open it in Safari or Chrome' }) }}</small>
                <a class="btn secondary" [routerLink]="url('A01')">{{ i18n.t({ th: 'ดูวิธีเปิดในเบราว์เซอร์', en: 'How to open in a browser' }) }}</a>
              }
              @case ('ios-not-installed') {
                <small>{{ i18n.t({ th: 'iPhone ต้องเพิ่มเว็บลงหน้าจอหลักก่อน แล้วเปิดจากไอคอน', en: 'On iPhone, add the site to your Home Screen first, then open it from the icon' }) }}</small>
                <a class="btn" [routerLink]="url('A02')">{{ i18n.t({ th: 'ดูวิธีติดตั้ง', en: 'How to install' }) }}</a>
              }
              @case ('denied') {
                <small>{{ deniedHelp() }}</small>
              }
              @case ('unsupported') {
                <small>{{ i18n.t({ th: 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ — เปิดด้วย Chrome (Android) หรือ Safari (iPhone ที่ติดตั้งแล้ว)', en: 'This browser can’t get notifications — use Chrome on Android, or Safari on an installed iPhone app' }) }}</small>
              }
              @default {
                <button type="button" class="btn" [disabled]="busy()" (click)="turnOn()">{{ i18n.t({ th: 'เปิดแจ้งเตือน', en: 'Turn on notifications' }) }}</button>
                <small class="easy-hide">{{ i18n.t({ th: 'เบราว์เซอร์จะถามสิทธิ์ ให้กด "อนุญาต"', en: 'Your browser will ask — tap “Allow”' }) }}</small>
              }
            }
            @if (showAlarmTest()) {
              <div class="device-actions">
                <button type="button" class="btn secondary" (click)="alarmTest.emit()"><app-icon name="volume" [size]="18" />{{ i18n.t({ th: 'ทดสอบเสียง SOS', en: 'Test SOS alarm' }) }}</button>
              </div>
            }
          </div>
        }
      </section>
    } @else {
      @if (on() && (compact() || hideWhenOn())) {
        <!-- เปิดแล้ว: ไม่ต้องมีแถบให้กดเปิดอีก -->
      } @else if (on()) {
        <div class="card status ok">
          <strong class="lead inline-flex items-center gap-2"><app-icon name="bell" [size]="18" />{{ i18n.t({ th: 'เครื่องนี้รับแจ้งเตือนอยู่', en: 'This device gets notifications' }) }}</strong>
          <div class="row-btns flex gap-[8px] flex-wrap [margin-block-start:4px] easy-hide">
            <button type="button" class="btn secondary" [disabled]="busy()" (click)="test()">{{ i18n.t({ th: 'ส่งทดสอบ', en: 'Send a test' }) }}</button>
            <button type="button" class="btn secondary" [disabled]="busy() || diagBusy()" (click)="diagnose()">{{ i18n.t({ th: 'ตรวจแจ้งเตือน (ละเอียด)', en: 'Check notifications (detailed)' }) }}</button>
            @if (!required()) {
              <button type="button" class="btn secondary" [disabled]="busy()" (click)="turnOff()">{{ i18n.t({ th: 'ปิดบนเครื่องนี้', en: 'Turn off here' }) }}</button>
            }
          </div>
          <button type="button" class="btn secondary easy-only" [disabled]="busy()" (click)="test()">{{ i18n.t({ th: 'ส่งข้อความทดสอบ', en: 'Send a test' }) }}</button>
        </div>
      } @else if (!snoozed()) {
        <!-- C4: หน้าอื่น (compact) = แถบบรรทัดเดียว + ปุ่ม "เปิด" · หน้าหลัก/ตั้งค่าการแจ้งเตือน = แบบเต็ม -->
        @if (compact()) {
          <div class="card status warn bar" role="status">
            <strong class="lead inline-flex items-center gap-2"><app-icon name="alert" [size]="18" />{{ deviceLabel() === 'owner' ? i18n.t({ th: 'เปิดแจ้งเตือนเมื่อมีคนมาที่ตู้', en: 'Turn on visit alerts' }) : i18n.t({ th: 'ยังไม่ได้รับแจ้งเตือนบนเครื่องนี้', en: 'Notifications are off on this device' }) }}</strong>
            <!-- เครื่องนี้กดเปิดตรง ๆ ไม่ได้ (iPhone ยังไม่ติดตั้ง / LINE / เคยปฏิเสธสิทธิ์) → พาไปหน้าที่มีคำแนะนำเต็ม -->
            @if (blocker()) {
              <a class="btn secondary" routerLink="/settings/notifications">{{ i18n.t({ th: 'ดูวิธีเปิด', en: 'How to turn on' }) }}</a>
            } @else {
              <button type="button" class="btn" [disabled]="busy()" (click)="turnOn()">{{ i18n.t({ th: 'เปิดแจ้งเตือน', en: 'Turn on' }) }}</button>
            }
            @if (dismissible() && !required()) {
              <button type="button" class="x flex-none min-w-11 min-h-11 [margin:-10px_-10px_0_0] border-0 bg-transparent text-text-muted text-md cursor-pointer" (click)="snooze()" [attr.aria-label]="i18n.t({ th: 'ปิดไว้ก่อน จะเตือนอีกครั้งใน ', en: 'Dismiss for now — reminds again in ' }) + hours + i18n.t({ th: ' ชั่วโมง', en: ' hours' })"><app-icon name="close" [size]="16" /></button>
            }
          </div>
        } @else {
        <div class="card status warn">
          <div class="warn-head flex items-start gap-[8px]">
            <strong class="lead inline-flex items-center gap-2"><app-icon name="alert" [size]="18" />{{ i18n.t({ th: 'เครื่องนี้ยังไม่ได้รับแจ้งเตือน', en: 'This device is not getting notifications' }) }}</strong>
            @if (dismissible() && !required()) {
              <button type="button" class="x flex-none min-w-11 min-h-11 [margin:-10px_-10px_0_0] border-0 bg-transparent text-text-muted text-md cursor-pointer" (click)="snooze()" [attr.aria-label]="i18n.t({ th: 'ปิดไว้ก่อน จะเตือนอีกครั้งใน ', en: 'Dismiss for now — reminds again in ' }) + hours + i18n.t({ th: ' ชั่วโมง', en: ' hours' })">✕</button>
            }
          </div>
          <!-- เบราว์เซอร์ไม่รองรับ + ไม่บังคับเปิด: ไม่มีปุ่มให้กด จึงเหลือคำแนะนำบรรทัดเดียว ไม่กินจอแรก -->
          @if (blocker() === 'unsupported' && !required()) {
          } @else if (required()) {
            <small>{{ i18n.t({ th: 'เจ้าหน้าที่ต้องเปิดไว้ จึงจะใช้งานและรับ SOS ได้', en: 'Officers must keep this on — otherwise the app is locked and you will miss SOS alerts' }) }}</small>
          } @else if (deviceLabel() === 'admin') {
            <small class="easy-hide">{{ i18n.t({ th: 'จะไม่รู้เมื่อตู้มีปัญหา มีคำขอช่าง หรือมีเคส QR ที่ต้องดูแล จนกว่าจะเปิด', en: 'You will not know about mailbox problems, technician requests or QR cases until you turn it on' }) }}</small>
          } @else {
            <small class="easy-hide">{{ i18n.t({ th: 'จะไม่รู้เมื่อมีเจ้าหน้าที่มาตรวจ ของมาส่ง หรือ SOS จนกว่าจะเปิด', en: 'You will not know about patrol checks, deliveries or SOS until you turn it on' }) }}</small>
          }
          @switch (blocker()) {
            @case ('line-browser') {
              <small>{{ i18n.t({ th: 'เปิดผ่าน LINE ไม่ได้ — คัดลอกลิงก์ไปเปิดใน Safari หรือ Chrome', en: 'Not possible inside LINE — copy the link and open it in Safari or Chrome' }) }}</small>
              <a class="btn secondary" [routerLink]="url('A01')">{{ i18n.t({ th: 'ดูวิธีเปิดในเบราว์เซอร์', en: 'How to open in a browser' }) }}</a>
            }
            @case ('ios-not-installed') {
              <small>{{ i18n.t({ th: 'iPhone ต้องเพิ่มเว็บลงหน้าจอหลักก่อน แล้วเปิดจากไอคอน', en: 'On iPhone, add the site to your Home Screen first, then open it from the icon' }) }}</small>
              <a class="btn" [routerLink]="url('A02')">{{ i18n.t({ th: 'ดูวิธีติดตั้ง', en: 'How to install' }) }}</a>
            }
            @case ('denied') {
              <small>{{ deniedHelp() }}</small>
            }
            @case ('unsupported') {
              <small>{{ i18n.t({ th: 'เบราว์เซอร์นี้รับแจ้งเตือนไม่ได้ — เปิดด้วย Chrome (Android) หรือ Safari (iPhone ที่ติดตั้งแล้ว)', en: 'This browser can’t get notifications — use Chrome on Android, or Safari on an installed iPhone app' }) }}</small>
            }
            @default {
              <button type="button" class="btn" [disabled]="busy()" (click)="turnOn()">{{ i18n.t({ th: 'เปิดแจ้งเตือน', en: 'Turn on notifications' }) }}</button>
              <small class="easy-hide">{{ i18n.t({ th: 'เบราว์เซอร์จะถามสิทธิ์ ให้กด "อนุญาต"', en: 'Your browser will ask — tap “Allow”' }) }}</small>
            }
          }
        </div>
        }
      }
    }
    @if (diag().length) {
      <div class="card diag flex flex-col gap-[6px] [margin-block-start:8px]" role="status">
        <strong>{{ i18n.t({ th: 'ผลการตรวจ', en: 'Check results' }) }}</strong>
        @for (s of diag(); track $index) {
          <div class="diag-step flex flex-col gap-[2px]" [class.bad]="!s.ok">
            <span class="lead inline-flex items-center gap-2"><app-icon [name]="s.ok ? 'check' : 'alert'" [size]="16" />{{ i18n.t(s.label) }}</span>
            @if (!s.ok && s.fix) { <small class="fix text-brand-text [overflow-wrap:break-word]">{{ i18n.t(s.fix) }}</small> }
            @if (readable(s.detail); as d) { <small class="fix text-brand-text [overflow-wrap:break-word]">{{ i18n.t(d) }}</small> }
          </div>
        }
        @if (diagBusy()) { <small>{{ i18n.t({ th: 'กำลังตรวจ…', en: 'Checking…' }) }}</small> }
      </div>
    }
  `,
  styles: `
    /* variant="device" — การ์ด "เครื่องนี้" ตามต้นแบบหน้ารวม */
    .device-card {
      display: grid;
      gap: 8px;
      padding: 16px;
    }
    .device-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .device-head strong {
      font-size: var(--fs-base);
      font-weight: 600;
    }
    .device-sub {
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .device-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-block-start: 4px;
    }
    .device-actions .btn {
      flex: 1 1 140px;
      min-block-size: 44px;
      padding: 8px 12px;
      font-size: var(--fs-sm);
    }
    .device-warn {
      display: grid;
      gap: 6px;
      margin-block-start: 2px;
    }
    .device-warn small {
      color: var(--text-muted);
    }
    .device-card .link-btn {
      margin-block-start: 2px;
    }
    .status {
      display: flex;
      flex-direction: column;
      gap: 6px;
      small {
        color: var(--text-muted);
      }
      &.ok {
        border-color: var(--ok);
      }
      &.warn {
        /* เตือนแบบสงบ: การ์ดปกติ + วงขอบบางสีเตือนอ่อนครบทุกด้าน + ไอคอนสีเตือน (ไม่ทาพื้นเหลืองทั้งแถบ · ไม่มีแถบด้านเดียว) */
        background: var(--surface);
        border: 0;
        box-shadow:
          inset 0 0 0 1px color-mix(in srgb, var(--warn) 55%, var(--line)),
          var(--shadow);
        .lead app-icon {
          color: var(--warn);
        }
      }
      /* C4: แถบบรรทัดเดียวสำหรับหน้าที่ไม่ใช่หน้าหลัก/ตั้งค่าการแจ้งเตือน */
      &.bar {
        flex-direction: row;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
      }
      &.bar .x {
        margin: 0 -8px 0 -6px;
      }
      &.bar strong {
        font-size: var(--fs-sm);
        font-weight: 600;
      }
      &.bar .btn {
        inline-size: auto;
        flex: none;
        min-block-size: 44px;
        padding: 8px 12px;
        border: 0;
        background: none;
        box-shadow: none;
        color: var(--brand-text);
        font-size: var(--fs-sm);
        text-decoration: underline;
        text-underline-offset: 3px;
      }
      &.bar.warn {
        box-shadow: var(--shadow);
      }
      &.bar app-icon {
        flex: none;
      }
    }
    /* จอแคบ หรือตัวอักษรใหญ่พิเศษ: ข้อความ + ปุ่มปิดอยู่แถวแรก ลิงก์ลงแถวสอง (ไม่บีบข้อความเป็นบรรทัดละคำ) */
    @media (max-width: 379px) {
      .status.bar {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        row-gap: 0;
      }
      .status.bar .x {
        grid-area: 1 / 2;
      }
      .status.bar .btn {
        grid-area: 2 / 1 / auto / -1;
        justify-self: start;
        padding-inline: 26px 0;
      }
    }
  `,
})
export class PushStatus implements OnInit {
  protected readonly i18n = inject(I18n);
  /** เจ้าหน้าที่/หัวหน้า: ต้องเปิดไว้เสมอ (ไม่มีปุ่มปิด) */
  readonly required = input(false);
  /** ชื่อเครื่องที่ส่งให้ server (device_label) */
  readonly deviceLabel = input<string>();
  /** 'device' = การ์ด "เครื่องนี้" ตามต้นแบบหน้าร่วม (ใช้ในหน้าตั้งค่าการแจ้งเตือน) · 'default' = การ์ดเดิม */
  readonly variant = input<'default' | 'device'>('default');
  /** แสดงปุ่ม "ทดสอบเสียง SOS" ในการ์ดเครื่องนี้ (หน้าตั้งค่าส่งมาเมื่อเจ้าหน้าที่/หัวหน้าและเครื่องเล่นเสียงได้) */
  readonly showAlarmTest = input(false);
  readonly alarmTest = output<void>();
  /** เปิดอยู่แล้ว → ไม่แสดงอะไร (ใช้หน้าตั้งค่า ที่มีเมนู "การแจ้งเตือน" แยกอยู่แล้ว) */
  readonly compact = input(false);
  /** เปิดอยู่แล้ว → ซ่อนทั้งการ์ด (หน้าหลักที่ไม่ต้องการให้มีการ์ดเปิดแจ้งเตือนค้างไว้) */
  readonly hideWhenOn = input(false);
  /** การ์ดเตือน "ยังไม่ได้รับแจ้งเตือน" กดปิดไว้ก่อนได้ (กลับมาเตือนใหม่หลัง PUSH_NUDGE_SNOOZE_HOURS ชม.) — เจ้าหน้าที่/หัวหน้า (required) ปิดไม่ได้ */
  readonly dismissible = input(false);
  protected readonly hours = PUSH_NUDGE_SNOOZE_HOURS;
  private readonly snoozedUntilStored = signal(readStored());
  protected readonly snoozed = computed(() => this.dismissible() && !this.required() && isSnoozed(this.snoozedUntilStored()));
  private readonly push = inject(PushNotifications);
  private readonly session = inject(Session);
  private readonly toast = inject(Toast);
  private readonly http = inject(HttpClient);
  protected readonly url = screenUrl;
  protected readonly busy = signal(false);
  protected readonly diag = signal<DiagStep[]>([]);
  /** detail ที่เป็นข้อความอ่านได้ (Tr) เท่านั้น — ค่าเทคนิคดิบไม่แสดง */
  protected readable(d: DiagStep['detail']): Tr | null {
    return typeof d === 'object' && d !== null ? d : null;
  }
  protected readonly diagBusy = signal(false);
  /** สถานะจาก GET /me/push/status — ใช้ในโหมดละเอียด */
  protected readonly server = signal<PushServerStatus | null>(null);
  /** ค่านี้เปลี่ยนเมื่อกดอนุญาต/ปิด (ไม่มี signal ของ Notification.permission) */
  private readonly tick = signal(0);
  /** ผลตรวจฝั่งเบราว์เซอร์ (null = ยังไม่รู้) — server บอกว่าเปิด แต่เบราว์เซอร์ถูกปิดสิทธิ์/ลบ subscription ไปแล้ว ต้องถือว่ายังไม่เปิด */
  private readonly deviceOk = signal<boolean | null>(null);
  protected readonly on = computed(() => this.session.me()?.push.subscribed === true && this.deviceOk() !== false);
  /** subscription ของเครื่องนี้จากฝั่งเซิร์ฟเวอร์ (โหมดละเอียด) */
  protected readonly device = computed(() => this.server()?.subscriptions.find((s) => s.this_device) ?? null);
  /** ชื่อเบราว์เซอร์/ระบบของเครื่องนี้สำหรับการ์ด "เครื่องนี้" */
  protected readonly platform = computed(() => devicePlatformLabel());

  async ngOnInit(): Promise<void> {
    this.deviceOk.set(await this.push.isActive().catch(() => false));
    void this.loadServer();
  }

  /** สิทธิ์แจ้งเตือนปัจจุบัน (อัปเดตหลังกดเปิด/ปิดผ่าน tick) */
  protected readonly permission = computed(() => {
    this.tick();
    return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
  });

  private async loadServer(): Promise<void> {
    try {
      this.server.set(await firstValueFrom(this.http.get<PushServerStatus>('/api/v1/me/push/status')));
    } catch {
      // ไม่มีสิทธิ์/เน็ตหลุด — โหมดละเอียดแสดงว่าโหลดไม่ได้
      this.server.set(null);
    }
  }

  protected exact(iso: string): string {
    return fmtWhenSec(iso, this.i18n.lang());
  }
  protected readonly blocker = computed<PushBlocker | null>(() => {
    this.tick();
    return this.push.blocker();
  });

  protected deniedHelp(): string {
    const ios = isIos();
    return this.i18n.t(
      ios
        ? { th: 'เคยกดไม่อนุญาตไว้ → ตั้งค่า (Settings) → การแจ้งเตือน → Smart Mailbox → เปิด "อนุญาตการแจ้งเตือน"', en: 'You blocked it earlier → Settings → Notifications → Smart Mailbox → turn on Allow Notifications' }
        : { th: 'เคยกดไม่อนุญาตไว้ → แตะไอคอนกุญแจข้างช่องที่อยู่เว็บ → การแจ้งเตือน → อนุญาต แล้วโหลดหน้าใหม่', en: 'You blocked it earlier → tap the lock icon by the address bar → Notifications → Allow, then reload' },
    );
  }

  /** เปิด → ตรวจว่าเปิดได้จริง (เบราว์เซอร์ + เซิร์ฟเวอร์) → ส่งทดสอบ 1 ครั้งให้เห็นว่าเด้งจริง · ไม่ผ่าน = แถบยังอยู่ให้กดใหม่ */
  protected async turnOn(): Promise<void> {
    await this.run(async () => {
      await this.push.enable(this.deviceLabel());
      await this.session.refresh();
      const ok = (await this.push.isActive().catch(() => false)) && this.session.me()?.push.subscribed === true;
      this.deviceOk.set(ok);
      if (!ok) {
        this.toast.show({ th: 'ยังเปิดแจ้งเตือนไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Notifications are not on yet — check your connection and try again' });
        return;
      }
      const r = await this.push.sendTest().catch(() => null);
      this.toast.show(
        r && r.sent > 0
          ? { th: 'เปิดแจ้งเตือนแล้ว · ส่งแจ้งเตือนทดสอบมาที่เครื่องนี้แล้ว', en: 'Notifications are on · a test was sent to this device' }
          : { th: 'เปิดแจ้งเตือนแล้ว แต่ส่งทดสอบไม่สำเร็จ — กด "ส่งทดสอบ" ในหน้าการแจ้งเตือน', en: 'Notifications are on, but the test failed — tap “Send a test” on the notifications page' },
      );
    });
  }

  protected snooze(): void {
    const until = String(snoozeUntil());
    try {
      localStorage.setItem(PUSH_NUDGE_KEY, until);
    } catch {
      // เก็บไม่ได้ (โหมดส่วนตัว) — ปิดได้เฉพาะรอบนี้
    }
    this.snoozedUntilStored.set(until);
  }

  async diagnose(): Promise<void> {
    if (this.diagBusy()) return;
    this.diagBusy.set(true);
    this.diag.set([]);
    try {
      this.diag.set(await this.push.diagnose((s) => this.diag.set(s)));
    } finally {
      this.diagBusy.set(false);
    }
  }

  protected async turnOff(): Promise<void> {
    await this.run(async () => {
      await this.push.disable();
      this.deviceOk.set(false);
      this.toast.show({ th: 'ปิดแจ้งเตือนบนเครื่องนี้แล้ว', en: 'Notifications are off on this device' });
    });
  }

  protected async test(): Promise<void> {
    await this.run(async () => {
      const r = await this.push.sendTest();
      const msg: Tr =
        r.sent > 0
          ? { th: 'ส่งแจ้งเตือนทดสอบแล้ว — รอสักครู่ (ถ้าไม่เห็น ดูว่าเปิดสิทธิ์แจ้งเตือนของเบราว์เซอร์/แอปไว้)', en: 'Test sent — it should arrive in a moment (if not, check the browser/app notification permission)' }
          : r.removed > 0
            ? { th: 'การลงทะเบียนแจ้งเตือนของเครื่องนี้หมดอายุแล้ว — ปิดแล้วเปิดใหม่', en: 'This device’s subscription expired — turn notifications off and on again' }
            : r.failed > 0
              ? { th: `เซิร์ฟเวอร์ส่งไม่สำเร็จ (${r.failure_status ?? 'เครือข่าย'}) — ปิดแล้วเปิดใหม่ หากยังไม่ได้ แจ้งผู้ดูแลระบบ`, en: `The server could not deliver it (${r.failure_status ?? 'network'}) — turn it off and on; if it persists, tell the admin` }
              : { th: 'เครื่องนี้ยังไม่ได้ผูกกับบัญชี — ปิดแจ้งเตือนแล้วเปิดใหม่', en: 'This device is not linked to your account yet — turn notifications off and on again' };
      this.toast.show(msg);
    });
  }

  /** บอกสาเหตุจริง (ตัดสินจาก code/สถานะ ไม่ดูข้อความ) — ไม่ใช่แค่ "ลองอีกครั้ง" */
  private failureText(error: unknown): Tr {
    if (error instanceof PushStuckError) return STUCK_TEXT[error.step];
    const e = apiError(error);
    const tail = (e.code ?? (e.status ? `HTTP ${e.status}` : ''));
    if (e.code === 'PUSH_UNAVAILABLE') return { th: 'เซิร์ฟเวอร์ยังไม่ได้ตั้งค่าแจ้งเตือน (VAPID) — แจ้งผู้ดูแลระบบ', en: 'The server has no push keys configured (VAPID) — tell the admin' };
    if (e.status === 0 && error instanceof HttpErrorResponse) return { th: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Can’t reach the server — check your connection' };
    if (e.status === 401) return { th: 'หมดเวลาเข้าสู่ระบบ — เข้าสู่ระบบใหม่แล้วลองอีกครั้ง', en: 'Your session expired — sign in again' };
    if (e.status >= 400) return { th: `เซิร์ฟเวอร์ไม่รับ (${tail}) — ปิดแล้วเปิดใหม่ หากยังไม่ได้ แจ้งผู้ดูแลระบบ`, en: `The server refused it (${tail}) — turn it off and on; if it persists, tell the admin` };
    // ไม่ใช่ error จากเซิร์ฟเวอร์ → มักเป็นฝั่งเบราว์เซอร์ (service worker ยังไม่พร้อม / push service ของเบราว์เซอร์ปฏิเสธ)
    const name = error instanceof Error ? error.name : 'unknown';
    if (isBrave()) return { th: 'Brave ยังไม่เปิดบริการแจ้งเตือน → พิมพ์ brave://settings/privacy ในช่องที่อยู่ → เปิด "Use Google Services for push messaging" → ปิดแล้วเปิด Brave ใหม่ → กดเปิดแจ้งเตือนอีกครั้ง', en: 'Brave has push turned off → open brave://settings/privacy → turn on “Use Google Services for push messaging” → restart Brave → try again' };
    return { th: `เบราว์เซอร์สมัครแจ้งเตือนไม่สำเร็จ (${name}) — โหลดหน้าใหม่ หรือล้างข้อมูลเว็บของไซต์นี้แล้วลองอีกครั้ง`, en: `The browser could not subscribe (${name}) — reload, or clear this site’s data, then try again` };
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      await fn();
      await this.session.refresh();
    } catch (error) {
      this.toast.show(error instanceof PushBlockedError ? { th: 'เบราว์เซอร์นี้ยังเปิดแจ้งเตือนไม่ได้ — ดูคำอธิบายในกรอบ', en: 'Notifications are blocked here — see the box for help' } : this.failureText(error));
    } finally {
      this.tick.update((n) => n + 1);
      this.busy.set(false);
    }
  }
}

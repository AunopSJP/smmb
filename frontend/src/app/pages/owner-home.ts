import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnDestroy, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { apiError } from '../core/api';
import { DisplaySettings } from '../core/display-settings';
import { I18n, type Tr } from '../core/i18n';
import { type BoxDetail, type BoxSummary, minutesAgo, OwnerApi, type Sos, type ZoneRequest } from '../core/owner-api';
import { bkkDateTime, bkkDay, fmtDay, fmtTime, fmtWhen } from '../core/time';
import { screenUrl } from '../screens/registry';
import { BoxPicker } from '../shared/box-picker';
import { Confirm } from '../shared/confirm-dialog';
import { Icon } from '../shared/icon';
import { PageHeader } from '../shared/page-header';
import { PushStatus } from '../shared/push-status';
import { LoadingRows } from '../shared/state-view';
import { Toast } from '../core/toast';
import { liveRefresh } from '../core/live-refresh';
import { SelectedBox } from '../core/selected-box';
import { CallButtons } from './owner/call-buttons';

type AlertKey = 'sos' | 'zone' | 'offline' | 'qr' | 'noOfficer';

const HomeAlertNames: Record<AlertKey, Tr> = {
  sos: { th: 'SOS', en: 'SOS' },
  zone: { th: 'คำขอเข้าโซน', en: 'Zone request' },
  offline: { th: 'ตู้ไม่ออนไลน์', en: 'Mailbox offline' },
  qr: { th: 'QR ชำรุด', en: 'Damaged QR' },
  noOfficer: { th: 'ยังไม่มีเจ้าหน้าที่', en: 'No officer yet' },
};

/** ต้องกดค้างกี่วินาทีถึงส่ง SOS (กันกดโดนโดยไม่ตั้งใจ ✅) */
const HOLD_SEC = 3;
/** รีเฟรชหน้าหลักทุกกี่วินาที */
const REFRESH_MS = 10_000;

/** H03 หน้าหลักเจ้าของบ้าน (api.md §4.2) · H03-L แบบเรียบง่าย · H03-e กดค้าง SOS — ข้อมูลจริง */
@Component({
  host: { '(window:offline)': 'stopHold()' },
  selector: 'app-owner-home',
  imports: [NgTemplateOutlet, RouterLink, PageHeader, Icon, LoadingRows, BoxPicker, CallButtons, PushStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (noBox()) {
      <app-page-header [title]="i18n.t({ th: 'เริ่มใช้งานตู้ของคุณ', en: 'Set up your mailbox' })" />
      <div class="stack page onboard gap-4!">
        <section class="hero grid place-items-center pt-4 pb-1" aria-hidden="true">
          <svg viewBox="0 0 240 170" class="art">
            <!-- ตู้ตามของจริง: กรอบดำ แผงแดง ช่องหยอด + โซลาร์ กล้อง Wi-Fi QR (ตรงกับไอคอนแอป) -->
            <rect x="72" y="8" width="96" height="16" rx="7" class="solar" />
            <rect x="46" y="18" width="148" height="140" rx="20" class="frame" />
            <rect x="56" y="54" width="128" height="94" rx="10" class="panel" />
            <circle cx="76" cy="36" r="8.5" class="lens" />
            <circle cx="76" cy="36" r="4.5" class="lens-in" />
            <g class="wifi">
              <path d="M158.3 30.3a8 8 0 0 1 11.4 0" />
              <path d="M152.7 24.7a16 16 0 0 1 22.6 0" />
              <circle cx="164" cy="38" r="3" />
            </g>
            <g class="qr" transform="translate(94 64)">
              <rect width="52" height="52" rx="8" class="qr-bg" />
              <path transform="translate(9 9) scale(1.0)" d="M0 0h13v13H0zM21 0h13v13H21zM0 21h13v13H0zM22 22h5v5h-5zM29 22h5v5h-5zM22 29h5v5h-5zM29 29h5v5h-5z" class="qr-ink" />
            </g>
            <rect x="82" y="130" width="76" height="10" rx="4" class="slot" />
          </svg>
        </section>

        <section class="intro text-center">
          <h2 class="text-lg! mb-2!">{{ i18n.t({ th: 'ยังไม่ได้ผูกตู้กับบัญชีนี้', en: 'No mailbox linked to this account' }) }}</h2>
          <p class="muted max-w-[34ch] mx-auto leading-[1.55]">{{ i18n.t({ th: 'ผูกตู้ครั้งเดียว แล้วจะรู้ทันทีเมื่อเจ้าหน้าที่มาตรวจ มีของมาส่ง และกด SOS ขอความช่วยเหลือได้', en: 'Link it once to know right away when an officer checks in or a parcel arrives — and to send SOS' }) }}</p>
        </section>

        <ol class="steps text-start list-none m-0 px-4 py-2 rounded-card bg-surface [box-shadow:var(--shadow)]">
          <li class="flex items-center gap-4 py-3 not-first:border-t not-first:border-line [&>span:last-child]:flex [&>span:last-child]:flex-col [&>span:last-child]:gap-0.5 [&_small]:text-text-muted [&_small]:text-sm">
            <span class="num">1</span>
            <span><strong>{{ i18n.t({ th: 'เปิดฝาตู้', en: 'Open the mailbox' }) }}</strong><small>{{ i18n.t({ th: 'QR เปิดใช้ตู้ติดอยู่ด้านใน', en: 'The activation QR is inside' }) }}</small></span>
          </li>
          <li class="flex items-center gap-4 py-3 not-first:border-t not-first:border-line [&>span:last-child]:flex [&>span:last-child]:flex-col [&>span:last-child]:gap-0.5 [&_small]:text-text-muted [&_small]:text-sm">
            <span class="num">2</span>
            <span><strong>{{ i18n.t({ th: 'สแกน QR เปิดใช้ตู้', en: 'Scan the activation QR' }) }}</strong><small>{{ i18n.t({ th: 'หรือพิมพ์รหัส 8 ตัวใต้ QR', en: 'or type the 8-character code below it' }) }}</small></span>
          </li>
          <li class="flex items-center gap-4 py-3 not-first:border-t not-first:border-line [&>span:last-child]:flex [&>span:last-child]:flex-col [&>span:last-child]:gap-0.5 [&_small]:text-text-muted [&_small]:text-sm">
            <span class="num">3</span>
            <span><strong>{{ i18n.t({ th: 'ตั้งชื่อตู้', en: 'Name your mailbox' }) }}</strong><small>{{ i18n.t({ th: 'เช่น ตู้หน้าบ้าน — พร้อมใช้งานทันที', en: 'e.g. Front gate — ready to use' }) }}</small></span>
          </li>
        </ol>

        <div class="stack push-end">
          <a class="btn big" [routerLink]="url('A07')">
            <app-icon name="scan" [size]="20" />
            {{ i18n.t({ th: 'ผูกตู้ตอนนี้', en: 'Link my mailbox' }) }}
          </a>
          <p class="muted small center">{{ i18n.t({ th: 'ไม่พบ QR ในตู้? ติดต่อผู้ติดตั้งหรือผู้ดูแลระบบ', en: 'No QR inside? Contact your installer or the admin' }) }}</p>
        </div>
      </div>
    } @else if (!b() && !error()) {
      <app-page-header [title]="i18n.t({ th: 'หน้าหลัก', en: 'Home' })" />
      <div class="stack page">
        <app-loading-rows [rows]="4" [label]="i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' })" />
      </div>
    } @else if (b(); as b) {
      <app-page-header
        [caption]="i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) + b.house_no + (b.name ? ' · ' + b.name : '')"
        [title]="i18n.t({ th: 'ตู้หน้าบ้าน', en: 'Your mailbox' })"
        [bell]="url('H14')"
      />

      <div class="stack page">
        <!-- แถบบรรทัดเดียวแบบหน้าเจ้าหน้าที่ · เจ้าของบ้านกดปิดไว้ก่อนได้ (จำต่อเครื่อง) -->
        <app-push-status [compact]="true" [dismissible]="true" deviceLabel="owner" />
        @if (boxes().length > 1) {
          <app-box-picker [boxes]="boxes()" [value]="b.id" (pick)="select($event)" />
        }
        <ng-template #tSos let-b>
          @let s = b.open_sos!;
          <a class="card sos-open text-sos-fg! items-center gap-[12px]" [routerLink]="url(s.status === 'accepted' ? 'H11' : 'H09')" [queryParams]="{ id: s.id }">
            <app-icon name="alert" [size]="18" />
            <strong class="grow">{{ s.status === 'accepted' ? i18n.t({ th: 'มีเจ้าหน้าที่รับ SOS แล้ว', en: 'An officer took your SOS' }) : i18n.t({ th: 'SOS ของคุณยังเปิดอยู่', en: 'Your SOS is still open' }) }}</strong>
            <span>{{ i18n.t({ th: 'เปิด', en: 'Open' }) }}</span>
          </a>
        </ng-template>
        <ng-template #tOffline let-b>
          <section class="card hero-m" role="status">
            <div class="top"><span class="chip danger"><span class="dot" aria-hidden="true"></span>{{ i18n.t({ th: 'ตู้ไม่ออนไลน์', en: 'Mailbox offline' }) }}</span></div>
            <h2>{{ i18n.t({ th: 'ตู้ขาดการติดต่อ', en: 'The mailbox is not responding' }) }}</h2>
            <span class="small text-text-muted">{{ i18n.t({ th: 'ช่วงนี้เจ้าหน้าที่ตรวจตู้ไม่ได้ ลองดูว่าไฟบ้านหรือ Wi-Fi ปกติไหม', en: 'Officers cannot check the mailbox right now — check the power and Wi-Fi' }) }}</span>
            <div class="two">
              <a class="btn secondary" [routerLink]="url('H13-b')" [queryParams]="{ box: b.id }">
                <app-icon name="wifi" [size]="20" />{{ i18n.t({ th: 'เปลี่ยน Wi-Fi', en: 'Change Wi-Fi' }) }}
              </a>
              <a class="btn secondary" [routerLink]="url('H13-c')" [queryParams]="{ box: b.id }">
                <app-icon name="wrench" [size]="20" />{{ i18n.t({ th: 'แจ้งช่าง', en: 'Request a technician' }) }}
              </a>
            </div>
            <a class="link-row" [routerLink]="url('H12-d')" [queryParams]="{ box: b.id }">{{ i18n.t({ th: 'ดูวิธีแก้ที่พบบ่อย', en: 'See the common fixes' }) }}<app-icon name="chevronRight" [size]="16" /></a>
          </section>
        </ng-template>
        <ng-template #tQr let-b>
          <section class="card warn-card bg-warn-bg! text-warn stack">
            <span class="todo-kicker">{{ i18n.t({ th: 'ต้องทำ 1 อย่าง', en: '1 thing to do' }) }}</span>
            <strong>{{ i18n.t({ th: 'QR หน้าตู้ชำรุด · สลับเป็นใบสำรอง', en: 'Front QR is damaged · swap in the backup' }) }}</strong>
            <span class="small">{{ i18n.t({ th: 'นำ QR สำรองที่เก็บด้านในมาติดหน้าตู้ แล้วกดยืนยัน ระบบจะปิด QR ใบเก่าและออกใบสำรองใหม่ให้ผู้ดูแลระบบจัดส่ง', en: 'Move the backup QR inside the box to the front, then confirm. The old QR will be disabled and a replacement backup issued.' }) }}</span>
            <button type="button" class="btn secondary" [disabled]="confirmingQr()" (click)="confirmBackup(b.id)">
              {{ confirmingQr() ? i18n.t({ th: 'กำลังบันทึก…', en: 'Saving…' }) : i18n.t({ th: 'ติด QR สำรองแล้ว', en: 'Backup QR is in place' }) }}
            </button>
          </section>
        </ng-template>
        <ng-template #tNoOfficer let-b>
          <section class="card warn-card bg-warn-bg! text-warn stack">
            <strong>{{ i18n.t({ th: 'ยังไม่มีเจ้าหน้าที่ดูแลบ้านนี้', en: 'No officer covers this house yet' }) }}</strong>
            <span class="small">{{ i18n.t({ th: 'รอหน่วยงานขอเพิ่มบ้านเข้าโซน — เมื่อมีคำขอจะขึ้นที่นี่ให้กดยอมรับ · ระหว่างนี้กด SOS ระบบจะบอกให้โทร 191 / 1669 ทันที', en: 'Waiting for an agency to add your house to a zone — the request will show here for you to accept · until then SOS tells you to call 191 / 1669' }) }}</span>
            <!-- ทุกโหมด: โหมดง่ายไม่มีทางอื่นไปหาหน่วยงานเอง -->
            <a class="btn secondary" [routerLink]="url('H16')">{{ i18n.t({ th: 'หาหน่วยงานใกล้บ้าน', en: 'Find agencies near you' }) }}</a>
          </section>
        </ng-template>
        <!-- ภาพตู้แสดงสถานะบนตัวตู้: คลื่น Wi-Fi ชัด = ออนไลน์ · จาง = พัก/ปิดบริการ (ตู้จริงไม่มีไฟ LED) -->
        <ng-template #tUnit let-b let-size="size">
          <svg viewBox="40 4 160 160" class="art unit" [class.lg]="size === 'lg'" aria-hidden="true">
            <rect x="72" y="8" width="96" height="16" rx="7" class="solar" />
            <rect x="46" y="18" width="148" height="140" rx="20" class="frame" />
            <rect x="56" y="54" width="128" height="94" rx="10" class="panel" />
            <circle cx="76" cy="36" r="8.5" class="lens" />
            <circle cx="76" cy="36" r="4.5" class="lens-in" />
            <g class="wifi" [class.dim]="b.status !== 'online'">
              <path d="M158.3 30.3a8 8 0 0 1 11.4 0" />
              <path d="M152.7 24.7a16 16 0 0 1 22.6 0" />
              <circle cx="164" cy="38" r="3" />
            </g>
            <g class="qr" transform="translate(94 64)">
              <rect width="52" height="52" rx="8" class="qr-bg" />
              <path transform="translate(9 9)" d="M0 0h13v13H0zM21 0h13v13H21zM0 21h13v13H0zM22 22h5v5h-5zM29 22h5v5h-5zM22 29h5v5h-5zM29 29h5v5h-5z" class="qr-ink" />
            </g>
            <rect x="82" y="130" width="76" height="10" rx="4" class="slot" />
          </svg>
        </ng-template>
        <!-- คำขอเข้าโซน (เดิมมีเฉพาะ H13) — ไม่ยอมรับ = บ้านไม่เข้าโซน ไม่มีใครมาตรวจ จึงต้องเห็นที่หน้าหลัก -->
        <ng-template #tZone let-b>
          @for (r of zoneRequestsFor(b); track r.id) {
            <section class="card stack zone-req" role="status">
              <strong>{{ i18n.t({ th: 'หน่วยงานขอดูแลบ้านของคุณ', en: 'An agency asks to cover your house' }) }}</strong>
              <span>{{ r.agency.name }} · {{ i18n.t({ th: 'โซน ', en: 'zone ' }) }}{{ r.zone_name }}</span>
              <span class="muted small">{{ i18n.t({ th: 'ถ้ายอมรับ เจ้าหน้าที่ของหน่วยงานนี้จะมาตรวจตู้ในเวลาตรวจ และได้รับ SOS ของบ้านนี้', en: 'If you accept, this agency’s officers will check your mailbox during patrol hours and receive your SOS' }) }}</span>
              <div class="two">
                <button type="button" class="btn secondary" [disabled]="deciding() === r.id" (click)="decideZone(r.id, false)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}</button>
                <button type="button" class="btn" [disabled]="deciding() === r.id" (click)="decideZone(r.id, true)">{{ i18n.t({ th: 'ยอมรับ', en: 'Accept' }) }}</button>
              </div>
            </section>
          }
        </ng-template>

        <!-- เรื่องเร่ง: แสดงใบเดียว (SOS ก่อนเสมอ → คำขอเข้าโซน → ตู้ออฟไลน์ → QR ชำรุด → ยังไม่มีเจ้าหน้าที่) ที่เหลือพับเป็น "มีอีก N เรื่อง" -->
        @let alerts = alertKeys(b);
        @if (alerts.length) {
          <ng-container *ngTemplateOutlet="{ sos: tSos, zone: tZone, offline: tOffline, qr: tQr, noOfficer: tNoOfficer }[alerts[0]]; context: { $implicit: b }" />
          @if (alerts.length > 1) {
            <button type="button" class="more-alerts flex items-center justify-between gap-[8px]" [attr.aria-expanded]="alertsOpen()" (click)="alertsOpen.set(!alertsOpen())">
              <span>
                {{ alertsOpen() ? i18n.t({ th: 'ซ่อนเรื่องอื่น', en: 'Hide the others' }) : i18n.t({ th: 'มีอีก ' + (alerts.length - 1) + ' เรื่อง', en: (alerts.length - 1) + ' more ' + (alerts.length - 1 === 1 ? 'issue' : 'issues') }) }}
                @if (!alertsOpen()) {
                  <small class="muted block block!">{{ alertNames(alerts.slice(1)) }}</small>
                }
              </span>
              <app-icon [name]="alertsOpen() ? 'chevronUp' : 'chevronDown'" [size]="18" />
            </button>
            @if (alertsOpen()) {
              @for (k of alerts.slice(1); track k) {
                <ng-container *ngTemplateOutlet="{ sos: tSos, zone: tZone, offline: tOffline, qr: tQr, noOfficer: tNoOfficer }[k]; context: { $implicit: b }" />
              }
            }
          }
        }

        @if (easy()) {
          <!-- H03-L โหมดง่ายตามต้นแบบ: การ์ดสถานะใหญ่ + แถวใหญ่ 2 แถว (ดูประวัติ / แจ้งเตือน)
               ตู้ offline มีการ์ดแดงด้านบนแล้ว — ไม่พูดซ้ำ แต่ยังแสดงแถวไปหน้าอื่น -->
          @if (b.status !== 'offline') {
            <section class="card easy-hero" role="status">
              <span class="status-ico xl" [class.done]="b.status === 'online' || b.status === 'sleeping'" [class.miss]="b.status === 'service_closed'" aria-hidden="true">
                <app-icon name="check" [size]="34" />
              </span>
              <strong>{{ easyBigTitle(b) }}</strong>
              <span class="easy-sub">
                {{ i18n.t({ th: 'วันนี้ตรวจแล้ว ', en: 'Checked today ' }) }}{{ todayChecks(b) }} {{ i18n.t({ th: 'ครั้ง', en: 'times' }) }}
              </span>
              <span class="easy-last-line">
                {{ i18n.t({ th: 'ล่าสุด ', en: 'Last ' }) }}{{ lastCheck(b) }}
              </span>
            </section>
          }
          <ul class="ios-group easy-rows list-none m-0 p-0">
            <li>
              <a class="row" [routerLink]="url('H12')">
                <span class="ico" aria-hidden="true"><app-icon name="list" [size]="22" /></span>
                <span class="grow">{{ i18n.t({ th: 'ดูประวัติ', en: 'See history' }) }}</span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            </li>
            <li>
              <a class="row" [routerLink]="url('H14')">
                <span class="ico" aria-hidden="true"><app-icon name="bell" [size]="22" /></span>
                <span class="grow">{{ i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' }) }}</span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            </li>
          </ul>
        } @else {
        <!-- H03 hero ตามต้นแบบ: ชิปสถานะ + จำนวนหน่วยงาน → "วันนี้ตรวจแล้ว N/M ช่วง" → segbar → meta -->
        @if (b.status !== 'offline') {
          <section class="card hero-m">
            <div class="top">
              <span class="chip" [class.ok]="b.status === 'online' || b.status === 'sleeping'" [class.warn]="b.status === 'service_closed'">
                <span class="dot" [class.warn]="b.status === 'service_closed'" aria-hidden="true"></span>{{ statusTitle(b) }}
              </span>
              @if (b.coverage.agency_names.length) {
                <span class="chip">{{ b.coverage.agency_names.length }} {{ i18n.t({ th: 'หน่วยงาน', en: 'agencies' }) }}</span>
              }
            </div>
            @if (windowStates(b).length) {
              <h2>
                {{ i18n.t({ th: 'วันนี้ตรวจแล้ว', en: 'Checked today' }) }}
                <span class="num">{{ windowsDone(b) }}</span>/{{ windowStates(b).length }}
                {{ i18n.t({ th: 'ช่วง', en: 'windows' }) }}
              </h2>
              <div class="segbar" aria-hidden="true">
                @for (w of windowStates(b); track w.start) {
                  <i [class.done]="w.state === 'done'" [class.now]="w.state === 'now'"></i>
                }
              </div>
              <div class="meta">
                <span>{{ i18n.t({ th: 'ล่าสุด ', en: 'Last ' }) }}{{ lastInspection(b) || '—' }}</span>
                @if (nextWindow(b); as nw) {
                  <span>{{ i18n.t({ th: 'ช่วงถัดไป ', en: 'Next ' }) }}{{ nw }}</span>
                }
              </div>
              <span class="sr-only">{{ windowSummary(b) }}</span>
            } @else {
              <h2>{{ i18n.t({ th: 'วันนี้ตรวจแล้ว', en: 'Checked today' }) }} <span class="num">{{ todayChecks(b) }}</span> {{ i18n.t({ th: 'ครั้ง', en: 'times' }) }}</h2>
              <div class="meta"><span>{{ i18n.t({ th: 'ล่าสุด ', en: 'Last ' }) }}{{ lastInspection(b) || '—' }}</span></div>
            }
          </section>
        }
        }

        <!-- tile สรุปแสดงทุกสถานะ (รวมตู้ออฟไลน์ ตามต้นแบบ H03-c) -->
        @if (!easy()) {
          <div class="tiles2">
            <div>
              <span>{{ i18n.t({ th: 'ติดต่อล่าสุด', en: 'Last contact' }) }}</span>
              <b>{{ b.last_seen_at ? lastSeenText(b.last_seen_at) : i18n.t({ th: 'รอข้อมูล', en: 'No data yet' }) }}</b>
            </div>
            <div>
              <span>{{ i18n.t({ th: 'ผู้ดูแล', en: 'Covered by' }) }}</span>
              <b>
                @if (b.coverage.agency_names.length) {
                  {{ b.coverage.agency_names.length }} {{ i18n.t({ th: 'หน่วยงาน', en: 'agencies' }) }}
                } @else {
                  <a class="text-brand-text! underline" [routerLink]="url('H16')">{{ i18n.t({ th: 'ยังไม่มี · หาหน่วยงาน', en: 'None · find one' }) }}</a>
                }
              </b>
            </div>
          </div>
          @if (b.status === 'offline') {
            <p class="m-foot">{{ i18n.t({ th: 'SOS ยังใช้ได้ตามปกติ เพราะส่งจากโทรศัพท์ ไม่ผ่านตู้', en: 'SOS still works — it is sent from your phone, not the mailbox' }) }}</p>
          }
        }

        @if (!easy()) {
        <!-- H03 "วันนี้" — กลุ่มรายการแบบ iOS ตามต้นแบบ + แถวไปหน้าประวัติ -->
        <div class="m-section">{{ i18n.t({ th: 'วันนี้', en: 'Today' }) }}</div>
        <ul class="ios-group list-none m-0 p-0">
          @if (!todayEvents(b).length) {
            <li class="row">
              <span class="ico" aria-hidden="true"><app-icon name="list" [size]="18" /></span>
              <span class="grow">{{ i18n.t({ th: 'ยังไม่มีเหตุการณ์วันนี้', en: 'No activity today yet' }) }}<span class="sub">{{ i18n.t({ th: 'เมื่อมีคนมาตรวจหรือมีของมาส่ง จะขึ้นที่นี่', en: 'Checks and deliveries will show here' }) }}</span></span>
            </li>
          } @else {
            @for (e of todayEvents(b); track e.id) {
              <li>
                <a class="row" [routerLink]="url(e.type === 'inspected' ? 'H12-b' : 'H12-c')" [queryParams]="{ id: e.id, box: b.id }">
                  @if (e.type === 'inspected') {
                    <span class="status-ico done" aria-hidden="true"><app-icon name="check" [size]="13" /></span>
                    <span class="grow">
                      <b class="font-strong!">{{ i18n.t({ th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer checked in' }) }}</b>
                      <span class="sub">{{ e.officer?.agency_name }} · {{ time(e.at) }}</span>
                    </span>
                  } @else {
                    <span class="ico" aria-hidden="true"><app-icon name="box" [size]="18" /></span>
                    <span class="grow">
                      <b class="font-strong!">{{ i18n.t({ th: 'มีของมาส่ง', en: 'Parcel delivered' }) }}</b>
                      <span class="sub">{{ time(e.at) }}</span>
                    </span>
                  }
                  <app-icon class="chev" name="chevronRight" [size]="16" />
                </a>
              </li>
            }
          }
          <li>
            <a class="row" [routerLink]="url('H12')">
              <span class="grow text-text-muted">{{ i18n.t({ th: 'ดูประวัติทั้งหมด', en: 'See all history' }) }}</span>
              <app-icon class="chev" name="chevronRight" [size]="16" />
            </a>
          </li>
        </ul>
        }
        @if (error()) {
          <p class="muted small center">{{ i18n.t({ th: 'อัปเดตไม่สำเร็จ · กำลังลองอีกครั้ง', en: 'Couldn’t refresh · retrying' }) }}</p>
        }
        @if (sosError()) {
          <section id="sos-error" class="card err stack" role="alert">
            <strong>{{ i18n.t({ th: 'ส่ง SOS ไม่สำเร็จ', en: 'Couldn’t send the SOS' }) }}</strong>
            <span class="small">{{ i18n.t({ th: 'โทรแจ้งเหตุเองทันที — เจ้าหน้าที่ยังไม่ได้รับแจ้ง', en: 'Call for help yourself now — officers have not been alerted' }) }}</span>
            <app-call-buttons [big]="true" />
          </section>
        }
      </div>

      <!-- D-25: ปุ่ม SOS ลอยในระยะนิ้วโป้งเหนือแท็บล่าง · กดค้าง 3 วิ + แถบเติม (ต้นแบบ H03) -->
      <div class="sos-dock">
        <p class="sos-hint" role="status">
          @if (tooShort()) {
            <span>{{ i18n.t({ th: 'ยังไม่ได้ส่ง SOS · กดค้างไว้ 3 วินาที', en: 'SOS not sent · hold for 3 seconds' }) }}</span>
          } @else if (holding()) {
            <span>{{ i18n.t({ th: 'ปล่อยนิ้วเพื่อยกเลิก · อีก ', en: 'Let go to cancel · ' }) }}{{ remaining() }}{{ i18n.t({ th: ' วินาที', en: ' s' }) }}</span>
          }
        </p>
        <button
          type="button"
          class="sos-hold"
          data-testid="sos-hold"
          [class.holding]="holding()"
          [class.sent]="sending()"
          [disabled]="sending()"
          (click)="assistiveClick($event)"
          (pointerdown)="startHold($event)"
          (pointerup)="releaseHold()"
          (pointerleave)="releaseHold()"
          (pointercancel)="releaseHold()"
          (keydown.enter)="startHold($event)"
          (keydown.space)="startHold($event)"
          (keyup.enter)="releaseHold()"
          (keyup.space)="releaseHold()"
          (contextmenu)="$event.preventDefault()"
        >
          <span class="fill" aria-hidden="true"></span>
          <span class="lbl">
            <app-icon name="alert" [size]="22" />
            <span>
              @if (sending()) {
                {{ i18n.t({ th: 'กำลังส่ง SOS…', en: 'Sending SOS…' }) }}
              } @else if (easy()) {
                {{ i18n.t({ th: 'SOS ขอความช่วยเหลือ', en: 'SOS — Get help' }) }}
              } @else if (holding()) {
                {{ i18n.t({ th: 'กดค้างต่อ… ', en: 'Keep holding… ' }) }}{{ remaining() }}{{ i18n.t({ th: ' วินาที', en: ' s' }) }}
              } @else {
                {{ i18n.t({ th: 'กดค้างไว้ 3 วินาที เพื่อส่ง SOS', en: 'Hold 3 seconds to send SOS' }) }}
              }
            </span>
          </span>
        </button>
      </div>

      @if (confirmSos()) {
        <!-- โหมดง่าย: แตะ 1 ครั้ง → ยืนยันอีกครั้ง (ไม่ต้องกดค้าง เหมาะกับผู้ที่มือไม่มั่นคง) -->
        <div class="hold confirm" role="alertdialog" aria-modal="true" aria-labelledby="sos-confirm-title" (keydown.escape)="cancelSos()" (keydown.tab)="trapConfirm($event)">
          <h2 id="sos-confirm-title">{{ i18n.t({ th: 'ส่ง SOS เลยไหม', en: 'Send SOS now?' }) }}</h2>
          <p class="small">{{ i18n.t({ th: 'เจ้าหน้าที่จะได้รับแจ้งทันที กดยืนยันเพื่อส่ง', en: 'Officers are alerted right away. Confirm to send.' }) }}</p>
          <button type="button" id="sos-confirm-send" class="btn sos" [disabled]="sending()" (click)="sendConfirmed()">
            {{ i18n.t({ th: 'ยืนยัน ส่ง SOS', en: 'Yes, send SOS' }) }}
          </button>
          <button type="button" class="btn secondary" (click)="cancelSos()">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
        </div>
      }
    } @else if (error()) {
      <div class="stack page">
        <p class="card err" role="alert">{{ i18n.t({ th: 'โหลดข้อมูลไม่สำเร็จ', en: 'Couldn’t load' }) }}</p>
        <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
      </div>
    } @else {
      <p class="muted center page">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
    }
  `,
  styleUrl: './owner-home.css',
  styles: `
    .sos-open {
      display: flex;
      background: var(--sos-bg);
      text-decoration: none;
    }
    .more-alerts {
      min-block-size: 44px;
      padding: 8px 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .warn-card {
      box-shadow: none;
    }
    .todo-kicker {
      font-size: var(--fs-sm);
      font-weight: 500;
      opacity: 0.85;
    }
    .err {
      background: var(--danger-bg);
      color: var(--sos);
      box-shadow: none;
    }
    .status-card {
      gap: 0;
      padding: 0;
      overflow: hidden;
    }
    /* ประวัติ: หัวข้อ · วัน · รายการ เว้นระยะเท่าเนื้อหาส่วนอื่นของหน้า */
    /* จุดสถานะ: เขียว = ปกติ · ส้ม = ต้องดู — สีอยู่ที่จุดเล็กเท่านั้น พื้นการ์ดเป็นกลาง */
    .dot {
      margin-inline-end: 8px;
      vertical-align: middle;
    }
    .dot.warn {
      background: var(--warn);
    }
    .hero-row {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 16px 16px 0;
    }
    .hero-row b {
      font-size: var(--fs-lg);
    }
    /* โครง hero ตามต้นแบบ: หัวเรื่องตัวเลขใหญ่ + บรรทัด meta */
    .hero-main {
      display: grid;
      gap: 6px;
      padding: 14px 16px 0;
    }
    .hero-main h2 {
      margin: 0;
      font-size: var(--fs-lg);
      font-weight: var(--fw-strong);
      line-height: 1.4;
    }
    .hero-main .num {
      font-size: var(--fs-2xl);
      font-weight: 600;
      line-height: 1;
      font-variant-numeric: tabular-nums;
    }
    .hero-main .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      color: var(--text-muted);
      font-size: var(--fs-sm);
    }
    .kpis {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 12px 16px 0;
    }
    .kpis:first-child {
      padding-block-start: 16px;
    }
    .kpis strong {
      font-size: var(--fs-lg);
      line-height: 1.4;
    }
    .kpis .foot {
      margin-block-start: 4px;
    }
    .k {
      font-size: var(--fs-sm);
    }
    .status-card .cover {
      display: flex;
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      align-self: stretch;
      margin-block-start: 12px;
      padding: 12px 16px;
      border-block-start: 1px solid var(--line);
    }
    /* ชื่อหน่วยงาน = ข้อความธรรมดาในกรอบเส้นบาง ไม่ใช่ปุ่ม */
    .agency-chip {
      font-size: var(--fs-sm);
    }
    .find {
      gap: 4px;
    }
    /* รางบันทึกเวร: เวลา · จุดบนเส้นตั้ง · เหตุการณ์ — จุดเขียว = เจ้าหน้าที่มาตรวจ */
    .row.log {
      display: grid;
      grid-template-columns: 4.5em 12px minmax(0, 1fr) auto;
      gap: 12px;
    }
    .chev {
      color: var(--text-muted);
    }
    .rail {
      position: relative;
      align-self: stretch;
      margin-block: -14px;
    }
    .rail::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: calc(50% - 0.5px);
      inline-size: 1px;
      background: color-mix(in srgb, var(--text-muted) 35%, transparent);
    }
    .rail::after {
      content: '';
      position: absolute;
      inset-block-start: calc(50% - 4px);
      inset-inline-start: calc(50% - 4px);
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      background: var(--text-muted);
      box-shadow: 0 0 0 4px var(--surface);
    }
    .rail.ok::after {
      background: var(--ok);
    }
    li:first-child > .row.log .rail::before {
      inset-block-start: 50%;
    }
    li:last-child > .row.log .rail::before {
      inset-block-end: 50%;
    }
    .when {
      font-family: 'JetBrains Mono', ui-monospace, Consolas, monospace;
      font-variant-numeric: tabular-nums;
      font-size: var(--fs-sm);
    }
    .day {
      margin: 8px 4px -4px;
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
      color: var(--text-muted);
    }
    .offline {
      /* ตู้ออนไลน์ไม่ได้ = ต้องดู ไม่ใช่เหตุฉุกเฉิน → วงขอบบางสีเตือนอ่อนครบทุกด้าน + ไอคอนสีเตือนที่หัวข้อ (แดงเก็บไว้ให้ SOS) */
      border: 0;
      box-shadow:
        inset 0 0 0 1px color-mix(in srgb, var(--warn) 55%, var(--line)),
        var(--shadow);
      .off-head {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }
      .off-head app-icon {
        color: var(--warn);
      }
      .checks {
        margin: 0;
        padding-inline-start: 20px;
        color: var(--text-muted);
      }
      .two {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }
      /* โหมดง่ายตัวอักษรใหญ่ — สองปุ่มเคียงกันทำให้คำถูกตัดกลาง ("Wi-/Fi") จึงเรียงแนวตั้ง */
      :host-context(:root[data-mode='easy']) & .two {
        grid-template-columns: 1fr;
      }
      .two > .btn {
        text-align: center;
      }
    }
    /* คำขอเข้าโซน = ต้องตัดสินใจ ไม่ใช่ปัญหา → ขอบสีแบรนด์แบบเดียวกับการ์ดใน H13 */
    .zone-req {
      border: 2px solid var(--brand);
      .two {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
      }
      :host-context(:root[data-mode='easy']) & .two {
        grid-template-columns: 1fr;
      }
      .two > .btn {
        text-align: center;
      }
    }
    .center {
      text-align: center;
    }
  `,
})
export class OwnerHome implements OnDestroy {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(OwnerApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(Toast);
  protected readonly url = screenUrl;
  /** เวลา 24 ชม. (รูปแบบกลาง A8) */
  protected readonly time = fmtTime;
  /** เวลาติดต่อล่าสุดแบบอ่านง่าย — ไม่ปล่อยเป็น “4320 นาทีที่แล้ว” */
  /** C7: ข้อความเวลาเดียวจบ — "11 นาทีที่แล้ว" ไม่แยก "ที่แล้ว" ไปอีกบรรทัด */
  protected lastSeenText(iso: string): string {
    const m = minutesAgo(iso) ?? 0;
    if (m < 1) return this.i18n.t({ th: 'เมื่อสักครู่', en: 'just now' });
    if (m < 60) return this.i18n.t({ th: `${m} นาทีที่แล้ว`, en: `${m} min ago` });
    const h = Math.floor(m / 60);
    if (h < 24) return this.i18n.t({ th: `${h} ชั่วโมงที่แล้ว`, en: `${h} h ago` });
    return this.i18n.t({ th: `${Math.floor(h / 24)} วันที่แล้ว`, en: `${Math.floor(h / 24)} d ago` });
  }
  /** ?box=BX-00042 เมื่อมีหลายตู้ (ไม่ใส่ = ตู้แรก) */
  readonly box = input<string>();
  protected readonly b = signal<BoxDetail | null>(null);
  protected readonly boxes = signal<BoxSummary[]>([]);
  /** ตู้ที่กำลังดูจริง (ไม่พึ่ง input ?box= อย่างเดียว — กันสถานะค้างหลังสลับตู้) */
  private readonly selected = signal<string | null>(null);
  private readonly remembered = inject(SelectedBox);
  /** คำขอที่เก่ากว่าห้ามเขียนทับคำขอใหม่ (สลับตู้เร็ว ๆ / รีเฟรชอัตโนมัติทับกัน) */
  private loadSeq = 0;
  protected readonly noBox = signal(false);
  /** หน้าหลักแบบง่าย: โหมดง่าย หรือผู้ใช้เปิด "หน้าหลักแบบเรียบง่าย" ไว้เดิม */
  protected readonly easy = computed(() => this.display.easyMode() || this.display.simpleHome());
  protected readonly error = signal(false);
  protected readonly sending = signal(false);
  protected readonly sosError = signal(false);
  protected readonly confirmingQr = signal(false);
  protected readonly alertsOpen = signal(false);
  private readonly confirm = inject(Confirm);

  /** ชื่อเรื่องที่พับอยู่ เช่น "ตู้ไม่ออนไลน์ · QR ชำรุด" */
  protected alertNames(keys: AlertKey[]): string {
    return keys.map((k) => this.i18n.t(HomeAlertNames[k])).join(' · ');
  }

  /** เรื่องเร่งของตู้นี้ เรียงจากเร่งสุด — SOS ที่ยังเปิดอยู่ขึ้นก่อนเสมอ */
  protected alertKeys(b: BoxDetail): AlertKey[] {
    const keys: AlertKey[] = [];
    const asked = this.zoneRequestsFor(b).length > 0;
    if (b.open_sos) keys.push('sos');
    if (asked) keys.push('zone');
    if (b.status === 'offline') keys.push('offline');
    if (b.qr_task) keys.push('qr');
    // มีคำขอรออยู่ = การ์ดคำขออธิบายแทนแล้ว ไม่ต้องขึ้น "ยังไม่มีเจ้าหน้าที่" ซ้ำ
    if (!b.coverage.has_officer && !asked) keys.push('noOfficer');
    return keys;
  }

  /** คำขอเข้าโซนที่รอเจ้าของยืนยัน (GET /me/zone-requests · api.md §4.6) */
  protected readonly zoneRequests = signal<ZoneRequest[]>([]);
  protected readonly deciding = signal<string | null>(null);
  protected zoneRequestsFor(b: BoxDetail): ZoneRequest[] {
    return this.zoneRequests().filter((r) => r.box.id === b.id);
  }

  private async loadZoneRequests(): Promise<void> {
    // โหลดไม่ได้ = คงค่าเดิมไว้ (ไม่ให้การ์ดหายวูบตอนเน็ตกระตุก) · หน้าตั้งค่ายังมีการ์ดเดียวกัน
    const list = await this.api.zoneRequests().catch(() => null);
    if (list) this.zoneRequests.set(list);
  }

  /** ยอมรับ / ปฏิเสธคำขอของหน่วยงาน — เหมือน H13 */
  protected async decideZone(id: string, accept: boolean): Promise<void> {
    if (this.deciding()) return;
    if (!accept) {
      const name = this.zoneRequests().find((r) => r.id === id)?.agency.name ?? '';
      const yes = await this.confirm.ask({
        title: { th: `ปฏิเสธคำขอของ ${name}?`, en: `Decline the request from ${name}?` },
        body: { th: 'บ้านของคุณจะไม่เข้าโซนนี้ เจ้าหน้าที่ของหน่วยงานนี้จะไม่มาตรวจตู้และไม่ได้รับ SOS ของบ้านนี้', en: 'Your house will not join this zone — its officers won’t check your mailbox or receive your SOS' },
        confirm: { th: 'ปฏิเสธ', en: 'Decline' },
        danger: true,
      });
      if (!yes) return;
    }
    this.deciding.set(id);
    try {
      await this.api.decideZoneRequest(id, accept);
      this.toast.show(accept ? { th: 'ยอมรับแล้ว', en: 'Accepted' } : { th: 'ปฏิเสธแล้ว', en: 'Declined' });
    } catch (err) {
      this.toast.show(
        apiError(err).code === 'AGENCY_SUSPENDED'
          ? { th: 'หน่วยงานนี้ถูกระงับอยู่ ยังยอมรับไม่ได้', en: 'This agency is suspended — you can’t accept it yet' }
          : { th: 'ทำรายการไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t do that — check your connection and try again' },
      );
    } finally {
      this.deciding.set(null);
      await Promise.all([this.loadZoneRequests(), this.load()]);
    }
  }

  protected readonly holding = signal(false);
  protected readonly confirmSos = signal(false);
  private readonly heldMs = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;
  /** ปล่อยปุ่ม SOS ก่อนครบเวลา → บอกว่ายังไม่ได้ส่ง (กันเข้าใจผิดว่าส่งแล้ว) */
  protected readonly tooShort = signal(false);
  private hintTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly progress = computed(() => Math.min(1, this.heldMs() / (HOLD_SEC * 1000)));
  protected readonly remaining = computed(() => Math.max(1, HOLD_SEC - Math.floor(this.heldMs() / 1000)));

  constructor() {
    // อ่าน ?box= จาก snapshot ก่อน (constructor ยังไม่เห็น input ที่ผูกจาก router)
    // ไม่มี ?box= (มาจากแท็บล่าง) → ใช้ตู้ที่เลือกไว้ล่าสุด · ถ้าไม่อยู่ในบัญชี load() จะถอยไปตู้แรก
    const initial = this.route.snapshot.queryParamMap.get('box') ?? this.remembered.id();
    if (initial) this.selected.set(initial);
    // ลิงก์/ปุ่มย้อนกลับเปลี่ยน ?box= ระหว่างอยู่หน้านี้ → โหลดตู้ใหม่ให้ตรง
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const q = params.get('box');
      if (!q || q === this.selected()) return;
      this.selected.set(q);
      this.b.set(null);
      this.error.set(false);
      void this.load();
    });
    void this.load();
    liveRefresh(() => this.load(), REFRESH_MS);
  }

  async load(): Promise<void> {
    const seq = ++this.loadSeq;
    try {
      let id = this.selected() ?? this.box() ?? this.b()?.id;
      if (!id || !this.boxes().length) {
        const boxes = await this.api.boxes();
        if (seq !== this.loadSeq) return;
        if (!boxes.length) {
          this.noBox.set(true);
          return;
        }
        this.boxes.set(boxes);
        // id ที่จำไว้ไม่ใช่ตู้ของบัญชีนี้แล้ว (ตู้ถูกถอด) → ตู้แรก
        if (!id || (!this.route.snapshot.queryParamMap.get('box') && !boxes.some((x) => x.id === id))) id = boxes[0].id;
      }
      const [detail] = await Promise.all([this.api.box(id), this.loadZoneRequests()]);
      if (seq !== this.loadSeq) return;
      this.selected.set(detail.id);
      this.remembered.id.set(detail.id);
      this.b.set(detail);
      this.error.set(false);
    } catch {
      if (seq === this.loadSeq) this.error.set(true);
    }
  }

  /** สลับตู้ (เจ้าของมีหลายตู้) — จำใน ?box= ให้รีเฟรชแล้วยังอยู่ตู้เดิม */
  protected async select(id: string): Promise<void> {
    this.alertsOpen.set(false);
    if (id === (this.selected() ?? this.b()?.id)) return;
    this.selected.set(id);
    // ล้างข้อมูลตู้เดิมทันที — ไม่งั้นป้าย "ตู้ไม่ออนไลน์" ของตู้เก่าค้างระหว่างรอคำตอบ
    this.b.set(null);
    this.error.set(false);
    await this.router.navigate([], { queryParams: { box: id }, queryParamsHandling: 'merge', replaceUrl: true });
    await this.load();
  }

  protected async confirmBackup(boxId: string): Promise<void> {
    if (this.confirmingQr()) return;
    this.confirmingQr.set(true);
    try {
      await this.api.confirmQrBackupPlaced(boxId);
      await this.load();
    } catch {
      this.toast.show({ th: 'บันทึกไม่สำเร็จ — โหลดหน้าใหม่แล้วลองอีกครั้ง', en: 'Could not save — reload and try again' });
    } finally {
      this.confirmingQr.set(false);
    }
  }

  protected statusTitle(b: BoxDetail): string {
    if (b.status === 'offline') return this.i18n.t({ th: 'ตู้ไม่ออนไลน์', en: 'Mailbox offline' });
    if (b.status === 'service_closed') return this.i18n.t({ th: 'ตู้ปิดบริการอยู่', en: 'Mailbox not in service' });
    if (b.status === 'sleeping') return this.i18n.t({ th: 'ตู้พัก ปกติดี', en: 'Box resting · all good' });
    return this.i18n.t({ th: 'ตู้ออนไลน์ ปกติดี', en: 'Online · all good' });
  }

  /** HomeEasy ตามต้นแบบ: ประโยคสั้น ๆ บอกว่าบ้านปลอดภัยหรือไม่ */
  protected easyBigTitle(b: BoxDetail): string {
    if (b.status === 'service_closed') return this.i18n.t({ th: 'ตู้ปิดบริการอยู่', en: 'The mailbox is not in service' });
    if (b.status === 'sleeping') return this.i18n.t({ th: 'ปลอดภัย', en: 'All safe' });
    return this.i18n.t({ th: 'ปลอดภัย', en: 'All safe' });
  }

  /** HomeEasy: ประโยคใหญ่ที่บอกว่าบ้านปลอดภัยหรือไม่ */
  protected easyHeadline(b: BoxDetail): string {
    if (b.status === 'offline') return this.i18n.t({ th: 'ตู้ติดต่อไม่ได้', en: 'The mailbox is offline' });
    if (b.status === 'service_closed') return this.i18n.t({ th: 'ตู้ปิดบริการอยู่', en: 'The mailbox is not in service' });
    // ไม่มีคำขอรอ = การ์ดเรื่องเร่ง (noOfficer) บอกอยู่แล้ว ไม่พูดซ้ำในการ์ดตู้
    if (!b.coverage.has_officer && this.zoneRequestsFor(b).length > 0) return this.i18n.t({ th: 'ยังไม่มีเจ้าหน้าที่ดูแลบ้านนี้', en: 'No officer covers this home yet' });
    if (b.status === 'sleeping') return this.i18n.t({ th: 'ตู้พัก ปกติดี', en: 'Box resting · all good' });
    return this.i18n.t({ th: 'ตู้หน้าบ้านออนไลน์', en: 'Your mailbox is online' });
  }

  protected easySubtitle(b: BoxDetail): string {
    if (b.status === 'offline') {
      return this.i18n.t({ th: 'ตอนนี้ตรวจตู้และรับของไม่ได้ แต่ปุ่ม SOS ยังใช้ได้ตามปกติ', en: 'Checks and parcels cannot be recorded right now, but SOS still works' });
    }
    if (b.status === 'service_closed') {
      return this.i18n.t({ th: 'ติดต่อผู้ดูแลระบบหากต้องการเปิดใช้ตู้อีกครั้ง', en: 'Contact the admin if you want the mailbox back in service' });
    }
    if (!b.coverage.has_officer && this.zoneRequestsFor(b).length > 0) {
      return this.i18n.t({ th: 'กด SOS แล้วระบบจะบอกให้โทร 191 / 1669 ทันที', en: 'If you press SOS, the app will tell you to call 191 / 1669 right away' });
    }
    if (b.status === 'sleeping') {
      return this.i18n.t({ th: 'ตู้พักเพื่อประหยัดพลังงาน จะตื่นเองในช่วงตรวจถัดไป', en: 'Resting to save power — it wakes by itself for the next patrol' });
    }
    if (b.last_seen_at) {
      const t = this.lastSeenText(b.last_seen_at);
      return this.i18n.t({ th: 'ส่งสัญญาณล่าสุด ' + t, en: 'Last signal ' + t });
    }
    return this.i18n.t({ th: b.name + ' ทำงานปกติ', en: b.name + ' is working normally' });
  }



  /** โหมดปกติแสดง 4 รายการล่าสุด · โหมดละเอียดแสดงทั้งหมด */
  protected eventsFor(b: BoxDetail): BoxDetail['latest_events'] {
    return b.latest_events.slice(0, 4);
  }

  /** เวลาแบบมีวินาทีสำหรับโหมดละเอียด — รูปแบบกลาง (A8) */
  /** แบ่งเหตุการณ์ตามวัน (เวลาไทย): วันนี้ / เมื่อวาน / วันที่ */
  protected eventGroups(b: BoxDetail): { key: string; label: string; items: BoxDetail['latest_events'] }[] {
    const out: { key: string; label: string; items: BoxDetail['latest_events'] }[] = [];
    const now = new Date();
    const today = bkkDay(now);
    const yesterday = bkkDay(new Date(now.getTime() - 86_400_000));
    for (const e of this.eventsFor(b)) {
      const key = bkkDay(new Date(e.at));
      let g = out.find((x) => x.key === key);
      if (!g) {
        const label = key === today ? this.i18n.t({ th: 'วันนี้', en: 'Today' }) : key === yesterday ? this.i18n.t({ th: 'เมื่อวาน', en: 'Yesterday' }) : this.day(e.at);
        g = { key, label, items: [] };
        out.push(g);
      }
      g.items.push(e);
    }
    return out;
  }



  /** ข้อความเวลาตรวจล่าสุด หรือ '' ถ้ายังไม่เคยมี */
  protected lastInspection(b: BoxDetail): string {
    const at = b.last_inspected_at ?? b.latest_events.find((x) => x.type === 'inspected')?.at;
    return at ? fmtWhen(at, this.i18n.lang()) : '';
  }

  /** เวลาตรวจล่าสุดแบบอ่านง่าย (โหมดง่าย) */
  protected lastCheck(b: BoxDetail): string {
    const at = b.last_inspected_at ?? b.latest_events.find((x) => x.type === 'inspected')?.at;
    return at ? fmtWhen(at, this.i18n.lang()) : this.i18n.t({ th: 'ยังไม่มี', en: 'None yet' });
  }

  /** จำนวนครั้งที่ตรวจวันนี้ (จากเหตุการณ์ล่าสุดที่โหลดมา) */
  protected todayChecks(b: BoxDetail): number {
    const today = bkkDay();
    return b.latest_events.filter((e) => e.type === 'inspected' && bkkDay(new Date(e.at)) === today).length;
  }

  /** เหตุการณ์ของวันนี้ (เวลาไทย) — กลุ่ม "วันนี้" ตามต้นแบบ H03 */
  protected todayEvents(b: BoxDetail): BoxDetail['latest_events'] {
    const t = bkkDay();
    return b.latest_events.filter((e) => bkkDay(new Date(e.at)) === t);
  }

  /**
   * ช่วงตรวจของวันนี้ + สถานะแต่ละช่วง (done = มีการตรวจในช่วงนั้น · now = กำลังอยู่ในช่วง)
   * คำนวณจากเวลาจริงฝั่งเว็บ · ไม่มีช่วง = คืน [] เพื่อซ่อน segbar (ไม่ใส่เลขปลอม)
   */
  protected windowStates(b: BoxDetail): { start: string; end: string; state: 'done' | 'now' | 'todo' }[] {
    const today = bkkDay();
    const now = Date.now();
    const checks = this.todayEvents(b)
      .filter((e) => e.type === 'inspected')
      .map((e) => new Date(e.at).getTime());
    return (b.patrol?.windows ?? []).map(([start, end]) => {
      const from = bkkDateTime(today, start).getTime();
      const to = bkkDateTime(today, end).getTime();
      const done = checks.some((t) => t >= from && t <= to);
      const state: 'done' | 'now' | 'todo' = done ? 'done' : now >= from && now <= to ? 'now' : 'todo';
      return { start, end, state };
    });
  }

  protected windowsDone(b: BoxDetail): number {
    return this.windowStates(b).filter((w) => w.state === 'done').length;
  }

  /** ช่วงตรวจถัดไปของวันนี้ (ว่าง = ไม่มีแล้ว) */
  protected nextWindow(b: BoxDetail): string {
    const today = bkkDay();
    const now = Date.now();
    const next = (b.patrol?.windows ?? []).find(([start]) => bkkDateTime(today, start).getTime() > now);
    return next?.[0] ?? '';
  }

  /** สรุปให้โปรแกรมอ่านหน้าจอ (segbar เป็นภาพ) */
  protected windowSummary(b: BoxDetail): string {
    const list = this.windowStates(b);
    if (!list.length) return '';
    const done = this.windowsDone(b);
    const current = list.find((w) => w.state === 'now');
    return this.i18n.t({
      th: `วันนี้ตรวจแล้ว ${done} จาก ${list.length} ช่วง${current ? ` · กำลังอยู่ในช่วง ${current.start}–${current.end}` : ''}`,
      en: `Checked ${done} of ${list.length} windows today${current ? ` · current window ${current.start}–${current.end}` : ''}`,
    });
  }

  protected deliveriesToday(b: BoxDetail): number {
    if (typeof b.deliveries_today === 'number') return b.deliveries_today;
    const t = bkkDay();
    return b.latest_events.filter((x) => x.type !== 'inspected' && bkkDay(x.at) === t).length;
  }




  /** วันแบบอ่านเร็ว (วันนี้/เมื่อวาน/วันที่) — รูปแบบกลาง (A8) */
  protected day(iso: string): string {
    return fmtDay(iso, this.i18n.lang());
  }



  protected startHold(event: Event): void {
    event.preventDefault();
    if (this.timer || this.sending()) return; // ปุ่มคีย์บอร์ดค้างส่ง keydown ซ้ำ
    // โหมดง่าย: กดค้าง 3 วินาทียากสำหรับผู้สูงอายุ/มือไม่มั่นคง → แตะแล้วยืนยันอีกครั้ง
    if (this.easy()) {
      this.openSosConfirm();
      return;
    }
    // ล็อกการสัมผัสไว้กับปุ่ม: นิ้วเลื่อนเล็กน้อยก็ไม่ถูกนับว่าออกจากปุ่ม
    if (event instanceof PointerEvent) (event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId);
    this.tooShort.set(false);
    const started = Date.now();
    this.heldMs.set(0);
    this.holding.set(true);
    this.timer = setInterval(() => {
      this.heldMs.set(Date.now() - started);
      if (this.heldMs() >= HOLD_SEC * 1000) {
        this.stopHold();
        void this.sendSos();
      }
    }, 50);
  }

  /** ผู้ใช้ปล่อยเอง (ต่างจาก stopHold ที่ใช้ตอนครบเวลา/ออกจากหน้า) */
  protected releaseHold(): void {
    if (!this.holding()) return;
    this.stopHold();
    this.tooShort.set(true);
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => this.tooShort.set(false), 6000);
  }

  protected stopHold(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.holding.set(false);
  }

  /** โหมดง่าย: เปิดกล่องยืนยัน SOS แทนการกดค้าง 3 วินาที */
  private openSosConfirm(): void {
    this.confirmSos.set(true);
    setTimeout(() => document.getElementById('sos-confirm-send')?.focus(), 0);
  }

  /** กล่องยืนยัน SOS: กัก Tab ไว้ในกล่อง (Shift+Tab จากปุ่มแรก → ปุ่มสุดท้าย) */
  protected trapConfirm(event: Event): void {
    const e = event as KeyboardEvent;
    const root = (e.currentTarget as HTMLElement | null) ?? null;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea')).filter((el) => !el.hasAttribute('disabled'));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  protected cancelSos(): void {
    this.confirmSos.set(false);
    // คืนโฟกัสให้ปุ่ม SOS (คนใช้คีย์บอร์ด/โปรแกรมอ่านหน้าจอไม่หลงตำแหน่ง)
    setTimeout(() => document.querySelector<HTMLElement>('[data-testid="sos-hold"]')?.focus(), 0);
  }

  /**
   * โปรแกรมอ่านหน้าจอ (TalkBack/VoiceOver) กดค้างไม่ได้ — ส่งมาแค่ click ที่ detail = 0
   * จึงเปิดหน้ายืนยันแทน · การแตะ/คลิกจริงมี detail ≥ 1 และคีย์บอร์ดถูก preventDefault ตั้งแต่ keydown
   */
  protected assistiveClick(event: MouseEvent): void {
    if (event.detail !== 0 || this.sending()) return;
    this.stopHold();
    this.tooShort.set(false);
    this.openSosConfirm();
  }

  protected sendConfirmed(): void {
    this.confirmSos.set(false);
    void this.sendSos();
  }

  /** POST /sos → H09 รอเจ้าหน้าที่ · ไม่มีโซน → H08 โทรเอง · มีอยู่แล้ว → หน้าเดิม */
  private async sendSos(): Promise<void> {
    const b = this.b();
    if (!b) return;
    this.sending.set(true);
    this.sosError.set(false);
    try {
      const r = await this.api.startSos(b.id);
      if ('code' in r) void this.router.navigate([screenUrl('H08')], { queryParams: r.admin_alerted ? { alerted: 1 } : {} });
      else void this.router.navigate([screenUrl('H09')], { queryParams: { id: r.id } });
    } catch (err) {
      const e = apiError(err);
      const existing = e.body['sos'] as Sos | undefined;
      if (e.code === 'SOS_ALREADY_OPEN' && existing) {
        void this.router.navigate([screenUrl(existing.status === 'accepted' ? 'H11' : 'H09')], { queryParams: { id: existing.id } });
      } else {
        this.sosError.set(true);
        // การ์ด error อยู่ท้ายเนื้อหา — เลื่อนให้เห็นและมีปุ่มโทรทันที
        setTimeout(() => document.getElementById('sos-error')?.scrollIntoView({ block: 'center' }), 0);
      }
    } finally {
      this.sending.set(false);
    }
  }

  ngOnDestroy(): void {
    if (this.hintTimer) clearTimeout(this.hintTimer);
    this.stopHold();
  }
}

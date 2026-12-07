import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnDestroy, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { apiError } from '../core/api';
import { DisplaySettings } from '../core/display-settings';
import { I18n, type Tr } from '../core/i18n';
import { type BoxDetail, type BoxSummary, minutesAgo, OwnerApi, type Sos, type ZoneRequest } from '../core/owner-api';
import { bkkDay, fmtDay, fmtTime, fmtWhen, fmtWhenSec } from '../core/time';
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
        [title]="i18n.t({ th: 'หน้าหลัก', en: 'Home' })"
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
          <section class="card offline stack" role="status">
            <strong class="off-head"><app-icon name="alert" [size]="18" />{{ i18n.t({ th: 'ตู้ไม่ออนไลน์', en: 'Mailbox offline' }) }}</strong>
            <!-- C5: โหมดง่ายเหลือหัวข้อ + 1 ประโยค + ปุ่มเดียว · รายละเอียด/ปุ่ม Wi-Fi/ช่าง ไปอยู่ H12-d -->
            <!-- ใช้แบบสั้น (จอแรกต้องเห็นสถานะอื่นด้วย) · เช็กลิสต์/ปุ่ม Wi-Fi/ช่าง เต็ม ๆ อยู่ H12-d -->
              <span class="small">{{ i18n.t({ th: 'เจ้าหน้าที่จะตรวจตู้ไม่ได้จนกว่าตู้จะกลับมาออนไลน์', en: 'Officers cannot check the mailbox until it is back online' }) }}</span>
              <a class="btn secondary" [routerLink]="url('H12-d')" [queryParams]="{ box: b.id }">{{ i18n.t({ th: 'ดูวิธีแก้', en: 'See how to fix it' }) }}</a>
            
          </section>
        </ng-template>
        <ng-template #tQr let-b>
          <section class="card warn-card bg-warn-bg! text-warn stack">
            <strong>{{ i18n.t({ th: 'QR หน้าตู้ชำรุด', en: 'Front QR is damaged' }) }}</strong>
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
          <!-- H03-L โหมดง่าย: สถานะใหญ่ + เวลาตรวจล่าสุด + ปุ่มใหญ่ 2 ปุ่ม (ตาม HomeEasy)
               ตู้ offline มีการ์ดแดงด้านบนแล้ว — ไม่ต้องพูดซ้ำอีกใบ -->
          @if (b.status !== 'offline') {
            <section class="card easy-hero" role="status">
              <ng-container *ngTemplateOutlet="tUnit; context: { $implicit: b, size: 'lg' }" />
              <strong><span class="dot" [class.warn]="b.status === 'service_closed'" aria-hidden="true"></span>{{ easyHeadline(b) }}</strong>
              <span class="easy-sub text-md leading-[1.45] text-text-muted">{{ easySubtitle(b) }}</span>
            </section>
          }
          <section class="card easy-last">
            <span class="label">{{ i18n.t({ th: 'เจ้าหน้าที่มาตรวจล่าสุด', en: 'Last officer check' }) }}</span>
            <strong>{{ lastCheck(b) }}</strong>
          </section>
          <div class="easy-two">
            <a class="btn secondary easy-big" [routerLink]="url('H12')">
              <app-icon name="list" [size]="26" />
              <span>{{ i18n.t({ th: 'ดูประวัติ', en: 'See history' }) }}</span>
            </a>
            <a class="btn secondary easy-big" [routerLink]="url('H12')" [queryParams]="{ type: 'delivered' }">
              <app-icon name="box" [size]="26" />
              <span>{{ i18n.t({ th: 'ดูประวัติส่งของ', en: 'See deliveries' }) }}<small>{{ i18n.t({ th: 'วันนี้ ', en: 'Today: ' }) }}{{ deliveriesToday(b) }} {{ i18n.t({ th: 'ครั้ง', en: '' }) }}</small></span>
            </a>
          </div>
        } @else {
        <section class="card stack status-card" [class.off]="b.status === 'offline'">
          @if (b.status !== 'offline') {
            <div class="hero-row">
              <ng-container *ngTemplateOutlet="tUnit; context: { $implicit: b, size: 'sm' }" />
              <span class="hero-txt flex flex-col gap-[2px] flex-1 [min-inline-size:0]">
                <span class="k inline-flex items-center gap-[4px] text-text-muted">{{ i18n.t({ th: 'ตู้ของคุณ', en: 'Your mailbox' }) }}</span>
                <b><span class="dot" [class.warn]="b.status === 'service_closed'" aria-hidden="true"></span>{{ statusTitle(b) }}</b>
              </span>
            </div>
          }
          <div class="kpis easy-hide">
            <span class="k inline-flex items-center gap-[4px] text-text-muted">{{ i18n.t({ th: 'เจ้าหน้าที่มาตรวจตู้ล่าสุด', en: 'Last officer visit' }) }}</span>
            @if (lastInspection(b); as li) {
              <strong>{{ li }}</strong>
            } @else {
              <strong class="muted">{{ i18n.t({ th: 'ยังไม่มีเจ้าหน้าที่มาตรวจ', en: 'No officer visit yet' }) }}</strong>
            }
            @if (b.status !== 'sleeping' && b.last_seen_at) {
              <span class="k inline-flex items-center gap-[4px] text-text-muted foot">{{ i18n.t({ th: 'ตู้ส่งสัญญาณล่าสุด ', en: 'Mailbox last signal ' }) }}{{ lastSeenText(b.last_seen_at) }}</span>
            }
          </div>
          <div class="cover easy-hide">
            <span class="k inline-flex items-center gap-[4px] text-text-muted">{{ i18n.t({ th: 'หน่วยงานที่ดูแลบ้านนี้', en: 'Agencies covering this house' }) }}</span>
            @if (b.coverage.agency_names.length) {
              <span class="agency-chips flex flex-wrap gap-[8px]">
                @for (n of b.coverage.agency_names; track n) {
                  <span class="agency-chip [border:1px_solid_var(--line)]! p-[4px_12px] rounded-[var(--radius-sm)] text-text">{{ n }}</span>
                }
              </span>
            } @else {
              <a class="see-all find" [routerLink]="url('H16')">{{ i18n.t({ th: 'ยังไม่มี · ดูหน่วยงานใกล้บ้าน', en: 'None yet · find an agency' }) }}<app-icon name="chevronRight" [size]="18" /></a>
            }
          </div>
        </section>
        }

        @if (!easy()) {
        <div class="hist flex flex-col gap-[var(--gap)]">
        <div class="title-row flex items-baseline justify-between">
          <h2 class="section-title">{{ i18n.t({ th: 'ล่าสุดที่ตู้หน้าบ้าน', en: 'Latest at your mailbox' }) }}</h2>
          <a class="see-all" [routerLink]="url('H12')">{{ i18n.t({ th: 'ดูทั้งหมด', en: 'See all' }) }}</a>
        </div>
        @if (!b.latest_events.length) {
          <section class="empty flex flex-col items-center gap-0.5 px-4 py-5 border-[1.5px] border-dashed border-line rounded-card text-center">
            <strong>{{ i18n.t({ th: 'ยังไม่มีเหตุการณ์', en: 'No activity yet' }) }}</strong>
            <span class="muted small">{{ i18n.t({ th: 'การตรวจและการส่งของจะขึ้นที่นี่', en: 'Inspections and deliveries will show here' }) }}</span>
          </section>
        } @else {
          @for (g of eventGroups(b); track g.key) {
          <h3 class="day">{{ g.label }}</h3>
          <ul class="list">
            @for (e of g.items; track e.id) {
              <li>
               <a class="row log" [routerLink]="url(e.type === 'inspected' ? 'H12-b' : 'H12-c')" [queryParams]="{ id: e.id, box: b.id }">
                <span class="when whitespace-nowrap text-text-muted">{{ time(e.at) }}</span>
                <span class="rail" [class.ok]="e.type === 'inspected'" aria-hidden="true"></span>
                @if (e.type === 'inspected') {
                  <span class="grow">
                    <strong>{{ i18n.t({ th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer checked' }) }}</strong>
                    <span class="muted small block block!">{{ e.officer?.agency_name }} · {{ e.officer?.display_name }}</span>
                  </span>
                } @else {
                  <span class="grow">
                    <strong>{{ i18n.t({ th: 'มีของมาส่ง', en: 'Parcel delivered' }) }}</strong>
                    <span class="muted small block block!">{{ e.method === 'code' ? i18n.t({ th: 'ไรเดอร์พิมพ์รหัส', en: 'Rider typed the code' }) : i18n.t({ th: 'ไรเดอร์สแกน QR', en: 'Rider scanned the QR' }) }}</span>
                  </span>
                }
                <app-icon class="chev" name="chevronRight" [size]="16" />
               </a>
              </li>
            }
          </ul>
          }
        }
        </div>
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

      <div class="sos-bar" [class.holding]="holding()">
        <p class="sos-hint" role="status">
          @if (tooShort()) {
            <span>{{ i18n.t({ th: 'ยังไม่ได้ส่ง SOS · กดค้างไว้ 3 วินาที', en: 'SOS not sent · hold for 3 seconds' }) }}</span>
          }
        </p>
        <button
          type="button"
          class="btn big sos"
          data-testid="sos-hold"
          [class.simple-sos]="easy()"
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
          <span class="sos-ic" aria-hidden="true"><app-icon name="alert" [size]="28" /></span>
          <span class="sos-text">
            {{ sending() ? i18n.t({ th: 'กำลังส่ง SOS…', en: 'Sending SOS…' }) : i18n.t({ th: 'SOS ขอความช่วยเหลือ', en: 'SOS — Get help' }) }}
            <small>
              {{ easy() ? i18n.t({ th: 'แตะ แล้วยืนยันอีกครั้ง', en: 'Tap, then confirm' }) : (b.coverage.agency_names.length ? i18n.t({ th: 'กดค้าง 3 วินาที · แจ้งเจ้าหน้าที่ทันที', en: 'Hold 3 seconds · alerts officers at once' }) : i18n.t({ th: 'กดค้าง 3 วินาที · ระบบบอกเบอร์ฉุกเฉิน', en: 'Hold 3 seconds · shows emergency numbers' })) }}
              @if (b.status === 'offline') {
                <br />{{ i18n.t({ th: 'ใช้ได้แม้ตู้ไม่ออนไลน์', en: 'Works even if the mailbox is offline' }) }}
              }
            </small>
          </span>
        </button>
      </div>
      @if (holding()) {
        <!-- H03-e: นับถอยหลังระหว่างกดค้าง · ปล่อยก่อน = ยกเลิก -->
        <div class="hold" role="alert" aria-live="assertive">
          <p>{{ i18n.t({ th: 'กดค้างไว้ อย่าเพิ่งปล่อย', en: 'Keep holding' }) }}</p>
          <div class="ring" [style.--p]="progress()">
            <span>SOS</span>
            <strong>{{ remaining() }}</strong>
            <small>{{ i18n.t({ th: 'วินาที', en: 'sec' }) }}</small>
          </div>
          <p class="small">
            {{ i18n.t({ th: 'ครบ 3 วินาที ระบบจะส่ง SOS ทันที', en: 'At 3 seconds the SOS is sent' }) }}<br />
            {{ i18n.t({ th: 'ปล่อยนิ้วก่อน = ยกเลิก ไม่ส่ง', en: 'Let go before that = cancelled' }) }}
          </p>
        </div>
      }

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

  /** สถานะการชาร์จ (null = ตู้ไม่รายงาน) */
  protected chargingText(b: BoxDetail): string {
    if (!b.battery || b.battery.charging === null) return '—';
    return b.battery.charging ? this.i18n.t({ th: 'โซลาร์ · กำลังชาร์จ', en: 'Solar · charging' }) : this.i18n.t({ th: 'ไม่ได้ชาร์จ', en: 'Not charging' });
  }

  /** HomeAdv: นับการตรวจในรายการล่าสุด (ข้อมูลเท่าที่ API ส่งมา ไม่เดายอดทั้ง 7 วัน) */
  protected inspectedRecent(b: BoxDetail): number {
    return b.latest_events.filter((e) => e.type === 'inspected').length;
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

  protected timeSec(iso: string): string {
    return fmtWhenSec(iso, this.i18n.lang());
  }

  /** เวลาปัจจุบันของเวลาตรวจ (มีวินาที) */
  protected nowText(): string {
    return fmtTime(new Date(), true);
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

  protected deliveriesToday(b: BoxDetail): number {
    if (typeof b.deliveries_today === 'number') return b.deliveries_today;
    const t = bkkDay();
    return b.latest_events.filter((x) => x.type !== 'inspected' && bkkDay(x.at) === t).length;
  }

  protected windowsText(b: BoxDetail): string {
    return b.patrol.windows.map(([a, z]) => `${a}–${z}`).join(' · ');
  }

  /** แถบ 24 ชม.: ช่วงตรวจเป็นแถบเข้ม */
  protected stripWindows(b: BoxDetail): { left: number; width: number }[] {
    const m = (t: string) => {
      const [h, mm] = t.split(':').map(Number);
      return h * 60 + mm;
    };
    return b.patrol.windows.map(([a, z]) => ({ left: (m(a) / 1440) * 100, width: (Math.max(m(z) - m(a), 0) / 1440) * 100 }));
  }

  protected nowPct(): number {
    const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':').map(Number);
    return ((h * 60 + m) / 1440) * 100;
  }

  /** วันแบบอ่านเร็ว (วันนี้/เมื่อวาน/วันที่) — รูปแบบกลาง (A8) */
  protected day(iso: string): string {
    return fmtDay(iso, this.i18n.lang());
  }

  /** C6: แปลสถานะตู้ทุกค่าเป็นไทย/อังกฤษ (ไม่โชว์ค่าอังกฤษดิบ offline/idle) */
  protected statusText(s: BoxDetail['status']): string {
    const map: Record<BoxDetail['status'], { th: string; en: string }> = {
      online: { th: 'ออนไลน์', en: 'Online' },
      offline: { th: 'ไม่ออนไลน์', en: 'Offline' },
      sleeping: { th: 'ตู้พัก', en: 'Box resting' },
      service_closed: { th: 'ปิดให้บริการ', en: 'Service closed' },
      unbound: { th: 'ยังไม่ผูกบ้าน', en: 'Not linked to a house' },
    };
    return this.i18n.t(map[s]);
  }

  /** C6: แปลสถานะสุขภาพ QR */
  protected qrHealthText(h: string | undefined): string {
    if (!h) return this.i18n.t({ th: 'ปกติ', en: 'OK' });
    const map: Record<string, { th: string; en: string }> = {
      ok: { th: 'ปกติ', en: 'OK' },
      damaged: { th: 'ชำรุด', en: 'Damaged' },
      missing: { th: 'หาย', en: 'Missing' },
      pending: { th: 'รอดำเนินการ', en: 'Pending' },
    };
    return this.i18n.t(map[h] ?? { th: 'ต้องตรวจ', en: 'Needs a check' });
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

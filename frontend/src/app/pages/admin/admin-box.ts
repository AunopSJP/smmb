import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiConfig } from '../../core/api';
import { AdminApi, type AdminBoxDetail, type BoxConfigOverride } from '../../core/admin-api';
import { I18n, type Tr } from '../../core/i18n';
import { fmtWhen } from '../../core/time';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { BoxSetupQr } from '../../shared/box-setup-qr';
import { AdminBoxTechnician } from './admin-box-technician';
import { BoxTest } from '../../shared/box-test';
import { AdminBoxLiveView } from './admin-box-liveview';
import { AdminBoxPrintSheet, AdminPrintSize } from './admin-box-print-sheet';
import { Confirm } from '../../shared/confirm-dialog';
import { Icon, type IconName } from '../../shared/icon';
import { QrImage } from '../../shared/qr-image';
import { EmptyState } from '../../shared/state-view';
import { AdminBoxDiagnostics } from './admin-box-diagnostics';
import { AdminBoxFirmware } from './admin-box-firmware';
import { AdminBoxReports } from './admin-box-reports';
import { boxBadge, seenText, SLOT_LABEL } from './admin-box-shared';

@Component({
  selector: 'app-admin-box',
  imports: [RouterLink, QrImage, BoxTest, BoxSetupQr, Icon, EmptyState, AdminBoxFirmware, AdminBoxDiagnostics, AdminBoxReports, AdminBoxLiveView, AdminBoxPrintSheet, AdminBoxTechnician, AdminPrintSize],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (box(); as b) {
      @let badge = boxBadge(b, b.config.config.windows);
      <div class="mw-page" data-testid="admin-d04">
      <div class="mw-ph">
        <div>
          <h1 class="mono" data-testid="admin-box-title">{{ b.id }}</h1>
          <p>{{ b.bound ? (b.house_no + (b.name ? ' · ' + b.name : '')) : i18n.t({ th: 'ยังไม่ผูกบ้าน', en: 'Not bound to a house' }) }} · <span class="chip" [class.ok]="badge.tone === 'ok'" [class.warn]="badge.tone === 'warn'" [class.danger]="badge.tone === 'danger'">{{ i18n.t(badge.label) }}</span></p>
        </div>
        <div class="act">
          <button type="button" class="mw-btn" data-testid="admin-box-secret" (click)="showSecret()"><app-icon name="key" [size]="16" />{{ i18n.t({ th: 'ดูรหัสลับ', en: 'Show secret' }) }}</button>
          <a class="mw-btn" data-testid="admin-box-checklist" [routerLink]="url('T01')" [queryParams]="{ id: b.id }"><app-icon name="wrench" [size]="16" />{{ i18n.t({ th: 'เช็กลิสต์ติดตั้ง', en: 'Install checklist' }) }}</a>
          <button type="button" class="mw-btn primary" data-testid="admin-box-test" (click)="tab.set('test')"><app-icon name="camera" [size]="16" />{{ i18n.t({ th: 'ทดสอบปลุกตู้', en: 'Wake test' }) }}</button>
        </div>
      </div>
      <section class="kpis grid grid-cols-[repeat(2,minmax(0,1fr))] min-[900px]:grid-cols-[repeat(5,minmax(0,1fr))] gap-2.5 mt-2" [attr.aria-label]="i18n.t({ th: 'สรุปตู้', en: 'Box summary' })">
        <div class="kpi flex flex-col items-start gap-0.5 px-3.5 py-3 bg-surface border border-[var(--line-strong,var(--line))] rounded-control text-inherit [font:inherit] text-start min-w-0">
          <span class="text-sm font-semibold text-text-muted">{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</span>
          <span class="kpi-value text-lg font-strong leading-[1.3] wrap-break-word"><span class="chip whitespace-normal! max-w-full! leading-[1.35]! rounded-control!" [class.ok]="badge.tone === 'ok'" [class.warn]="badge.tone === 'warn'" [class.danger]="badge.tone === 'danger'">{{ i18n.t(badge.label) }}</span></span>
          <span class="kpi-hint text-xs text-text-muted">{{ i18n.t(seen(b.last_seen_at)) }}</span>
        </div>
        <button type="button" class="kpi flex flex-col items-start gap-0.5 px-3.5 py-3 bg-surface border border-[var(--line-strong,var(--line))] rounded-control text-inherit [font:inherit] text-start min-w-0 cursor-pointer hover:border-text" (click)="tab.set('settings')">
          <span class="text-sm font-semibold text-text-muted">{{ i18n.t({ th: 'บริการ', en: 'Service' }) }}</span>
          <span class="kpi-value text-lg font-strong leading-[1.3] wrap-break-word {{ !b.service_active ? 'text-sos' : '' }}">{{ b.service_active ? i18n.t({ th: 'เปิด', en: 'On' }) : i18n.t({ th: 'ปิด', en: 'Off' }) }}</span>
          <span class="kpi-hint text-xs text-text-muted">{{ i18n.t({ th: 'กดเพื่อเปลี่ยน', en: 'tap to change' }) }}</span>
        </button>
        <button type="button" class="kpi flex flex-col items-start gap-0.5 px-3.5 py-3 bg-surface border border-[var(--line-strong,var(--line))] rounded-control text-inherit [font:inherit] text-start min-w-0 cursor-pointer hover:border-text easy-hide" (click)="tab.set('firmware')">
          <span class="text-sm font-semibold text-text-muted">{{ i18n.t({ th: 'เฟิร์มแวร์', en: 'Firmware' }) }}</span>
          <span class="kpi-value text-lg font-strong leading-[1.3] wrap-break-word">{{ b.fw ?? '—' }}</span>
          <span class="kpi-hint text-xs text-text-muted" [class.warn-text]="b.fw_stuck">{{ b.fw_stuck ? i18n.t({ th: 'อัปเดตค้าง · กดดู', en: 'update stuck · tap' }) : b.fw_target ? i18n.t({ th: 'รออัปเดตเป็น ', en: 'updating to ' }) + b.fw_target : b.fw ? i18n.t({ th: 'กดเพื่ออัปเดต', en: 'tap to update' }) : i18n.t({ th: 'ยังไม่มีข้อมูล', en: 'No data yet' }) }}</span>
        </button>
        <div class="kpi flex flex-col items-start gap-0.5 px-3.5 py-3 bg-surface border border-[var(--line-strong,var(--line))] rounded-control text-inherit [font:inherit] text-start min-w-0 easy-hide">
          <span class="text-sm font-semibold text-text-muted">{{ i18n.t({ th: 'ค่าตั้งค่า', en: 'Config' }) }}</span>
          <span class="kpi-value text-lg font-strong leading-[1.3] wrap-break-word {{ !b.config.in_sync ? 'text-warn' : '' }}">{{ b.config.in_sync ? i18n.t({ th: 'ล่าสุด', en: 'Current' }) : i18n.t({ th: 'รอดึงค่า', en: 'Pending' }) }}</span>
          <span class="kpi-hint text-xs text-text-muted">{{ b.config.in_sync ? i18n.t({ th: 'ตู้มีค่าตั้งค่าล่าสุดแล้ว', en: 'the box has the latest settings' }) : i18n.t({ th: 'รอตู้ดึงค่าใหม่ตอนติดต่อรอบหน้า', en: 'it picks them up on its next contact' }) }}</span>
        </div>
      </section>

      <div class="tabs" role="tablist" [attr.aria-label]="i18n.t({ th: 'หมวดของตู้', en: 'Box sections' })">
        @for (t of tabs; track t.v) {
          <button type="button" role="tab" [attr.data-testid]="'admin-box-tab-' + t.v" [attr.aria-selected]="tab() === t.v" [class.on]="tab() === t.v" [class.easy-hide]="t.v === 'test' || t.v === 'firmware' || t.v === 'danger'" (click)="tab.set(t.v)">
            <app-icon [name]="t.icon" [size]="16" />{{ i18n.t(t.label) }}
          </button>
        }
      </div>

      <!-- โหมดง่าย (AdmBoxDetail_E): สรุปสถานะ + ปุ่มงานหลัก -->
      <section class="card easy-only flex flex-col items-start gap-2 mt-2">
        <strong class="text-xl leading-[1.35]">{{ b.bound ? b.house_no : i18n.t({ th: 'ยังไม่ผูกบ้าน', en: 'Not bound to a house' }) }}</strong>
        <span class="chip" [class.ok]="badge.tone === 'ok'" [class.warn]="badge.tone === 'warn'" [class.danger]="badge.tone === 'danger'">{{ i18n.t(badge.label) }}</span>
        <span class="text-base text-text-muted">{{ i18n.t({ th: 'เฟิร์มแวร์ ', en: 'Firmware ' }) }}{{ b.fw ?? '—' }}</span>
      </section>
      <div class="grid grid-cols-[minmax(0,1fr)] gap-2.5 easy-only">
        <button type="button" class="btn big" (click)="openPrint()">{{ i18n.t({ th: 'พิมพ์ QR', en: 'Print QR' }) }}</button>
        <button type="button" class="btn secondary big" (click)="tab.set('settings')">{{ i18n.t({ th: 'ตั้งค่า / เปิด-ปิดบริการ', en: 'Settings / service' }) }}</button>
      </div>

      @if (b.wifi_reset.status === 'pending' || b.wifi_reset.status === 'expired') {
        <div class="info-box" role="status">
          @if (b.wifi_reset.status === 'pending') {
            <strong>{{ i18n.t({ th: 'รอตู้รับคำสั่งลืม Wi-Fi', en: 'Waiting for the box to forget its Wi-Fi' }) }}</strong>
            <span class="small block">{{ i18n.t({ th: 'ตู้ต้องออนไลน์ถึงจะรับ (หมดอายุใน 24 ชั่วโมง) · รับแล้วตู้จะเปิด Wi-Fi ', en: 'The box must be online to take it (expires in 24 h) · then it opens the Wi-Fi ' }) }}<code class="text-sm break-all">{{ b.wifi_reset.ap_name }}</code></span>
            <button type="button" class="btn secondary fw-act" [disabled]="resetBusy()" (click)="cancelWifiReset()">{{ i18n.t({ th: 'ยกเลิกคำสั่ง', en: 'Cancel the request' }) }}</button>
          } @else {
            <strong class="warn-text">{{ i18n.t({ th: 'คำสั่งลืม Wi-Fi หมดอายุ — ไม่มีตู้รับภายใน 24 ชั่วโมง', en: 'The Wi-Fi reset expired — the box did not take it within 24 h' }) }}</strong>
            <button type="button" class="btn secondary fw-act" [disabled]="resetBusy()" (click)="requestWifiReset()">{{ i18n.t({ th: 'สั่งใหม่', en: 'Send again' }) }}</button>
          }
        </div>
      }

      <div class="stack flex-1 min-w-0">
        @if (tab() === 'overview') {
        <div class="mw-2" data-testid="admin-d04-overview">
          <div class="stack">
            <section class="mw-card">
              <div class="ch">
                <b>{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</b>
                <span class="chip" [class.ok]="badge.tone === 'ok'" [class.warn]="badge.tone === 'warn'" [class.danger]="badge.tone === 'danger'">{{ i18n.t(badge.label) }}</span>
              </div>
              <div class="cb">
                <dl class="mw-dl">
                  <dt>{{ i18n.t({ th: 'บ้าน', en: 'House' }) }}</dt>
                  <dd>{{ b.bound ? (b.house_no + (b.name ? ' · ' + b.name : '')) : i18n.t({ th: 'ยังไม่ผูก', en: 'not bound' }) }}</dd>
                  <dt>{{ i18n.t({ th: 'ติดต่อล่าสุด', en: 'Last seen' }) }}</dt>
                  <dd>{{ i18n.t(seen(b.last_seen_at)) }}</dd>
                  <dt>{{ i18n.t({ th: 'ถือ long-poll ล่าสุด', en: 'Last long-poll' }) }}</dt>
                  <dd>{{ i18n.t(seen(b.last_poll_at)) }}</dd>
                  <dt>{{ i18n.t({ th: 'เวลาตรวจ', en: 'Patrol hours' }) }}</dt>
                  <dd>{{ windows(b) }}</dd>
                  <dt>{{ i18n.t({ th: 'เฟิร์มแวร์', en: 'Firmware' }) }}</dt>
                  <dd class="mono">{{ b.fw ?? '—' }}</dd>
                  <dt>{{ i18n.t({ th: 'หลับนอกเวลาตรวจ', en: 'Sleep outside patrol' }) }}</dt>
                  <dd>{{ b.config.config.sleep_outside_window ? i18n.t({ th: 'เปิด (ค่ากลาง)', en: 'On (shared)' }) : i18n.t({ th: 'ปิด', en: 'Off' }) }}</dd>
                  <dt>config_ver</dt>
                  <dd class="mono">{{ b.config.box_config_ver ?? b.config.config_ver }}</dd>
                </dl>
              </div>
            </section>
            <app-admin-box-reports [box]="b" />
          </div>
          <div class="stack">
            <section class="mw-card" data-testid="admin-d04-qr">
              <div class="ch"><b>{{ i18n.t({ th: 'QR', en: 'QR' }) }}</b><span>{{ activeQr().length }}</span></div>
              <div class="cb">
                @for (q of activeQr(); track q.id) {
                  <div class="mw-li qr-row">
                    <span class="mini-qr"><app-qr-image [text]="q.url" level="H" [label]="i18n.t(slot(q.slot))" /></span>
                    <span class="grow">
                      <b>{{ i18n.t(slot(q.slot)) }}</b>
                      <small class="mono">{{ q.print_code }}</small>
                    </span>
                    <button type="button" class="mw-btn sm" (click)="tab.set('qr')">{{ i18n.t({ th: 'ดู', en: 'View' }) }}</button>
                  </div>
                } @empty {
                  <p class="muted small">{{ i18n.t({ th: 'ยังไม่มี QR ที่ใช้งานอยู่', en: 'No QR code in use yet' }) }}</p>
                }
              </div>
            </section>
            <app-admin-box-technician [box]="b" (changed)="reload()" />
          </div>
        </div>
        }
        @if (tab() === 'settings') {
        <section class="card">
          <details class="override group mt-1 mb-2 open:flex open:flex-col open:gap-[22px] easy-hide" open>
            <summary class="cursor-pointer font-strong pt-1 pb-2 group-open:pb-0">{{ i18n.t({ th: 'ตั้งค่าเฉพาะตู้นี้ (ทับค่ากลาง)', en: 'This box only (overrides the shared settings)' }) }}</summary>
            <p class="muted small">{{ i18n.t({ th: 'เว้นว่าง = ใช้ค่ากลาง · เช่น ตู้สัญญาณแย่ให้ long-poll สั้นลง', en: 'Leave blank to use the shared value · e.g. shorten long-poll for a weak-signal box' }) }}</p>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'เวลารายงานรายวัน', en: 'Daily report time' }) }} · {{ b.config.config.report_at }}</span>
              <input type="text" inputmode="numeric" autocomplete="off" maxlength="5" pattern="[0-2][0-9]:[0-5][0-9]" placeholder="HH:mm" [value]="ovReport()" (input)="ovReport.set($any($event.target).value)" />
            </label>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'เวลาสแกน QR ต่อครั้ง (วินาที 10–60)', en: 'QR scan time per try (s, 10–60)' }) }} · {{ b.config.config.scan_timeout_s }}</span>
              <input inputmode="numeric" [value]="ovScan()" (input)="ovScan.set($any($event.target).value)" />
            </label>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'ลองสแกนได้กี่ครั้ง (1–5)', en: 'Scan attempts (1–5)' }) }} · {{ b.config.config.max_attempts }}</span>
              <input inputmode="numeric" [value]="ovAttempts()" (input)="ovAttempts.set($any($event.target).value)" />
            </label>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'รอ long-poll ต่อรอบ (วินาที 20–55)', en: 'Long-poll wait (s, 20–55)' }) }} · {{ b.config.config.longpoll_wait_s }}</span>
              <input inputmode="numeric" [value]="ovLongpoll()" (input)="ovLongpoll.set($any($event.target).value)" />
            </label>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'เปิดไฟแฟลชเมื่อมืด', en: 'Flash when dark' }) }} · {{ b.config.config.flash_when_dark ? i18n.t({ th: 'เปิด', en: 'on' }) : i18n.t({ th: 'ปิด', en: 'off' }) }}</span>
              <select [value]="ovFlash()" (change)="ovFlash.set($any($event.target).value)">
                <option value="">{{ i18n.t({ th: 'ใช้ค่ากลาง', en: 'Shared value' }) }}</option>
                <option value="on">{{ i18n.t({ th: 'เปิด', en: 'On' }) }}</option>
                <option value="off">{{ i18n.t({ th: 'ปิด', en: 'Off' }) }}</option>
              </select>
            </label>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'ประหยัดไฟ Wi-Fi ของตู้', en: 'Wi-Fi power saving' }) }} · {{ b.config.config['wifi_power_save'] ? i18n.t({ th: 'เปิด', en: 'on' }) : i18n.t({ th: 'ปิด', en: 'off' }) }}</span>
              <select [value]="ovPs()" (change)="ovPs.set($any($event.target).value)">
                <option value="">{{ i18n.t({ th: 'ใช้ค่ากลาง (ปิด · เฟิร์มแวร์ 0.2.16+ ตู้ตัดสินเองตามสัญญาณ)', en: 'Shared value (off · firmware 0.2.16+ decides by signal strength)' }) }}</option>
                <option value="on">{{ i18n.t({ th: 'เปิด — บังคับเปิดเสมอ (กินไฟน้อยลงมาก · ใช้กับตู้ที่สัญญาณ Wi-Fi ดี)', en: 'On — always on (much lower power · for boxes with a good Wi-Fi signal)' }) }}</option>
                <option value="off">{{ i18n.t({ th: 'ปิด — ตู้ที่สัญญาณอ่อน (เสถียรกว่า)', en: 'Off — boxes with a weak signal (more stable)' }) }}</option>
              </select>
              <small>{{ i18n.t({ th: 'ตู้ยังตื่นทันทีเมื่อสแกน · ถ้าเปิดแล้วตู้หลุดออนไลน์บ่อย ให้ปิด', en: 'The box still wakes on a scan · turn it off if the box drops offline' }) }}</small>
            </label>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'หลับลึกนอกเวลาตรวจ', en: 'Deep sleep outside patrol hours' }) }} · {{ b.config.config['sleep_outside_window'] ? i18n.t({ th: 'เปิด', en: 'on' }) : i18n.t({ th: 'ปิด', en: 'off' }) }}</span>
              <select [value]="ovSleep()" (change)="ovSleep.set($any($event.target).value)">
                <option value="">{{ i18n.t({ th: 'ใช้ค่ากลาง (เปิด · ตู้หลับนอกเวลาตรวจ)', en: 'Shared value (on · box sleeps outside patrol hours)' }) }}</option>
                <option value="on">{{ i18n.t({ th: 'เปิด — ปิด Wi-Fi นอกเวลาตรวจ ตื่นก่อนเริ่มตรวจ 2 นาที (กินไฟน้อยลงมาก)', en: 'On — Wi-Fi off outside patrol hours, wakes 2 min before (much lower power)' }) }}</option>
                <option value="off">{{ i18n.t({ th: 'ปิด — ตื่นตลอดเวลา (เดโม/ทดสอบ · กินไฟ ~0.3 A)', en: 'Off — always awake (demo/testing · ~0.3 A)' }) }}</option>
              </select>
              <small>{{ i18n.t({ th: 'นอกเวลาตรวจตู้จะไม่รับคำสั่งจากหน้านี้ (เสียง/สแตนบาย/ตั้งค่า) จนกว่าจะตื่นรอบถัดไป · เปิดเครื่องใหม่ตื่น 5 นาทีให้ช่างทดสอบ · ตู้ตื่นเป็นช่วง ๆ เพื่อซิงก์นาฬิกา · ตู้รับค่านี้ตอนตื่นรอบถัดไป', en: 'Outside patrol hours the box ignores commands from this page (beep/standby/config) until its next wake-up · a fresh power-on stays awake 5 min for the installer · it wakes now and then to sync its clock · the box applies this on its next wake-up' }) }}</small>
            </label>
            <label class="field flex! flex-col! gap-2!">
              <span class="font-semibold">{{ i18n.t({ th: 'เพดานเวลาตรวจรวมต่อวัน (ชม.)', en: 'Patrol hours limit per day (h)' }) }}</span>
              <input type="number" inputmode="numeric" min="1" max="24" [value]="ovPatrol()" (input)="ovPatrol.set($any($event.target).value)" [placeholder]="i18n.t({ th: 'ว่าง = ค่ากลางของระบบ', en: 'empty = system default' })" />
              <small>{{ i18n.t({ th: 'หัวหน้าตั้งเวลาตรวจ/เพิ่มบ้านเข้าโซนไม่ได้ถ้าทำให้ตู้นี้ตรวจรวมเกินเพดาน (ตู้ตื่นกินไฟมาก) · ตู้เดโมที่ต้องตื่นทั้งวันขยายเป็น 24', en: 'Heads cannot set patrol hours or add this house to a zone if the box would exceed this limit (an awake box uses a lot of power) · demo boxes that must stay awake can be raised to 24' }) }}</small>
            </label>
            @if (ovError(); as e) {
              <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
            }
            <button type="button" class="btn" [disabled]="savingOverride()" (click)="saveOverride()">{{ i18n.t({ th: 'บันทึกค่าเฉพาะตู้', en: 'Save box settings' }) }}</button>
          </details>
          <p class="muted small easy-hide">{{ i18n.t({ th: 'คืนค่าการตั้งค่าเฉพาะตู้นี้ เช่น เวลารายงาน การอ่าน QR และ long-poll ให้ใช้ค่ากลาง · เวลาตรวจยังมาจากโซน', en: 'Restore this box’s report, QR scan, and long-poll settings to shared defaults · patrol hours still come from its zones' }) }}</p>
          <button type="button" class="btn secondary easy-hide" [disabled]="resettingConfig()" (click)="resetConfig()">
            {{ resettingConfig() ? i18n.t({ th: 'กำลังรีเซ็ต…', en: 'Resetting…' }) : i18n.t({ th: 'คืนค่าการตั้งค่าตู้นี้', en: 'Restore this box’s settings' }) }}
          </button>
        </section>

        <h2 class="section-title">{{ i18n.t({ th: 'การให้บริการ', en: 'Service' }) }}</h2>
        <section class="card stack">
          <div class="fw-now">
            <span class="muted">{{ i18n.t({ th: 'สถานะบริการ', en: 'Service status' }) }}</span>
            <span class="chip" [class.ok]="b.service_active" [class.danger]="!b.service_active">
              {{ b.service_active ? i18n.t({ th: 'เปิดบริการ', en: 'In service' }) : i18n.t({ th: 'ปิดบริการ', en: 'Switched off' }) }}
            </span>
          </div>
          @if (!b.service_active && b.service_reason) {
            <p class="small">{{ i18n.t({ th: 'เหตุผล: ', en: 'Reason: ' }) }}{{ b.service_reason }}</p>
          }
          @if (b.service_active) {
            <p class="muted small">{{ i18n.t({ th: 'ปิดแล้วเจ้าหน้าที่ตรวจตู้นี้ไม่ได้ ไรเดอร์เห็นหน้า "ตู้ปิดบริการ" และเจ้าของบ้านได้รับแจ้งเตือน', en: 'Officers cannot check a switched-off box, riders see “out of service”, and the owner is notified' }) }}</p>
            <label class="field">
              <span>{{ i18n.t({ th: 'เหตุผล (ไม่บังคับ)', en: 'Reason (optional)' }) }}</span>
              <input maxlength="200" [value]="serviceReason()" (input)="serviceReason.set($any($event.target).value)" />
            </label>
            <button type="button" class="btn secondary danger-outline" [disabled]="serviceBusy()" (click)="setService(false)">
              {{ i18n.t({ th: 'ปิดบริการตู้นี้', en: 'Switch this box off' }) }}
            </button>
          } @else {
            <button type="button" class="btn" [disabled]="serviceBusy()" (click)="setService(true)">
              {{ i18n.t({ th: 'เปิดบริการตู้นี้อีกครั้ง', en: 'Switch this box back on' }) }}
            </button>
          }
        </section>

        }
        @if (tab() === 'danger') {
        <div class="easy-hide">
        @if (returned(); as r) {
          <section class="card stack border-ok! border-2!" role="status">
            <h2 class="section-title">{{ i18n.t({ th: 'คืนตู้เป็นตู้ใหม่แล้ว — ทำต่อที่หน้างานตามนี้', en: 'The box is back to “new” — finish on site' }) }}</h2>
            <ol class="m-0 ps-[22px] flex flex-col gap-2">
              @if (r.wifi_reset) {
                <li>{{ i18n.t({ th: 'รอให้ตู้ออนไลน์ แล้วตู้จะรับคำสั่งลืม Wi-Fi และเปิด Wi-Fi ', en: 'Wait for the box to be online — it takes the command and opens the Wi-Fi ' }) }}<code class="text-sm break-all">{{ r.ap_name }}</code> <span class="muted small">({{ i18n.t({ th: 'ดูสถานะที่แถบด้านบน', en: 'status is shown at the top' }) }})</span></li>
                <li>{{ i18n.t({ th: 'ต่อมือถือเข้า Wi-Fi นั้น แล้วตั้ง Wi-Fi บ้านใหม่ในหน้าตั้งค่าที่เปิดขึ้นเอง', en: 'Join that Wi-Fi with a phone and set the new home Wi-Fi on the page that opens' }) }}</li>
              } @else {
                <li>{{ i18n.t({ th: 'ตู้ยังใช้ Wi-Fi เดิมอยู่ — ถ้าต้องเปลี่ยน ให้กด "สั่งตู้ลืม Wi-Fi" ด้านล่าง', en: 'The box keeps its old Wi-Fi — press “Make the box forget its Wi-Fi” below if it must change' }) }}</li>
              }
              <li>{{ i18n.t({ th: 'พิมพ์ QR เปิดใช้ตู้ใบใหม่ (แท็บ "QR และบอร์ด") ให้เจ้าของคนใหม่', en: 'Print the new activation QR (tab “QR & board”) for the new owner' }) }}</li>
              <li>{{ i18n.t({ th: 'เจ้าของใหม่สมัคร/เข้าสู่ระบบแล้วสแกน QR เปิดใช้ตู้ และกรอกบ้านเลขที่', en: 'The new owner signs in, scans the activation QR and enters the house number' }) }}</li>
            </ol>
            <div class="flex flex-wrap gap-2.5">
              <button type="button" class="btn" (click)="tab.set('qr'); returned.set(null)">{{ i18n.t({ th: 'ไปพิมพ์ QR เปิดใช้ตู้', en: 'Go print the activation QR' }) }}</button>
              <button type="button" class="btn secondary" (click)="returned.set(null)">{{ i18n.t({ th: 'ปิด', en: 'Dismiss' }) }}</button>
            </div>
          </section>
        }

        @if (b.bound) {
          <h2 class="section-title">{{ i18n.t({ th: 'คืนตู้เป็นตู้ใหม่ (ขายบ้าน / ย้ายออก)', en: 'Return the box as new (house sold / moved out)' }) }}</h2>
          <section class="card stack">
            <p class="small"><strong>{{ i18n.t({ th: 'กดแล้วเกิดอะไรขึ้น', en: 'What happens' }) }}</strong></p>
            <ul class="m-0 ps-5 flex flex-col gap-1.5 text-base">
              <li>{{ i18n.t({ th: 'ตู้กลับเป็น "ยังไม่ผูก" — เจ้าของเดิมไม่เห็นตู้นี้อีกและได้รับแจ้งเตือน', en: 'The box becomes “not bound” — the old owner no longer sees it and is notified' }) }}</li>
              <li>{{ i18n.t({ th: 'ถอดออกจากทุกโซน · ล้างบ้านเลขที่ ชื่อ ย่าน · ล้างค่าที่ตั้งเฉพาะตู้ (ใช้ค่ากลาง)', en: 'Removed from every zone · house, name and area cleared · per-box settings cleared (shared values)' }) }}</li>
              <li>{{ i18n.t({ th: 'ออก QR เปิดใช้ตู้ใบใหม่ให้เจ้าของคนใหม่ (QR หน้าตู้ที่ติดอยู่ใช้ต่อได้) · ประวัติเก่ายังอยู่', en: 'A new activation QR is issued for the next owner (the front QR stickers keep working) · history is kept' }) }}</li>
              <li class="{{ !unbindResetWifi() ? 'opacity-[0.45] line-through' : '' }}">{{ i18n.t({ th: 'ตู้ลืม Wi-Fi และเปิดโหมดตั้งค่า (ตู้ต้องออนไลน์ถึงจะรับ · ยังจำรหัสตู้ ไม่ต้องต่อสาย)', en: 'The box forgets its Wi-Fi and opens setup mode (it must be online · it keeps its identity — no cable needed)' }) }}</li>
            </ul>
            <label class="field">
              <span>{{ i18n.t({ th: 'เหตุผล', en: 'Reason' }) }}</span>
              <input maxlength="200" [placeholder]="i18n.t({ th: 'เช่น ขายบ้าน', en: 'e.g. house sold' })" [value]="unbindReason()" (input)="unbindReason.set($any($event.target).value)" />
            </label>
            <label class="flex items-start gap-2.5 cursor-pointer">
              <input class="mt-1" type="checkbox" [checked]="unbindResetWifi()" (change)="unbindResetWifi.set($any($event.target).checked)" />
              <span>{{ i18n.t({ th: 'ให้ตู้ลืม Wi-Fi ด้วย (แนะนำ — เจ้าของใหม่ใช้ Wi-Fi ของตัวเอง)', en: 'Also make the box forget its Wi-Fi (recommended — the new owner uses their own)' }) }}</span>
            </label>
            <button type="button" class="btn danger" [disabled]="unbinding() || !unbindReason().trim()" (click)="unbind()">
              {{ unbinding() ? i18n.t({ th: 'กำลังทำรายการ…', en: 'Working…' }) : i18n.t({ th: 'คืนตู้เป็นตู้ใหม่', en: 'Return the box as new' }) }}
            </button>
          </section>
        } @else {
          <h2 class="section-title">{{ i18n.t({ th: 'ล้าง Wi-Fi ของตู้', en: 'Reset the box Wi-Fi' }) }}</h2>
          <section class="card stack">
            <p class="muted small">{{ i18n.t({ th: 'ตู้นี้ยังไม่ผูกเจ้าของ — สั่งให้ตู้ลืม Wi-Fi แล้วเปิดโหมดตั้งค่าได้ (ตู้ต้องออนไลน์ถึงจะรับ) ใช้เมื่อย้ายตู้ไปติดตั้งที่ใหม่', en: 'This box has no owner — make it forget its Wi-Fi and open setup mode (it must be online). Use it when moving the box to a new place.' }) }}</p>
            <button type="button" class="btn secondary danger-outline" [disabled]="resetBusy() || b.wifi_reset.status === 'pending'" (click)="requestWifiReset()">
              {{ i18n.t({ th: 'สั่งตู้ลืม Wi-Fi', en: 'Make the box forget its Wi-Fi' }) }}
            </button>
            @if (b.wifi_reset.status === 'done') {
              <p class="small">{{ i18n.t({ th: 'ครั้งล่าสุด: ตู้ล้าง Wi-Fi แล้ว ', en: 'Last time: the box cleared its Wi-Fi ' }) }}{{ fwDate(b.wifi_reset.done_at!) }}</p>
            }
          </section>
        }

        <!-- โหมดละเอียด: สิ่งที่ระบบจะทำจริง (ตาม AdmUnbind_A) — ใช้ข้อมูลที่มีจริงเท่านั้น -->
        </div>
        }
        @if (tab() === 'firmware') {
        <app-admin-box-firmware class="easy-hide" [box]="b" (changed)="reload()" />
        }
        @if (tab() === 'test') {
        <div class="easy-hide">
        <h2 class="section-title">{{ i18n.t({ th: 'ทดสอบปลุกตู้', en: 'Wake test' }) }}</h2>
        <app-box-test [boxId]="b.id" (finished)="reload()" />

        <app-admin-box-liveview [boxId]="b.id" />

        <app-admin-box-diagnostics [box]="b" (changed)="reload()" />
        </div>
        }
        @if (tab() === 'qr') {
        <h2 class="section-title">{{ i18n.t({ th: 'QR ที่ใช้งานอยู่', en: 'QR codes in use' }) }}</h2>
        <div class="qr-grid grid grid-cols-[repeat(auto-fill,minmax(min(100%,150px),1fr))] gap-2 min-w-0 [&>*]:min-w-0 [&_figure]:m-0! [&_figure]:p-2! [&_figure]:text-center [&_figure]:max-w-[240px] [&_app-qr-image]:bg-qr-bg">
          @for (q of activeQr(); track q.id) {
            <figure class="card">
              <app-qr-image [text]="q.url" level="H" [label]="i18n.t(slot(q.slot))" />
              <figcaption class="small">
                <strong>{{ i18n.t(slot(q.slot)) }}</strong><br />
                {{ q.print_code }}
                @if (q.slot === 'activate') {
                  <br /><span class="chip ok">{{ i18n.t({ th: 'ยังไม่ใช้', en: 'unused' }) }}</span>
                }
              </figcaption>
            </figure>
          } @empty {
            <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มี QR ที่ใช้งานอยู่', en: 'No QR code is in use yet' })" />
          }
        </div>
        <app-print-size />
        <button type="button" class="btn secondary" (click)="print()">{{ i18n.t({ th: 'พิมพ์ QR ที่ใช้งานอยู่',en: 'Print the QR codes in use' }) }}</button>

        @if (pastQr().length) {
          <details class="card past-qr easy-hide">
            <summary>
              <strong>{{ i18n.t({ th: 'QR ที่ใช้แล้วหรือยกเลิกแล้ว', en: 'Used or revoked QR codes' }) }}</strong>
              <span class="chip">{{ pastQr().length }}</span>
            </summary>
            <p class="muted small">{{ i18n.t({ th: 'เก็บไว้ดูประวัติ — ใบเหล่านี้สแกนไม่ได้แล้ว', en: 'Kept for history — these can no longer be scanned' }) }}</p>
            <div class="list">
              @for (q of pastQr(); track q.id) {
                <div class="row past">
                  <span class="flex-1 min-w-0">
                    <strong>{{ i18n.t(slot(q.slot)) }}</strong> <span class="muted small">v{{ q.version }} · {{ q.print_code }}</span>
                    <span class="muted small block">{{ fwDate(q.issued_at) }}</span>
                    @if (pastShown() === q.id) {
                      <app-qr-image [text]="q.url" level="H" [label]="i18n.t(slot(q.slot))" />
                    }
                  </span>
                  <span class="chip" [class.warn]="q.status === 'revoked'">{{ q.status === 'revoked' ? i18n.t({ th: 'ยกเลิกแล้ว', en: 'revoked' }) : i18n.t({ th: 'ใช้แล้ว', en: 'used' }) }}</span>
                  <button type="button" class="btn secondary small" (click)="pastShown.set(pastShown() === q.id ? null : q.id)">{{ pastShown() === q.id ? i18n.t({ th: 'ซ่อน', en: 'Hide' }) : i18n.t({ th: 'ดู QR', en: 'View' }) }}</button>
                </div>
              }
            </div>
          </details>
        }

        <h2 class="section-title">{{ i18n.t({ th: 'ตั้งค่าบอร์ดที่หน้างาน', en: 'Set up the board on site' }) }}</h2>
        <section class="card stack">
          <app-box-setup-qr [boxId]="b.id" [serverUrl]="apiUrl" />
          <p class="muted small">{{ i18n.t({ th: 'ใช้ตอนติดตั้ง: มือถือต่อ Wi-Fi ของตู้แล้วสแกน QR นี้ — หน้า portal จะกรอก URL เซิร์ฟเวอร์ รหัสตู้ และรหัสลับให้เอง · QR ไม่ถูกเก็บไว้และหายเองใน 2 นาที', en: 'For installation: join the box Wi-Fi on the phone and scan this QR — the portal fills in the server URL, box ID and secret · the QR is not stored and disappears after 2 minutes.' }) }}</p>
        </section>

        <h2 class="section-title easy-hide">{{ i18n.t({ th: 'เขียนลงบอร์ด', en: 'Board provisioning' }) }}</h2>
        <section class="card stack easy-hide">
          <dl class="kv small">
            <dt>{{ i18n.t({ th: 'รหัสตู้', en: 'Box ID' }) }}</dt><dd><code class="text-sm break-all">{{ b.id }}</code></dd>
            <dt>{{ i18n.t({ th: 'URL เซิร์ฟเวอร์', en: 'Server URL' }) }}</dt><dd><code class="text-sm break-all">{{ apiUrl }}</code></dd>
            @if (secret(); as s) {
              <dt>{{ i18n.t({ th: 'รหัสลับประจำตู้', en: 'Device secret' }) }}</dt><dd><code class="text-sm break-all">{{ s }}</code></dd>
            }
          </dl>
          @if (!secret()) {
            <button type="button" class="btn secondary" (click)="reveal()">{{ i18n.t({ th: 'ดูรหัสลับประจำตู้ (บันทึกการเปิดดู)', en: 'Show device secret (access is logged)' }) }}</button>
          } @else {
            <button type="button" class="btn secondary" (click)="copy(secret()!)">{{ i18n.t({ th: 'คัดลอกรหัสลับ', en: 'Copy secret' }) }}</button>
          }
          <p class="muted small">{{ i18n.t({ th: 'ตู้ต้องเซ็นทุกคำขอด้วยรหัสนี้ (โปรโตคอล §1.1) · ห้ามส่งในแชต', en: 'The box signs every request with it (protocol §1.1) · never paste it in chat' }) }}</p>
        </section>

        }
        @if (tab() === 'danger') {
        <a class="btn secondary" [routerLink]="url('T01')" [queryParams]="{ id: b.id, from: 'D04' }">{{ i18n.t({ th: 'เปิดเช็กลิสต์ติดตั้ง (ช่าง)', en: 'Open install checklist' }) }}</a>
        @if (b.can_delete) {
          <section class="card stack delete-box">
            <p class="small">{{ i18n.t({ th: 'ตู้นี้ยังไม่เปิดใช้และไม่มีประวัติการทำงาน', en: 'This box is unused and has no activity history' }) }}</p>
            <button type="button" class="btn danger" (click)="deleteUnusedBox()">{{ i18n.t({ th: 'ลบตู้นี้', en: 'Delete this box' }) }}</button>
          </section>
        }
        }
      </div>
      </div>

      <!-- ใบพิมพ์ QR (ซ่อนบนจอ) — ปุ่ม "พิมพ์ QR" ใน D04 พิมพ์ใบนี้ -->
      <app-box-print-sheet aria-hidden="true" [boxId]="b.id" [houseNo]="b.bound ? b.house_no : null" [qr]="b.qr" />
    } @else {
      <p class="muted">{{ notFound() ? i18n.t({ th: 'ไม่พบตู้นี้', en: 'Mailbox not found' }) : i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
    }
  `,
})
export class AdminBox implements OnInit {
  protected readonly tab = signal<'overview' | 'test' | 'settings' | 'firmware' | 'qr' | 'danger'>('overview');
  protected readonly tabs: { v: 'overview' | 'test' | 'settings' | 'firmware' | 'qr' | 'danger'; icon: IconName; label: Tr }[] = [
    { v: 'overview', icon: 'home', label: { th: 'ภาพรวม', en: 'Overview' } },
    { v: 'test', icon: 'target', label: { th: 'ทดสอบ', en: 'Test' } },
    { v: 'settings', icon: 'settings', label: { th: 'ตั้งค่า', en: 'Settings' } },
    { v: 'firmware', icon: 'layers', label: { th: 'เฟิร์มแวร์', en: 'Firmware' } },
    { v: 'qr', icon: 'scan', label: { th: 'QR และบอร์ด', en: 'QR & board' } },
    { v: 'danger', icon: 'alert', label: { th: 'ขั้นสูง', en: 'Advanced' } },
  ];
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly url = screenUrl;
  protected readonly boxBadge = boxBadge;
  protected readonly seen = seenText;
  protected readonly slot = (s: string | number) => SLOT_LABEL[String(s)];
  readonly id = input<string>();
  protected readonly box = signal<AdminBoxDetail | null>(null);
  protected readonly notFound = signal(false);
  protected readonly secret = signal<string | null>(null);
  protected readonly resettingConfig = signal(false);
  protected readonly ovReport = signal('');
  protected readonly ovScan = signal('');
  protected readonly ovAttempts = signal('');
  protected readonly ovLongpoll = signal('');
  protected readonly ovFlash = signal('');
  protected readonly ovPs = signal('');
  protected readonly ovSleep = signal('');
  protected readonly ovPatrol = signal('');
  protected readonly ovError = signal<Tr | null>(null);
  protected readonly savingOverride = signal(false);
  private ovLoadedFor: string | null = null;
  protected readonly unbindReason = signal('');
  /** ติ๊ก "ให้ตู้ลืม Wi-Fi ด้วย" (ค่าเริ่มต้น เปิด) */
  protected readonly unbindResetWifi = signal(true);
  /** ผลหลังกด "คืนตู้เป็นตู้ใหม่" → ขึ้นเช็กลิสต์ให้ไปทำต่อหน้างาน */
  protected readonly returned = signal<{ wifi_reset: boolean; ap_name: string } | null>(null);
  protected readonly resetBusy = signal(false);
  protected readonly unbinding = signal(false);
  protected readonly serviceReason = signal('');
  protected readonly serviceBusy = signal(false);
  /** QR ที่ใช้งานอยู่ตอนนี้ (สถานะ active เท่านั้น — QR เปิดใช้ตู้ที่ใช้แล้วย้ายไปรายการประวัติ) */
  protected readonly activeQr = computed(() => (this.box()?.qr ?? []).filter((q) => q.status === 'active'));
  /** ที่ใช้แล้ว/ถูกยกเลิก/รุ่นเก่า — พับเก็บไว้ ใหม่สุดก่อน */
  protected readonly pastQr = computed(() =>
    (this.box()?.qr ?? []).filter((q) => q.status !== 'active').sort((a, b) => b.issued_at.localeCompare(a.issued_at)),
  );
  protected readonly pastShown = signal<string | null>(null);
  /** URL ที่ตู้ใช้ = origin + apiBase ของเว็บนี้ (ไม่ฮาร์ดโค้ดโดเมน) */
  protected readonly apiUrl = location.origin + inject(ApiConfig).apiBase();

  constructor() {
    const t = setInterval(() => void this.reload(), 5000);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }

  ngOnInit(): void {
    void this.reload();
  }

  async reload(): Promise<void> {
    const id = this.id();
    if (!id) return;
    try {
      const box = await this.api.box(id);
      this.box.set(box);
      // เติมฟอร์มค่าเฉพาะตู้จากค่าที่ทับอยู่ — ครั้งแรกที่โหลดตู้นี้เท่านั้น (ไม่ทับสิ่งที่แอดมินกำลังพิมพ์)
      if (this.ovLoadedFor !== id) {
        this.ovLoadedFor = id;
        this.fillOverride(box.config.override ?? {});
      }
    } catch {
      if (!this.box()) this.notFound.set(true);
    }
  }

  /** วัน + เวลา 24 ชม. ตามรูปแบบกลาง (A8) */
  protected fwDate(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  private fillOverride(o: Partial<BoxConfigOverride>): void {
    this.ovReport.set(o.report_at ?? '');
    this.ovScan.set(o.scan_timeout_s === undefined ? '' : String(o.scan_timeout_s));
    this.ovAttempts.set(o.max_attempts === undefined ? '' : String(o.max_attempts));
    this.ovLongpoll.set(o.longpoll_wait_s === undefined ? '' : String(o.longpoll_wait_s));
    this.ovFlash.set(o.flash_when_dark === undefined ? '' : o.flash_when_dark ? 'on' : 'off');
    this.ovPs.set(o.wifi_power_save === undefined ? '' : o.wifi_power_save ? 'on' : 'off');
    this.ovSleep.set(o.sleep_outside_window === undefined ? '' : o.sleep_outside_window ? 'on' : 'off');
    this.ovPatrol.set(o.patrol_hours_limit === undefined ? '' : String(o.patrol_hours_limit));
  }

  /** PUT /admin/boxes/:id/config — ส่งเฉพาะช่องที่กรอก (ช่องว่าง = ใช้ค่ากลาง) · ตู้ได้ค่าใหม่ทันทีที่ long-poll */
  protected async saveOverride(): Promise<void> {
    const id = this.id();
    if (!id || this.savingOverride()) return;
    const body: Partial<BoxConfigOverride> = {};
    const num = (raw: string, min: number, max: number): number | undefined | null => {
      const t = raw.trim();
      if (!t) return undefined;
      const n = Number(t);
      return Number.isInteger(n) && n >= min && n <= max ? n : null;
    };
    const scan = num(this.ovScan(), 10, 60);
    const attempts = num(this.ovAttempts(), 1, 5);
    const longpoll = num(this.ovLongpoll(), 20, 55);
    if (scan === null || attempts === null || longpoll === null) {
      this.ovError.set({ th: 'ตัวเลขอยู่นอกช่วง — สแกน 10–60 · ลอง 1–5 · long-poll 20–55', en: 'A number is out of range — scan 10–60 · tries 1–5 · long-poll 20–55' });
      return;
    }
    this.ovError.set(null);
    if (this.ovReport()) body.report_at = this.ovReport();
    if (scan !== undefined) body.scan_timeout_s = scan;
    if (attempts !== undefined) body.max_attempts = attempts;
    if (longpoll !== undefined) body.longpoll_wait_s = longpoll;
    if (this.ovFlash()) body.flash_when_dark = this.ovFlash() === 'on';
    if (this.ovPs()) body.wifi_power_save = this.ovPs() === 'on';
    if (this.ovSleep()) body.sleep_outside_window = this.ovSleep() === 'on';
    const patrol = this.ovPatrol().trim() === '' ? undefined : Number(this.ovPatrol());
    if (patrol !== undefined && (!Number.isInteger(patrol) || patrol < 1 || patrol > 24)) {
      this.ovError.set({ th: 'เพดานเวลาตรวจต้องเป็นจำนวนเต็ม 1–24 ชั่วโมง', en: 'Patrol hours limit must be a whole number from 1 to 24' });
      return;
    }
    if (patrol !== undefined) body.patrol_hours_limit = patrol;
    this.savingOverride.set(true);
    try {
      await this.api.setBoxConfig(id, body);
      await this.reload();
      this.toast.show({ th: 'บันทึกแล้ว · ตู้ได้ค่าใหม่ทันทีที่ติดต่อ', en: 'Saved · the box picks it up at its next contact' });
    } catch {
      this.toast.show({ th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Could not save — check your connection and try again' });
    } finally {
      this.savingOverride.set(false);
    }
  }

  protected async unbind(): Promise<void> {
    const id = this.id();
    const reason = this.unbindReason().trim();
    if (!id || !reason || this.unbinding()) return;
    if (
      !(await this.confirm.ask({
        title: { th: `คืน ${id} เป็นตู้ใหม่ใช่ไหม?`, en: `Return ${id} as new?` },
        body: {
          th: `เจ้าของเดิมจะไม่เห็นตู้นี้อีก ตู้ถูกถอดออกจากทุกโซนและล้างค่าเฉพาะตู้${this.unbindResetWifi() ? ' · ตู้จะลืม Wi-Fi และต้องตั้งใหม่ที่หน้างาน' : ''}`,
          en: `The owner will no longer see it, it leaves every zone and its per-box settings are cleared${this.unbindResetWifi() ? ' · it forgets its Wi-Fi and must be set up on site' : ''}.`,
        },
        confirm: { th: 'คืนตู้เป็นตู้ใหม่', en: 'Return as new' },
        danger: true,
      }))
    )
      return;
    this.unbinding.set(true);
    try {
      const r = await this.api.unbind(id, reason, this.unbindResetWifi());
      this.unbindReason.set('');
      await this.reload();
      this.returned.set({ wifi_reset: r.wifi_reset, ap_name: r.ap_name });
      this.toast.show({ th: 'คืนตู้เป็นตู้ใหม่แล้ว · ทำตามเช็กลิสต์ด้านบน', en: 'Box returned as new · follow the checklist above' });
    } catch (err) {
      const code = (err as { error?: { code?: string } })?.error?.code;
      this.toast.show(code === 'SOS_OPEN'
        ? { th: 'มี SOS ค้างอยู่ — ปิดเคสก่อน จึงจะยกเลิกการผูกได้', en: 'An SOS is open — close it first' }
        : { th: 'ยกเลิกการผูกไม่สำเร็จ', en: 'Could not unlink' });
    } finally {
      this.unbinding.set(false);
    }
  }

  protected async requestWifiReset(): Promise<void> {
    const id = this.id();
    if (!id || this.resetBusy()) return;
    if (
      !(await this.confirm.ask({
        title: { th: `สั่ง ${id} ลืม Wi-Fi ใช่ไหม?`, en: `Make ${id} forget its Wi-Fi?` },
        body: {
          th: 'ตู้จะหลุดจากเครือข่ายเดิมและต้องตั้งค่า Wi-Fi ใหม่ที่หน้างาน',
          en: 'It leaves the current network and must be set up again on site.',
        },
        confirm: { th: 'สั่งลืม Wi-Fi', en: 'Forget Wi-Fi' },
        danger: true,
      }))
    )
      return;
    this.resetBusy.set(true);
    try {
      await this.api.requestWifiReset(id);
      await this.reload();
      this.toast.show({ th: 'ส่งคำสั่งแล้ว · รอตู้ออนไลน์เพื่อรับ', en: 'Request sent · waiting for the box to be online' });
    } catch {
      this.toast.show({ th: 'สั่งไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Could not send — check your connection and try again' });
    } finally {
      this.resetBusy.set(false);
    }
  }

  protected async cancelWifiReset(): Promise<void> {
    const id = this.id();
    if (!id || this.resetBusy()) return;
    this.resetBusy.set(true);
    try {
      await this.api.cancelWifiReset(id);
      await this.reload();
      this.toast.show({ th: 'ยกเลิกคำสั่งแล้ว', en: 'Request cancelled' });
    } catch {
      this.toast.show({ th: 'ยกเลิกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Could not cancel — check your connection and try again' });
    } finally {
      this.resetBusy.set(false);
    }
  }

  protected async setService(active: boolean): Promise<void> {
    const id = this.id();
    if (!id || this.serviceBusy()) return;
    if (
      !active &&
      !(await this.confirm.ask({
        title: { th: `ปิดบริการ ${id} ใช่ไหม?`, en: `Switch ${id} off?` },
        body: {
          th: 'เจ้าหน้าที่จะตรวจตู้นี้ไม่ได้จนกว่าจะเปิดใหม่',
          en: 'Officers cannot check it until it is switched back on.',
        },
        confirm: { th: 'ปิดบริการ', en: 'Switch off' },
        danger: true,
      }))
    )
      return;
    this.serviceBusy.set(true);
    try {
      await this.api.setService(id, active, this.serviceReason().trim());
      this.serviceReason.set('');
      await this.reload();
      this.toast.show(active ? { th: 'เปิดบริการแล้ว', en: 'Switched on' } : { th: 'ปิดบริการแล้ว · แจ้งเจ้าของบ้านแล้ว', en: 'Switched off · the owner was notified' });
    } catch {
      this.toast.show({ th: 'ทำรายการไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Could not change it — check your connection and try again' });
    } finally {
      this.serviceBusy.set(false);
    }
  }

  protected windows(b: AdminBoxDetail): string {
    const w = b.config.config.windows ?? [];
    return w.length ? w.map((x) => x.join('–')).join(' · ') : this.i18n.t({ th: 'ยังไม่อยู่ในโซนไหน', en: 'not in any zone' });
  }

  protected showSecret(): void {
    this.tab.set('qr');
    void this.reveal();
  }

  protected async reveal(): Promise<void> {
    const id = this.id();
    if (!id) return;
    try {
      this.secret.set((await this.api.revealSecret(id)).device_secret);
    } catch {
      this.toast.show({ th: 'เปิดดูไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วกดอีกครั้ง', en: 'Couldn’t load it — check your connection and tap again' });
    }
  }

  protected copy(text: string): void {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    this.toast.show({ th: 'คัดลอกแล้ว', en: 'Copied' });
  }

  protected print(): void {
    window.print();
  }

  /** โหมดง่าย: เปิดแท็บ QR ก่อนแล้วค่อยพิมพ์ (ให้เนื้อหาถูกวาดก่อน) */
  protected openPrint(): void {
    this.tab.set('qr');
    setTimeout(() => this.print(), 60);
  }

  protected async deleteUnusedBox(): Promise<void> {
    const id = this.id();
    if (!id || !this.box()?.can_delete) return;
    const confirmed = await this.confirm.ask({
      title: { th: `ยืนยันลบตู้ ${id}?`, en: `Delete box ${id}?` },
      body: {
        th: 'QR และข้อมูลตู้ที่ยังไม่เปิดใช้จะถูกลบถาวร',
        en: 'Its unused QR codes and box record will be permanently removed.',
      },
      confirm: { th: 'ลบตู้', en: 'Delete the box' },
      danger: true,
    });
    if (!confirmed) return;
    try {
      await this.api.deleteBox(id);
      this.toast.show({ th: 'ลบตู้แล้ว', en: 'Box deleted' });
      await this.router.navigateByUrl(this.url('D03'));
    } catch {
      this.toast.show({ th: 'ลบไม่สำเร็จ · ตู้อาจถูกเปิดใช้หรือมีประวัติแล้ว', en: 'Could not delete · the box may be activated or have activity' });
      await this.reload();
    }
  }

  protected async resetConfig(): Promise<void> {
    const id = this.id();
    if (!id || this.resettingConfig()) return;
    const confirmed = await this.confirm.ask({
      title: { th: `คืนค่าการตั้งค่าของ ${id} เป็นค่ากลางใช่ไหม?`, en: `Restore ${id} to shared settings?` },
      body: {
        th: 'เวลาตรวจยังมาจากโซน และระบบจะเก็บ Wi-Fi, รหัสบอร์ด, เจ้าของ, QR และประวัติไว้',
        en: 'Patrol hours stay with its zones. Wi-Fi, board credentials, ownership, QR codes, and history are kept.',
      },
      confirm: { th: 'คืนค่า', en: 'Restore' },
      danger: true,
    });
    if (!confirmed) return;
    this.resettingConfig.set(true);
    try {
      const result = await this.api.resetBoxConfig(id);
      this.ovLoadedFor = null; // ให้ reload เติมช่อง override ใหม่ (ไม่ค้างค่าเก่า)
      await this.reload();
      const synced = this.box()?.config.config_ver === result.config_ver && this.box()?.config.in_sync;
      this.toast.show(synced
        ? { th: 'คืนค่าแล้ว · บอร์ดรับค่ากลางแล้ว', en: 'Restored · the board has applied shared settings' }
        : { th: 'คืนค่าแล้ว · รอบอร์ด sync เมื่อเชื่อมต่อครั้งถัดไป', en: 'Restored · waiting for the board to sync on its next connection' });
    } catch {
      this.toast.show({ th: 'รีเซ็ตไม่สำเร็จ · โปรดโหลดข้อมูลตู้ใหม่', en: 'Could not reset · reload the box and try again' });
    } finally {
      this.resettingConfig.set(false);
    }
  }
}

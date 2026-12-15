import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { bkkClock, fmtTime } from '../../core/time';
import { Router, RouterLink } from '@angular/router';
import { DisplaySettings } from '../../core/display-settings';
import { I18n } from '../../core/i18n';
import { mmss, OwnerApi, secondsSince, type Sos } from '../../core/owner-api';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { CallButtons } from './call-buttons';

/** หน้ารอ SOS ถามสถานะทุก 1 วิ (✅) */
const POLL_MS = 1000;

/** ถาม GET /sos/:id ทุก 1 วิ ระหว่างอยู่หน้านี้ — ใช้ร่วมทุกหน้า SOS ของเจ้าของบ้าน */
function pollSos(api: OwnerApi, id: () => string, onData: (s: Sos) => void, onLink?: (ok: boolean) => void): void {
  let fails = 0;
  const tick = () => {
    if (!id()) return Promise.resolve(); // เปิดหน้านี้ตรง ๆ โดยไม่มี ?id → ไม่ยิง /sos/ ว่าง
    return api
      .sos(id())
      .then((s) => {
        fails = 0;
        onLink?.(true);
        onData(s);
      })
      .catch(() => {
        // เน็ตหลุด/เซิร์ฟเวอร์ไม่ตอบ 5 รอบติด (≈5 วิ) → บอกให้โทรเอง — ห้ามปล่อยหน้า "กำลังรอ" ค้างโดยไม่รู้ว่าขาดการติดต่อ
        if (++fails >= 5) onLink?.(false);
      });
  };
  void tick();
  const t = setInterval(tick, POLL_MS);
  inject(DestroyRef).onDestroy(() => clearInterval(t));
}

// ── H09 · กำลังหาเจ้าหน้าที่ (3 ขั้น) ─────────────────────────────

@Component({
  selector: 'app-sos-waiting',
  imports: [RouterLink, Icon, CallButtons],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let st = sos()?.stage ?? 'zone';
    <div class="sos-page" [class.red]="!display.easyMode()">
      @if (!linkOk()) {
        <p class="link-lost" role="alert">
          {{ i18n.t({ th: 'ติดต่อเซิร์ฟเวอร์ไม่ได้ — โทรแจ้งเหตุเองทันที: 191 / 1669', en: 'Cannot reach the server — call for help yourself now: 191 / 1669' }) }}
        </p>
      }
      @if (sos()?.returned_at) {
        <p class="link-lost" role="alert">
          {{ i18n.t({ th: 'เจ้าหน้าที่คืนเรื่อง กำลังหาคนรับใหม่ ถ้าฉุกเฉินโทร 191 / 1669 ทันที', en: 'The officer returned your SOS. Finding someone else. In an emergency call 191 / 1669 now.' }) }}
        </p>
      }
      @if (display.easyMode()) {
        <!-- OwnSosWait_E: หน้าจอเดียว ตัวใหญ่ + ปุ่มโทร -->
        <div class="easy-sos">
          <div class="pulse" aria-hidden="true"><i></i></div>
          <h1 aria-live="polite">{{ st === 'call_yourself' ? i18n.t({ th: 'โปรดโทรแจ้งเหตุทันที', en: 'Please call for help now' }) : i18n.t({ th: 'กำลังขอความช่วยเหลือ', en: 'Getting help' }) }}</h1>
          <p>{{ st === 'call_yourself' ? i18n.t({ th: 'SOS ยังเปิดอยู่ ถ้ามีเจ้าหน้าที่รับจะแจ้งให้ทราบทันที', en: 'Your SOS is still open — we will tell you as soon as an officer accepts' }) : i18n.t({ th: 'ส่งถึงเจ้าหน้าที่แล้ว รอคนรับเรื่อง', en: 'Sent to officers — waiting for someone to accept' }) }}</p>
          <app-call-buttons [big]="true" />
          <a class="btn secondary easy-cancel" [routerLink]="url('H10')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ยกเลิก SOS', en: 'Cancel SOS' }) }}</a>
        </div>
      } @else {
        <div class="sos-full" [class.center]="st === 'call_yourself'">
          @if (st === 'call_yourself') {
            <p class="meta-w">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ sos()?.box?.house_no }} · {{ time() }}</p>
            <h1 aria-live="polite">{{ i18n.t({ th: 'ยังไม่มีคนรับเรื่อง', en: 'No one has accepted yet' }) }}</h1>
            <p>{{ i18n.t({ th: 'ระบบยังส่งซ้ำทุก 1 นาทีถึงนาทีที่ 10 ถ้าเร่งด่วน โทรเบอร์ฉุกเฉินเลย', en: 'We keep re-sending every minute up to minute 10. If it is urgent, call an emergency number now.' }) }}</p>
            <div class="w-group">
              <a class="row" href="tel:191">
                <span class="ico" aria-hidden="true"><app-icon name="phone" [size]="18" /></span>
                <span class="grow">{{ i18n.t({ th: 'แจ้งเหตุด่วน', en: 'Crime / urgent help' }) }}<span class="sub">{{ i18n.t({ th: 'ตำรวจ', en: 'Police' }) }}</span></span>
                <b class="mono">191</b>
              </a>
              <a class="row" href="tel:1669">
                <span class="ico" aria-hidden="true"><app-icon name="phone" [size]="18" /></span>
                <span class="grow">{{ i18n.t({ th: 'เจ็บป่วยฉุกเฉิน', en: 'Medical emergency' }) }}<span class="sub">{{ i18n.t({ th: 'รถพยาบาล', en: 'Ambulance' }) }}</span></span>
                <b class="mono">1669</b>
              </a>
            </div>
            <div class="grow"></div>
            <a class="btn white big-btn" href="tel:191">
              <app-icon name="phone" [size]="20" />{{ i18n.t({ th: 'โทร 191', en: 'Call 191' }) }}
            </a>
            <a class="btn line-white big-btn" [routerLink]="url('H10')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ยกเลิก SOS', en: 'Cancel SOS' }) }}</a>
          } @else {
            <p class="meta-w">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ sos()?.box?.house_no }} · {{ time() }}</p>
            <h1 aria-live="polite">
              @if (st === 'zone') {
                {{ i18n.t({ th: 'กำลังแจ้งเจ้าหน้าที่', en: 'Alerting officers' }) }}
              } @else {
                {{ i18n.t({ th: 'ยังไม่มีคนรับ', en: 'No one has accepted yet' }) }}<br />{{ i18n.t({ th: 'กำลังแจ้งหัวหน้าเพิ่ม', en: 'Alerting the heads too' }) }}
              }
            </h1>
            <div class="rings" aria-hidden="true"><div class="core">SOS</div></div>
            <div class="w-group">
              <div class="row">
                <span class="grow">
                  {{ i18n.t({ th: 'เจ้าหน้าที่ในโซน', en: 'Zone officers' }) }}
                  <span class="sub">
                    @if (st === 'zone') {
                      {{ i18n.t({ th: 'ยังไม่มีคนรับ · กำลังแจ้ง', en: 'No one yet · alerting now' }) }}
                    } @else {
                      {{ i18n.t({ th: 'แจ้งแล้ว · ยังไม่มีคนรับ', en: 'Alerted · no one yet' }) }}
                    }
                  </span>
                </span>
                @if (st !== 'zone') { <app-icon name="check" [size]="18" /> }
              </div>
              <div class="row">
                <span class="grow">
                  {{ i18n.t({ th: 'ทั้งหน่วยงาน + หัวหน้า', en: 'Whole agency + heads' }) }}
                  <span class="sub">
                    @if (st === 'agency') {
                      {{ i18n.t({ th: 'ยังไม่มีคนรับ · กำลังแจ้งหัวหน้าเพิ่ม', en: 'No one yet · alerting the heads now' }) }}
                    } @else {
                      {{ i18n.t({ th: 'แจ้งเพิ่มถ้ายังไม่มีคนรับใน 30 วินาที', en: 'Escalates if no one accepts within 30 s' }) }}
                    }
                  </span>
                </span>
              </div>
            </div>
            <div class="grow"></div>
            <p class="meta-w center">{{ i18n.t({ th: 'ส่งซ้ำทุก 1 นาที จนกว่าจะมีคนรับ', en: 'Re-sent every minute until someone accepts' }) }} · {{ time() }}</p>
            @if (st === 'agency') {
              <a class="btn white big-btn" href="tel:191">
                <app-icon name="phone" [size]="20" />{{ i18n.t({ th: 'โทร 191', en: 'Call 191' }) }}
              </a>
            }
            <a class="btn line-white big-btn" [routerLink]="url('H10')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ยกเลิก SOS', en: 'Cancel SOS' }) }}</a>
            <!-- ฉุกเฉินโทรได้ทันทีไม่ต้องรอ (คงไว้ทุกขั้น — รวมถึงตอนเจ้าหน้าที่คืนเรื่อง) -->
            <div class="calls-on-red">
              <app-call-buttons />
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-block-size: 100dvh;
    }
    .sos-page {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-block-size: 100dvh;
    }
    .sos-page.red {
      background: var(--sos-bg);
      color: #ffffff;
      --call-key-bg: rgb(255 255 255 / 14%);
      --call-key-line: rgb(255 255 255 / 55%);
      --call-fg: #ffffff;
    }
    .link-lost {
      margin: 0;
      padding: 12px 16px;
      background: var(--on-dark);
      color: var(--sos);
      font-weight: var(--fw-strong);
      text-align: center;
      /* อยู่บนพื้นแดง: ใช้ข้อความเข้มบนพื้นสว่าง đểอ่านชัด */
    }
    .sos-full {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 20px;
      padding: 64px 24px 36px;
      min-block-size: 100dvh;
    }
    .sos-full .grow {
      flex: 1;
    }
    .sos-full h1 {
      margin: 0;
      font-size: clamp(26px, 7vw, 30px);
      font-weight: 600;
      line-height: 1.3;
      text-wrap: balance;
    }
    .sos-full p {
      margin: 0;
      font-size: var(--fs-base);
      line-height: 1.6;
    }
    .sos-full.center {
      text-align: center;
    }
    .sos-full.center :is(.w-group, .calls-on-red) {
      text-align: left;
    }
    .meta-w {
      font-size: var(--fs-sm);
      opacity: 0.85;
    }
    .meta-w.center {
      text-align: center;
    }
    .sos-full h1 + p {
      opacity: 0.92;
    }
    /* ปุ่มขาว/เส้นขาวบนพื้นแดง */
    .btn.white {
      background: #ffffff;
      color: #1f1f1f;
      border: 0;
    }
    .btn.line-white {
      background: transparent;
      color: #ffffff;
      border: 0;
      box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 55%);
    }
    .big-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-block-size: 56px;
      font-size: var(--fs-md);
      font-weight: 600;
      text-decoration: none;
    }
    .w-group .row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 52px;
      padding: 10px 16px;
      color: #ffffff;
      text-decoration: none;
    }
    .w-group .row .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .w-group .row .sub {
      display: block;
      margin-block-start: 1px;
      font-size: var(--fs-sm);
      color: #ffffff;
    }
    .w-group .row .ico {
      inline-size: 32px;
      block-size: 32px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      flex: none;
      background: rgb(255 255 255 / 16%);
    }
    .w-group .row .mono {
      font-family: var(--font-mono, ui-monospace, monospace);
      font-variant-numeric: tabular-nums;
    }
    .calls-on-red {
      margin-block-start: 2px;
    }
    .calls-on-red .call {
      border-radius: 999px;
      min-block-size: 48px;
    }
    /* OwnSosWait_E (โหมดง่าย) — คงไว้ */
    .easy-sos {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 18px;
      padding: 40px 24px 24px;
      text-align: center;
      flex: 1;
      background: var(--sos-bg);
      color: var(--sos-fg);
      h1 {
        font-size: var(--fs-2xl);
        line-height: 1.35;
        margin: 0;
      }
      p {
        font-size: var(--fs-lg);
        line-height: 1.5;
        margin: 0;
        color: rgb(255 255 255 / 95%);
      }
      app-call-buttons {
        inline-size: 100%;
        margin-block-start: auto;
      }
    }
    .pulse {
      display: grid;
      place-items: center;
      inline-size: 120px;
      block-size: 120px;
      border-radius: 50%;
      background: rgb(255 255 255 / 20%);
      i {
        inline-size: 70px;
        block-size: 70px;
        border-radius: 50%;
        background: var(--on-dark);
      }
    }
    .easy-cancel {
      inline-size: 100%;
      min-block-size: 60px;
      border: 2px solid rgb(255 255 255 / 75%);
      background: transparent;
      color: var(--sos-fg);
      font-size: var(--fs-lg);
    }
    .center {
      text-align: center;
    }
  `,
})
export class SosWaiting {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(OwnerApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  /** ?id=<sos id> */
  readonly id = input<string>('');
  protected readonly sos = signal<Sos | null>(null);
  protected readonly linkOk = signal(true);
  private readonly now = signal(Date.now());
  private readonly elapsed = computed(() => (this.now(), this.sos() ? secondsSince(this.sos()!.created_at) : 0));
  protected readonly time = computed(() => mmss(this.elapsed()));

  protected exact(iso: string): string {
    return bkkClock(iso);
  }

  constructor() {
    // ไม่มี ?id (เช่น เปิดลิงก์เก่า) → ไม่มี SOS ให้ติดตาม กลับหน้าหลัก
    queueMicrotask(() => {
      if (!this.id()) void this.router.navigateByUrl(screenUrl('H03'), { replaceUrl: true });
    });
    pollSos(
      this.api,
      () => this.id(),
      (s) => {
        this.sos.set(s);
        this.now.set(Date.now());
        // มีคนรับ → H11 · ปิด/ยกเลิกแล้ว → หน้าผล / หน้าหลัก
        if (s.status === 'accepted') void this.router.navigate([screenUrl('H11')], { queryParams: { id: s.id }, replaceUrl: true });
        else if (s.status === 'closed') void this.router.navigate([screenUrl('H11-b')], { queryParams: { id: s.id }, replaceUrl: true });
        else if (s.status === 'cancelled') void this.router.navigateByUrl(screenUrl('H03'), { replaceUrl: true });
      },
      (ok) => this.linkOk.set(ok),
    );
  }
}

// ── H08 · บ้านยังไม่มีเจ้าหน้าที่ ─────────────────────────────────

@Component({
  selector: 'app-sos-no-officer',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="nofull">
      <div class="big-ico warn" aria-hidden="true"><app-icon name="alert" [size]="44" /></div>
      <h1>{{ i18n.t({ th: 'บ้านนี้ยังไม่มีหน่วยงานดูแล', en: 'No agency covers this house yet' }) }}</h1>
      <p class="muted">{{ i18n.t({ th: 'SOS จะยังไม่ถึงใคร ตอนนี้ให้โทรขอความช่วยเหลือโดยตรง', en: 'An SOS would not reach anyone yet. Please call for help directly now.' }) }}</p>
      @if (alerted()) {
        <p class="muted">{{ i18n.t({ th: 'แจ้งผู้ดูแลระบบแล้ว', en: 'The system admin has been told' }) }}</p>
      }
      <div class="ios-group call-group">
        <a class="row" href="tel:191">
          <span class="ico" aria-hidden="true"><app-icon name="phone" [size]="18" /></span>
          <span class="grow">{{ i18n.t({ th: 'แจ้งเหตุด่วน', en: 'Crime / urgent help' }) }}<span class="sub">{{ i18n.t({ th: 'ตำรวจ', en: 'Police' }) }}</span></span>
          <b class="mono">191</b>
        </a>
        <a class="row" href="tel:1669">
          <span class="ico" aria-hidden="true"><app-icon name="phone" [size]="18" /></span>
          <span class="grow">{{ i18n.t({ th: 'เจ็บป่วยฉุกเฉิน', en: 'Medical emergency' }) }}<span class="sub">{{ i18n.t({ th: 'รถพยาบาล', en: 'Ambulance' }) }}</span></span>
          <b class="mono">1669</b>
        </a>
      </div>
      <div class="grow"></div>
      <a class="btn big" [routerLink]="url('H16')">
        <app-icon name="pin" [size]="20" />{{ i18n.t({ th: 'เลือกหน่วยงานใกล้บ้าน', en: 'Find an agency near you' }) }}
      </a>
      <a class="link-btn" [routerLink]="url('H03')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-block-size: 100dvh;
      background: var(--bg);
    }
    .nofull {
      display: flex;
      flex-direction: column;
      gap: 20px;
      min-block-size: 100dvh;
      padding: 64px 24px 36px;
      text-align: center;
    }
    .nofull .big-ico {
      align-self: center;
    }
    h1 {
      margin: 0;
      font-size: clamp(24px, 6.5vw, 30px);
      font-weight: 600;
      line-height: 1.3;
      text-wrap: balance;
    }
    p {
      margin: 0;
      font-size: var(--fs-base);
      line-height: 1.6;
    }
    .muted {
      color: var(--text-muted);
    }
    .grow {
      flex: 1;
    }
    .call-group {
      text-align: left;
    }
    .call-group .row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 56px;
      padding: 10px 16px;
      color: var(--text);
      text-decoration: none;
    }
    .call-group .row .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .call-group .row .sub {
      display: block;
      margin-block-start: 1px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .call-group .row .ico {
      inline-size: 32px;
      block-size: 32px;
      border-radius: 10px;
      display: grid;
      place-items: center;
      flex: none;
      background: var(--ui-b300);
      color: var(--text-muted);
    }
    .call-group .row .mono {
      font-family: var(--font-mono, ui-monospace, monospace);
      font-size: var(--fs-lg);
      font-variant-numeric: tabular-nums;
    }
    .btn.big {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-block-size: 56px;
      border-radius: 999px;
      font-size: var(--fs-md);
      font-weight: 600;
      text-decoration: none;
    }
    .link-btn {
      min-block-size: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--text-muted);
      text-decoration: none;
      font-size: var(--fs-base);
    }
  `,
})
export class SosNoOfficer {
  /** ?alerted=1 — server ส่งแจ้งเตือนถึงแอดมินได้จริง */
  readonly alerted = input<string>();
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  protected readonly url = screenUrl;
}

// ── H10 · ยืนยันยกเลิก ─────────────────────────────────────────

@Component({
  selector: 'app-sos-cancel',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cancel-wrap">
      <div class="alert-sheet">
        <section class="sheet cancel-sheet" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
          <div class="a-body">
            <b id="cancel-title">{{ i18n.t({ th: 'ยกเลิก SOS?', en: 'Cancel SOS?' }) }}</b>
            <p>{{ i18n.t({ th: 'เจ้าหน้าที่ทุกคนที่ได้รับแจ้งจะเห็นว่ายกเลิกแล้ว', en: 'Everyone who was alerted will see that it was cancelled' }) }}</p>
          </div>
          <div class="reasons">
            <p class="reason-lead">{{ i18n.t({ th: 'เลือกเหตุผล ระบบจะแจ้งเจ้าหน้าที่ให้ทราบว่ายกเลิกแล้ว', en: 'Pick a reason — officers will be told it is cancelled' }) }}</p>
            <button type="button" class="reason" (click)="cancel('safe')">
              <app-icon name="shield" [size]="20" />
              <span>{{ i18n.t({ th: 'ปลอดภัยแล้ว', en: 'I am safe now' }) }}</span>
            </button>
            <button type="button" class="reason" (click)="cancel('mistake')">
              <app-icon name="alert" [size]="20" />
              <span>{{ i18n.t({ th: 'กดผิด', en: 'Pressed by mistake' }) }}</span>
            </button>
            @if (failed()) {
              <p class="danger-text small" role="alert">{{ i18n.t({ th: 'ยกเลิกไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t cancel — try again' }) }}</p>
            }
          </div>
          <div class="sheet-foot">
            <a class="btn secondary" [routerLink]="url('H09')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ไม่ยกเลิก รอเจ้าหน้าที่ต่อ', en: 'Keep waiting for an officer' }) }}</a>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-block-size: 100dvh;
    }
    .cancel-wrap {
      min-block-size: 100dvh;
      background: var(--sos-bg);
    }
    .cancel-sheet {
      display: flex;
      flex-direction: column;
      gap: 0;
      padding: 0;
    }
    .cancel-sheet .a-body {
      padding: 22px 20px 12px;
    }
    .reasons {
      display: grid;
      gap: 8px;
      padding: 8px 16px 12px;
    }
    .reason-lead {
      margin: 0 4px 4px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
      line-height: 1.5;
    }
    .reason {
      display: flex;
      align-items: center;
      gap: 12px;
      inline-size: 100%;
      min-block-size: 52px;
      padding: 10px 14px;
      border: 0;
      border-radius: 14px;
      background: var(--ui-b300);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-base);
      font-weight: 500;
      text-align: start;
      cursor: pointer;
    }
    .reason + .reason {
      margin-block-start: 0;
    }
    .reason:active {
      transform: scale(0.98);
    }
    .sheet-foot {
      padding: 8px 16px 16px;
    }
    .sheet-foot .btn {
      inline-size: 100%;
    }
    .danger-text {
      color: var(--sos);
      margin: 0;
    }
  `,
})
export class SosCancel {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(OwnerApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  readonly id = input<string>('');
  protected readonly failed = signal(false);

  /** POST /sos/:id/cancel → แจ้งเจ้าหน้าที่ทุกคนที่ได้รับ (ปิดไปแล้วก็กลับหน้าหลักเหมือนกัน) */
  protected async cancel(reason: 'safe' | 'mistake'): Promise<void> {
    this.failed.set(false);
    try {
      await this.api.cancelSos(this.id(), reason);
    } catch (err) {
      if ((err as { status?: number }).status !== 409) {
        this.failed.set(true);
        return;
      }
    }
    void this.router.navigateByUrl(screenUrl('H03'), { replaceUrl: true });
  }
}

// ── H11 · มีเจ้าหน้าที่รับแล้ว ───────────────────────────────────

@Component({
  selector: 'app-sos-accepted',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="okfull">
      @if (!linkOk()) {
        <p class="link-lost" role="alert">{{ i18n.t({ th: 'ติดต่อเซิร์ฟเวอร์ไม่ได้ — โทรแจ้งเหตุเองทันที: 191 / 1669', en: 'Cannot reach the server — call for help yourself now: 191 / 1669' }) }}</p>
      }
      <p class="meta-w">
        {{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ sos()?.box?.house_no }}
        @if (acceptedAt(); as at) { · {{ i18n.t({ th: 'รับเรื่อง ', en: 'Accepted ' }) }}{{ at }} }
      </p>
      <div class="big-ico" aria-hidden="true"><app-icon name="shield" [size]="44" /></div>
      <h1>{{ i18n.t({ th: 'มีเจ้าหน้าที่รับแล้ว', en: 'An officer accepted' }) }}</h1>
      <p class="sub-lead">{{ i18n.t({ th: 'เจ้าหน้าที่กำลังมา โทรหาได้ถ้าต้องการบอกรายละเอียด', en: 'An officer is on the way — call them if you need to give details' }) }}</p>
      <div class="w-group">
        <div class="row">
          <span class="avatar" aria-hidden="true">{{ initials() }}</span>
          <span class="grow">
            {{ sos()?.accepted_by?.display_name }}
            <span class="sub">
              {{ sos()?.accepted_by?.agency_name }}
              @if (acceptedAt(); as at) { · {{ i18n.t({ th: 'รับเรื่องเมื่อ ', en: 'accepted at ' }) }}{{ at }} }
            </span>
          </span>
        </div>
      </div>
      @if (display.easyMode()) {
        <p class="tip">{{ i18n.t({ th: 'ระหว่างรอ อยู่ในที่ปลอดภัย ล็อกประตู และเปิดไฟหน้าบ้านไว้ให้เจ้าหน้าที่หาบ้านเจอ', en: 'While you wait, stay safe, lock the door and keep the porch light on so they can find you.' }) }}</p>
      }
      <p class="privacy">{{ i18n.t({ th: 'เบอร์โทรเห็นได้เฉพาะตอน SOS เปิดอยู่', en: 'The number is only shown while the SOS is open' }) }}</p>
      <div class="grow"></div>
      @if (sos()?.accepted_by?.phone; as phone) {
        <a class="btn white big-btn" [href]="'tel:' + phone">
          <app-icon name="phone" [size]="20" />
          {{ i18n.t({ th: 'โทรหาเจ้าหน้าที่ ', en: 'Call the officer ' }) }}{{ phone }}
        </a>
      }
      <a class="btn line-white big-btn" [routerLink]="url('H10')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ยกเลิก SOS', en: 'Cancel SOS' }) }}</a>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-block-size: 100dvh;
    }
    .okfull {
      display: flex;
      flex-direction: column;
      gap: 18px;
      min-block-size: 100dvh;
      padding: 64px 24px 36px;
      background: #157347;
      color: #ffffff;
      text-align: center;
    }
    .okfull .grow {
      flex: 1;
    }
    .link-lost {
      margin: 0;
      padding: 12px 16px;
      background: #ffffff;
      color: var(--sos);
      font-weight: var(--fw-strong);
      border-radius: 12px;
    }
    .meta-w {
      margin: 0;
      font-size: var(--fs-sm);
      opacity: 0.85;
    }
    .big-ico {
      inline-size: 88px;
      block-size: 88px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      margin-inline: auto;
      background: rgb(255 255 255 / 16%);
      color: #ffffff;
    }
    h1 {
      margin: 0;
      font-size: clamp(26px, 7vw, 30px);
      font-weight: 600;
      line-height: 1.3;
      text-wrap: balance;
    }
    .sub-lead {
      margin: 0;
      font-size: var(--fs-base);
      line-height: 1.6;
      opacity: 0.92;
    }
    .w-group {
      border-radius: 20px;
      background: rgb(255 255 255 / 12%);
      overflow: hidden;
      text-align: left;
    }
    .w-group .row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 56px;
      padding: 10px 16px;
      color: #ffffff;
    }
    .w-group .row .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .w-group .row .sub {
      display: block;
      margin-block-start: 2px;
      font-size: var(--fs-sm);
      color: #ffffff;
    }
    .avatar {
      inline-size: 40px;
      block-size: 40px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      flex: none;
      font-size: var(--fs-sm);
      font-weight: 600;
      background: rgb(255 255 255 / 20%);
    }
    .privacy {
      margin: 0;
      font-size: var(--fs-xs);
      opacity: 0.8;
    }
    .tip {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.6;
      opacity: 0.9;
    }
    .btn.white {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-block-size: 56px;
      border-radius: 999px;
      background: #ffffff;
      color: #1f1f1f;
      border: 0;
      font-size: var(--fs-md);
      font-weight: 600;
      text-decoration: none;
    }
    .btn.line-white {
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: 56px;
      border-radius: 999px;
      background: transparent;
      color: #ffffff;
      box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 55%);
      font-size: var(--fs-md);
      font-weight: 600;
      text-decoration: none;
    }
  `,
})
export class SosAccepted {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(OwnerApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  readonly id = input<string>('');
  protected readonly sos = signal<Sos | null>(null);
  protected readonly linkOk = signal(true);

  protected exact(iso: string): string {
    return bkkClock(iso);
  }

  protected acceptedAt(): string {
    const at = this.sos()?.accepted_by?.at;
    return at ? fmtTime(at) : '';
  }

  protected initials(): string {
    const name = this.sos()?.accepted_by?.display_name?.trim() ?? '';
    return name.slice(0, 2) || '—';
  }

  constructor() {
    pollSos(this.api, () => this.id(), (s) => {
      this.sos.set(s);
      if (s.status === 'open') void this.router.navigate([screenUrl('H09')], { queryParams: { id: s.id }, replaceUrl: true }); // ถูกคืนเรื่อง
      else if (s.status === 'closed') void this.router.navigate([screenUrl('H11-b')], { queryParams: { id: s.id }, replaceUrl: true });
      else if (s.status === 'cancelled') void this.router.navigateByUrl(screenUrl('H03'), { replaceUrl: true });
    }, (ok) => this.linkOk.set(ok));
  }
}

// ── H11-b · ปิดเรื่องแล้ว ────────────────────────────────────────

@Component({
  selector: 'app-sos-closed',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="closedfull">
      <div class="big-ico ok" aria-hidden="true"><app-icon name="check" [size]="44" /></div>
      <h1>{{ i18n.t({ th: 'ปิดเรื่องแล้ว', en: 'SOS closed' }) }}</h1>
      @if (failed()) {
        <section class="card stack" role="alert">
          <strong>{{ i18n.t({ th: 'โหลดสรุปเหตุการณ์ไม่ได้', en: 'Could not load the SOS summary' }) }}</strong>
          <span class="muted small">{{ i18n.t({ th: 'เชื่อมต่อไม่ได้ — ลองอีกครั้ง', en: 'No connection — try again' }) }}</span>
          <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) }}</button>
        </section>
      } @else {
        <div class="ios-group summary">
          @if (toAccept(); as m) {
            <div class="row">
              <span class="grow">{{ i18n.t({ th: 'เวลา', en: 'Time' }) }}<span class="sub">{{ i18n.t({ th: 'ใช้เวลาจนมีคนรับ ', en: 'Time until accepted: ' }) }}{{ m }}</span></span>
            </div>
          }
          <div class="row">
            <span class="grow">{{ i18n.t({ th: 'ผู้ดูแล', en: 'Handled by' }) }}<span class="sub">{{ sos()?.accepted_by?.display_name }} · {{ sos()?.accepted_by?.agency_name }}</span></span>
          </div>
          <div class="row">
            <span class="grow">{{ i18n.t({ th: 'หมายเหตุจากเจ้าหน้าที่', en: 'Note from the officer' }) }}<span class="sub">{{ sos()?.close_note || '—' }}</span></span>
          </div>
        </div>
      }
      <div class="grow"></div>
      <button type="button" class="btn big-btn" (click)="home()">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</button>
    </div>
  `,
  styles: `
    :host {
      display: block;
      min-block-size: 100dvh;
      background: var(--bg);
    }
    .closedfull {
      display: flex;
      flex-direction: column;
      gap: 20px;
      min-block-size: 100dvh;
      padding: 64px 24px 36px;
      text-align: center;
    }
    .closedfull .grow {
      flex: 1;
    }
    h1 {
      margin: 0;
      font-size: clamp(24px, 6.5vw, 30px);
      font-weight: 600;
      line-height: 1.3;
    }
    .summary {
      text-align: left;
    }
    .summary .row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 52px;
      padding: 10px 16px;
    }
    .summary .row .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .summary .row .sub {
      display: block;
      margin-block-start: 2px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .btn.big-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      min-block-size: 56px;
      border-radius: 999px;
      background: var(--ui-primary);
      color: var(--ui-primary-ink);
      border: 0;
      font: inherit;
      font-size: var(--fs-md);
      font-weight: 600;
      cursor: pointer;
    }
    .muted {
      color: var(--text-muted);
    }
    .small {
      font-size: var(--fs-sm);
    }
  `,
})
export class SosClosed implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(OwnerApi);
  private readonly router = inject(Router);
  readonly id = input<string>('');
  protected readonly sos = signal<Sos | null>(null);
  protected readonly failed = signal(false);

  protected exact(iso: string): string {
    return bkkClock(iso);
  }

  protected readonly toAccept = computed(() => {
    const s = this.sos();
    if (!s?.accepted_by) return null;
    return mmss(Math.max(0, Math.round((new Date(s.accepted_by.at).getTime() - new Date(s.created_at).getTime()) / 1000)));
  });

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.sos.set(await this.api.sos(this.id()));
    } catch {
      this.failed.set(true);
    }
  }

  protected home(): void {
    void this.router.navigateByUrl(screenUrl('H03'));
  }
}

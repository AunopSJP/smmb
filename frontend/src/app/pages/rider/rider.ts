import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, Injectable, input, type OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiError } from '../../core/api';
import { DisplaySettings } from '../../core/display-settings';
import { I18n, type Tr } from '../../core/i18n';
import { CODE_ALPHABET, DELIVERY_LIMIT_PER_HOUR, formatCode, normalizeCode } from '../../core/rider-rules';
import { fmtTime } from '../../core/time';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { QrScanner, type ScannerFailure } from '../../shared/qr-scanner';

// ไรเดอร์ — ไม่ต้องสมัคร ไม่ล็อกอิน ไม่เก็บข้อมูลตัวตน (api.md §5)
// ทางเข้าจริง: สแกน QR หน้าตู้ด้วยกล้องมือถือ → ลิงก์ /b/<token> → หน้า R02 · สแกนไม่ได้ → พิมพ์รหัสใต้ QR (R01)
// ตู้ไม่มีปุ่มหน้าตู้แล้ว (2026-10-28) — แจ้งส่งของได้ทาง QR / รหัสใต้ QR เท่านั้น · ใช้ API จริง
// หน้าตาตามต้นแบบ ui-direction-v1-all.html หมวด rider (R01–R04)

/** เวลา 24 ชม. ตามรูปแบบกลาง (A8) */
const hhmm = (ts: number) => fmtTime(new Date(ts));

/** ตัดสินจาก code ของ error เท่านั้น (CLAUDE.md กฎข้อ 10) */
const ERROR_SCREEN: Record<string, string> = {
  QR_INVALID: 'R03',
  QR_REVOKED: 'R03',
  BOX_SERVICE_CLOSED: 'R03-b',
  DELIVERY_LIMIT: 'R03-c',
};

/** token ของ QR หน้าตู้ในลิงก์ /b/<token> (ตรวจซ้ำที่ server อีกชั้น) */
const tokenFromText = (text: string): string | null => {
  try {
    const url = new URL(text.trim(), window.location.origin);
    const m = url.pathname.match(/\/b\/([^/]+)\/?$/);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
};

interface Ticket {
  house_no: string;
  box_code: string;
  box_status: 'active' | 'service_closed';
  delivery_ticket: string;
}

/** ตู้ที่ไรเดอร์เพิ่งสแกน/พิมพ์รหัสผ่าน (api.md §5) — เก็บในหน่วยความจำเท่านั้น ไม่เก็บอะไรของไรเดอร์ */
@Injectable({ providedIn: 'root' })
export class RiderApi {
  private readonly http = inject(HttpClient);
  readonly ticket = signal<Ticket | null>(null);
  /** เวลาที่จะแจ้งส่งของได้อีกครั้งจาก 429 DELIVERY_LIMIT (`retry_at`) */
  readonly retryAt = signal<string | null>(null);

  private rememberRetry(body: Record<string, unknown>): void {
    const at = body['retry_at'];
    this.retryAt.set(typeof at === 'string' && at ? at : null);
  }

  /** คืน code ของ error (หรือ null ถ้าผ่าน) */
  async open(path: string): Promise<string | null> {
    this.retryAt.set(null);
    try {
      const t = await firstValueFrom(this.http.get<Ticket>(path));
      this.ticket.set(t);
      return t.box_status === 'active' ? null : 'BOX_SERVICE_CLOSED';
    } catch (err) {
      const e = apiError(err);
      this.rememberRetry(e.body);
      return e.code ?? (e.status === 0 ? 'OFFLINE' : e.status === 404 ? 'QR_INVALID' : 'ERROR');
    }
  }

  async deliver(message?: string): Promise<string | null> {
    const t = this.ticket();
    if (!t) return 'TICKET_EXPIRED';
    this.retryAt.set(null);
    const text = message?.trim();
    try {
      await firstValueFrom(
        this.http.post('/api/v1/public/deliveries', {
          delivery_ticket: t.delivery_ticket,
          ...(text ? { message: text } : {}),
        }),
      );
      this.ticket.set(null);
      return null;
    } catch (err) {
      const e = apiError(err);
      this.rememberRetry(e.body);
      return e.code ?? (e.status === 0 ? 'OFFLINE' : 'ERROR');
    }
  }
}

// ── สไตล์ร่วมของหน้าไรเดอร์ (ตามต้นแบบ Cairn/iPhone · ใช้โทเคน --ui-*) ──────────────

const RIDER_CSS = `
:host { display: flex; flex: 1; min-inline-size: 0; }
.rider-page { flex: 1; display: flex; flex-direction: column; gap: 16px; min-inline-size: 0; }
.rider-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-block-size: 44px; }
.eyebrow { font-size: var(--fs-sm); font-weight: 500; color: var(--ui-muted, var(--text-muted)); }
.large-title { margin: 2px 0 0; font-size: clamp(28px, 7.5vw, 32px); font-weight: 600; line-height: 1.25; letter-spacing: -0.015em; text-wrap: balance; }
.push-desc { margin: 0; font-size: var(--fs-base); line-height: 1.6; color: var(--ui-muted, var(--text-muted)); text-wrap: pretty; }
.rider-lang { display: inline-grid; place-items: center; min-block-size: 44px; min-inline-size: 44px; padding: 0 12px; border: 0; border-radius: 999px; background: transparent; color: var(--ui-ink, var(--text)); font: inherit; font-size: var(--fs-sm); font-weight: 600; cursor: pointer; touch-action: manipulation; }
.rider-lang:active { background: color-mix(in srgb, var(--ui-ink, var(--text)) 8%, transparent); }
.rider-primary { background: var(--ui-primary); color: var(--ui-primary-ink); }
.rider-primary:active:not(:disabled) { background: color-mix(in srgb, var(--ui-primary) 86%, #000); }
.rider-primary:disabled { opacity: 0.5; cursor: not-allowed; }
.center { text-align: center; }
.m-foot { margin: 8px 0 0; font-size: var(--fs-sm); line-height: 1.6; color: var(--ui-muted, var(--text-muted)); }
.danger-text { margin: 8px 0 0; }

/* R01 · พิมพ์รหัส */
.rider-form { flex: 1; display: flex; flex-direction: column; min-inline-size: 0; }
.rider-head { display: grid; gap: 6px; }
.code-entry { position: relative; margin: 8px 0 20px; }
.code-display { display: flex; align-items: center; justify-content: center; gap: 6px; }
.code-display span { display: grid; place-items: center; inline-size: clamp(28px, 8.2vw, 38px); block-size: 50px; border-radius: 12px; background: var(--ui-b100); box-shadow: inset 0 0 0 1px var(--ui-edge); color: var(--ui-ink); font-family: var(--font-mono); font-size: var(--fs-lg); font-weight: 500; }
.code-display span.cur { box-shadow: inset 0 0 0 1.5px var(--ui-ink); }
.code-display i { align-self: center; color: var(--ui-placeholder); font-style: normal; font-weight: 600; }
.rider-code-overlay { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; margin: 0; border: 0; padding: 0; opacity: 0; background: transparent; color: transparent; cursor: text; font-size: 16px; }
.rider-keypad { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.rider-key { display: grid; place-items: center; min-block-size: 50px; min-inline-size: 0; border: 0; border-radius: 16px; background: var(--ui-b100); box-shadow: var(--ui-ring); color: var(--ui-ink); font-family: var(--font-mono), var(--font); font-size: var(--fs-lg); font-weight: 500; cursor: pointer; touch-action: manipulation; }
.rider-key:active { background: var(--ui-b300); transform: scale(0.97); }
.rider-form .rider-primary { margin-block-start: 16px; min-block-size: 56px; }
.rider-scan { flex: 1; display: flex; flex-direction: column; gap: 14px; min-inline-size: 0; }
.rider-scan-head { display: grid; gap: 6px; text-align: center; }
.rider-scanner { inline-size: min(100%, 360px); margin-inline: auto; }

/* R02 · ส่งของ */
.rider-page-body { flex: 1; display: flex; flex-direction: column; gap: 16px; min-inline-size: 0; }
.rider-card { display: grid; gap: 6px; padding: 16px; border-radius: var(--ui-radius-card, 20px); background: var(--ui-b100); box-shadow: var(--ui-ring); }
.rider-card p { margin: 0; font-size: var(--fs-sm); line-height: 1.6; color: var(--ui-muted, var(--text-muted)); }
.rider-chip { display: inline-flex; align-items: center; gap: 6px; justify-self: start; padding: 3px 10px; border-radius: 999px; background: color-mix(in srgb, var(--ui-ok) 12%, transparent); color: var(--ui-ok); font-size: var(--fs-xs); font-weight: 500; }
.rider-chip .dot { inline-size: 6px; block-size: 6px; border-radius: 50%; background: currentColor; }
.rider-message { display: grid; gap: 6px; }
.rider-message .fl { display: flex; align-items: baseline; gap: 4px; font-size: var(--fs-sm); font-weight: 500; color: var(--ui-ink, var(--text)); }
.rider-message small { font-weight: 400; color: var(--ui-muted, var(--text-muted)); }
.rider-message textarea { inline-size: 100%; min-block-size: 84px; padding: 12px 14px; border: 0; border-radius: var(--ui-radius-field, 14px); background: var(--ui-b100); box-shadow: inset 0 0 0 1px var(--ui-edge); color: var(--ui-ink, var(--text)); font: inherit; font-size: max(16px, var(--fs-base)); line-height: 1.5; resize: vertical; }
.rider-message textarea::placeholder { color: var(--ui-placeholder); }
.rider-message textarea:focus { outline: none; box-shadow: inset 0 0 0 1.5px var(--ui-ink); }
.rider-message textarea:disabled { opacity: 0.6; }
.rider-bottom { margin-block-start: auto; display: grid; gap: 4px; padding-block-start: 8px; }
.rider-bottom .rider-primary { min-block-size: 56px; }
.rider-alert { margin: 0; padding: 12px 14px; border-radius: var(--ui-radius-field, 14px); background: color-mix(in srgb, var(--ui-bad) 8%, var(--ui-b100)); box-shadow: 0 0 0 1px color-mix(in srgb, var(--ui-bad) 32%, transparent); color: var(--ui-ink, var(--text)); font-size: var(--fs-sm); line-height: 1.55; }
.rider-alert a { display: inline-block; margin-block-start: 4px; color: var(--ui-accent, var(--brand-text)); font-weight: 500; }
.rider-fallback { flex: 1; display: flex; flex-direction: column; gap: 16px; }
.rider-fallback p { margin: 0; line-height: 1.6; }

/* R03 / R03-b / R03-c / R04 · หน้าแจ้งผลเต็มจอ */
.rider-result { position: relative; flex: 1; display: flex; flex-direction: column; align-items: center; gap: 16px; padding: 56px 4px 8px; text-align: center; min-inline-size: 0; color: var(--ui-ink, var(--text)); }
.rider-result.plain { background: var(--ui-b200); margin: -12px -20px calc(-28px - env(safe-area-inset-bottom)); padding: 56px 20px calc(28px + env(safe-area-inset-bottom)); }
.rider-result.plain::before { content: ""; flex: 1; }
.rider-result-lang { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; z-index: 1; }
.rider-result .big-ico { margin-inline: auto; flex: none; }
.rider-result-title { margin: 0; max-inline-size: 340px; font-size: clamp(26px, 7.2vw, 30px); font-weight: 600; line-height: 1.3; text-wrap: balance; }
.rider-result-body { margin: 0; max-inline-size: 340px; font-size: var(--fs-md); line-height: 1.6; color: var(--ui-muted, var(--text-muted)); text-wrap: balance; }
.rider-result-grow { flex: 1; min-block-size: 0; }
.rider-result-actions { inline-size: 100%; display: grid; gap: 8px; }
.rider-result-actions .btn { min-block-size: 56px; }
.rider-link-btn { inline-size: 100%; min-block-size: 52px; padding: 14px; border: 0; border-radius: 999px; background: transparent; color: var(--ui-ink, var(--text)); font: inherit; font-size: var(--fs-base); font-weight: 500; text-align: center; cursor: pointer; touch-action: manipulation; }
.rider-link-btn:active { background: color-mix(in srgb, var(--ui-ink, var(--text)) 8%, transparent); }
.rider-ghost { background: var(--ui-b100); color: var(--ui-ink, var(--text)); box-shadow: var(--ui-ring); }
.rider-ghost:active:not(:disabled) { background: var(--ui-b300); }
.rider-result.ok { background: var(--success-bg); color: var(--success-fg); padding: 64px 24px calc(36px + env(safe-area-inset-bottom)); gap: 12px; }
.rider-result.ok .big-ico { background: rgb(255 255 255 / 16%); color: #fff; }
.rider-result-line { margin: 0; font-size: var(--fs-md); font-weight: 500; }
.rider-result-meta { margin: 0; font-size: var(--fs-sm); opacity: 0.85; }
@media (min-width: 701px) {
  .rider-result.plain { margin: 0; border-radius: var(--ui-radius-card, 20px); padding: 40px 24px 24px; }
}
`;

// ── ชิ้นส่วนเล็ก: ปุ่มสลับภาษา (ไรเดอร์เข้าหน้าตั้งค่าไม่ได้) ────────────────────────

@Component({
  selector: 'app-rider-lang',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button type="button" class="rider-lang" [attr.lang]="i18n.lang() === 'th' ? 'en' : 'th'" [attr.aria-label]="i18n.lang() === 'th' ? 'EN · Switch to English' : 'TH · เปลี่ยนเป็นภาษาไทย'" (click)="toggle()">{{ i18n.lang() === 'th' ? 'EN' : 'TH' }}</button>`,
  styles: [RIDER_CSS],
})
export class RiderLang {
  protected readonly i18n = inject(I18n);
  private readonly display = inject(DisplaySettings);
  protected toggle(): void {
    this.display.lang.set(this.i18n.lang() === 'th' ? 'en' : 'th');
  }
}

// ── R01 · พิมพ์รหัสตู้ ──────────────────────────────────────

@Component({
  selector: 'app-rider-code',
  imports: [Icon, QrScanner, RiderLang],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rider-page">
      <div class="rider-top">
        <span class="eyebrow">Smart Mailbox</span>
        <app-rider-lang />
      </div>

      @if (scanning()) {
        <section class="rider-scan">
          <div class="rider-scan-head">
            <h1 class="large-title">{{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan the QR on the box' }) }}</h1>
            <p class="push-desc">{{ i18n.t({ th: 'วาง QR หน้าตู้ในกรอบกล้อง', en: 'Put the box QR inside the camera frame' }) }}</p>
          </div>
          <div class="rider-scanner">
            <app-qr-scanner (scanned)="onScanned($event)" (failed)="onScanFailed($event)" />
          </div>
          @if (scanFailText(); as text) {
            <p class="danger-text small center" role="alert">{{ i18n.t(text) }}</p>
          }
          <button type="button" class="btn rider-ghost" data-testid="rider-scan-cancel" (click)="stopScan()">
            {{ i18n.t({ th: 'กลับไปพิมพ์รหัส', en: 'Type the code instead' }) }}
          </button>
        </section>
      } @else {
        <form class="rider-form" (submit)="$event.preventDefault(); go()">
          <div class="rider-head">
            <h1 class="large-title" data-testid="rider-code-title">{{ i18n.t({ th: 'แจ้งส่งของ', en: 'Report a delivery' }) }}</h1>
            <p class="push-desc">{{ i18n.t({ th: 'พิมพ์รหัสที่อยู่ใต้ QR หน้าตู้', en: 'Type the code under the QR on the box' }) }}</p>
          </div>

          <div class="code-entry">
            <div class="code-display" aria-hidden="true" data-testid="rider-code-display">
              @for (i of slotIndexes; track i) {
                @if (i === 4) {
                  <i>–</i>
                }
                <span [class.cur]="i === cursor()" [attr.data-testid]="'rider-code-slot-' + i">{{ slots()[i] }}</span>
              }
            </div>
            <input
              class="rider-code-overlay"
              type="text"
              [attr.aria-label]="i18n.t({ th: 'รหัสตู้', en: 'Mailbox code' })"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              maxlength="12"
              inputmode="none"
              data-testid="rider-code-input"
              [value]="code()"
              (input)="onInput($any($event.target))"
            />
          </div>

          <div class="rider-keypad" role="group" [attr.aria-label]="i18n.t({ th: 'แป้นพิมพ์รหัส', en: 'Code keypad' })" data-testid="rider-keypad">
            @for (c of keys; track c) {
              <button type="button" class="rider-key" [attr.data-testid]="'rider-key-' + c" (click)="press(c)">{{ c }}</button>
            }
            <button type="button" class="rider-key" data-testid="rider-camera" [attr.aria-label]="i18n.t({ th: 'สแกน QR ด้วยกล้อง', en: 'Scan QR with camera' })" (click)="startScan()">
              <app-icon name="camera" [size]="22" />
            </button>
            <button type="button" class="rider-key" data-testid="rider-back" [attr.aria-label]="i18n.t({ th: 'ลบ', en: 'Delete' })" (click)="backspace()">
              <app-icon name="backspace" [size]="22" />
            </button>
          </div>

          @if (locked()) {
            <p class="danger-text small" role="alert" data-testid="rider-code-locked">
              {{ i18n.t({ th: 'พิมพ์ผิดหลายครั้ง รอสักครู่แล้วลองอีกครั้ง', en: 'Too many wrong codes — wait a moment and try again' }) }}
            </p>
          } @else if (offline()) {
            <p class="danger-text small" role="alert" data-testid="rider-code-offline">{{ i18n.t({ th: 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ ลองอีกครั้ง', en: 'No connection — try again' }) }}</p>
          } @else if (failed()) {
            <p class="danger-text small" role="alert" data-testid="rider-code-failed">{{ i18n.t({ th: 'ทำรายการไม่สำเร็จ ลองอีกครั้ง', en: 'Something went wrong — try again' }) }}</p>
          }
          @if (tooShort()) {
            <p class="danger-text small" role="alert" data-testid="rider-code-short">{{ i18n.t({ th: 'รหัสต้องมี 8 ตัว — ดูใต้ QR ที่หน้าตู้', en: 'The code has 8 characters — see under the QR on the box' }) }}</p>
          }

          <button type="submit" class="btn big rider-primary" data-testid="rider-code-submit" [disabled]="busy()">{{ i18n.t({ th: 'ถัดไป', en: 'Next' }) }}</button>
          <p class="m-foot center">{{ i18n.t({ th: 'หรือสแกน QR หน้าตู้ด้วยกล้องโทรศัพท์', en: 'Or scan the QR on the box with your phone camera' }) }}</p>
        </form>
      }
    </div>
  `,
  styles: [RIDER_CSS],
})
export class RiderCode {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(RiderApi);
  private readonly router = inject(Router);
  protected readonly code = signal('');
  protected readonly fmt = formatCode;
  protected readonly keys = CODE_ALPHABET.split('');
  protected readonly slotIndexes = [0, 1, 2, 3, 4, 5, 6, 7];
  protected readonly slots = computed(() => {
    const n = normalizeCode(this.code());
    return Array.from({ length: 8 }, (_, i) => n[i] ?? '');
  });
  protected readonly cursor = computed(() => {
    const n = normalizeCode(this.code()).length;
    return n < 8 ? n : -1;
  });
  protected readonly scanning = signal(false);
  protected readonly scanFailure = signal<ScannerFailure | null>(null);
  protected readonly scanFailText = computed<Tr | null>(() => {
    const f = this.scanFailure();
    if (!f) return null;
    if (f === 'denied') return { th: 'ไม่ได้รับสิทธิ์กล้อง — เปิดสิทธิ์กล้องในเบราว์เซอร์แล้วลองอีกครั้ง', en: 'Camera permission denied — allow camera access in your browser and try again' };
    if (f === 'unsupported') return { th: 'เครื่องนี้สแกน QR ด้วยกล้องในแอปไม่ได้ — พิมพ์รหัสใต้ QR แทน', en: 'This device cannot scan QR in the app — type the code under it instead' };
    return { th: 'เปิดกล้องไม่สำเร็จ — ลองอีกครั้งหรือพิมพ์รหัสใต้ QR', en: 'Couldn’t open the camera — try again or type the code' };
  });
  protected press(c: string): void {
    this.tooShort.set(false);
    this.code.set(formatCode(this.code() + c));
  }
  protected backspace(): void {
    this.code.set(formatCode(normalizeCode(this.code()).slice(0, -1)));
    this.tooShort.set(false);
  }
  protected onInput(el: HTMLInputElement): void {
    this.tooShort.set(false);
    const next = formatCode(el.value);
    this.code.set(next);
    if (el.value !== next) el.value = next;
  }
  protected readonly ready = computed(() => normalizeCode(this.code()).length === 8);
  protected readonly busy = signal(false);
  protected readonly locked = signal(false);
  protected readonly offline = signal(false);
  protected readonly failed = signal(false);
  /** กดไปต่อทั้งที่รหัสยังไม่ครบ 8 ตัว */
  protected readonly tooShort = signal(false);

  protected startScan(): void {
    this.scanFailure.set(null);
    this.scanning.set(true);
  }

  protected stopScan(): void {
    this.scanning.set(false);
    this.scanFailure.set(null);
  }

  protected onScanFailed(failure: ScannerFailure): void {
    this.scanFailure.set(failure);
  }

  protected async onScanned(e: { text: string; ms: number }): Promise<void> {
    if (this.busy()) return;
    const token = tokenFromText(e.text);
    if (!token) {
      this.scanning.set(false);
      void this.router.navigateByUrl(`${screenUrl('R03')}?from=qr`);
      return;
    }
    this.busy.set(true);
    const code = await this.api.open(`/api/v1/public/qr/${encodeURIComponent(token)}`);
    this.busy.set(false);
    if (code === null) {
      void this.router.navigateByUrl(screenUrl('R02'));
      return;
    }
    if (await this.handleError(code, 'qr')) return;
    this.scanning.set(false);
    this.locked.set(code === 'CODE_ATTEMPTS_EXCEEDED' || code === 'RATE_LIMITED');
    this.offline.set(code === 'OFFLINE');
    this.failed.set(!this.locked() && !this.offline());
  }

  /** GET /public/codes/:code → { house_no, box_code, box_status, delivery_ticket } · ผิด 3 ครั้งติดกัน → 429 รอ */
  protected async go(): Promise<void> {
    if (this.busy()) return;
    if (!this.ready()) {
      this.tooShort.set(true);
      return;
    }
    this.busy.set(true);
    const code = await this.api.open(`/api/v1/public/codes/${encodeURIComponent(normalizeCode(this.code()))}`);
    this.busy.set(false);
    this.locked.set(code === 'CODE_ATTEMPTS_EXCEEDED' || code === 'RATE_LIMITED');
    this.offline.set(code === 'OFFLINE');
    this.failed.set(!!code && !ERROR_SCREEN[code] && code !== 'OFFLINE' && code !== 'CODE_ATTEMPTS_EXCEEDED' && code !== 'RATE_LIMITED');
    if (code === null) void this.router.navigateByUrl(screenUrl('R02'));
    else await this.handleError(code, 'code');
  }

  private async handleError(code: string, from: 'qr' | 'code'): Promise<boolean> {
    const target = ERROR_SCREEN[code];
    if (!target) return false;
    if (target === 'R03') await this.router.navigateByUrl(`${screenUrl('R03')}?from=${from}`);
    else if (target === 'R03-c') {
      const at = this.api.retryAt();
      await this.router.navigateByUrl(`${screenUrl('R03-c')}${at ? `?at=${encodeURIComponent(at)}` : ''}`);
    } else await this.router.navigateByUrl(screenUrl(target));
    return true;
  }
}

// ── R02 · ส่งของ ────────────────────────────────────────────

@Component({
  selector: 'app-rider-deliver',
  imports: [Icon, RouterLink, RiderLang],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rider-page">
      <div class="rider-top">
        <span class="eyebrow">Smart Mailbox</span>
        <app-rider-lang />
      </div>

      @if (api.ticket(); as t) {
        <div class="rider-page-body">
          <div class="rider-head">
            <div class="eyebrow" data-testid="rider-deliver-box">{{ i18n.t({ th: 'ตู้ ', en: 'Mailbox ' }) }}{{ t.box_code }}</div>
            <h1 class="large-title" data-testid="rider-deliver-title">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House no. ' }) }}{{ t.house_no }}</h1>
          </div>

          <div class="rider-card">
            <span class="rider-chip"><span class="dot"></span>{{ i18n.t({ th: 'ตู้เปิดรับ', en: 'Box open' }) }}</span>
            <p>{{ i18n.t({ th: 'กดแจ้งหลังวางของในตู้แล้ว เจ้าของบ้านจะได้รับแจ้งเตือนทันที', en: 'Tap report after placing the parcel in the box — the owner is notified right away' }) }}</p>
          </div>

          @if (expired()) {
            <p class="rider-alert" role="alert" data-testid="rider-deliver-expired">
              {{ i18n.t({ th: 'เปิดหน้านี้ค้างไว้นานเกินไป — สแกน QR หน้าตู้อีกครั้ง', en: 'This page was open too long — scan the QR on the box again' }) }}
              <a [routerLink]="url('R01')">{{ i18n.t({ th: 'หรือพิมพ์รหัสใต้ QR', en: 'or type the code under it' }) }}</a>
            </p>
          }

          <label class="rider-message">
            <span class="fl">{{ i18n.t({ th: 'ข้อความถึงเจ้าของ', en: 'Message to the owner' }) }} <small>({{ i18n.t({ th: 'ไม่บังคับ', en: 'optional' }) }})</small></span>
            <textarea
              rows="2"
              maxlength="200"
              data-testid="rider-deliver-message"
              [disabled]="busy() || expired()"
              [value]="message()"
              (input)="message.set($any($event.target).value)"
              [placeholder]="i18n.t({ th: 'เช่น วางไว้ในตู้แล้วครับ', en: 'e.g. Left it in the box' })"
            ></textarea>
          </label>

          <div class="rider-bottom">
            <button type="button" class="btn big rider-primary" data-testid="rider-deliver-submit" [disabled]="busy() || expired()" (click)="deliver()">
              <app-icon name="truck" [size]="22" />
              {{ i18n.t({ th: 'แจ้งว่าส่งของแล้ว', en: 'Report delivered' }) }}
            </button>
            <p class="m-foot center">{{ i18n.t({ th: 'ไม่ต้องสมัคร ไม่เก็บข้อมูลของคุณ', en: 'No sign-up, no personal data kept' }) }}</p>
            @if (failed()) {
              <p class="danger-text small center" role="alert" data-testid="rider-deliver-failed">{{ i18n.t({ th: 'ส่งไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t send — try again' }) }}</p>
            }
          </div>
        </div>
      } @else if (loading()) {
        <p class="push-desc center" role="status">{{ i18n.t({ th: 'กำลังเปิดตู้…', en: 'Opening the mailbox…' }) }}</p>
      } @else if (openError(); as why) {
        <div class="rider-fallback">
          <p role="alert">{{ i18n.t(why) }}</p>
          <div class="rider-bottom">
            <button type="button" class="btn big rider-primary" data-testid="rider-deliver-retry" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) }}</button>
            <a class="btn rider-ghost" [routerLink]="url('R01')">{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code' }) }}</a>
          </div>
        </div>
      } @else {
        <div class="rider-fallback">
          <p>{{ i18n.t({ th: 'สแกน QR หน้าตู้ด้วยกล้องมือถือ หรือพิมพ์รหัสใต้ QR', en: 'Scan the QR on the box with your phone camera, or type the code under it' }) }}</p>
          <div class="rider-bottom">
            <a class="btn big rider-primary" [routerLink]="url('R01')">{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code' }) }}</a>
          </div>
        </div>
      }
    </div>
  `,
  styles: [RIDER_CSS],
})
export class RiderDeliver implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly api = inject(RiderApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  /** ?qr=<token> มาจากลิงก์ /b/<token> (กล้องมือถือเปิดลิงก์ใน QR หน้าตู้) */
  readonly qr = input<string>();
  protected readonly message = signal('');
  protected readonly busy = signal(false);
  protected readonly loading = signal(false);
  protected readonly expired = signal(false);
  protected readonly failed = signal(false);

  /** เปิดตู้ไม่ได้เพราะเน็ต/ถูกจำกัดความถี่/server ผิดพลาด → อยู่หน้าเดิม (ไม่ใช่ "QR ไม่ถูกต้อง") */
  protected readonly openError = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  /** GET /public/qr/:token */
  protected async load(): Promise<void> {
    const token = this.qr();
    if (!token) return; // มาจาก R01 (มี ticket แล้ว) หรือเปิดตรง ๆ
    this.openError.set(null);
    this.loading.set(true);
    const code = await this.api.open(`/api/v1/public/qr/${encodeURIComponent(token)}`);
    this.loading.set(false);
    if (!code) return;
    if (await this.handleError(code)) return;
    if (code === 'OFFLINE') this.openError.set({ th: 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ ตรวจสัญญาณแล้วลองอีกครั้ง', en: 'No connection — check your signal and try again' });
    else if (code === 'RATE_LIMITED' || code === 'CODE_ATTEMPTS_EXCEEDED') this.openError.set({ th: 'ลองบ่อยเกินไป รอสักครู่แล้วลองอีกครั้ง', en: 'Too many tries — wait a moment and try again' });
    else this.openError.set({ th: 'เปิดตู้ไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t open the mailbox — try again' });
  }

  /** POST /public/deliveries { delivery_ticket, message? } — กันกดซ้ำระหว่างส่ง */
  protected async deliver(): Promise<void> {
    const t = this.api.ticket();
    if (!t || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const code = await this.api.deliver(this.message());
    this.busy.set(false);
    if (code === null) {
      void this.router.navigate([screenUrl('R04')], { queryParams: { house: t.house_no, at: hhmm(Date.now()) }, replaceUrl: true });
    } else if (code === 'TICKET_EXPIRED') {
      this.expired.set(true);
    } else if (!(await this.handleError(code))) {
      this.failed.set(true);
    }
  }

  private async handleError(code: string): Promise<boolean> {
    const target = ERROR_SCREEN[code];
    if (!target) return false;
    if (target === 'R03') await this.router.navigateByUrl(`${screenUrl('R03')}?from=qr`, { replaceUrl: true });
    else if (target === 'R03-c') {
      const at = this.api.retryAt();
      await this.router.navigateByUrl(`${screenUrl('R03-c')}${at ? `?at=${encodeURIComponent(at)}` : ''}`, { replaceUrl: true });
    } else await this.router.navigateByUrl(screenUrl(target), { replaceUrl: true });
    return true;
  }
}

// ── R03 · QR ไม่ถูกต้อง ────────────────────────────────────────

@Component({
  selector: 'app-rider-invalid',
  imports: [Icon, RouterLink, RiderLang],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rider-result plain">
      <app-rider-lang class="rider-result-lang" />
      <span class="big-ico bad" aria-hidden="true"><app-icon name="close" [size]="44" /></span>
      <h1 class="rider-result-title" role="alert" data-testid="rider-invalid-title">{{ title() }}</h1>
      <p class="rider-result-body">{{ body() }}</p>
      <div class="rider-result-grow"></div>
      <div class="rider-result-actions">
        <a class="btn big rider-primary" data-testid="rider-invalid-type-code" [routerLink]="url('R01')">
          <app-icon name="keyboard" [size]="22" />
          {{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code under the QR' }) }}
        </a>
      </div>
    </div>
  `,
  styles: [RIDER_CSS],
})
export class RiderInvalid {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  /** ?from=qr|code — ข้อความให้ตรงกับทางที่เข้ามา */
  readonly from = input<string>();
  protected readonly title = computed(() =>
    this.from() === 'code'
      ? this.i18n.t({ th: 'รหัสนี้ไม่ใช่ของระบบ', en: 'That code is not for this system' })
      : this.i18n.t({ th: 'QR นี้ไม่ใช่ของระบบ', en: 'This QR is not from this system' }),
  );
  protected readonly body = computed(() =>
    this.from() === 'code'
      ? this.i18n.t({ th: 'ลองตรวจรหัสใต้ QR แล้วพิมพ์อีกครั้ง หรือแจ้งเจ้าของบ้านโดยตรง', en: 'Check the code under the QR and try again, or contact the owner directly' })
      : this.i18n.t({ th: 'ลองพิมพ์รหัสใต้ QR แทน หรือแจ้งเจ้าของบ้านโดยตรง', en: 'Try typing the code under the QR instead, or contact the owner directly' }),
  );
}

// ── R03-b · ตู้ปิดบริการ ─────────────────────────────────────

@Component({
  selector: 'app-rider-closed',
  imports: [Icon, RiderLang],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rider-result plain">
      <app-rider-lang class="rider-result-lang" />
      <span class="big-ico" aria-hidden="true"><app-icon name="lock" [size]="44" /></span>
      <h1 class="rider-result-title" role="alert" data-testid="rider-closed-title">{{ i18n.t({ th: 'ตู้นี้ปิดรับแจ้งชั่วคราว', en: 'This mailbox is not taking reports right now' }) }}</h1>
      <p class="rider-result-body">{{ i18n.t({ th: 'ฝากของตามปกติได้ แต่ระบบจะไม่แจ้งเจ้าของบ้าน', en: 'You can still leave the parcel as usual, but the owner will not be notified' }) }}</p>
      <div class="rider-result-grow"></div>
      <div class="rider-result-actions">
        <button type="button" class="rider-link-btn" data-testid="rider-closed-close" (click)="closePage()">{{ i18n.t({ th: 'ปิดหน้านี้', en: 'Close this page' }) }}</button>
      </div>
    </div>
  `,
  styles: [RIDER_CSS],
})
export class RiderClosed {
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);

  /** ปิดแท็บถ้าเบราว์เซอร์อนุญาต · ถ้าปิดไม่ได้ (ข้อจำกัดเบราว์เซอร์) กลับหน้า R01 เพื่อไม่ให้ค้าง */
  protected closePage(): void {
    try {
      window.close();
    } catch {
      // เบราว์เซอร์ไม่อนุญาตให้ปิด — ใช้ทางออกด้านล่าง
    }
    setTimeout(() => {
      if (!window.closed) void this.router.navigateByUrl(screenUrl('R01'), { replaceUrl: true });
    }, 250);
  }
}

// ── R03-c · แจ้งส่งของบ่อยเกินไป ───────────────────────────────

@Component({
  selector: 'app-rider-limited',
  imports: [Icon, RouterLink, RiderLang],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rider-result plain">
      <app-rider-lang class="rider-result-lang" />
      <span class="big-ico warn" aria-hidden="true"><app-icon name="clock" [size]="44" /></span>
      <h1 class="rider-result-title" role="alert" data-testid="rider-limited-title">
        {{ i18n.t({ th: 'แจ้งที่ตู้นี้ครบ ' + limit + ' ครั้งในชั่วโมงนี้แล้ว', en: 'Reported at this mailbox ' + limit + ' times this hour' }) }}
      </h1>
      <p class="rider-result-body" data-testid="rider-limited-retry">{{ retryText() }}</p>
      <div class="rider-result-grow"></div>
      <div class="rider-result-actions">
        <a class="btn big rider-ghost" data-testid="rider-limited-back" [routerLink]="url('R01')">{{ i18n.t({ th: 'กลับ', en: 'Back' }) }}</a>
      </div>
    </div>
  `,
  styles: [RIDER_CSS],
})
export class RiderLimited {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly limit = DELIVERY_LIMIT_PER_HOUR;
  /** ?at=<ISO retry_at> จาก 429 DELIVERY_LIMIT */
  readonly at = input<string>();
  protected readonly retryText = computed(() => {
    const raw = this.at();
    const d = raw ? new Date(raw) : null;
    if (d && !Number.isNaN(d.getTime())) {
      return this.i18n.t({ th: 'ลองใหม่ได้อีกครั้งเวลา ' + fmtTime(d), en: 'You can try again at ' + fmtTime(d) });
    }
    return this.i18n.t({ th: 'ลองใหม่ได้อีกครั้งภายหลัง', en: 'You can try again later' });
  });
}

// ── R04 · ส่งสำเร็จ ─────────────────────────────────────────

@Component({
  selector: 'app-rider-done',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rider-result ok" role="status" data-testid="rider-done">
      <div class="rider-result-grow"></div>
      <span class="big-ico" aria-hidden="true"><app-icon name="check" [size]="44" /></span>
      <h1 class="rider-result-title" data-testid="rider-done-title">{{ i18n.t({ th: 'แจ้งเจ้าของบ้านแล้ว', en: 'Owner notified' }) }}</h1>
      <p class="rider-result-line">
        {{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ house() }}@if (at()) { · {{ at() }} }
      </p>
      <div class="rider-result-grow"></div>
      <p class="rider-result-meta">{{ i18n.t({ th: 'ขอบคุณที่ใช้ Smart Mailbox', en: 'Thank you for using Smart Mailbox' }) }}</p>
    </div>
  `,
  styles: [RIDER_CSS],
})
export class RiderDone {
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  readonly house = input<string>();
  readonly at = input<string>();

  constructor() {
    // เปิดหน้านี้ตรง ๆ โดยไม่ได้แจ้งส่งของจริง (ไม่มีบ้านเลขที่) → อย่าขึ้น "ส่งแล้ว" ลอย ๆ กลับหน้าแรกของไรเดอร์
    queueMicrotask(() => {
      if (!this.house()) void this.router.navigateByUrl(screenUrl('R01'), { replaceUrl: true });
    });
  }
}

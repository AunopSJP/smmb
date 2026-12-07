import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, type OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiConfig, apiError, isOffline } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { hhmm, type Inspection, InspectionApi, type OfficerSummary, type ProblemReason, type QrCondition } from '../../core/inspection-api';
import { fmtTime } from '../../core/time';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { QrImage } from '../../shared/qr-image';
import { cameraAsked, cameraPermission, markCameraAsked, QrScanner, type ScannerFailure } from '../../shared/qr-scanner';
import { CodeKeypad } from '../../shared/code-keypad';
import { DisplaySettings } from '../../core/display-settings';
import { Session } from '../../core/session';
import { cleanCode, formatCode } from '../../core/rider-rules';
import { ScanChime } from '../../core/scan-chime';

/** ตู้ยังไม่พร้อมภายในกี่วินาที → ถามว่าได้ยินเสียงตู้ไหม (api.md §6.3) */
const WAKE_TIMEOUT_S = 30;
/** หน้ารอตู้ / รอผล ถามสถานะทุก 1 วิ (✅) */
const POLL_MS = 1000;
/** ตู้อ่าน QR ประจำตัวผ่าน → ค้าง O06 ให้ได้ยินเสียง/เห็นข้อความก่อนไป O08 (✅ ผู้ใช้สั่ง 2026-11-25) */
const SCANNED_HOLD_MS = 1200;
/** เตือนเมื่อเวลาของงานตรวจเหลือเท่านี้ (วินาที) */
const JOB_WARN_S = 15;

const go = (router: Router, code: string, query?: Record<string, string | number>) =>
  void router.navigate([screenUrl(code)], { queryParams: query, replaceUrl: code !== 'O02' });

/**
 * ผลของ POST /inspections → หน้าถัดไป (ตัดสินจาก code เท่านั้น — กฎข้อ 10)
 * คืนข้อความให้แสดงในหน้าเดิม ถ้าไม่ต้องเปลี่ยนหน้า
 */
async function startInspection(api: InspectionApi, router: Router, body: Parameters<InspectionApi['start']>[0]): Promise<Tr | null> {
  try {
    const ins = await api.start(body);
    go(router, ins.ask_qr_condition ? 'O03' : 'O05', { id: ins.id });
    return null;
  } catch (err) {
    const e = apiError(err);
    switch (e.code) {
      case 'QR_NOT_SYSTEM':
        go(router, 'O04', {
          ...(e.body['admin_alerted'] === true ? { alerted: 1 } : {}),
          // เป็นลิงก์เว็บเท่านั้นจึงเตือนเรื่อง QR ปลอม — บาร์โค้ด/ข้อความบอกแค่ว่าบันทึกแล้ว
          ...('qr_text' in body && /^\s*(https?:\/\/|www\.)/i.test(body.qr_text ?? '') ? { link: 1 } : {}),
        });
        return null;
      case 'NOT_IN_ZONE':
        go(router, 'O04-b', { reason: 'zone' });
        return null;
      case 'OUTSIDE_PATROL_WINDOW': {
        const w = e.body['next_window'] as { start?: string; end?: string } | null;
        go(router, 'O04-b', { reason: 'window', ...(w?.start ? { start: w.start, end: w.end ?? '' } : {}) });
        return null;
      }
      case 'BOX_SERVICE_CLOSED':
        go(router, 'O04-b', { reason: 'closed' });
        return null;
      case 'BOX_OFFLINE':
        go(router, 'O04-b', { reason: 'offline' });
        return null;
      case 'QR_INVALID':
        return 'code' in body
          ? { th: 'รหัสไม่ถูกต้อง ตรวจสอบรหัสใต้ QR อีกครั้ง', en: 'Wrong code — check the code under the QR' }
          : (go(router, 'O04-b', { reason: 'invalid' }), null);
      case 'CODE_ATTEMPTS_EXCEEDED':
      case 'RATE_LIMITED':
        return { th: 'กรอกผิดหลายครั้ง รอสักครู่แล้วลองอีกครั้ง', en: 'Too many tries — wait a moment and try again' };
      default:
        return isOffline(e)
          ? { th: 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ ตรวจสอบสัญญาณแล้วลองอีกครั้ง (ไม่บันทึกแบบออฟไลน์)', en: 'No connection — check your signal and retry (nothing is saved offline)' }
          : { th: 'เกิดข้อผิดพลาด ลองอีกครั้ง', en: 'Something went wrong — try again' };
    }
  }
}

// ── O02 · สแกน QR หน้าตู้ (กล้องจริง) ─────────────────────────────

@Component({
  selector: 'app-officer-scan',
  imports: [RouterLink, Icon, QrScanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex-1 flex flex-col items-center gap-3 pt-3 px-4 pb-0 bg-media-bg text-on-dark">
      <header class="self-stretch flex items-center gap-3">
        <button type="button" class="grid place-items-center size-10 border-0 rounded-full bg-[rgb(255_255_255/12%)] text-on-dark cursor-pointer easy:size-14" (click)="back()" [attr.aria-label]="i18n.t({ th: 'ย้อนกลับ', en: 'Back' })">
          <app-icon name="chevronLeft" [size]="20" />
        </button>
        <h1 class="text-md easy:text-xl">{{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan the mailbox QR' }) }}</h1>
      </header>
      <p class="mt-6 font-strong">{{ i18n.t({ th: 'เล็ง QR หน้าตู้ให้อยู่ในกรอบ', en: 'Fit the mailbox QR inside the frame' }) }}</p>
      @if (ready()) {
        @if (busy()) {
          <p class="checking [font-weight:var(--fw-strong)]!" role="status">{{ i18n.t({ th: 'กำลังตรวจสอบ…', en: 'Checking…' }) }}</p>
        } @else {
          <app-qr-scanner class="scanner [inline-size:min(80vw,_300px)]" (scanned)="onScan($event)" (failed)="onFail($event)">
            <span torch-label>{{ i18n.t({ th: 'ไฟฉาย', en: 'Torch' }) }}</span>
          </app-qr-scanner>
        }
      }
      @if (message(); as m) {
        <p class="msg [background:rgb(255_255_255_/_12%)] rounded-[var(--radius-sm)] p-[10px_14px] text-center" role="alert">{{ i18n.t(m) }}</p>
        <button type="button" class="border-0 rounded-sheet px-[18px] py-2 bg-[rgb(255_255_255/15%)] text-on-dark [font-family:inherit] [font-size:inherit] [line-height:inherit] font-strong cursor-pointer aria-pressed:bg-torch-on-bg aria-pressed:text-torch-on-fg" (click)="message.set(null)">{{ i18n.t({ th: 'สแกนอีกครั้ง', en: 'Scan again' }) }}</button>
      }
      <p class="text-xs opacity-70 easy-hide">{{ i18n.t({ th: 'ใช้ปุ่มในแอปนี้สแกน ไม่ใช่กล้องมือถือ', en: 'Scan with this app, not the phone camera' }) }}</p>
      <section class="sheet mt-auto self-stretch -mx-4 text-text easy:mt-4">
        <h2 class="easy-hide">{{ i18n.t({ th: 'สแกนไม่ติด?', en: 'Can’t scan?' }) }}</h2>
        <p class="muted small easy-hide">
          {{ i18n.t({ th: 'พิมพ์รหัส 8 ตัวที่อยู่ใต้ QR แทนได้ ระบบจะถามสภาพ QR ต่อ', en: 'Type the 8-character code under the QR instead — we will ask about the QR’s condition' }) }}
        </p>
        <a class="btn secondary" [routerLink]="url('O02-b')">{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code' }) }}</a>
      </section>
    </div>
  `,
  styles: `
    .checking {
      margin: 48px 0;
    }
    .cam-strip {
      align-self: stretch;
      margin: 0;
      border-radius: var(--radius-xs);
      background: rgb(0 0 0 / 45%);
      padding: 4px 10px;
      font-size: var(--fs-xs);
      color: rgb(255 255 255 / 85%);
    }
    :host-context([data-mode='easy']) .aim {
      margin-block-start: 40px;
      font-size: var(--fs-xl);
      text-align: center;
    }
  `,
})
export class OfficerScan implements OnInit {
  protected readonly i18n = inject(I18n);
  /** สร้างตั้งแต่หน้าสแกน → การแตะในหน้านี้ปลดล็อกเสียง "ตู้อ่านได้แล้ว" ไว้ใช้ที่ O06 */
  private readonly chime = inject(ScanChime);
  private readonly api = inject(InspectionApi);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  protected readonly url = screenUrl;
  protected readonly ready = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    this.chime.unlock(); // เบราว์เซอร์ที่จำการแตะก่อนหน้าได้ = พร้อมเล่นเลย · ไม่ได้ = รอการแตะในหน้านี้
    const perm = await cameraPermission();
    if (perm === 'denied') return go(this.router, 'O02-b', { camera: 'denied' });
    // ครั้งแรก: อธิบายก่อนว่าขอกล้องไปทำอะไร (O02-c) แล้วเบราว์เซอร์ค่อยถาม
    if (perm !== 'granted' && !cameraAsked()) return go(this.router, 'O02-c');
    this.ready.set(true);
  }

  protected back(): void {
    this.location.back();
  }

  protected async onScan(e: { text: string; ms: number }): Promise<void> {
    this.busy.set(true);
    const msg = await startInspection(this.api, this.router, { qr_text: e.text, scan_ms: e.ms });
    this.busy.set(false);
    this.message.set(msg);
  }

  protected onFail(f: ScannerFailure): void {
    go(this.router, 'O02-b', { camera: f });
  }
}

// ── O02-c · ขอสิทธิ์กล้อง ──────────────────────────────────────

@Component({
  selector: 'app-officer-camera',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex-1 flex flex-col items-center gap-3 pt-3 px-4 pb-0 bg-media-bg text-on-dark">
      <div class="mt-16 text-center opacity-[0.55]">
        <h1 class="text-lg">{{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan the mailbox QR' }) }}</h1>
        <p>{{ i18n.t({ th: 'ครั้งแรกต้องอนุญาตกล้องก่อน', en: 'Allow the camera the first time' }) }}</p>
      </div>
      <section class="sheet mt-auto self-stretch -mx-4 text-text easy:mt-4" role="dialog" aria-modal="true" aria-labelledby="cam-title">
        <h2 id="cam-title" class="flex items-center gap-2.5 text-md!">
          <span class="icon-bubble"><app-icon name="scan" [size]="20" /></span>
          {{ i18n.t({ th: 'แอปจะขอใช้กล้อง', en: 'The app will ask for the camera' }) }}
        </h2>
        <p class="small">
          {{ i18n.t({ th: 'ใช้สแกน QR หน้าตู้เท่านั้น ไม่ถ่ายรูปเก็บ', en: 'Only to scan mailbox QR codes — no photos are kept' }) }}<br />
          {{ i18n.t({ th: 'กด "อนุญาต" ในหน้าต่างที่ขึ้นมา · ถ้าไม่อนุญาต ต้องพิมพ์รหัสใต้ QR ทุกครั้ง', en: 'Tap "Allow" in the pop-up · without it you must type the code every time' }) }}
        </p>
        <div class="grid grid-cols-2 gap-2.5">
          <button type="button" class="btn secondary" (click)="answer(false)">{{ i18n.t({ th: 'พิมพ์รหัสแทน', en: 'Type instead' }) }}</button>
          <button type="button" class="btn" (click)="answer(true)">{{ i18n.t({ th: 'ใช้กล้อง', en: 'Use camera' }) }}</button>
        </div>
      </section>
    </div>
  `,
})
export class OfficerCamera {
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);

  protected answer(allow: boolean): void {
    markCameraAsked();
    go(this.router, allow ? 'O02' : 'O02-b');
  }
}

// ── O02-b · พิมพ์รหัสใต้ QR ────────────────────────────────────

const CAMERA_NOTE: Record<string, Tr> = {
  denied: { th: 'ไม่ได้ให้สิทธิ์กล้อง จึงใช้วิธีพิมพ์แทน (เปิดสิทธิ์ได้ที่การตั้งค่าเบราว์เซอร์)', en: 'Camera not allowed, so type the code (allow it in browser settings)' },
  unsupported: { th: 'เครื่องนี้เปิดกล้องในเว็บไม่ได้ (ต้องเปิดผ่าน https)', en: 'This browser can’t open the camera (needs https)' },
  error: { th: 'เปิดกล้องไม่ได้ ใช้วิธีพิมพ์แทน', en: 'Couldn’t open the camera — type the code instead' },
};

@Component({
  selector: 'app-officer-code',
  imports: [RouterLink, Icon, CodeKeypad],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad">
      <a class="back-link" [routerLink]="url(camera() ? 'O01' : 'O02')"><app-icon name="chevronLeft" [size]="16" />{{
        camera() ? i18n.t({ th: 'หน้าหลัก', en: 'Home' }) : i18n.t({ th: 'กลับไปสแกน', en: 'Back to scanning' })
      }}</a>
      <h1>{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code under the QR' }) }}</h1>
      <p class="muted small">{{ i18n.t({ th: 'รหัส 8 ตัว อยู่ใต้ QR หน้าตู้', en: 'The 8-character code under the mailbox QR' }) }}</p>
      @if (note(); as n) {
        <p class="chip warn note">{{ i18n.t(n) }}</p>
      }
      <form class="stack grow" (submit)="check($event)">
        <label class="field">
          <strong>{{ i18n.t({ th: 'รหัสตู้', en: 'Mailbox code' }) }}</strong>
          <input
            #code
            name="code"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            [attr.inputmode]="display.easyMode() ? 'none' : 'text'"
            maxlength="9"
            [value]="fmt(value())"
            (input)="value.set(normalize(code.value)); code.value = fmt(value()); error.set(null)"
            [attr.aria-invalid]="!!error()"
            aria-describedby="code-hint"
          />
          <span id="code-hint" class="muted small" [class.err]="!!error()" [attr.role]="error() ? 'alert' : null">
            @if (error(); as e) {
              {{ i18n.t(e) }}
            } @else {
              {{ i18n.t({ th: 'พิมพ์ตัวเล็กหรือตัวใหญ่ก็ได้ · ไม่มีตัว 0 O 1 I L ที่สับสนง่าย', en: 'Any case — no 0, O, 1, I or L to confuse' }) }}
            }
          </span>
        </label>
        @if (display.easyMode()) {
          <app-code-keypad (key)="press($event)" (back)="backspace()" />
        }
        <!-- ปุ่มอยู่ติดช่องกรอก (ไม่ดันไปท้ายจอ) — พิมพ์เสร็จนิ้วถึงปุ่มทันที และแป้นพิมพ์มือถือไม่บัง -->
        <button type="submit" class="btn" [disabled]="busy()">
          {{ busy() ? i18n.t({ th: 'กำลังตรวจสอบ…', en: 'Checking…' }) : i18n.t({ th: 'ตรวจสอบรหัส', en: 'Check the code' }) }}
        </button>
      </form>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-lg);
    }
    .back-link {
      display: inline-flex;
      align-items: center;
      min-block-size: 44px;
      padding-block: 6px;
      gap: 4px;
      color: var(--brand-text);
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
      text-decoration: none;
    }
    .note {
      align-self: flex-start;
      white-space: normal;
    }
    .grow {
      flex: 1;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    /* คำแนะนำใต้ช่อง: ไม่หนักเท่าป้ายช่อง (label ตัวหนาส่งต่อมาถึงข้อความนี้) */
    .field .muted {
      font-weight: 400;
    }
    input {
      font: inherit;
      font-size: var(--fs-xl);
      font-weight: var(--fw-strong);
      letter-spacing: 0.1em;
      min-block-size: 60px;
      padding: 8px 14px;
      border-radius: var(--radius-sm);
      border: 2px solid var(--line);
      background: var(--surface);
      color: var(--text);
      text-transform: uppercase;
    }
    input:focus {
      border-color: var(--brand-text);
      box-shadow: var(--focus);
    }
    input[aria-invalid='true'] {
      border-color: var(--sos);
    }
    .err {
      color: var(--sos);
    }
    .tech {
      font-size: var(--fs-xs);
      line-height: 1.7;
      padding: 8px 12px;
    }
    :host-context([data-mode='easy']) input {
      font-size: var(--fs-2xl);
      min-block-size: 76px;
      text-align: center;
    }
  `,
})
export class OfficerCode {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(InspectionApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  /** ?camera=denied|unsupported|error — มาจากเปิดกล้องไม่ได้ */
  readonly camera = input<string>();
  protected readonly note = computed(() => CAMERA_NOTE[this.camera() ?? ''] ?? null);
  protected readonly value = signal('');
  protected readonly error = signal<Tr | null>(null);
  protected readonly busy = signal(false);

  /** ไม่สนตัวเล็กใหญ่ / ขีด / ช่องว่าง (api.md §5) */
  protected normalize(v: string): string {
    return cleanCode(v);
  }

  protected readonly fmt = formatCode;
  protected readonly display = inject(DisplaySettings);
  protected press(c: string): void {
    this.value.set(cleanCode(this.value() + c));
    this.error.set(null);
  }
  protected backspace(): void {
    this.value.set(this.value().slice(0, -1));
    this.error.set(null);
  }

  protected async check(e: Event): Promise<void> {
    e.preventDefault();
    if (this.value().length !== 8) {
      this.error.set({ th: 'รหัสต้องมี 8 ตัว', en: 'The code has 8 characters' });
      return;
    }
    this.busy.set(true);
    this.error.set(await startInspection(this.api, this.router, { code: this.value() }));
    this.busy.set(false);
  }
}

// ── O03 · QR หน้าตู้ดูเป็นยังไง ─────────────────────────────────

const CONDITIONS: { v: QrCondition; label: Tr; wide?: boolean }[] = [
  { v: 'faded', label: { th: 'ซีด / จาง', en: 'Faded' } },
  { v: 'torn', label: { th: 'ขาด / ฉีก', en: 'Torn' } },
  { v: 'missing', label: { th: 'หาย / ไม่มี', en: 'Missing' } },
  { v: 'covered', label: { th: 'มีอะไรติดทับ', en: 'Covered' } },
  { v: 'ok', label: { th: 'ดูปกติ', en: 'Looks fine' }, wide: true },
];

@Component({
  selector: 'app-officer-qr-condition',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad">
      <p class="ok-text small strong">{{ i18n.t({ th: 'รหัสถูกต้อง · บ้านเลขที่ ', en: 'Code OK · house ' }) }}{{ ins()?.box?.house_no }}</p>
      <h1>{{ i18n.t({ th: 'สภาพ QR หน้าตู้เป็นอย่างไร?', en: 'How does the mailbox QR look?' }) }}</h1>
      <p class="muted small easy-hide">{{ i18n.t({ th: 'เลือกสภาพ QR แล้วระบบจะแจ้งให้เปลี่ยนใบใหม่', en: 'Tell us and we will arrange a replacement' }) }}</p>
      <div class="grid" role="radiogroup" [attr.aria-label]="i18n.t({ th: 'สภาพ QR', en: 'QR condition' })">
        @for (c of conditions; track c.v) {
          <button type="button" role="radio" [attr.aria-checked]="picked() === c.v" [class.wide]="c.wide" (click)="picked.set(c.v)">
            {{ i18n.t(c.label) }}
          </button>
        }
      </div>
      <button type="button" class="btn push-end" [disabled]="!picked() || busy()" (click)="next()">
        {{ i18n.t({ th: 'ส่ง แล้วตรวจต่อ', en: 'Send and continue' }) }}
      </button>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-lg);
    }
    .strong {
      font-weight: var(--fw-strong);
    }
    .tech {
      margin: 0;
      font-size: var(--fs-xs);
      color: var(--text-muted);
      overflow-wrap: break-word;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      button {
        min-block-size: 60px;
        border-radius: var(--radius-sm);
        border: 1.5px solid var(--line);
        background: var(--surface);
        color: var(--text);
        font: inherit;
        font-weight: var(--fw-strong);
        cursor: pointer;
      }
      button[aria-checked='true'] {
        border-color: var(--brand-text);
        background: var(--brand-lighter);
        color: var(--brand-text);
      }
      .wide {
        grid-column: 1 / -1;
      }
    }
    :host-context([data-mode='easy']) .grid button {
      min-block-size: 76px;
      font-size: var(--fs-md);
    }
  `,
})
export class OfficerQrCondition implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(InspectionApi);
  private readonly router = inject(Router);
  readonly id = input<string>('');
  protected readonly conditions = CONDITIONS;
  protected readonly picked = signal<QrCondition | null>(null);
  protected readonly busy = signal(false);
  protected readonly ins = signal<Inspection | null>(null);

  async ngOnInit(): Promise<void> {
    this.ins.set(await this.api.get(this.id()).catch(() => null));
  }

  protected async next(): Promise<void> {
    const c = this.picked();
    if (!c) return;
    this.busy.set(true);
    // ส่งไม่ได้ก็ตรวจต่อ (ไม่บล็อกการตรวจ ✅)
    await this.api.qrCondition(this.id(), c).catch(() => null);
    go(this.router, 'O05', { id: this.id() });
  }
}

// ── O04 · QR ไม่ใช่ของระบบ ─────────────────────────────────────

@Component({
  selector: 'app-officer-not-system',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad">
      <div class="result">
        <span class="big-icon danger" aria-hidden="true">!</span>
        <h1 class="danger-text">{{ i18n.t({ th: 'QR นี้ไม่ใช่ของระบบ', en: 'This QR is not from our system' }) }}</h1>
        @if (alerted() || link()) {
        <p class="muted small easy-hide">
          {{ i18n.t({ th: 'อาจมีคนแปะ QR ปลอมทับไว้ อย่าสแกนด้วยกล้องมือถือธรรมดา · ไม่ได้บันทึกการตรวจ', en: 'Someone may have stuck a fake QR on top. Don’t scan it with the normal camera · not recorded' }) }}
        </p>
        }
        <p class="info-box">
          @if (alerted()) {
            <strong class="ok-text"><app-icon name="check" [size]="14" /> {{ i18n.t({ th: 'แจ้งผู้ดูแลระบบแล้วอัตโนมัติ', en: 'Admin alerted automatically' }) }}</strong>
          } @else {
            <strong>{{ i18n.t({ th: 'บันทึกการสแกนแล้ว · ถ้าสงสัยให้แจ้งหัวหน้า', en: 'The scan is recorded · tell your head if it looks suspicious' }) }}</strong>
          }
          @if (alerted() || link()) {
            <span class="muted easy-hide next-step">{{ i18n.t({ th: 'ถ้าเป็น QR ที่ติดอยู่หน้าตู้: ถ่ายภาพไว้เป็นหลักฐาน แจ้งหัวหน้า แล้วลองพิมพ์รหัสใต้ QR แทน', en: 'If this is the sticker on the mailbox: photograph it, tell your head, and try typing the code under it' }) }}</span>
          }
        </p>
      </div>
      <div class="stack push-end">
        <a class="btn" [routerLink]="url('O02-b')">{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code' }) }}</a>
        <a class="btn secondary" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      </div>
    </div>
  `,
  styles: `
    .danger-text {
      color: var(--sos);
    }
    .next-step {
      display: block;
      margin-block-start: 4px;
    }
    .tech {
      font-size: var(--fs-xs);
      color: var(--text-muted);
    }
  `,
})
export class OfficerNotSystem {
  /** ?alerted=1 — server ส่งแจ้งเตือนถึงแอดมินจริง */
  readonly alerted = input<string>();
  /** ?link=1 — ที่สแกนเป็นลิงก์เว็บ */
  readonly link = input<string>();
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
}

// ── O04-b · ตรวจไม่ได้ ──────────────────────────────────────────

const DENIED: Record<string, { title: Tr; body: Tr }> = {
  zone: {
    title: { th: 'ไม่ใช่บ้านในโซนของคุณ', en: 'Not a house in your zone' },
    body: { th: 'ตรวจได้เฉพาะบ้านในโซนที่หัวหน้าใส่คุณไว้ · ไม่ได้บันทึกการตรวจ', en: 'You can only inspect houses in your zones · not recorded' },
  },
  window: {
    title: { th: 'ตอนนี้นอกเวลาตรวจ', en: 'Outside patrol hours' },
    body: { th: 'ตรวจได้เฉพาะในเวลาตรวจของโซน · ไม่ได้บันทึกการตรวจ', en: 'Inspections only count during patrol hours · not recorded' },
  },
  closed: {
    title: { th: 'ตู้นี้ปิดบริการอยู่', en: 'This mailbox is closed' },
    body: { th: 'ผู้ดูแลระบบปิดบริการตู้นี้ไว้ · ไม่ได้บันทึกการตรวจ', en: 'The admin closed this mailbox · not recorded' },
  },
  offline: {
    title: { th: 'ตู้ไม่ออนไลน์', en: 'The mailbox is offline' },
    body: { th: 'ตู้ไม่ได้เชื่อมต่ออินเทอร์เน็ตอยู่ตอนนี้ ปลุกตู้ไม่ได้ · ไม่ได้บันทึกการตรวจ', en: 'The box isn’t connected right now, so it can’t be woken · not recorded' },
  },
  invalid: {
    title: { th: 'QR นี้ใช้ไม่ได้แล้ว', en: 'This QR is no longer valid' },
    body: { th: 'อาจเป็นใบเก่าที่ถูกเปลี่ยนแล้ว ลองพิมพ์รหัสใต้ QR', en: 'It may be an old replaced QR — try typing the code' },
  },
};

@Component({
  selector: 'app-officer-denied',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let d = text();
    <div class="pad">
      <div class="result">
        <span class="big-icon warn" aria-hidden="true">!</span>
        <h1>{{ i18n.t(d.title) }}</h1>
        <p class="muted small">{{ i18n.t(d.body) }}</p>
        @if (reason() === 'window' && start()) {
          <p class="info-box">{{ i18n.t({ th: 'รอบถัดไป ', en: 'Next round ' }) }}<strong>{{ start() }}–{{ end() }}</strong></p>
        }
      </div>
      <div class="stack push-end">
        <a class="btn" [routerLink]="url(reason() === 'invalid' ? 'O02-b' : 'O02')">{{ i18n.t({ th: 'สแกนหลังอื่น', en: 'Scan another' }) }}</a>
        <a class="btn secondary" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      </div>
    </div>
  `,
  styles: `
    .tech {
      font-size: var(--fs-xs);
      color: var(--text-muted);
    }
  `,
})
export class OfficerDenied {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  /** ?reason=zone|window|closed|offline|invalid (+ start, end ของรอบถัดไป) */
  readonly reason = input<string>('zone');
  readonly start = input<string>();
  readonly end = input<string>();
  protected readonly text = computed(() => DENIED[this.reason() ?? 'zone'] ?? DENIED['zone']);
}

// ── O05 · กำลังปลุกตู้ / O05-b ตู้ไม่ตอบ ─────────────────────────

const PROBLEMS: { v: ProblemReason; label: Tr }[] = [
  { v: 'no_response', label: { th: 'ไม่มีเสียงจากตู้', en: 'No sound from the box at all' } },
  { v: 'no_scan', label: { th: 'ตู้มีเสียง แต่ไม่สแกน', en: 'The box beeped, but isn’t scanning' } },
  { v: 'scan_failed_3', label: { th: 'ตู้สแกนไม่ผ่าน 3 ครั้ง', en: 'The box failed to scan 3 times' } },
  { v: 'damaged', label: { th: 'ตู้เสียหาย / ถูกงัด', en: 'Damaged / forced open' } },
];

@Component({
  selector: 'app-officer-wake',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad">
      @if (reported()) {
        <div class="result">
          <span class="big-icon warn"><app-icon name="alert" [size]="30" /></span>
          <h1>{{ i18n.t({ th: 'แจ้งปัญหาตู้แล้ว', en: 'Problem reported' }) }}</h1>
          <p class="muted small">{{ i18n.t({ th: 'แจ้งเจ้าของบ้านและผู้ดูแลระบบแล้ว · บ้านนี้ยังไม่นับว่าตรวจแล้ว', en: 'Owner and admin notified · this house is not counted as checked' }) }}</p>
        </div>
        <a class="btn push-end" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      } @else if (noResponse()) {
        <div class="result">
          <span class="big-icon warn" aria-hidden="true">!</span>
          @if (problemParam()) {
            <h1>{{ i18n.t({ th: 'แจ้งปัญหาตู้', en: 'Report a box problem' }) }}</h1>
          } @else {
            <h1>{{ i18n.t({ th: 'ตู้ไม่ตอบ', en: 'The mailbox isn’t responding' }) }}</h1>
            <p class="muted small">{{ i18n.t({ th: 'รอมา 30 วินาทีแล้ว ได้ยินเสียงจากตู้ไหม?', en: 'Waited 30 seconds. Did you hear the box beep?' }) }}</p>
          }
          @if (ins()?.box; as b) {
            <p class="ok-text small strong">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ b.house_no }} · {{ b.name }}</p>
          }
        </div>
        <fieldset class="options">
          <legend class="small">{{ i18n.t({ th: 'ฟังที่ตู้แล้วเลือก', en: 'Listen at the box and choose' }) }}</legend>
          @for (p of problems; track p.v) {
            <label><input type="radio" name="problem" [value]="p.v" [checked]="problem() === p.v" (change)="problem.set(p.v)" />{{ i18n.t(p.label) }}</label>
          }
        </fieldset>
        @if (failed()) {
          <p class="err small" role="alert">{{ i18n.t({ th: 'ส่งไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t send — try again' }) }}</p>
        }
        <p class="muted small easy-hide">{{ i18n.t({ th: 'ระบบจะแจ้งเจ้าของบ้านและผู้ดูแลระบบให้', en: 'We will tell the owner and the admin' }) }}</p>
        <div class="stack push-end">
          <button type="button" class="btn orange" [disabled]="busy() || !problem()" (click)="report()">{{ i18n.t({ th: 'แจ้งปัญหาตู้', en: 'Report a box problem' }) }}</button>
          <a class="btn secondary" [routerLink]="url('O02')">{{ i18n.t({ th: 'สแกนปลุกตู้ใหม่', en: 'Scan to wake it again' }) }}</a>
          <a class="btn secondary" [routerLink]="url('O01')">{{ i18n.t({ th: 'ยกเลิก · กลับหน้าหลัก', en: 'Cancel · back to home' }) }}</a>
        </div>
      } @else {
        <div class="result waking" aria-live="polite">
          <p class="ok-text small strong"><app-icon name="check" [size]="14" /> {{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ ins()?.box?.house_no }} · {{ i18n.t({ th: 'ในโซนของคุณ', en: 'in your zone' }) }}</p>
          <div class="spinner" aria-hidden="true"><span>{{ i18n.t({ th: 'ตู้', en: 'Box' }) }}</span></div>
          <h1>{{ i18n.t({ th: 'กำลังปลุกตู้…', en: 'Waking the mailbox…' }) }}</h1>
          <p class="muted small">
            {{ i18n.t({ th: 'ไม่ต้องกดอะไรที่ตู้', en: 'No need to touch the box' }) }}<br />
            {{ i18n.t({ th: 'ได้ยินเสียงปี๊บแล้ว รอ QR ขึ้นบนจอสักครู่', en: 'After the beep, your QR takes a moment to appear' }) }}
          </p>
          <p class="muted small">{{ i18n.t({ th: 'ตู้กำลังเตรียมพร้อม อาจใช้เวลาประมาณ 10 วินาที', en: 'The mailbox is getting ready · this can take about 10 seconds' }) }}</p>
          <a class="btn secondary" [routerLink]="url('O01')">{{ i18n.t({ th: 'ยกเลิก · กลับหน้าหลัก', en: 'Cancel · back to home' }) }}</a>
        </div>
      }
    </div>
  `,
  styles: `
    .strong {
      font-weight: var(--fw-strong);
    }
    .err {
      color: var(--sos);
    }
    .tech {
      margin: 0;
      font-size: var(--fs-xs);
      color: var(--text-muted);
      overflow-wrap: break-word;
    }
    .spinner {
      position: relative;
      display: grid;
      place-items: center;
      inline-size: 120px;
      block-size: 120px;
      margin: 16px 0;
      border-radius: 50%;
      background: var(--danger-bg);
      color: var(--sos);
      font-size: var(--fs-xl);
      font-weight: var(--fw-strong);
      &::after {
        content: '';
        position: absolute;
        inset: -6px;
        border-radius: 50%;
        border: 4px solid transparent;
        border-block-start-color: var(--sos);
        border-inline-end-color: var(--sos);
        animation: spin 1s linear infinite;
      }
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .spinner::after {
        animation-duration: 3s;
      }
    }
  `,
})
export class OfficerWake implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly chime = inject(ScanChime);
  private readonly api = inject(InspectionApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  protected readonly problems = PROBLEMS;
  readonly id = input<string>('');
  /** ?problem=1 → เปิดที่หน้าแจ้งปัญหาตู้เลย · ?reason=… เลือกไว้ก่อน */
  readonly problemParam = input<string>(undefined, { alias: 'problem' });
  readonly reasonParam = input<string>(undefined, { alias: 'reason' });
  protected readonly ins = signal<Inspection | null>(null);
  protected readonly noResponse = signal(false);
  /** null = ยังไม่เลือก (มาจากหน้าหมดเวลา — ห้ามเลือกเหตุผลแทนเจ้าหน้าที่) */
  protected readonly problem = signal<ProblemReason | null>('no_response');
  protected readonly reported = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly waited = signal(0);
  private timer: ReturnType<typeof setInterval> | null = null;

  protected copyQr(q: string): void {
    void navigator.clipboard?.writeText(q).catch(() => undefined);
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  ngOnInit(): void {
    if (this.problemParam()) {
      this.noResponse.set(true);
      const r = this.reasonParam();
      if (PROBLEMS.some((p) => p.v === r)) this.problem.set(r as ProblemReason);
      else this.problem.set(r === 'choose' ? null : 'no_scan');
      // ยังโหลดงานเพื่อแสดงบ้านเลขที่ — ไม่ให้แจ้งปัญหาผิดบ้าน
      void this.api.get(this.id()).then((ins) => this.ins.set(ins)).catch(() => undefined);
      return;
    }
    const started = Date.now();
    const tick = async () => {
      this.waited.set(Math.floor((Date.now() - started) / 1000));
      const ins = await this.api.get(this.id()).catch(() => null);
      if (!ins) return;
      this.ins.set(ins);
      if (ins.status === 'ready') return this.leave('O06');
      if (ins.status === 'passed') {
        this.chime.play();
        return this.leave('O08');
      }
      if (ins.status === 'failed') return this.leave('O06-c');
      if (ins.status === 'box_problem') {
        this.stop();
        this.reported.set(true);
      } else if (ins.status === 'expired') {
        this.stop();
        go(this.router, 'O06-c', { id: this.id(), reason: 'expired' });
      } else if (this.waited() >= WAKE_TIMEOUT_S) {
        this.stop();
        this.noResponse.set(true);
      }
    };
    void tick();
    this.timer = setInterval(() => void tick(), POLL_MS);
  }

  protected async report(): Promise<void> {
    const reason = this.problem();
    if (!reason) return;
    this.busy.set(true);
    this.failed.set(false);
    try {
      await this.api.problem(this.id(), reason);
      this.reported.set(true);
    } catch {
      this.failed.set(true);
    }
    this.busy.set(false);
  }

  private leave(code: string): void {
    this.stop();
    go(this.router, code, { id: this.id() });
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

// ── O06 · QR ประจำตัว ─────────────────────────────────────────

/** ตอนแสดง QR ประจำตัว: กันจอดับ (Screen Wake Lock — เบราว์เซอร์ที่ไม่รองรับก็ข้ามไป) */
interface WakeLockSentinelLike {
  release(): Promise<void>;
}

@Component({
  host: { '(window:online)': 'onReconnect()' },
  selector: 'app-officer-badge',
  imports: [RouterLink, Icon, QrImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad">
      @if (scanned()) {
        <p class="scanned" role="status" aria-live="assertive">
          <app-icon name="check" [size]="26" />
          <strong>{{ i18n.t({ th: 'ตู้อ่าน QR ได้แล้ว', en: 'The box read your QR' }) }}</strong>
        </p>
      } @else if ((ins()?.attempt ?? 1) > 1) {
        <p class="retry" role="alert">
          <strong>{{ i18n.t({ th: 'ตู้อ่านไม่ผ่าน ลองอีกครั้ง', en: 'The box couldn’t read it — try again' }) }}</strong><br />
          <span class="small">{{ i18n.t({ th: 'ลองขยับให้ใกล้ขึ้น หรือเอียงจอเลี่ยงแสงสะท้อน', en: 'Move closer, or tilt to avoid glare' }) }}</span>
        </p>
      } @else {
        <p class="ok-text small strong"><app-icon name="check" [size]="14" /> {{ i18n.t({ th: 'ตู้บ้านเลขที่ ', en: 'Mailbox at ' }) }}{{ ins()?.box?.house_no }} {{ i18n.t({ th: 'พร้อมแล้ว', en: 'is ready' }) }}</p>
      }
      <h1>{{ i18n.t({ th: 'หันจอนี้เข้าหากล้องตู้', en: 'Point this screen at the box camera' }) }}</h1>
      <p class="muted small easy-hide">{{ i18n.t({ th: 'ห่างประมาณ 1 ฝ่ามือ ถือนิ่ง ๆ · มือถือจะส่งเสียงเมื่อตู้อ่านได้', en: 'About a hand’s width away, hold still · your phone chimes when the box reads it' }) }}</p>

      <div class="qr">
        @if (qr(); as q) {
          <app-qr-image [text]="q" level="L" [label]="i18n.t({ th: 'QR ประจำตัว', en: 'Your badge QR' })" />
          @if (devTools()) {
            <button type="button" class="copy-qr" (click)="copyQr(q)">{{ i18n.t({ th: 'คัดลอกข้อความ QR (ตู้จำลอง)', en: 'Copy QR text (box simulator)' }) }}</button>
          }
        } @else {
          <p class="muted small center">{{ i18n.t({ th: 'กำลังสร้าง QR…', en: 'Making your QR…' }) }}</p>
        }
      </div>


      @if (!scanned()) {
      @if (jobLeft(); as j) {
        <div class="job" [class.low]="j <= jobWarn">
          <span>{{ i18n.t({ th: 'เวลาตรวจเหลือ ', en: 'Inspection time left: ' }) }}<strong>{{ j }}</strong>{{ i18n.t({ th: ' วินาที', en: ' s' }) }}</span>
          <progress max="60" [value]="j" [attr.aria-label]="i18n.t({ th: 'เวลาตรวจที่เหลือ', en: 'Inspection time left' })"></progress>
          @if (j <= jobWarn) {
            <span role="alert">{{ i18n.t({ th: 'ใกล้หมดเวลา — ยื่นจอให้กล้องตู้ตอนนี้', en: 'Almost out of time — show the screen to the camera now' }) }}</span>
          }
        </div>
      }
      <div class="countdown" aria-live="off">
        <span class="sec">{{ left() }}</span>
        <span>
          <strong>{{ badgeExpired() ? i18n.t({ th: 'QR หมดอายุแล้ว', en: 'QR expired' }) : i18n.t({ th: 'QR เปลี่ยนใหม่ใน ', en: 'New QR in ' }) + left() + i18n.t({ th: ' วินาที', en: 's' }) }}</strong>
        </span>
      </div>
      @if (badgeExpired() || badgeError()) {
        <div class="card stack" role="alert">
          <strong>{{ badgeExpired() ? i18n.t({ th: 'QR หมดอายุ — อย่ายื่นให้ตู้', en: 'QR expired — don’t show it to the box' }) : i18n.t({ th: 'โหลด QR ใหม่ไม่ได้', en: 'Could not load a new QR' }) }}</strong>
          <span class="muted small">{{ i18n.t({ th: 'กดสร้าง QR ใหม่ก่อนยื่นให้กล้องตู้', en: 'Create a new QR before showing it to the box camera' }) }}</span>
          <button type="button" class="btn secondary" (click)="retryBadge()">{{ i18n.t({ th: 'สร้าง QR ใหม่', en: 'Create a new QR' }) }}</button>
        </div>
      }
      @if (ins(); as i) {
        <div class="attempts" [attr.aria-label]="i18n.t({ th: 'ครั้งที่ ', en: 'Try ' }) + i.attempt + ' / ' + i.attempts_max">
          @for (n of range(i.attempts_max); track n) {
            <span [class.failed]="n < i.attempt" [class.now]="n === i.attempt"></span>
          }
          <small class="muted">{{ i18n.t({ th: 'ครั้งที่ ', en: 'Try ' }) }}{{ i.attempt }} {{ i18n.t({ th: 'จาก', en: 'of' }) }} {{ i.attempts_max }}</small>
        </div>
      }
      }
      <a class="btn secondary" [routerLink]="url('O05')" [queryParams]="{ id: id(), problem: 1 }">
        {{ i18n.t({ th: 'ตู้ไม่สแกน · แจ้งปัญหาตู้', en: 'Box won’t scan · report a problem' }) }}
      </a>
      <a class="btn secondary" [routerLink]="url('O01')">{{ i18n.t({ th: 'ยกเลิก · กลับหน้าหลัก', en: 'Cancel · back to home' }) }}</a>
    </div>
  `,
  styles: `
    h1 {
      font-size: var(--fs-lg);
    }
    .strong {
      font-weight: var(--fw-strong);
    }
    .scanned {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: 0;
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      background: var(--success-bg);
      color: var(--success-fg);
      font-size: var(--fs-lg);
    }
    .retry {
      background: var(--warn-bg);
      color: var(--warn);
      border-radius: var(--radius-sm);
      padding: 10px 12px;
    }
    .qr {
      align-self: center;
      inline-size: min(100%, 320px);
      padding: 8px;
      border: 2px solid var(--text);
      border-radius: var(--radius);
      background: var(--qr-bg);
    }
    .copy-qr {
      display: block;
      inline-size: 100%;
      margin-block-start: 6px;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: var(--fs-xs);
      text-decoration: underline;
      cursor: pointer;
    }
    .job {
      display: flex;
      flex-direction: column;
      gap: 4px;
      align-self: stretch;
      font-size: var(--fs-sm);
      progress {
        inline-size: 100%;
        block-size: 6px;
        accent-color: var(--brand);
      }
    }
    .job.low {
      color: var(--warn);
      font-weight: var(--fw-strong);
      progress {
        accent-color: var(--orange);
      }
    }
    .countdown {
      display: flex;
      align-items: center;
      gap: 10px;
      .sec {
        display: grid;
        place-items: center;
        flex: none;
        inline-size: 40px;
        block-size: 40px;
        border-radius: 50%;
        border: 2px solid var(--line);
        font-weight: var(--fw-strong);
        font-variant-numeric: tabular-nums;
      }
    }
    .block {
      display: block;
    }
    .grid3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
      align-self: stretch;
      div {
        border-radius: var(--radius-xs);
        background: var(--bg);
        padding: 6px 8px;
        font-size: var(--fs-xs);
        color: var(--text-muted);
      }
      b {
        display: block;
        font-size: var(--fs-xs);
        color: var(--text);
      }
    }
    .tech {
      align-self: stretch;
      margin: 0;
      font-size: var(--fs-xs);
      color: var(--text-muted);
      overflow-wrap: break-word;
    }
    .attempts {
      display: flex;
      align-items: center;
      gap: 6px;
      span {
        inline-size: 32px;
        block-size: 6px;
        border-radius: var(--radius-xs);
        background: var(--line);
      }
      .failed {
        background: var(--orange);
      }
      .now {
        background: var(--brand);
      }
      small {
        margin-inline-start: 6px;
      }
    }
  `,
})
export class OfficerBadge implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly session = inject(Session);
  /** config.json devTools: true — ทดสอบกับ npm run box:sim live (ตู้จำลองไม่มีกล้อง) */
  protected readonly devTools = inject(ApiConfig).devTools;
  private readonly api = inject(InspectionApi);
  private readonly router = inject(Router);
  private readonly chime = inject(ScanChime);
  protected readonly url = screenUrl;
  readonly id = input<string>('');
  protected readonly ins = signal<Inspection | null>(null);
  protected readonly qr = signal<string | null>(null);
  /** ตู้อ่าน QR ผ่านแล้ว — ขึ้นแถบเขียว + เสียง ก่อนไป O08 */
  protected readonly scanned = signal(false);
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  protected readonly left = signal(15);
  /** เวลาที่เหลือของงานตรวจ (คนละตัวกับอายุ QR ประจำตัว) · 0 = ยังไม่รู้ */
  protected readonly jobLeft = signal(0);
  protected readonly jobWarn = JOB_WARN_S;
  /** เวลาหมดอายุจริงจาก server (โหมดละเอียด) */
  private readonly expiresIso = signal<string | null>(null);
  protected readonly expText = computed(() => {
    const iso = this.expiresIso();
    return iso
      ? fmtTime(iso, true)
      : '—';
  });
  private expiresAt = 0;
  private poll: ReturnType<typeof setInterval> | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  protected readonly badgeError = signal(false);
  protected readonly badgeExpired = signal(false);
  private wakeLock: WakeLockSentinelLike | null = null;
  private fetching = false;
  protected readonly range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  protected copyQr(q: string): void {
    void navigator.clipboard?.writeText(q).catch(() => undefined);
  }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  async ngOnInit(): Promise<void> {
    await this.keepScreenOn();
    await this.refreshBadge();
    this.startClock();
    this.chime.unlock();
    const tick = async () => {
      if (this.scanned()) return;
      const ins = await this.api.get(this.id()).catch(() => null);
      if (!ins || this.scanned()) return;
      this.ins.set(ins);
      this.jobLeft.set(Math.min(60, Math.max(0, Math.ceil((Date.parse(ins.expires_at) - Date.now()) / 1000))));
      if (ins.status === 'passed') this.onScanned();
      else if (ins.status === 'failed') this.leave('O06-c');
      else if (ins.status === 'expired') this.leave('O06-c', { reason: 'expired' });
      else if (ins.status === 'box_problem') this.leave('O01');
    };
    void tick();
    this.poll = setInterval(() => void tick(), POLL_MS);
  }

  /** นับถอยหลัง · เหลือ ≤ 6 วิ ขอใหม่ล่วงหน้า · หมดอายุแล้วหยุด ไม่ยิงซ้ำทุก 500 ms */
  /** เน็ตกลับมา: QR ประจำตัวที่ขอไม่ได้/หมดอายุระหว่างหลุด ขอใหม่ให้เลย */
  protected onReconnect(): void {
    if (!this.scanned() && (this.badgeError() || this.badgeExpired())) this.retryBadge();
  }

  private startClock(): void {
    if (this.clock) return;
    this.clock = setInterval(() => {
      const s = Math.max(0, Math.ceil((this.expiresAt - Date.now()) / 1000));
      this.left.set(s);
      if (s <= 0) {
        this.badgeExpired.set(true);
        this.stopClock();
        return;
      }
      if (s <= 6 && !this.badgeError() && !this.badgeExpired()) void this.refreshBadge();
    }, 500);
  }

  private stopClock(): void {
    if (this.clock) clearInterval(this.clock);
    this.clock = null;
  }

  protected retryBadge(): void {
    this.badgeError.set(false);
    this.badgeExpired.set(false);
    void this.refreshBadge();
    this.startClock();
  }

  private async refreshBadge(): Promise<void> {
    if (this.fetching) return;
    this.fetching = true;
    try {
      const b = await this.api.badge(this.id());
      this.qr.set(b.qr);
      this.expiresIso.set(b.expires_at);
      this.expiresAt = new Date(b.expires_at).getTime();
      this.left.set(Math.ceil((this.expiresAt - Date.now()) / 1000));
      this.badgeError.set(false);
      this.badgeExpired.set(false);
    } catch (err) {
      // 410 = การตรวจจบแล้ว → ตัวถามสถานะจะพาไปหน้าผลเอง
      if (apiError(err).code === 'NOT_READY') go(this.router, 'O05', { id: this.id() });
      else this.badgeError.set(true);
    } finally {
      this.fetching = false;
    }
  }

  private async keepScreenOn(): Promise<void> {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock;
      this.wakeLock = (await wl?.request('screen')) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }

  /** ตู้อ่านผ่าน: หยุด QR/นับถอยหลัง · เสียง + สั่น + แถบเขียว · แล้วค่อยไปหน้า "กำลังบันทึกผล" */
  private onScanned(): void {
    this.scanned.set(true);
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.stopClock();
    this.chime.play();
    this.holdTimer = setTimeout(() => this.leave('O08'), SCANNED_HOLD_MS);
  }

  private leave(code: string, query: Record<string, string> = {}): void {
    this.stop();
    go(this.router, code, { id: this.id(), ...query });
  }

  private stop(): void {
    if (this.poll) clearInterval(this.poll);
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = null;
    this.stopClock();
    this.poll = null;
    void this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
  }
}

// ── O06-c · ไม่ผ่าน 3 ครั้ง ─────────────────────────────────────

@Component({
  selector: 'app-officer-badge-failed',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad">
      @if (reason() === 'expired') {
      <div class="result">
        <span class="big-icon warn" aria-hidden="true">!</span>
        <h1>{{ i18n.t({ th: 'หมดเวลา ยังไม่ได้บันทึกการตรวจ', en: 'Time ran out — nothing was recorded' }) }}</h1>
        <p class="muted small">{{ i18n.t({ th: 'สแกน QR หน้าตู้ใหม่เพื่อเริ่มอีกครั้ง', en: 'Scan the front QR to start again' }) }}</p>
      </div>
      <div class="stack push-end">
        <a class="btn" [routerLink]="url('O02')">{{ i18n.t({ th: 'สแกน QR หน้าตู้ใหม่', en: 'Scan the front QR again' }) }}</a>
        <a class="btn secondary" [routerLink]="url('O05')" [queryParams]="{ id: id(), problem: 1, reason: 'choose' }">{{ i18n.t({ th: 'ตู้มีปัญหา · แจ้งปัญหาตู้', en: 'Something is wrong with the box' }) }}</a>
        <a class="btn secondary" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      </div>
      } @else {
      <div class="result">
        <span class="big-icon danger" aria-hidden="true">!</span>
        <h1>{{ i18n.t({ th: 'ตู้สแกนไม่ผ่าน', en: 'The box couldn’t scan your QR' }) }}</h1>
        <p class="muted small">{{ i18n.t({ th: 'ตู้อาจมีปัญหา เช่น กล้องสกปรก', en: 'The box may have a problem, like a dirty camera' }) }}</p>
        <p class="info-box muted">
          {{ i18n.t({ th: 'บ้านนี้ยังไม่นับว่าตรวจแล้ว', en: 'This house is not counted as checked' }) }}<br />
          {{ i18n.t({ th: 'กดแจ้งปัญหา ระบบจะบอกเจ้าของบ้านและผู้ดูแลระบบให้', en: 'Report it and we’ll tell the owner and the admin' }) }}
        </p>
      </div>
      <div class="stack push-end">
        <a class="btn orange" [routerLink]="url('O05')" [queryParams]="{ id: id(), problem: 1, reason: 'scan_failed_3' }">{{ i18n.t({ th: 'แจ้งปัญหาตู้', en: 'Report a box problem' }) }}</a>
        <a class="btn secondary" [routerLink]="url('O02')">{{ i18n.t({ th: 'สแกนใหม่ / หลังถัดไป', en: 'Scan again / next house' }) }}</a>
      </div>
      }
    </div>
  `,
  styles: `
    .tech {
      font-size: var(--fs-xs);
      color: var(--text-muted);
      overflow-wrap: break-word;
    }
  `,
})
export class OfficerBadgeFailed implements OnInit {
  /** ?reason=expired = งานตรวจหมดเวลา (ไม่ใช่สแกนไม่ผ่าน 3 ครั้ง) */
  readonly reason = input<string>();
  protected readonly i18n = inject(I18n);
  private readonly api = inject(InspectionApi);
  protected readonly url = screenUrl;
  readonly id = input<string>('');
  protected readonly ins = signal<Inspection | null>(null);

  async ngOnInit(): Promise<void> {
    this.ins.set(await this.api.get(this.id()).catch(() => null));
  }
}

// ── O08 · ตรวจแล้ว ───────────────────────────────────────────

/**
 * หลังตู้ตอบ "ผ่าน" ตู้ยังทำงานต่ออีกไม่กี่วินาที (ผู้ใช้สั่ง 2026-11-06: ให้เจ้าหน้าที่ยืนอยู่หน้าตู้จนตู้ทำงานครบ)
 * ตู้ใช้เวลาหลังตรวจผ่านราว 6–8 วิ จึงค้างหน้านี้ 9 วิ แล้วค่อยแจ้งผล · ข้อความบนจอต้องไม่บอกว่าตู้ทำอะไร
 */
const HOLD_MS = 9000;
/** ผลที่ผ่านมานานกว่านี้ = เปิดดูย้อนหลัง ไม่ต้องค้างหน้า */
const HOLD_STALE_MS = 120_000;

@Component({
  selector: 'app-officer-done',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (holding()) {
      <!-- ช่วงสั้น ๆ หลังตู้ตอบผ่าน: ให้เจ้าหน้าที่ยืนหน้าตู้ต่ออีกครู่ (ตู้ยังทำงานอยู่) — ไม่บอกว่าตู้ทำอะไร -->
      <!-- ยังไม่เสร็จ = ยังไม่ใช้พื้นเขียว (เขียวเต็มจอเฉพาะ "ตรวจแล้ว" ด้านล่าง) -->
      <div class="pad" role="status" aria-live="polite">
        <div class="result">
          <span class="spinner" aria-hidden="true"></span>
          <h1>{{ i18n.t({ th: 'กำลังบันทึกผลการตรวจ…', en: 'Saving the inspection…' }) }}</h1>
          <p class="small muted">{{ i18n.t({ th: 'ลดมือถือลง แล้วยืนหันหน้าเข้าหาตู้จนกว่าจะเสร็จ', en: 'Lower your phone and stay facing the mailbox until it finishes' }) }}</p>
          <p class="small muted">{{ i18n.t({ th: 'อาจใช้เวลาประมาณ 10 วินาที', en: 'This can take about 10 seconds' }) }}</p>
          <div class="bar easy-hide" aria-hidden="true"><span [style.transform]="'scaleX(' + progress() / 100 + ')'"></span></div>
        </div>
      </div>
    } @else if (failed()) {
      <!-- ไม่สำเร็จ = ห้ามพื้นเขียว -->
      <div class="pad" role="alert">
        <div class="result">
          <span class="big-icon danger"><app-icon name="alert" [size]="32" /></span>
          <h1>{{ i18n.t({ th: 'ยืนยันผลการตรวจไม่ได้', en: 'Could not confirm the inspection' }) }}</h1>
          <p class="small muted">{{ i18n.t({ th: 'เน็ตอาจหลุดหรือเซิร์ฟเวอร์ไม่ตอบ — อย่าเพิ่งออกจากหน้าจอ ลองโหลดใหม่', en: 'The network or server did not respond — try again before leaving' }) }}</p>
        </div>
        <div class="stack push-end">
          <button type="button" class="btn" (click)="retry()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) }}</button>
          <a class="btn secondary" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
        </div>
      </div>
    } @else {
    <div class="pad done" role="status">
      <div class="result">
        <span class="big-icon white"><app-icon name="check" [size]="36" /></span>
        <h1>{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Inspection recorded' }) }}</h1>
        <p class="house">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ ins()?.box?.house_no }} · {{ time(ins()?.checked_at) }}</p>
        <p class="small">{{ i18n.t({ th: 'เจ้าของบ้านได้รับแจ้งเตือนแล้ว', en: 'The owner has been notified' }) }}</p>
        <!-- อยู่ในกล่องผล เพื่อให้ทั้งก้อนอยู่กลางจอ (กฎ .pad > .result:has(+ .push-end) ใน styles.scss) -->
        @if (summary(); as s) {
          <p class="summary">
            <strong>{{ i18n.t({ th: 'ตรวจแล้ว ', en: 'Checked ' }) }}{{ s.houses_checked }} / {{ s.houses_total }} {{ i18n.t({ th: 'หลัง', en: 'houses' }) }}</strong><br />
            @if (s.next_house; as next) {
              <span class="small">{{ i18n.t({ th: 'หลังถัดไป บ้านเลขที่ ', en: 'Next: house ' }) }}{{ next.house_no }}</span>
            } @else {
              <span class="small">{{ i18n.t({ th: 'ครบทุกหลังในโซนแล้ว', en: 'Every house in your zone is done' }) }}</span>
            }
          </p>
        }
      </div>
      <div class="stack push-end">
        <!-- ครบทุกหลังแล้ว → ปุ่มหลักคือกลับหน้าหลัก (ไม่ชวนสแกน "หลังถัดไป" ที่ไม่มี) -->
        @if (summary() && !summary()?.next_house) {
          <a class="btn on-color" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
          <a class="btn outline-light" [routerLink]="url('O02')">{{ i18n.t({ th: 'สแกนตรวจซ้ำ', en: 'Scan again' }) }}</a>
        } @else {
          <a class="btn on-color" [routerLink]="url('O02')">{{ i18n.t({ th: 'สแกนหลังถัดไป', en: 'Scan the next house' }) }}</a>
          <a class="btn outline-light" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
        }
      </div>
    </div>
    }
  `,
  styles: `
    .done {
      background: var(--success-bg);
      color: var(--success-fg);
    }
    .result h1 {
      font-size: var(--fs-xl);
    }
    .spinner {
      display: inline-block;
      width: 56px;
      height: 56px;
      border: 5px solid color-mix(in srgb, var(--text) 15%, transparent);
      border-top-color: var(--text);
      border-radius: 50%;
      animation: spin 0.9s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .spinner {
        animation-duration: 3s;
      }
    }
    .bar {
      margin: 16px auto 0;
      width: min(260px, 70%);
      height: 6px;
      border-radius: var(--radius-xs);
      background: color-mix(in srgb, var(--text) 15%, transparent);
      overflow: hidden;
      span {
        display: block;
        height: 100%;
        background: var(--text);
        transform-origin: 0 50%;
        transition: transform 0.25s linear;
      }
    }
    .house {
      font-size: var(--fs-md);
      font-weight: var(--fw-strong);
    }
    .tech {
      margin: 0;
      font-size: var(--fs-xs);
      line-height: 1.7;
      color: rgb(255 255 255 / 82%);
      overflow-wrap: break-word;
    }
    .summary {
      align-self: stretch;
      margin-block-start: 8px;
      background: rgb(255 255 255 / 15%);
      border-radius: var(--radius-sm);
      padding: 12px 14px;
    }
    .on-color {
      color: var(--success-text) !important;
    }
  `,
})
export class OfficerDone implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(InspectionApi);
  protected readonly url = screenUrl;
  protected readonly time = hhmm;
  readonly id = input<string>('');
  protected readonly ins = signal<Inspection | null>(null);
  protected readonly summary = signal<OfficerSummary | null>(null);
  /** true = โหลดผลการตรวจไม่ได้ (ห้ามแสดง "ตรวจแล้ว" ทั้งที่ไม่มีข้อมูล) */
  protected readonly failed = signal(false);
  /** นับจากที่ตู้ตอบ "ผ่าน" · ตู้ยังมีงานต่ออีกไม่กี่วินาที (ดู HOLD_MS) */
  protected readonly holding = signal(false);
  protected readonly progress = signal(0);
  private readonly destroyRef = inject(DestroyRef);

  async ngOnInit(): Promise<void> {
    this.failed.set(false);
    const [ins, summary] = await Promise.all([this.api.get(this.id()).catch(() => null), this.api.summary().catch(() => null)]);
    this.ins.set(ins);
    this.summary.set(summary);
    if (!ins) {
      this.failed.set(true);
      return;
    }
    this.hold(ins.checked_at ? Date.parse(ins.checked_at) : NaN);
  }

  protected retry(): void {
    void this.ngOnInit();
  }

  /** เวลาที่เครื่องนี้เห็นผลครั้งแรก — ใช้นาฬิกาเครื่องเดียว นาฬิกามือถือเพี้ยนจึงไม่ทำให้ข้ามการรอ · รีเฟรชแล้วนับต่อ */
  private holdStart(checkedAt: number): number | null {
    const key = `smmb.inspection-hold.${this.id()}`;
    const now = Date.now();
    try {
      const saved = Number(sessionStorage.getItem(key));
      if (saved > 0) return saved;
      if (now - checkedAt > HOLD_STALE_MS) return null;
      sessionStorage.setItem(key, String(now));
    } catch {
      if (now - checkedAt > HOLD_STALE_MS) return null;
    }
    return now;
  }

  /** ค้างหน้า "กำลังบันทึก" จนครบ HOLD_MS แล้วค่อยแจ้งผล (เปิดดูย้อนหลัง/รีเฟรชหลังครบแล้ว = ไม่ค้างซ้ำ) */
  private hold(checkedAt: number): void {
    if (!Number.isFinite(checkedAt)) return;
    const t0 = this.holdStart(checkedAt);
    if (t0 === null || Date.now() - t0 >= HOLD_MS) return;
    this.holding.set(true);
    const timer = setInterval(() => {
      const spent = Date.now() - t0;
      this.progress.set(Math.min(100, (spent / HOLD_MS) * 100));
      if (spent >= HOLD_MS) {
        clearInterval(timer);
        this.holding.set(false);
      }
    }, 250);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }
}

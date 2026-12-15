import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, isDevMode, output, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiConfig } from '../core/api';
import { I18n, type Tr } from '../core/i18n';
import { PageTitle } from '../core/page-title';
import { screenUrl } from '../screens/registry';
import { Icon, type IconName } from '../shared/icon';
import { CallButtons } from './owner/call-buttons';

type Kind = 'offline' | 'not-found' | 'session';

interface Copy {
  icon: IconName;
  tone: 'neutral' | 'warn' | 'danger';
  title: Tr;
  body: Tr;
  note?: Tr;
  action: Tr;
}

const COPY: Record<Kind, Copy> = {
  offline: {
    icon: 'wifi-off',
    tone: 'warn',
    title: { th: 'ไม่มีอินเทอร์เน็ต', en: 'No internet connection' },
    body: { th: 'แอปนี้ต้องต่อเน็ตทุกครั้ง ไม่บันทึกไว้ส่งทีหลัง', en: 'This app needs internet at all times. Nothing is saved to send later.' },
    action: { th: 'ลองอีกครั้ง', en: 'Try again' },
  },
  'not-found': {
    icon: 'search',
    tone: 'neutral',
    title: { th: 'ไม่พบหน้านี้', en: 'Page not found' },
    body: { th: 'หน้าอาจถูกย้าย หรือคุณไม่มีสิทธิ์เห็น', en: 'The page may have moved, or you may not have permission to see it.' },
    action: { th: 'กลับหน้าหลัก', en: 'Back to home' },
  },
  session: {
    icon: 'lock',
    tone: 'warn',
    title: { th: 'เข้าสู่ระบบอีกครั้ง', en: 'Sign in again' },
    body: { th: 'ออกจากระบบอัตโนมัติ หรือถูกออกจากเครื่องอื่น', en: 'Signed out automatically, or from another device.' },
    note: { th: 'แจ้งเตือนที่เปิดไว้จะกลับมาทำงานหลังเข้าสู่ระบบ', en: 'Notifications resume after you sign in.' },
    action: { th: 'เข้าสู่ระบบ', en: 'Sign in' },
  },
};

/** เบราว์เซอร์ยังมีเน็ต แต่ระบบไม่ตอบ (guard พามาที่ /error/offline เหมือนกัน) */
const SERVER_DOWN: Copy = {
  icon: 'alert',
  tone: 'warn',
  title: { th: 'เชื่อมต่อระบบไม่ได้', en: 'Cannot reach the server' },
  body: { th: 'ตรวจเน็ต หรือรอสักครู่แล้วลองอีกครั้ง', en: 'Check your connection, or try again shortly.' },
  action: { th: 'ลองอีกครั้ง', en: 'Try again' },
};

/**
 * หน้า error สาธารณะ (/error/offline · /error/session · /error/not-found)
 * หน้าตาตามต้นแบบ ui-direction-v1 หมวดหน้ารวม (full plain: ไอคอนใหญ่ · หัวเรื่อง · ปุ่มหลักเต็มแถวล่าง)
 * คงกล่องโทรฉุกเฉิน (ออฟไลน์) · กรณีเซิร์ฟเวอร์ล่ม · overlay ของ App · การลองใหม่จริง
 */
@Component({
  selector: 'app-error-screen',
  imports: [RouterLink, Icon, CallButtons],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.offline]': "kind() === 'offline'", class: 'error-page' },
  template: `
    <main>
      <div class="grow" aria-hidden="true"></div>
      <span class="big-ico tone" [class.tone-warn]="copy().tone === 'warn'" [class.tone-bad]="copy().tone === 'danger'" aria-hidden="true">
        <app-icon [name]="copy().icon" [size]="44" />
      </span>
      <div class="msg" [attr.role]="kind() === 'offline' ? 'alert' : 'status'">
        <h1>{{ i18n.t(copy().title) }}</h1>
        <p class="body">{{ i18n.t(copy().body) }}</p>
        @if (copy().note) {
          <p class="note">{{ i18n.t(copy().note!) }}</p>
        }
      </div>

      @if (kind() === 'offline') {
        <!-- ฉุกเฉินต้องโทรได้ทันที แม้ไม่มีอินเทอร์เน็ต (tel: ไม่ใช้เน็ต) -->
        <section class="emergency" aria-labelledby="emergency-title">
          <h2 id="emergency-title">{{ i18n.t(serverDown() ? { th: 'ฉุกเฉิน โทรได้ทันที', en: 'Emergency? Call now' } : { th: 'ฉุกเฉิน โทรได้แม้ไม่มีเน็ต', en: 'Emergency calls work without internet' }) }}</h2>
          <app-call-buttons />
          <p>{{ i18n.t({ th: 'SOS ในแอปใช้ไม่ได้ตอนนี้', en: 'In-app SOS is unavailable right now' }) }}</p>
        </section>
      }

      <div class="grow" aria-hidden="true"></div>

      <div class="actions">
        @if (primaryLink()) {
          <a class="btn big-btn" [routerLink]="primaryLink()">{{ i18n.t(copy().action) }}</a>
        } @else {
          <button type="button" class="btn big-btn" (click)="retry()">
            <app-icon name="refresh" [size]="22" />
            {{ i18n.t(copy().action) }}
          </button>
        }
        @if (secondaryLink()) {
          <a class="btn secondary" [routerLink]="secondaryLink()">{{ secondaryLabel() }}</a>
        }
      </div>
      <p class="foot" aria-live="polite">{{ footnote() }}</p>
    </main>
  `,
  styles: `
    :host(.error-page) {
      display: flex;
      min-block-size: 100dvh;
      overflow-y: auto;
      padding: calc(20px + env(safe-area-inset-top)) calc(20px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(20px + env(safe-area-inset-left));
      background: var(--ui-b200);
      color: var(--ui-ink);
      /* โทเคนตามต้นแบบ full plain — ปุ่มหลักสีหมึก */
      --bg: var(--ui-b200);
      --surface: var(--ui-b100);
      --text: var(--ui-ink);
      --text-muted: var(--ui-muted);
      --line: var(--ui-edge);
      --line-strong: var(--ui-edge);
      --action-bg: var(--ui-primary);
      --action-fg: var(--ui-primary-ink);
      --brand-text: var(--ui-accent);
      --shadow: var(--ui-ring);
      --icon-bg: var(--ui-b300);
      --sos: var(--ui-sos);
      --radius: 14px;
      --radius-sm: 12px;
    }
    main {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      inline-size: 100%;
      max-inline-size: 440px;
      margin-inline: auto;
      text-align: center;
    }
    .grow {
      flex: 1;
      min-block-size: 12px;
    }
    .big-ico {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 88px;
      block-size: 88px;
      border-radius: 50%;
      background: var(--ui-b300);
      color: var(--ui-ink);
    }
    .big-ico.tone-warn {
      background: color-mix(in srgb, var(--ui-warn) 14%, var(--ui-b100));
      color: var(--ui-warn);
    }
    .big-ico.tone-bad {
      background: color-mix(in srgb, var(--ui-bad) 12%, var(--ui-b100));
      color: var(--ui-bad);
    }
    .msg {
      display: grid;
      justify-items: center;
      gap: 10px;
      inline-size: 100%;
    }
    .msg h1 {
      margin: 0;
      font-size: clamp(26px, 7vw, 30px);
      font-weight: 600;
      line-height: 1.3;
      letter-spacing: -0.01em;
      text-wrap: balance;
    }
    .msg .body {
      margin: 0;
      font-size: var(--fs-md);
      line-height: 1.6;
      color: var(--ui-muted);
      text-wrap: balance;
    }
    .msg .note {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.5;
      color: var(--ui-muted);
      text-wrap: balance;
    }
    .emergency {
      display: grid;
      gap: 8px;
      inline-size: 100%;
      margin-block: 4px;
      padding: 14px;
      border-radius: var(--ui-radius-card, 20px);
      background: var(--ui-b100);
      box-shadow: var(--ui-ring);
      text-align: start;
    }
    .emergency h2 {
      margin: 0;
      font-size: var(--fs-base);
      font-weight: 600;
      line-height: 1.4;
      text-wrap: balance;
    }
    .emergency p {
      margin: 0;
      font-size: var(--fs-sm);
      color: var(--ui-muted);
    }
    .actions {
      display: grid;
      gap: 10px;
      inline-size: 100%;
    }
    .actions .btn {
      inline-size: 100%;
    }
    .foot {
      margin: 0;
      min-block-size: 1.5em;
      font-size: var(--fs-sm);
      line-height: 1.5;
      color: var(--ui-muted);
      text-wrap: balance;
    }
    .foot:empty {
      min-block-size: 0;
    }
    /* จอเตี้ย/แนวนอน: ลด padding และไอคอน เพื่อให้ปุ่มหลักยังอยู่ในจอ */
    @media (orientation: landscape) and (max-height: 540px) {
      :host(.error-page) {
        padding-block: 12px;
      }
      .grow {
        min-block-size: 0;
      }
      .big-ico {
        inline-size: 64px;
        block-size: 64px;
      }
      .big-ico app-icon svg {
        inline-size: 32px;
        block-size: 32px;
      }
    }
  `,
})
export class ErrorScreen {
  protected readonly i18n = inject(I18n);
  private readonly route = inject(ActivatedRoute);
  private readonly doc = inject(DOCUMENT);
  private readonly api = inject(ApiConfig);
  /** เงื่อนไขเดียวกับ guard ของ /demo ใน app.routes.ts */
  protected readonly showDemo = computed(() => this.api.devTools() || isDevMode());
  protected readonly home = '/';
  protected readonly signin = screenUrl('A04');
  /** true = ซ้อนทับหน้าเดิมตอนเน็ตหลุด (App) · หน้าข้างใต้ไม่ถูกทำลาย ข้อมูลที่กรอกจึงยังอยู่ */
  readonly overlay = input(false);
  readonly reconnected = output<void>();

  protected readonly kind = computed<Kind>(() => {
    if (this.overlay()) return 'offline';
    const data = this.route.snapshot.data;
    const code = (data['kind'] as Kind | undefined) ?? (data['code'] as string | undefined);
    return code === 'offline' || code === 'E01' ? 'offline' : code === 'session' || code === 'E03' ? 'session' : 'not-found';
  });
  protected readonly copy = computed(() => (this.serverDown() ? SERVER_DOWN : COPY[this.kind()]));
  /** ปุ่มหลักเป็นลิงก์สำหรับ session/not-found · offline ใช้ปุ่ม "ลองอีกครั้ง" (ไม่รีโหลดทันที) */
  protected readonly primaryLink = computed(() => (this.kind() === 'offline' ? null : this.kind() === 'session' ? this.signin : this.home));
  /** ปุ่มรอง: not-found บนเครื่องเดโมมี "เปลี่ยนบทบาท" · หน้าอื่นกลับหน้าแรก */
  protected readonly secondaryLabel = computed(() =>
    // ออฟไลน์ไม่มีปุ่มรอง: มีแค่โทรฉุกเฉินกับลองใหม่ ปุ่มไปหน้าอื่นใช้งานจริงไม่ได้ตอนไม่มีอินเทอร์เน็ต
    this.kind() === 'offline' ? '' : this.showDemo() && this.kind() === 'not-found' ? this.i18n.t({ th: 'เปลี่ยนบทบาท', en: 'Switch role' }) : this.i18n.t({ th: 'กลับหน้าแรก', en: 'Go to start' }),
  );
  protected readonly secondaryLink = computed(() => (this.kind() === 'offline' ? null : this.showDemo() && this.kind() === 'not-found' ? '/demo' : '/'));

  private readonly online = signal(this.doc.defaultView?.navigator.onLine !== false);
  protected readonly serverDown = computed(() => !this.overlay() && this.kind() === 'offline' && this.online());
  private readonly attempt = signal<'idle' | 'checking' | 'failed'>('idle');

  private readonly pageTitle = inject(PageTitle);

  constructor() {
    // ชื่อแท็บต้องตรงกับหัวข้อ (route ตั้งไว้เป็น "ไม่มีอินเทอร์เน็ต" แต่อาจเป็นระบบล่ม) · ซ้อนทับไม่เปลี่ยนชื่อแท็บ
    effect(() => {
      if (!this.overlay() && this.kind() === 'offline') this.pageTitle.set(this.copy().title);
    });
    const win = this.doc.defaultView;
    const update = () => {
      this.online.set(win?.navigator.onLine !== false);
      this.attempt.set('idle');
    };
    win?.addEventListener('offline', update);
    win?.addEventListener('online', update);
    inject(DestroyRef).onDestroy(() => {
      win?.removeEventListener('offline', update);
      win?.removeEventListener('online', update);
    });
  }

  protected readonly footnote = computed(() => {
    if (this.kind() !== 'offline') return '';
    const t = (th: string, en: string) => this.i18n.t({ th, en });
    if (this.attempt() === 'checking') return t('กำลังตรวจ…', 'Checking…');
    const failed = this.attempt() === 'failed';
    if (this.serverDown()) return failed ? t('ยังเชื่อมต่อไม่ได้', 'Still cannot connect.') : '';
    const next = this.overlay()
      ? t('เน็ตกลับมาจะกลับหน้าเดิมให้', 'You will return to your page when you reconnect.')
      : t('เน็ตกลับมาจะพาไปต่อเอง', 'We will continue when you reconnect.');
    return failed ? `${t('ยังไม่มีเน็ต', 'Still offline.')} ${next}` : next;
  });

  /** ตอบทุกครั้งที่กด: "กำลังตรวจ…" แล้วค่อยบอกผล · ไม่ย้ายหน้าจนกว่าจะเชื่อมต่อได้จริง */
  protected async retry(): Promise<void> {
    const win = this.doc.defaultView;
    if (!win || this.attempt() === 'checking') return;
    this.attempt.set('checking');
    const [ok] = await Promise.all([this.reachable(win), new Promise((done) => setTimeout(done, 600))]);
    if (!ok) {
      this.attempt.set('failed');
      return;
    }
    this.attempt.set('idle');
    if (this.overlay()) this.reconnected.emit();
    else win.location.assign(this.home);
  }

  private async reachable(win: Window): Promise<boolean> {
    if (!win.navigator.onLine) return false;
    if (this.overlay()) return true;
    try {
      const res = await fetch(`${this.api.apiBase()}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      return res.ok;
    } catch {
      return false;
    }
  }
}

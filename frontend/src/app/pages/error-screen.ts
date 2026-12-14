import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, isDevMode, output, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { ApiConfig } from '../core/api';
import { I18n, type Tr } from '../core/i18n';
import { PageTitle } from '../core/page-title';
import { screenUrl } from '../screens/registry';
import { type IconName } from '../shared/icon';
import { ResultView } from '../shared/result-view';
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
    body: { th: 'ตรวจ Wi-Fi หรือเน็ตมือถือ', en: 'Check your Wi-Fi or mobile data.' },
    action: { th: 'ลองอีกครั้ง', en: 'Try again' },
  },
  'not-found': {
    icon: 'search',
    tone: 'neutral',
    title: { th: 'ไม่พบหน้านี้', en: 'Page not found' },
    body: { th: 'ลิงก์อาจผิด หรือหน้านี้ไม่ได้อยู่ในบัญชีของคุณ', en: 'The link may be wrong, or this page is not in your account.' },
    action: { th: 'กลับหน้าหลัก', en: 'Back to home' },
  },
  session: {
    icon: 'user',
    tone: 'warn',
    title: { th: 'หมดเวลาเข้าสู่ระบบ', en: 'Session expired' },
    body: { th: 'เพื่อความปลอดภัย กรุณาเข้าสู่ระบบใหม่ ข้อมูลของคุณไม่หาย', en: 'For your security, please sign in again. Your data is safe.' },
    note: { th: 'แจ้งเตือนที่เปิดไว้จะกลับมาทำงานหลังเข้าสู่ระบบ', en: 'Notifications resume after you sign in.' },
    action: { th: 'เข้าสู่ระบบอีกครั้ง', en: 'Sign in again' },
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
 * หน้า error สาธารณะ (ErrOffline · ErrNoAccess · ErrSession) — ใช้ ResultView ตัวเดียวกับหน้าแจ้งผลอื่น (A7)
 * ไอคอนทุกแบบมาจาก shared/icon.ts ไม่ใช้ตัวอักษรเป็นไอคอน
 */
@Component({
  selector: 'app-error-screen',
  imports: [ResultView, CallButtons],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.offline]': "kind() === 'offline'", class: 'error-page' },
  template: `
    <main>
    <app-result-view
      [icon]="copy().icon"
      [tone]="copy().tone"
      [role]="kind() === 'offline' ? 'alert' : 'status'"
      [title]="i18n.t(copy().title)"
      [body]="i18n.t(copy().body)"
      [note]="copy().note ? i18n.t(copy().note!) : ''"
      [primaryLabel]="i18n.t(copy().action)"
      [primaryLink]="primaryLink()"
      [footnote]="footnote()"
      (primary)="retry()"
      [secondaryLabel]="secondaryLabel()"
      [secondaryLink]="secondaryLink()"
    >
      @if (kind() === 'offline') {
        <!-- ฉุกเฉินต้องโทรได้ทันที แม้ไม่มีอินเทอร์เน็ต (tel: ไม่ใช้เน็ต) -->
        <section class="emergency" aria-labelledby="emergency-title">
          <h2 id="emergency-title">{{ i18n.t(serverDown() ? { th: 'ฉุกเฉิน โทรได้ทันที', en: 'Emergency? Call now' } : { th: 'ฉุกเฉิน โทรได้แม้ไม่มีเน็ต', en: 'Emergency calls work without internet' }) }}</h2>
          <app-call-buttons />
          <p>{{ i18n.t({ th: 'SOS ในแอปใช้ไม่ได้ตอนนี้', en: 'In-app SOS is unavailable right now' }) }}</p>
        </section>
      }
    </app-result-view>
    </main>
  `,
  styles: `
    :host {
      display: flex;
      min-block-size: 100dvh;
      padding: calc(24px + env(safe-area-inset-top)) calc(24px + env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) calc(24px + env(safe-area-inset-left));
      background: var(--bg);
    }
    main {
      display: flex;
      flex: 1;
      min-inline-size: 0;
    }
    .emergency {
      display: flex;
      flex-direction: column;
      gap: 8px;
      inline-size: 100%;
      margin-block: 8px;
    }
    .emergency h2 {
      font-size: var(--fs-base);
      line-height: 1.4;
      text-wrap: balance;
    }
    .emergency p {
      color: var(--text-muted);
      font-size: var(--fs-sm);
    }
    /* มือถือแนวนอน: สถานะอยู่ซ้าย ปุ่มโทรและปุ่มลองใหม่อยู่ขวา ไม่ตกขอบจอ */
    @media (orientation: landscape) and (max-height: 500px) and (min-width: 560px) {
      :host(.offline) {
        padding-block: 12px;
      }
      :host(.offline) ::ng-deep .result {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-content: center;
        justify-items: center;
        column-gap: 24px;
        row-gap: 8px;
        inline-size: min(760px, 100%);
        padding-block: 0;
      }
      :host(.offline) ::ng-deep .result > .bubble { grid-area: 1 / 1; align-self: end; }
      :host(.offline) ::ng-deep .result > .message { grid-area: 2 / 1 / span 2; align-self: start; }
      :host(.offline) ::ng-deep .result > .actions { grid-area: 3 / 2; margin: 0; }
      :host(.offline) ::ng-deep .result > .footnote:not(:empty) { grid-area: 4 / 1 / auto / -1; }
      .emergency {
        grid-area: 1 / 2 / span 2;
        margin: 0;
      }
    }
    /* จอเตี้ยแบบคอลัมน์เดียว (320×568 · จอแคบแนวนอน · ซูมมาก): ตัดไอคอนประกอบออก */
    @media (orientation: portrait) and (max-height: 600px), (max-height: 500px) and (max-width: 559px) {
      :host(.offline) {
        padding-block: 8px;
      }
      :host(.offline) ::ng-deep .result {
        padding-block: 0;
        gap: 8px;
      }
      :host(.offline) ::ng-deep .result > .bubble {
        display: none;
      }
    }
    /* จอแคบและเตี้ย: ตัดคำอธิบายรอง ให้เบอร์ฉุกเฉินอยู่ในจอแรก */
    @media (max-height: 500px) and (max-width: 559px) {
      :host(.offline) ::ng-deep .result > .message > .body {
        display: none;
      }
      .emergency {
        margin: 0;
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
    // ออฟไลน์ไม่มีปุ่มรอง: มีแค่โทรฉุกเฉินกับลองใหม่ ปุ่มไปหน้าอื่นใช้งานจริงไม่ได้ตอนไม่มีเน็ต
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

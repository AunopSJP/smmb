import { ChangeDetectionStrategy, Component, Injectable, OnInit, computed, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { fmtTime, fmtWhen } from '../../core/time';
import {
  TourApi,
  type GuardSite,
  type GuardSiteDetail,
  type TourScanResult,
  type TourShift,
} from '../../core/tour-api';
import { Confirm } from '../../shared/confirm-dialog';
import { PageHeader } from '../../shared/page-header';
import { QrScanner, type ScannerFailure } from '../../shared/qr-scanner';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';
import { Icon, type IconName } from '../../shared/icon';
import { TourMap, type TourMapPoint } from '../../shared/tour-map';

/** ผลสแกนล่าสุด — ส่งจาก G02 ไป G03 (ไม่เก็บลง localStorage) */
@Injectable({ providedIn: 'root' })
export class GuardScanState {
  readonly last = signal<TourScanResult | null>(null);
}

const RESULT_TITLES: Record<string, Tr> = {
  pass: { th: 'ผ่าน', en: 'Passed' },
  pass_no_gps: { th: 'ผ่าน', en: 'Passed' },
  REPEAT: { th: 'ผ่าน', en: 'Passed' },
  GPS_WEAK: { th: 'สัญญาณ GPS ยังไม่แม่น', en: 'GPS is not accurate yet' },
  OUT_OF_SITE: { th: 'อยู่นอกพื้นที่สถานที่', en: 'Outside the site' },
  OUT_OF_POINT: { th: 'อยู่ไกลจากจุดตรวจ', en: 'Too far from the checkpoint' },
  OUTSIDE_ROUND: { th: 'อยู่นอกรอบตรวจ', en: 'Outside the inspection round' },
  BAD_QR: { th: 'QR ไม่ถูกต้อง', en: 'Invalid QR' },
  OLD_QR: { th: 'QR ใบเก่า', en: 'Old QR' },
  NO_LOCATION: { th: 'ไม่ได้รับพิกัด', en: 'No location' },
  NOT_YOUR_SITE: { th: 'ไม่ใช่สถานที่ของคุณ', en: 'Not your site' },
  fail: { th: 'ไม่ผ่าน', en: 'Not passed' },
  retry: { th: 'ลองใหม่อีกครั้ง', en: 'Try again' },
};

/** G01 · หน้าหลักยาม */
@Component({
  selector: 'app-guard-home',
  imports: [RouterLink, EmptyState, LoadingRows, LoadError, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <div class="g-home">
      @if (primary(); as p) {
        <p class="g-eyebrow">{{ p.name }}@if (p.owner_name) { · {{ p.owner_name }} }</p>
      }
      <h1 class="g-large-title">{{ greeting() }}</h1>

      @if (loading()) {
        <app-loading-rows />
      } @else if (error()) {
        <app-load-error (retry)="load()" />
      } @else if (!sites().length) {
        <app-empty-state
          [title]="i18n.t({ th: 'ยังไม่ได้รับมอบหมายสถานที่', en: 'No sites assigned yet' })"
          [hint]="i18n.t({ th: 'ติดต่อเจ้าของสถานที่', en: 'Contact the site owner' })"
        />
        <a class="btn big-btn g-scan-btn" routerLink="/guard/scan" data-testid="guard-scan-link">
          <app-icon name="scan" [size]="22" />
          {{ i18n.t({ th: 'สแกนจุดตรวจ', en: 'Scan checkpoint' }) }}
        </a>
      } @else if (primary(); as p) {
        <div class="card hero-m g-hero" data-testid="guard-hero">
          <div class="top">
            @if (p.current_round; as cr) {
              <span class="chip now" data-testid="guard-current-round">
                <app-icon name="clock" [size]="14" />
                {{ i18n.t({ th: 'รอบนี้ถึง', en: 'Round ends' }) }} {{ time(cr.end_at) }}
              </span>
            } @else if (p.next_round; as nr) {
              <span class="chip">
                <app-icon name="clock" [size]="14" />
                {{ i18n.t({ th: 'รอบหน้า', en: 'Next round' }) }} {{ when(nr.start_at) }}
              </span>
            }
          </div>
          @if (p.current_round) {
            <h2>
              {{ i18n.t({ th: 'เหลือ', en: 'Remaining' }) }}
              <span class="num">{{ remaining(p) }}</span>
              {{ i18n.t({ th: 'จุด', en: 'checkpoints' }) }}
            </h2>
            <div class="bar acc" aria-hidden="true"><span [style.width.%]="pct(p)"></span></div>
            <div class="meta">
              <span>{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ p.progress.done }} {{ i18n.t({ th: 'จาก', en: 'of' }) }} {{ p.progress.total }}</span>
              @if (p.next_round; as nr) {
                <span>{{ i18n.t({ th: 'รอบหน้า', en: 'Next' }) }} {{ time(nr.start_at) }}</span>
              }
            </div>
          } @else {
            <h2>{{ i18n.t({ th: 'ยังไม่ถึงรอบตรวจ', en: 'No round in progress' }) }}</h2>
            <div class="meta">
              <span>
                @if (p.next_round; as nr) {
                  {{ i18n.t({ th: 'รอบหน้า', en: 'Next' }) }} {{ when(nr.start_at) }}
                } @else {
                  {{ i18n.t({ th: 'ยังไม่มีรอบตรวจวันนี้', en: 'No more rounds today' }) }}
                }
              </span>
              <span>{{ i18n.t({ th: 'ทั้งหมด', en: 'Total' }) }} {{ p.progress.total }} {{ i18n.t({ th: 'จุด', en: 'checkpoints' }) }}</span>
            </div>
          }
        </div>

        <a class="btn big-btn g-scan-btn" routerLink="/guard/scan" data-testid="guard-scan-link">
          <app-icon name="scan" [size]="22" />
          {{ i18n.t({ th: 'สแกนจุดตรวจ', en: 'Scan checkpoint' }) }}
        </a>

        @if (p.pending_checkpoints?.length) {
          <div class="m-section">{{ i18n.t({ th: 'ยังไม่ตรวจ', en: 'Not checked yet' }) }}</div>
          <div class="group ios-group" data-testid="guard-pending">
            @for (c of p.pending_checkpoints; track c.id) {
              <div class="row">
                <span class="status-ico" [class.todo]="c.status !== 'issue'" [class.miss]="c.status === 'issue'" aria-hidden="true">
                  @if (c.status === 'issue') { <app-icon name="alert" [size]="12" /> }
                </span>
                <span class="grow">{{ c.name }}</span>
                @if (c.lat != null && c.lng != null) {
                  <a
                    class="btn ghost sm g-nav-btn"
                    [href]="nav(c.lat, c.lng)"
                    target="_blank"
                    rel="noopener"
                    data-testid="guard-home-nav"
                  >
                    <app-icon name="nav" [size]="15" />
                    <span>{{ i18n.t({ th: 'นำทาง', en: 'Navigate' }) }}</span>
                    <span class="sr-only"> {{ c.name }}</span>
                  </a>
                }
              </div>
            }
          </div>
        }

        <a class="g-link-btn" [routerLink]="['/guard/site', p.id]" data-testid="guard-site-link">
          {{ i18n.t({ th: 'ดูจุดทั้งหมดบนแผนที่', en: 'View all checkpoints on the map' }) }}
        </a>

        @if (others().length) {
          <div class="m-section">{{ i18n.t({ th: 'สถานที่อื่น', en: 'Other sites' }) }}</div>
          <div class="group ios-group">
            @for (s of others(); track s.id) {
              <a class="row g-row-link" [routerLink]="['/guard/site', s.id]">
                <span class="ico" aria-hidden="true"><app-icon name="pin" [size]="16" /></span>
                <span class="grow">
                  {{ s.name }}
                  <span class="sub">
                    {{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ s.progress.done }}/{{ s.progress.total }}
                  </span>
                </span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            }
          </div>
        }
      }

      @if (shift(); as s) {
        <div class="group ios-group g-shift" data-testid="on-shift">
          <div class="row">
            <span class="ico" aria-hidden="true"><app-icon name="clock" [size]="16" /></span>
            <span class="grow">
              {{ i18n.t({ th: 'กำลังเข้าเวร', en: 'On shift' }) }}
              <span class="sub">{{ s.site_name }} · {{ i18n.t({ th: 'เริ่ม', en: 'Started' }) }} {{ time(s.started_at) }}</span>
            </span>
            <button type="button" class="btn ghost sm" [disabled]="shiftBusy()" (click)="endShift()" data-testid="guard-end-shift">
              {{ i18n.t({ th: 'ออกเวร', en: 'End shift' }) }}
            </button>
          </div>
        </div>
      } @else if (sites().length && !loading()) {
        <div class="group ios-group g-shift">
          <div class="row">
            <span class="ico" aria-hidden="true"><app-icon name="clock" [size]="16" /></span>
            <span class="grow">
              {{ i18n.t({ th: 'ยังไม่ได้เข้าเวร', en: 'Not on shift yet' }) }}
              <span class="sub">{{ i18n.t({ th: 'สแกนครั้งแรกจะเริ่มเวรให้เอง', en: 'Your first scan starts it automatically' }) }}</span>
            </span>
            <button type="button" class="btn ghost sm" [disabled]="shiftBusy()" (click)="sites().length === 1 ? startShift(sites()[0].id) : shiftPick.set(!shiftPick())" data-testid="guard-start-shift">
              {{ i18n.t({ th: 'เข้าเวร', en: 'Start shift' }) }}
            </button>
          </div>
          @if (shiftPick() && sites().length > 1) {
            <div class="row g-shift-pick">
              <div class="flex flex-wrap gap-1">
                @for (s of sites(); track s.id) {
                  <button type="button" class="chip" (click)="startShift(s.id)">{{ s.name }}</button>
                }
              </div>
            </div>
          }
        </div>
      }

      @if (invites().length) {
        <div class="group ios-group g-invites-link">
          <a class="row g-row-link" routerLink="/guard/invites" data-testid="guard-invites-link">
            <span class="ico" aria-hidden="true"><app-icon name="flag" [size]="16" /></span>
            <span class="grow">{{ i18n.t({ th: 'มีคำชวนเป็นยาม', en: 'You have a guard invite' }) }}</span>
            <span class="val">{{ invites().length }}</span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
        </div>
      }

      @if (session.me()?.shared_device) {
        <button type="button" class="btn secondary g-switch-user" data-testid="switch-user" (click)="switchUser()">
          {{ i18n.t({ th: 'เปลี่ยนผู้ใช้', en: 'Switch user' }) }}
        </button>
      }
    </div>
  `,
})
export class GuardHome implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  protected readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly sites = signal<GuardSite[]>([]);
  protected readonly invites = signal<{ id: string; owner_name: string; expires_at: string }[]>([]);
  protected readonly shift = signal<TourShift | null>(null);
  protected readonly shiftPick = signal(false);
  protected readonly shiftBusy = signal(false);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);

  protected readonly primary = computed<GuardSite | null>(() => {
    const list = this.sites();
    if (!list.length) return null;
    const sh = this.shift();
    return (sh && list.find((s) => s.id === sh.site_id)) || list[0];
  });
  protected readonly others = computed(() => {
    const id = this.primary()?.id;
    return this.sites().filter((s) => s.id !== id);
  });

  protected remaining(s: GuardSite): number {
    return Math.max(0, s.progress.total - s.progress.done);
  }
  protected pct(s: GuardSite): number {
    return s.progress.total ? Math.min(100, Math.round((s.progress.done / s.progress.total) * 100)) : 0;
  }
  protected greeting(): string {
    const name = this.session.me()?.display_name?.trim() || this.session.me()?.name?.trim() || '';
    return name
      ? this.i18n.t({ th: `สวัสดี ${name}`, en: `Hello, ${name}` })
      : this.i18n.t({ th: 'สวัสดี', en: 'Hello' });
  }
  protected nav(lat: number, lng: number): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }

  /** เข้าเวรด้วยมือ (D-40) — สแกนครั้งแรกก็เริ่มให้เอง */
  protected async startShift(siteId?: string): Promise<void> {
    if (this.shiftBusy()) return;
    this.shiftBusy.set(true);
    try {
      this.shift.set(await this.api.startShift(siteId));
      this.shiftPick.set(false);
    } finally {
      this.shiftBusy.set(false);
    }
  }

  protected async endShift(): Promise<void> {
    if (this.shiftBusy()) return;
    this.shiftBusy.set(true);
    try {
      await this.api.endShift();
      this.shift.set(null);
    } finally {
      this.shiftBusy.set(false);
    }
  }

  /** ออกจากระบบเครื่องกลางแล้วกลับไปหน้าแตะชื่อยาม (D-19) */
  protected async switchUser(): Promise<void> {
    await this.session.signout();
    void this.router.navigate(['/auth/signin']);
  }

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const [sites, invites, shiftRes] = await Promise.all([
        this.api.mySites(),
        this.api.myInvites().catch(() => []),
        this.api.myShift().catch(() => ({ shift: null })),
      ]);
      this.sites.set(sites);
      this.invites.set(invites);
      this.shift.set(shiftRes.shift);
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  protected time(iso: string): string {
    return fmtTime(iso);
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
}

/** G02 · สแกนจุดตรวจ */
@Component({
  selector: 'app-guard-scan',
  imports: [RouterLink, QrScanner, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    @if (manual()) {
      <div class="g-full plain g-code-screen">
        <header class="g-topbar">
          <button type="button" class="g-iconbtn" (click)="showCamera()" [attr.aria-label]="i18n.t({ th: 'ย้อนกลับ', en: 'Back' })">
            <app-icon name="chevronLeft" [size]="22" />
          </button>
          <b>{{ i18n.t({ th: 'สแกนจุดตรวจ', en: 'Scan checkpoint' }) }}</b>
          <a class="g-iconbtn" routerLink="/guard" [attr.aria-label]="i18n.t({ th: 'ปิด', en: 'Close' })">
            <app-icon name="close" [size]="22" />
          </a>
        </header>
        <h1 class="g-push-title">{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code under the QR' }) }}</h1>
        <p class="g-push-desc">{{ i18n.t({ th: 'กรอกรหัส 6 ตัวที่พิมพ์อยู่ใต้ QR ของจุดตรวจ', en: 'Enter the 6-character code printed under the checkpoint QR' }) }}</p>
        @if (failed()) {
          <p class="notice warn" role="status">
            <app-icon name="info" [size]="16" />
            <span>{{ i18n.t({ th: 'เปิดกล้องไม่ได้ — พิมพ์รหัสแทน', en: 'Camera unavailable — type the code instead' }) }}</span>
          </p>
        }
        <form class="g-code-form" (submit)="$event.preventDefault(); scanCode()">
          <label class="field">
            <span>{{ i18n.t({ th: 'รหัสใต้ QR', en: 'Code under the QR' }) }}</span>
            <input
              class="g-code-input"
              inputmode="text"
              autocapitalize="characters"
              autocomplete="off"
              spellcheck="false"
              maxlength="7"
              [placeholder]="i18n.t({ th: 'เช่น ABC-123', en: 'e.g. ABC-123' })"
              [value]="code()"
              (input)="onCodeInput($event)"
              data-testid="guard-code-input"
            />
          </label>
          @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
          <div class="g-grow"></div>
          <button class="btn big-btn" type="submit" [disabled]="busy() || !code().trim()" data-testid="guard-code-submit">
            {{ busy() ? '…' : i18n.t({ th: 'ส่งผลการสแกน', en: 'Submit scan' }) }}
          </button>
        </form>
      </div>
    } @else if (qrToken()) {
      <div class="g-full plain g-center g-code-screen" role="status" aria-live="polite">
        <span class="big-ico"><app-icon name="pin" [size]="36" /></span>
        <h1>{{ i18n.t({ th: 'กำลังขอพิกัดแล้วส่งผล…', en: 'Getting your location and sending…' }) }}</h1>
        <p class="muted">{{ i18n.t({ th: 'ขอพิกัดตอนสแกนเท่านั้น', en: 'Location is requested only when you scan' }) }}</p>
        @if (error(); as e) {
          <p class="notice bad" role="alert">{{ i18n.t(e) }}</p>
          <div class="g-actions">
            <button type="button" class="btn big-btn" [disabled]="busy()" (click)="retryQr()">
              {{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) }}
            </button>
            <a class="btn big-btn g-link-btn" routerLink="/guard">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
          </div>
        }
      </div>
    } @else {
      <div class="g-full cam g-scan-screen">
        <header class="g-topbar g-on-dark">
          <a class="g-iconbtn" routerLink="/guard" [attr.aria-label]="i18n.t({ th: 'ปิด', en: 'Close' })">
            <app-icon name="close" [size]="22" />
          </a>
          <b>{{ i18n.t({ th: 'สแกนจุดตรวจ', en: 'Scan checkpoint' }) }}</b>
          <span class="g-iconbtn-spacer" aria-hidden="true"></span>
        </header>
        <div class="g-cam-view">
          @if (busy()) {
            <p class="g-cam-status" role="status">{{ i18n.t({ th: 'กำลังขอพิกัดแล้วส่งผล…', en: 'Getting your location and sending…' }) }}</p>
          } @else {
            <app-qr-scanner (scanned)="onScanned($event.text)" (failed)="onFail($event)">
              <span torch-label>{{ i18n.t({ th: 'ไฟฉาย', en: 'Torch' }) }}</span>
            </app-qr-scanner>
          }
          <p class="g-cam-hint">{{ i18n.t({ th: 'เล็ง QR ของจุดตรวจ', en: 'Aim at the checkpoint QR' }) }}</p>
        </div>
        @if (error(); as e) {
          <p class="g-cam-error" role="alert">{{ i18n.t(e) }}</p>
        }
        <p class="g-gps-note">
          <app-icon name="pin" [size]="16" />
          {{ i18n.t({ th: 'ขอพิกัดตอนสแกนเท่านั้น', en: 'Location is requested only when you scan' }) }}
        </p>
        <button type="button" class="btn big-btn g-outline-light" (click)="showManual()" data-testid="guard-open-manual">
          <app-icon name="keyboard" [size]="22" />
          {{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code under the QR' }) }}
        </button>
      </div>
    }
  `,
})
export class GuardScan implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly state = inject(GuardScanState);
  protected readonly code = signal('');
  protected readonly busy = signal(false);
  protected readonly failed = signal<ScannerFailure | null>(null);
  protected readonly manual = signal(false);
  protected readonly error = signal<Tr | null>(null);
  protected readonly qrToken = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    const qr = this.route.snapshot.queryParamMap.get('qr');
    if (qr) {
      this.qrToken.set(qr);
      await this.submit({ qr_text: `/p/${qr}` });
    }
  }

  protected onScanned(text: string): void {
    void this.submit({ qr_text: text });
  }

  protected onFail(f: ScannerFailure): void {
    this.failed.set(f);
    this.error.set(null);
    this.manual.set(true);
  }

  protected showManual(): void {
    this.error.set(null);
    this.manual.set(true);
  }

  protected showCamera(): void {
    this.error.set(null);
    this.failed.set(null);
    this.manual.set(false);
  }

  protected retryQr(): void {
    const qr = this.qrToken();
    if (qr) void this.submit({ qr_text: `/p/${qr}` });
  }

  protected onCodeInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value.toUpperCase();
    this.code.set(value);
  }

  protected scanCode(): void {
    void this.submit({ code: this.code().trim() });
  }

  private async submit(input: { qr_text?: string; code?: string }): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const pos = await this.locate();
      const result = await this.api.scan({ ...input, ...pos });
      this.state.last.set(result);
      await this.router.navigate(['/guard/result']);
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'CODE_ATTEMPTS_EXCEEDED'
          ? { th: 'พิมพ์รหัสผิดหลายครั้ง — รอสักครู่แล้วลองใหม่', en: 'Too many wrong codes — wait and try again' }
          : { th: 'สแกนไม่สำเร็จ ลองอีกครั้ง', en: 'Scan failed — try again' },
      );
    } finally {
      this.busy.set(false);
    }
  }

  /** ขอพิกัดตอนกดเท่านั้น — อ่านไม่ได้ = ส่งไปโดยไม่มีพิกัด (เซิร์ฟเวอร์ตัดสิน) */
  private locate(): Promise<{ lat?: number; lng?: number; accuracy?: number }> {
    return new Promise((resolve) => {
      if (!navigator.geolocation) return resolve({});
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        () => resolve({}),
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 },
      );
    });
  }
}

/** G03 · ผลการสแกน */
@Component({
  selector: 'app-guard-result',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    @if (r(); as r) {
      @if (isOk(r)) {
        <div class="g-full ok g-result-ok" role="status" aria-live="polite" data-testid="guard-result">
          <div class="g-grow"></div>
          <span class="big-ico" aria-hidden="true"><app-icon name="check" [size]="40" /></span>
          <h1>{{ title(r) }}</h1>
          @if (r.reason === 'REPEAT') {
            <p class="g-result-note">{{ i18n.t({ th: 'ผ่าน (สแกนซ้ำในรอบนี้)', en: 'Passed (already scanned this round)' }) }}</p>
          } @else if (r.result === 'pass_no_gps') {
            <p class="g-result-note">{{ i18n.t({ th: 'ผ่าน (ไม่มีพิกัดยืนยัน)', en: 'Passed (no location confirmed)' }) }}</p>
          }
          @if (r.site_name || r.checkpoint_name) {
            <p class="g-result-sub">{{ r.site_name }}@if (r.site_name && r.checkpoint_name) { · }{{ r.checkpoint_name }}</p>
          }
          <p class="g-result-sub">{{ i18n.t({ th: 'สแกนเมื่อ', en: 'Scanned at' }) }} {{ time(r.at) }}</p>
          <div class="g-w-group">
            <div class="row">
              <span class="grow">
                {{ i18n.t({ th: 'สถานที่นี้เหลือ', en: 'Remaining at this site' }) }}
                <span class="sub">{{ remaining(r) }} {{ i18n.t({ th: 'จุดในรอบนี้', en: 'checkpoints this round' }) }}</span>
              </span>
            </div>
            <div class="row">
              <span class="grow">
                {{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }}
                <span class="sub">{{ r.progress.done }} / {{ r.progress.total }}</span>
              </span>
            </div>
          </div>
          <div class="g-grow"></div>
          <div class="g-actions">
            <a class="btn big-btn g-on-color" routerLink="/guard/scan" data-testid="guard-scan-next">
              <app-icon name="scan" [size]="22" />
              {{ i18n.t({ th: 'สแกนจุดต่อไป', en: 'Scan next checkpoint' }) }}
            </a>
            @if (r.can_report) {
              <a class="btn big-btn g-outline-light" [routerLink]="['/guard/issue', r.id]" data-testid="guard-report-link">
                <app-icon name="flag" [size]="22" />
                {{ i18n.t({ th: 'พบปัญหาที่จุดนี้', en: 'Report a problem here' }) }}
              </a>
            }
            <a class="btn big-btn g-link-on-color" routerLink="/guard">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
          </div>
        </div>
      } @else {
        <div class="g-full plain g-center g-result-plain" [attr.data-result]="r.reason ?? r.result" data-testid="guard-result">
          <span class="big-ico" [class.warn]="tone(r) === 'warn'" [class.bad]="tone(r) === 'bad'" aria-hidden="true">
            <app-icon [name]="icon(r)" [size]="38" />
          </span>
          <h1>{{ title(r) }}</h1>
          <p class="g-result-desc">{{ desc(r) }}</p>
          @if (r.site_name || r.checkpoint_name) {
            <p class="g-result-sub">{{ r.site_name }}@if (r.site_name && r.checkpoint_name) { · }{{ r.checkpoint_name }}</p>
          }
          <div class="notice warn">
            <app-icon name="info" [size]="18" />
            <span>{{ i18n.t({ th: 'บันทึกการสแกนนี้แล้ว แต่ยังไม่นับว่าตรวจ', en: 'This scan was recorded but does not count as checked' }) }}</span>
          </div>
          <div class="g-grow"></div>
          <div class="g-actions">
            @if (canRetry(r)) {
              <a class="btn big-btn" routerLink="/guard/scan" data-testid="guard-retry">
                <app-icon name="refresh" [size]="22" />
                {{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) }}
              </a>
              <a class="btn big-btn g-link-btn" routerLink="/guard">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
            } @else {
              <a class="btn big-btn" routerLink="/guard" data-testid="guard-back-home">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
            }
          </div>
        </div>
      }
    } @else {
      <div class="g-full plain g-center g-no-result">
        <span class="big-ico" aria-hidden="true"><app-icon name="info" [size]="36" /></span>
        <h1>{{ i18n.t({ th: 'ยังไม่มีผลการสแกน', en: 'No scan result yet' }) }}</h1>
        <p class="muted">{{ i18n.t({ th: 'สแกน QR ของจุดตรวจเพื่อเริ่มต้น', en: 'Scan a checkpoint QR to get started' }) }}</p>
        <div class="g-grow"></div>
        <div class="g-actions">
          <a class="btn big-btn" routerLink="/guard/scan">{{ i18n.t({ th: 'ไปสแกน', en: 'Scan' }) }}</a>
          <a class="btn big-btn g-link-btn" routerLink="/guard">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
        </div>
      </div>
    }
  `,
})
export class GuardResult {
  protected readonly i18n = inject(I18n);
  private readonly state = inject(GuardScanState);
  protected readonly r = this.state.last;

  protected isOk(r: TourScanResult): boolean {
    return r.result === 'pass' || r.result === 'pass_no_gps';
  }
  protected remaining(r: TourScanResult): number {
    return Math.max(0, r.progress.total - r.progress.done);
  }
  protected title(r: TourScanResult): string {
    const key = r.reason ?? r.result;
    return this.i18n.t(RESULT_TITLES[key] ?? RESULT_TITLES[r.result] ?? RESULT_TITLES['fail']);
  }
  protected desc(r: TourScanResult): string {
    switch (r.reason) {
      case 'GPS_WEAK':
        return this.i18n.t({
          th: 'สัญญาณ GPS ยังไม่แม่น — ออกที่โล่งแล้วลองอีกครั้ง',
          en: 'GPS is not accurate yet — move to open sky and try again',
        });
      case 'OUT_OF_POINT': {
        const d = r.distance_point_m != null ? Math.round(r.distance_point_m) : null;
        return d != null
          ? this.i18n.t({
              th: `ห่างจากจุดตรวจประมาณ ${d} ม. · ขยับเข้าใกล้ QR แล้วลองอีกครั้ง`,
              en: `About ${d} m from the checkpoint — move closer to the QR and try again`,
            })
          : this.i18n.t({ th: 'อยู่ไกลจากจุดตรวจ — ขยับเข้าใกล้ QR แล้วลองอีกครั้ง', en: 'Too far from the checkpoint — move closer to the QR and try again' });
      }
      case 'OUT_OF_SITE': {
        const d = r.distance_site_m != null ? Math.round(r.distance_site_m) : null;
        return d != null
          ? this.i18n.t({
              th: `อยู่ห่างจากขอบเขตสถานที่ประมาณ ${d} ม. · กลับเข้ามาในพื้นที่แล้วลองอีกครั้ง`,
              en: `About ${d} m outside the site boundary — return to the site and try again`,
            })
          : this.i18n.t({ th: 'อยู่นอกพื้นที่สถานที่ — กลับเข้ามาในพื้นที่แล้วลองอีกครั้ง', en: 'Outside the site — return to the site and try again' });
      }
      case 'OUTSIDE_ROUND': {
        const next = r.next_round?.start_at;
        return next
          ? this.i18n.t({ th: `รอบหน้าเริ่ม ${this.when(next)}`, en: `Next round starts ${this.when(next)}` })
          : this.i18n.t({ th: 'ยังไม่ถึงรอบตรวจถัดไป — ดูรอบถัดไปได้ที่หน้าหลัก', en: 'No round is active — check the next round on the home screen' });
      }
      case 'BAD_QR':
        return this.i18n.t({ th: 'QR นี้ไม่ใช่ของจุดตรวจในระบบ — ตรวจสอบว่าเล็ง QR ถูกจุด', en: 'This QR is not a checkpoint in the system — make sure you are aiming at the right QR' });
      case 'OLD_QR':
        return this.i18n.t({ th: 'QR ใบเก่า — ขอใบใหม่จากเจ้าของสถานที่', en: 'Old QR — ask the owner for a new one' });
      case 'NO_LOCATION':
        return this.i18n.t({ th: 'เปิดตำแหน่งแล้วลองอีกครั้ง', en: 'Turn on location and try again' });
      case 'NOT_YOUR_SITE':
        return this.i18n.t({ th: 'ไม่พบจุดตรวจนี้ในสถานที่ที่คุณได้รับมอบหมาย', en: 'This checkpoint is not in a site assigned to you' });
      default:
        return this.i18n.t({ th: 'ลองใหม่อีกครั้ง', en: 'Try again' });
    }
  }
  protected tone(r: TourScanResult): 'warn' | 'bad' | 'neutral' {
    const key = r.reason ?? r.result;
    if (['GPS_WEAK', 'OUT_OF_SITE', 'OUT_OF_POINT', 'NO_LOCATION', 'BAD_QR'].includes(key)) return 'warn';
    if (key === 'NOT_YOUR_SITE' || (r.result === 'fail' && !r.reason)) return 'bad';
    return 'neutral';
  }
  protected icon(r: TourScanResult): IconName {
    const key = r.reason ?? r.result;
    if (key === 'OUTSIDE_ROUND') return 'clock';
    if (key === 'BAD_QR' || key === 'OLD_QR') return 'qr';
    if (key === 'GPS_WEAK') return 'target';
    if (key === 'NO_LOCATION' || key === 'OUT_OF_SITE' || key === 'OUT_OF_POINT' || key === 'NOT_YOUR_SITE') return 'pin';
    if (r.result === 'retry') return 'refresh';
    return 'alert';
  }
  protected canRetry(r: TourScanResult): boolean {
    const key = r.reason ?? r.result;
    if (key === 'OUTSIDE_ROUND' || key === 'NOT_YOUR_SITE' || key === 'OLD_QR') return false;
    return true;
  }
  protected time(iso: string): string {
    return fmtTime(iso);
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
}

/** G04 · จุดตรวจของสถานที่ */
@Component({
  selector: 'app-guard-site',
  imports: [PageHeader, RouterLink, LoadingRows, LoadError, Icon, TourMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header
      [title]="detail()?.name ?? i18n.t({ th: 'จุดตรวจ', en: 'Checkpoints' })"
      [caption]="i18n.t({ th: 'หน้าหลัก', en: 'Home' })"
      back="/guard"
    />
    @if (loading()) {
      <app-loading-rows />
    } @else if (error()) {
      <app-load-error (retry)="load()" />
    } @else if (detail(); as d) {
      <div class="g-page g-site-page">
        <div class="g-mapbox">
          <app-tour-map [center]="d.center" [radius]="d.radius_m" [checkpoints]="mapPoints()" [height]="260" />
        </div>
        @if (d.current_round) {
          <div class="m-section">
            {{ i18n.t({ th: 'รอบนี้', en: 'This round' }) }} · {{ i18n.t({ th: 'เหลือ', en: 'Remaining' }) }} {{ remaining(d) }}
          </div>
        } @else {
          <div class="m-section">{{ i18n.t({ th: 'จุดตรวจทั้งหมด', en: 'All checkpoints' }) }} · {{ d.checkpoints.length }}</div>
        }
        @if (!d.checkpoints.length) {
          <div class="group ios-group"><div class="row"><span class="grow muted">{{ i18n.t({ th: 'ยังไม่มีจุดตรวจ', en: 'No checkpoints' }) }}</span></div></div>
        } @else {
          <div class="group ios-group" data-testid="guard-checkpoints">
            @for (c of d.checkpoints; track c.id) {
              <div class="row">
                <span
                  class="status-ico"
                  [class.todo]="c.status === 'todo'"
                  [class.done]="c.status === 'done'"
                  [class.miss]="c.status === 'issue'"
                  aria-hidden="true"
                >
                  @if (c.status === 'done') { <app-icon name="check" [size]="13" /> }
                  @if (c.status === 'issue') { <app-icon name="alert" [size]="12" /> }
                </span>
                <span class="grow">
                  {{ c.name }}
                  <span class="sub">{{ statusLine(c) }}</span>
                </span>
                @if (c.status !== 'done') {
                  <a
                    class="btn ghost sm g-nav-btn"
                    [href]="nav(c.lat, c.lng)"
                    target="_blank"
                    rel="noopener"
                    data-testid="guard-nav"
                  >
                    <app-icon name="nav" [size]="15" />
                    <span>{{ i18n.t({ th: 'นำทาง', en: 'Navigate' }) }}</span>
                    <span class="sr-only"> {{ c.name }}</span>
                  </a>
                }
              </div>
            }
          </div>
        }
        <div class="bottom-actions g-site-actions">
          <a class="btn big-btn" routerLink="/guard/scan" data-testid="guard-site-scan">
            <app-icon name="scan" [size]="22" />
            {{ i18n.t({ th: 'ไปสแกน', en: 'Scan now' }) }}
          </a>
        </div>
      </div>
    }
  `,
})
export class GuardSitePage implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly detail = signal<GuardSiteDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly mapPoints = computed<TourMapPoint[]>(() =>
    (this.detail()?.checkpoints ?? []).map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng, status: c.status })),
  );

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      this.detail.set(await this.api.mySite(this.id() ?? ''));
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  protected remaining(d: GuardSiteDetail): number {
    return Math.max(0, d.progress.total - d.progress.done);
  }
  protected statusLine(c: GuardSiteDetail['checkpoints'][number]): string {
    if (c.status === 'done') {
      return c.last_scan_at
        ? `${this.i18n.t({ th: 'ตรวจแล้ว', en: 'Done' })} · ${fmtTime(c.last_scan_at)}`
        : this.i18n.t({ th: 'ตรวจแล้ว', en: 'Done' });
    }
    if (c.status === 'issue') return this.i18n.t({ th: 'มีปัญหา', en: 'Issue' });
    return this.i18n.t({ th: 'ยังไม่ตรวจ', en: 'Not yet' });
  }
  protected nav(lat: number, lng: number): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
}

/** G05 · แจ้งปัญหา */
@Component({
  selector: 'app-guard-issue',
  imports: [PageHeader, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header
      [title]="i18n.t({ th: 'แจ้งปัญหา', en: 'Report a problem' })"
      [caption]="last() ? i18n.t({ th: 'ผลการสแกน', en: 'Scan result' }) : i18n.t({ th: 'หน้าหลัก', en: 'Home' })"
      [back]="last() ? '/guard/result' : '/guard'"
    />
    @if (sent()) {
      <div class="g-full plain g-center g-issue-sent">
        <span class="big-ico ok" aria-hidden="true"><app-icon name="check" [size]="38" /></span>
        <h1>{{ i18n.t({ th: 'ส่งเรื่องให้เจ้าของสถานที่แล้ว', en: 'Sent to the site owner' }) }}</h1>
        <p class="muted">{{ i18n.t({ th: 'เจ้าของสถานที่จะเห็นรายละเอียดและตรวจสอบจุดนี้', en: 'The site owner will see the details and check this checkpoint' }) }}</p>
        <div class="g-grow"></div>
        <div class="g-actions">
          <a class="btn big-btn" routerLink="/guard">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
        </div>
      </div>
    } @else {
      <div class="g-page g-issue">
        <h2 class="g-push-title">{{ heading() }}</h2>
        <p class="g-push-desc">{{ desc() }}</p>
        <form class="g-issue-form stack" (submit)="$event.preventDefault(); send()">
          <label class="field">
            <span>
              {{ i18n.t({ th: 'รายละเอียด', en: 'Details' }) }}
              <small>({{ i18n.t({ th: 'ไม่เกิน 500 ตัวอักษร', en: 'up to 500 characters' }) }})</small>
            </span>
            <textarea
              maxlength="500"
              rows="4"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
              [placeholder]="i18n.t({ th: 'เช่น กุญแจประตูชำรุด ปิดไม่สนิท', en: 'e.g. the gate lock is broken' })"
              data-testid="guard-issue-note"
            ></textarea>
          </label>
          @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
          <div class="bottom-actions g-site-actions">
            <button class="btn big-btn" type="submit" [disabled]="busy() || !note().trim()" data-testid="guard-issue-send">
              {{ busy() ? '…' : i18n.t({ th: 'ส่ง', en: 'Send' }) }}
            </button>
          </div>
        </form>
      </div>
    }
  `,
})
export class GuardIssue {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly state = inject(GuardScanState);
  readonly scanId = input<string>();
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<Tr | null>(null);
  protected readonly last = computed(() => {
    const r = this.state.last();
    return r && r.id === this.scanId() ? r : null;
  });

  protected heading(): string {
    const name = this.last()?.checkpoint_name;
    return name
      ? this.i18n.t({ th: `พบปัญหาที่${name}`, en: `Report a problem at ${name}` })
      : this.i18n.t({ th: 'แจ้งปัญหาที่จุดตรวจ', en: 'Report a problem' });
  }
  protected desc(): string {
    const r = this.last();
    if (!r) return this.i18n.t({ th: 'ส่งให้เจ้าของสถานที่ทันที', en: 'Sent to the site owner right away' });
    const where = [r.site_name, r.checkpoint_name].filter(Boolean).join(' · ');
    return where
      ? `${where} · ${this.i18n.t({ th: 'ส่งให้เจ้าของสถานที่ทันที', en: 'Sent to the site owner right away' })}`
      : this.i18n.t({ th: 'ส่งให้เจ้าของสถานที่ทันที', en: 'Sent to the site owner right away' });
  }

  protected async send(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.reportIssue(this.scanId() ?? '', this.note().trim());
      this.sent.set(true);
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'ISSUE_REPORT_EXPIRED'
          ? { th: 'เลยเวลาแจ้งปัญหาแล้ว (30 นาที) — สแกนจุดนี้ใหม่ก่อน', en: 'The 30-minute window has passed — scan this checkpoint again first' }
          : e.code === 'ISSUE_ALREADY_REPORTED'
            ? { th: 'แจ้งปัญหาของการสแกนนี้แล้ว', en: 'A problem was already reported for this scan' }
            : { th: 'ส่งไม่สำเร็จ', en: 'Could not send' },
      );
    } finally {
      this.busy.set(false);
    }
  }
}

/** G06 · คำชวนเป็นยาม */
@Component({
  selector: 'app-guard-invites',
  imports: [PageHeader, Icon, LoadingRows, LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header
      [title]="i18n.t({ th: 'คำชวนเป็นยาม', en: 'Guard invites' })"
      [caption]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })"
      back="/guard/settings"
    />
    <div class="g-page g-invites">
      @if (loading()) {
        <app-loading-rows />
      } @else if (loadError()) {
        <app-load-error (retry)="load()" />
      } @else if (!invites().length) {
        <div class="group ios-group g-empty-card">
          <div class="row">
            <span class="ico" aria-hidden="true"><app-icon name="flag" [size]="16" /></span>
            <span class="grow">
              {{ i18n.t({ th: 'ไม่มีคำชวน', en: 'No invites' }) }}
              <span class="sub">{{ i18n.t({ th: 'ยามอยู่หลายสถานที่ได้ ถ้าเจ้าของเชิญ', en: 'A guard can work at several sites when invited' }) }}</span>
            </span>
          </div>
        </div>
      } @else {
        <div class="group ios-group" data-testid="guard-invites">
          @for (i of invites(); track i.id) {
            <div class="row g-invite-row">
              <span class="ico" aria-hidden="true"><app-icon name="flag" [size]="16" /></span>
              <span class="grow">
                {{ i.owner_name }}
                <span class="sub">{{ i18n.t({ th: 'หมดอายุ', en: 'Expires' }) }} {{ when(i.expires_at) }}</span>
              </span>
              <span class="g-invite-actions">
                <button type="button" class="btn sm" [disabled]="busy()" (click)="accept(i.id)" data-testid="guard-invite-accept">
                  {{ i18n.t({ th: 'รับ', en: 'Accept' }) }}
                </button>
                <button type="button" class="btn ghost sm" [disabled]="busy()" (click)="decline(i.id)" data-testid="guard-invite-decline">
                  {{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}
                </button>
              </span>
            </div>
          }
        </div>
        <p class="m-foot">{{ i18n.t({ th: 'ยามอยู่หลายสถานที่ได้ ถ้าเจ้าของเชิญ', en: 'A guard can work at several sites when invited' }) }}</p>
      }
      @if (error(); as e) { <p class="danger-text small mt-2" role="alert">{{ i18n.t(e) }}</p> }
    </div>
  `,
})
export class GuardInvites implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly invites = signal<{ id: string; owner_name: string; expires_at: string }[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(false);
    try {
      this.invites.set(await this.api.myInvites());
    } catch {
      this.loadError.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
  protected async accept(id: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const t = await this.api.terms('tour');
      await this.api.acceptInvite({ id }, t.version);
      await this.session.refresh();
      await this.router.navigate(['/guard']);
    } catch {
      this.error.set({ th: 'รับคำชวนไม่สำเร็จ — ลองใหม่หรือเปิดจากลิงก์', en: 'Could not accept — try again or use the link' });
    } finally {
      this.busy.set(false);
    }
  }
  protected async decline(id: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.declineInvite({ id });
      this.invites.update((x) => x.filter((i) => i.id !== id));
    } catch {
      this.error.set({ th: 'ปฏิเสธคำชวนไม่สำเร็จ', en: 'Could not decline the invite' });
    } finally {
      this.busy.set(false);
    }
  }
}

/** G07 · ตั้งค่ายาม */
@Component({
  selector: 'app-guard-settings',
  imports: [RouterLink, Icon, LoadingRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <div class="g-page g-settings">
      <h1 class="g-large-title">{{ i18n.t({ th: 'ตั้งค่า', en: 'Settings' }) }}</h1>
      @if (loading()) {
        <app-loading-rows />
      } @else {
        <div class="m-section">{{ i18n.t({ th: 'สถานที่ที่สังกัด', en: 'Sites you belong to' }) }}</div>
        @if (owners().length) {
          <div class="group ios-group" data-testid="guard-owners">
            @for (o of owners(); track o.id) {
              <div class="row">
                <span class="grow">
                  {{ ownerTitle(o) }}
                  <span class="sub">{{ ownerSub(o) }}</span>
                </span>
                <button
                  type="button"
                  class="g-text-danger"
                  (click)="leave(o)"
                  [attr.aria-label]="i18n.t({ th: 'ออกจากการเป็นยามของ', en: 'Leave guard role for' }) + ' ' + o.name"
                >
                  {{ i18n.t({ th: 'ออก', en: 'Leave' }) }}
                </button>
              </div>
            }
          </div>
        } @else {
          <div class="group ios-group">
            <div class="row"><span class="grow muted">{{ i18n.t({ th: 'ยังไม่ได้เป็นยามของเจ้าของรายใด', en: 'Not a guard for any owner yet' }) }}</span></div>
          </div>
        }

        <div class="group ios-group g-menu-group">
          <a class="row g-menu-row" routerLink="/settings/notifications" data-testid="guard-settings-notifications">
            <span class="ico" aria-hidden="true"><app-icon name="bell" [size]="16" /></span>
            <span class="grow">{{ i18n.t({ th: 'การแจ้งเตือน', en: 'Notifications' }) }}</span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
          <a class="row g-menu-row" routerLink="/guard/invites" data-testid="guard-settings-invites">
            <span class="ico" aria-hidden="true"><app-icon name="users" [size]="16" /></span>
            <span class="grow">{{ i18n.t({ th: 'คำชวนเป็นยาม', en: 'Guard invites' }) }}</span>
            @if (inviteCount()) { <span class="val">{{ inviteCount() }}</span> }
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
          <a class="row g-menu-row" routerLink="/settings/my-data" data-testid="guard-settings-data">
            <span class="ico" aria-hidden="true"><app-icon name="file" [size]="16" /></span>
            <span class="grow">{{ i18n.t({ th: 'ข้อมูลของฉัน', en: 'My data' }) }}</span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
          <a class="row g-menu-row" routerLink="/settings/display" data-testid="guard-settings-display">
            <span class="ico" aria-hidden="true"><app-icon name="monitor" [size]="16" /></span>
            <span class="grow">{{ i18n.t({ th: 'การแสดงผล', en: 'Display' }) }}</span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
        </div>

        <p class="m-foot">{{ i18n.t({ th: 'ลืมรหัสผ่าน: ติดต่อผู้ดูแลระบบ (เจ้าของสถานที่รีเซ็ตให้ไม่ได้)', en: 'Forgot your password? Contact the system administrator (site owners cannot reset it).' }) }}</p>
      }
      @if (error(); as e) { <p class="danger-text small mt-2" role="alert">{{ i18n.t(e) }}</p> }
      <div class="group ios-group g-signout">
        <button type="button" class="row danger g-danger-row" (click)="signout()" data-testid="guard-signout">
          {{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}
        </button>
      </div>
    </div>
  `,
})
export class GuardSettings implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly confirm = inject(Confirm);
  protected readonly owners = signal<{ id: string; name: string; since: string; sites?: { id: string; name: string }[] }[]>([]);
  protected readonly inviteCount = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    try {
      const [owners, invites] = await Promise.all([
        this.api.myOwners().catch(() => []),
        this.api.myInvites().catch(() => []),
      ]);
      this.owners.set(owners);
      this.inviteCount.set(invites.length);
    } finally {
      this.loading.set(false);
    }
  }
  protected ownerTitle(o: { name: string; sites?: { id: string; name: string }[] }): string {
    const sites = o.sites ?? [];
    return sites.length === 1 ? sites[0].name : o.name;
  }
  protected ownerSub(o: { name: string; sites?: { id: string; name: string }[] }): string {
    const sites = o.sites ?? [];
    if (sites.length === 0) return this.i18n.t({ th: 'ยังไม่ได้รับมอบหมายสถานที่', en: 'No sites assigned yet' });
    if (sites.length === 1) return o.name;
    return `${o.name} · ${sites.map((s) => s.name).join(' · ')}`;
  }
  protected async leave(o: { id: string; name: string }): Promise<void> {
    const ok = await this.confirm.ask({
      title: { th: 'ออกจากการเป็นยาม?', en: 'Leave this guard role?' },
      body: {
        th: `คุณจะออกจากทุกสถานที่ของ ${o.name} และสแกนจุดตรวจของเจ้าของนี้ไม่ได้อีก`,
        en: `You will leave every site of ${o.name} and can no longer scan their checkpoints.`,
      },
      confirm: { th: 'ออกจากการเป็นยาม', en: 'Leave guard role' },
      danger: true,
    });
    if (!ok) return;
    this.error.set(null);
    try {
      await this.api.leaveOwner(o.id);
      this.owners.update((x) => x.filter((row) => row.id !== o.id));
    } catch {
      this.error.set({ th: 'ออกจากการเป็นยามไม่สำเร็จ', en: 'Could not leave the guard role' });
    }
  }
  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl('/auth/signin', { replaceUrl: true }));
  }
}

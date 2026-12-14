import { ChangeDetectionStrategy, Component, Injectable, OnInit, computed, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { fmtTime, fmtWhen } from '../../core/time';
import { TourApi, type GuardSite, type GuardSiteDetail, type TourScanResult, type TourShift } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { QrScanner } from '../../shared/qr-scanner';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';
import { Icon } from '../../shared/icon';
import { TourMap, type TourMapPoint } from '../../shared/tour-map';

/** ผลสแกนล่าสุด — ส่งจาก G02 ไป G03 (ไม่เก็บลง localStorage) */
@Injectable({ providedIn: 'root' })
export class GuardScanState {
  readonly last = signal<TourScanResult | null>(null);
}

const RESULT_TEXT: Record<string, Tr> = {
  pass: { th: 'ผ่าน', en: 'Passed' },
  pass_no_gps: { th: 'ผ่าน (ไม่มีพิกัดยืนยัน)', en: 'Passed (no location confirmed)' },
  REPEAT: { th: 'ผ่าน (สแกนซ้ำในรอบนี้)', en: 'Passed (already scanned this round)' },
  GPS_WEAK: { th: 'สัญญาณ GPS ยังไม่แม่น — ออกที่โล่งแล้วลองอีกครั้ง', en: 'GPS is not accurate yet — move to open sky and try again' },
  OUT_OF_SITE: { th: 'อยู่นอกพื้นที่สถานที่', en: 'Outside the site' },
  OUT_OF_POINT: { th: 'อยู่ไกลจากจุดตรวจ', en: 'Too far from the checkpoint' },
  OUTSIDE_ROUND: { th: 'อยู่นอกรอบตรวจ', en: 'Outside the inspection round' },
  BAD_QR: { th: 'QR ไม่ถูกต้อง', en: 'Invalid QR' },
  OLD_QR: { th: 'QR ใบเก่า — ขอใบใหม่จากเจ้าของสถานที่', en: 'Old QR — ask the owner for a new one' },
  NO_LOCATION: { th: 'ไม่ได้รับพิกัด — เปิดตำแหน่งแล้วลองใหม่', en: 'No location — turn on location and try again' },
  NOT_YOUR_SITE: { th: 'ไม่พบจุดตรวจนี้ในสถานที่ที่คุณได้รับมอบหมาย', en: 'This checkpoint is not in a site assigned to you' },
};

/** G01 · หน้าหลักยาม */
@Component({
  selector: 'app-guard-home',
  imports: [PageHeader, RouterLink, EmptyState, LoadingRows, LoadError, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'หน้าหลัก', en: 'Home' })" />
    <div class="stack">
      <a class="btn big-scan" routerLink="/guard/scan"><app-icon name="scan" [size]="26" /> {{ i18n.t({ th: 'แตะเพื่อสแกน QR', en: 'Tap to scan QR' }) }}</a>
      @if (session.me()?.shared_device) {
        <button type="button" class="btn secondary" data-testid="switch-user" (click)="switchUser()">
          {{ i18n.t({ th: 'เปลี่ยนผู้ใช้', en: 'Switch user' }) }}
        </button>
      }
      @if (shift(); as s) {
        <div class="card" data-testid="on-shift">
          <p class="small m-0!">{{ i18n.t({ th: 'กำลังเข้าเวร', en: 'On shift' }) }} · <strong>{{ s.site_name }}</strong></p>
          <p class="muted small m-0!">{{ i18n.t({ th: 'เริ่ม', en: 'Started' }) }} {{ time(s.started_at) }}</p>
          <button type="button" class="btn secondary mt-2" [disabled]="shiftBusy()" (click)="endShift()">{{ i18n.t({ th: 'ออกเวร', en: 'End shift' }) }}</button>
        </div>
      } @else if (sites().length && !loading()) {
        <div class="card">
          <p class="small m-0!">{{ i18n.t({ th: 'ยังไม่ได้เข้าเวร — สแกนครั้งแรกจะเริ่มเวรให้เอง', en: 'Not on shift yet — your first scan starts it automatically' }) }}</p>
          @if (sites().length === 1) {
            <button type="button" class="btn secondary mt-2" [disabled]="shiftBusy()" (click)="startShift(sites()[0].id)">{{ i18n.t({ th: 'เข้าเวร', en: 'Start shift' }) }}</button>
          } @else {
            <button type="button" class="btn secondary mt-2" [disabled]="shiftBusy()" (click)="shiftPick.set(!shiftPick())">{{ i18n.t({ th: 'เข้าเวร', en: 'Start shift' }) }}</button>
            @if (shiftPick()) {
              <div class="flex flex-wrap gap-1 mt-2">
                @for (s of sites(); track s.id) {
                  <button type="button" class="chip" (click)="startShift(s.id)">{{ s.name }}</button>
                }
              </div>
            }
          }
        </div>
      }
      @if (invites().length) {
        <a class="card flex items-center justify-between text-inherit no-underline" routerLink="/guard/invites">
          <span>{{ i18n.t({ th: 'มีคำชวนเป็นยาม', en: 'You have a guard invite' }) }}</span>
          <span class="chip">{{ invites().length }}</span>
        </a>
      }
      @if (loading()) { <app-loading-rows /> }
      @else if (error()) { <app-load-error (retry)="load()" /> }
      @else if (!sites().length) {
        <app-empty-state [title]="i18n.t({ th: 'ยังไม่ได้รับมอบหมายสถานที่', en: 'No sites assigned yet' })" [hint]="i18n.t({ th: 'ติดต่อเจ้าของสถานที่', en: 'Contact the site owner' })" />
      } @else {
        @for (s of sites(); track s.id) {
          <a class="card block text-inherit no-underline" [routerLink]="['/guard/site', s.id]">
            <strong class="text-lg">{{ s.name }}</strong>
            <p class="muted small mt-1 easy-hide">{{ i18n.t({ th: 'เหลือ', en: 'Remaining' }) }} {{ s.progress.total - s.progress.done }} {{ i18n.t({ th: 'จุด', en: 'checkpoints' }) }}</p>
            <p class="small">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ s.progress.done }}/{{ s.progress.total }}</p>
            @if (s.current_round) { <p class="muted small">{{ i18n.t({ th: 'รอบนี้ถึง', en: 'Round ends' }) }} {{ time(s.current_round.end_at) }}</p> }
            @else if (s.next_round) { <p class="muted small">{{ i18n.t({ th: 'รอบหน้า', en: 'Next' }) }} {{ when(s.next_round.start_at) }}</p> }
            @if (s.progress.total) { <div class="progress mt-2"><span [style.width.%]="(s.progress.done / s.progress.total) * 100"></span></div> }
          </a>
        }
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
      this.sites.set(await this.api.mySites());
      this.invites.set(await this.api.myInvites().catch(() => []));
      this.shift.set((await this.api.myShift().catch(() => ({ shift: null }))).shift);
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
  imports: [PageHeader, QrScanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'สแกนจุดตรวจ', en: 'Scan checkpoint' })" back="/guard" />
    <div class="stack">
      @if (qrToken()) {
        <p class="muted small">{{ i18n.t({ th: 'กำลังขอพิกัดแล้วส่งผล…', en: 'Getting your location and sending…' }) }}</p>
      } @else {
        <app-qr-scanner (scanned)="onScanned($event.text)" (failed)="failed.set(true)" />
        @if (failed()) { <p class="muted small">{{ i18n.t({ th: 'เปิดกล้องไม่ได้ — พิมพ์รหัสแทน', en: 'Camera unavailable — type the code instead' }) }}</p> }
      }
      <label class="field">
        <span>{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code under the QR' }) }}</span>
        <input inputmode="text" autocapitalize="characters" maxlength="7" [placeholder]="i18n.t({ th: 'เช่น ABC-123', en: 'e.g. ABC-123' })" [value]="code()" (input)="code.set($any($event.target).value)" />
      </label>
      <button class="btn" [disabled]="busy() || (!code().trim() && !qrToken())" (click)="scanCode()">{{ busy() ? '…' : i18n.t({ th: 'ส่งผลการสแกน', en: 'Submit scan' }) }}</button>
      @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
    </div>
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
  protected readonly failed = signal(false);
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
  imports: [PageHeader, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'ผลการสแกน', en: 'Scan result' })" back="/guard" />
    @if (r(); as r) {
      <div class="stack">
        <div class="result" [class.ok-text]="r.result === 'pass' || r.result === 'pass_no_gps'" [class.danger-text]="r.result === 'fail'" [class.warn-text]="r.result === 'retry'">
          <h1>{{ text(r) }}</h1>
          @if (r.site_name) { <p class="muted">{{ r.site_name }} · {{ r.checkpoint_name }}</p> }
          @if (r.reason === 'OUT_OF_SITE' || r.reason === 'OUT_OF_POINT') { <p class="small">{{ away(r) }}</p> }
        </div>
        @if (r.result === 'pass' || r.result === 'pass_no_gps') {
          <div class="card text-center">
            <p class="muted small">{{ i18n.t({ th: 'สถานที่นี้เหลือ', en: 'Remaining at this site' }) }}</p>
            <p class="text-3xl font-strong">{{ r.progress.total - r.progress.done }}</p>
            <p class="muted small">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ r.progress.done }}/{{ r.progress.total }}</p>
          </div>
        }
        <a class="btn" routerLink="/guard/scan">{{ r.reason === 'GPS_WEAK' ? i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) : i18n.t({ th: 'สแกนจุดต่อไป', en: 'Scan next checkpoint' }) }}</a>
        @if (r.can_report) { <a class="btn secondary" [routerLink]="['/guard/issue', r.id]">{{ i18n.t({ th: 'พบปัญหาที่จุดนี้', en: 'Report a problem here' }) }}</a> }
        <a class="btn secondary" routerLink="/guard">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      </div>
    } @else {
      <p class="muted">{{ i18n.t({ th: 'ยังไม่มีผลการสแกน', en: 'No scan result yet' }) }}</p>
      <a class="btn" routerLink="/guard/scan">{{ i18n.t({ th: 'ไปสแกน', en: 'Scan' }) }}</a>
    }
  `,
})
export class GuardResult {
  protected readonly i18n = inject(I18n);
  private readonly state = inject(GuardScanState);
  protected readonly r = this.state.last;
  protected text(r: TourScanResult): string {
    const key = r.reason ?? r.result;
    return this.i18n.t(RESULT_TEXT[key] ?? { th: 'ไม่ผ่าน', en: 'Not passed' });
  }
  protected away(r: TourScanResult): string {
    const d = r.distance_site_m ?? 0;
    return this.i18n.t({ th: `ห่าง ${d} ม.`, en: `${d} m away` });
  }
}

/** G04 · จุดตรวจของสถานที่ */
@Component({
  selector: 'app-guard-site',
  imports: [PageHeader, LoadingRows, LoadError, TourMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="detail()?.name ?? i18n.t({ th: 'จุดตรวจ', en: 'Checkpoints' })" back="/guard" />
    @if (loading()) { <app-loading-rows /> }
    @else if (error()) { <app-load-error (retry)="load()" /> }
    @else if (detail(); as d) {
      <div class="stack">
        <div class="card text-center">
          <p class="text-3xl font-strong">{{ d.progress.total - d.progress.done }}</p>
          <p class="muted small">{{ i18n.t({ th: 'เหลือ · ตรวจแล้ว', en: 'Remaining · done' }) }} {{ d.progress.done }}/{{ d.progress.total }}</p>
        </div>
        <app-tour-map [center]="d.center" [radius]="d.radius_m" [checkpoints]="mapPoints()" [height]="300" />
        @if (!d.checkpoints.length) { <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีจุดตรวจ', en: 'No checkpoints' }) }}</p> }
        @for (c of d.checkpoints; track c.id) {
          <div class="card">
            <div class="flex items-start justify-between gap-2">
              <div><strong>{{ c.name }}</strong><p class="muted small">{{ c.status === 'done' ? i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) : c.status === 'issue' ? i18n.t({ th: 'มีปัญหา', en: 'Issue' }) : i18n.t({ th: 'ยังไม่ตรวจ', en: 'Not yet' }) }}</p></div>
              <a class="btn secondary small" [href]="nav(c.lat, c.lng)" target="_blank" rel="noopener">{{ i18n.t({ th: 'นำทาง', en: 'Navigate' }) }}</a>
            </div>
          </div>
        }
        <a class="btn" routerLink="/guard/scan">{{ i18n.t({ th: 'ไปสแกน', en: 'Scan' }) }}</a>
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
  protected nav(lat: number, lng: number): string {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
}

/** G05 · แจ้งปัญหา */
@Component({
  selector: 'app-guard-issue',
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'แจ้งปัญหา', en: 'Report a problem' })" back="/guard" />
    @if (sent()) {
      <div class="result"><h1>{{ i18n.t({ th: 'ส่งเรื่องให้เจ้าของสถานที่แล้ว', en: 'Sent to the site owner' }) }}</h1><a class="btn" routerLink="/guard">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a></div>
    } @else {
      <form class="stack" (submit)="$event.preventDefault(); send()">
        <label class="field"><span>{{ i18n.t({ th: 'รายละเอียด (ไม่เกิน 500 ตัวอักษร)', en: 'Details (up to 500 characters)' }) }}</span><textarea maxlength="500" rows="4" [value]="note()" (input)="note.set($any($event.target).value)"></textarea></label>
        @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
        <button class="btn" type="submit" [disabled]="busy() || !note().trim()">{{ i18n.t({ th: 'ส่ง', en: 'Send' }) }}</button>
      </form>
    }
  `,
})
export class GuardIssue {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly scanId = input<string>();
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly error = signal<Tr | null>(null);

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
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'คำชวนเป็นยาม', en: 'Guard invites' })" back="/guard" />
    <div class="stack">
      @if (!invites().length) { <p class="muted">{{ i18n.t({ th: 'ไม่มีคำชวน', en: 'No invites' }) }}</p> }
      @for (i of invites(); track i.id) {
        <div class="card">
          <strong>{{ i.owner_name }}</strong>
          <p class="muted small">{{ i18n.t({ th: 'หมดอายุ', en: 'Expires' }) }} {{ when(i.expires_at) }}</p>
          <div class="flex gap-2 mt-2">
            <button class="btn" [disabled]="busy()" (click)="accept(i.id)">{{ i18n.t({ th: 'รับ', en: 'Accept' }) }}</button>
            <button class="btn secondary" [disabled]="busy()" (click)="decline(i.id)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}</button>
          </div>
        </div>
      }
      @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
    </div>
  `,
})
export class GuardInvites implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly invites = signal<{ id: string; owner_name: string; expires_at: string }[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    this.invites.set(await this.api.myInvites().catch(() => []));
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
    await this.api.declineInvite({ id });
    this.invites.update((x) => x.filter((i) => i.id !== id));
  }
}

/** G07 · ตั้งค่ายาม */
@Component({
  selector: 'app-guard-settings',
  imports: [PageHeader, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })" />
    <div class="stack">
      <a class="menu-row" routerLink="/settings/notifications"><app-icon name="bell" /> {{ i18n.t({ th: 'การแจ้งเตือน', en: 'Notifications' }) }}</a>
      <a class="menu-row" routerLink="/settings/display"><app-icon name="monitor" /> {{ i18n.t({ th: 'แบบการใช้งาน', en: 'Display' }) }}</a>
      <a class="menu-row" routerLink="/settings/my-data"><app-icon name="user" /> {{ i18n.t({ th: 'ข้อมูลของฉัน', en: 'My data' }) }}</a>
      <section class="card">
        <h2 class="text-base">{{ i18n.t({ th: 'สถานที่ที่สังกัด', en: 'Owners' }) }}</h2>
        @for (o of owners(); track o.id) {
          <div class="row">
            <span>{{ o.name }}</span>
            <button class="btn secondary small" (click)="leave(o.id)">{{ i18n.t({ th: 'ออกจากการเป็นยาม', en: 'Leave' }) }}</button>
          </div>
        }
      </section>
      <button class="menu-row" (click)="signout()"><app-icon name="signout" /> {{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
    </div>
  `,
})
export class GuardSettings implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly owners = signal<{ id: string; name: string; since: string }[]>([]);

  async ngOnInit(): Promise<void> {
    this.owners.set(await this.api.myOwners().catch(() => []));
  }
  protected async leave(id: string): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ออกจากการเป็นยามของเจ้าของคนนี้?', en: 'Leave this owner?' }))) return;
    await this.api.leaveOwner(id);
    this.owners.update((x) => x.filter((o) => o.id !== id));
  }
  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl('/auth/signin', { replaceUrl: true }));
  }
}

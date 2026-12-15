import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { fmtTime, fmtWhen } from '../../core/time';
import { TourApi, type TourSite, type TourSiteDetail as TourSiteDetailData } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';
import { Icon } from '../../shared/icon';
import { TourMap, type TourMapPoint } from '../../shared/tour-map';

const DAYS = [
  { n: 0, th: 'อา', en: 'Sun' },
  { n: 1, th: 'จ', en: 'Mon' },
  { n: 2, th: 'อ', en: 'Tue' },
  { n: 3, th: 'พ', en: 'Wed' },
  { n: 4, th: 'พฤ', en: 'Thu' },
  { n: 5, th: 'ศ', en: 'Fri' },
  { n: 6, th: 'ส', en: 'Sat' },
];

/** P01 · รายการสถานที่ของเจ้าของ + การ์ด "วันนี้" */
@Component({
  selector: 'app-tour-site-home',
  imports: [PageHeader, RouterLink, EmptyState, LoadError, LoadingRows, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [caption]="caption()" [title]="i18n.t({ th: 'สถานที่', en: 'Sites' })" [bell]="'/site/notifications'" />
    <div class="stack">
      @if (loading()) {
        <app-loading-rows />
      } @else if (error(); as e) {
        <app-load-error (retry)="load()" />
      } @else if (!sites().length) {
        <app-empty-state [title]="i18n.t({ th: 'ยังไม่มีสถานที่', en: 'No sites yet' })" [hint]="i18n.t({ th: 'สร้างสถานที่แรก แล้วปักจุดตรวจ', en: 'Create your first site, then pin checkpoints' })" />
        <a class="btn big-btn" routerLink="/site/new" data-testid="site-add">
          <app-icon name="plus" [size]="20" /> {{ i18n.t({ th: 'เพิ่มสถานที่', en: 'Add a site' }) }}
        </a>
      } @else {
        <section class="card hero-m" data-testid="site-hero">
          <div class="top">
            @if (heroRound(); as r) {
              <span class="chip" [class.now]="r.now">
                <app-icon name="clock" [size]="14" />
                {{ r.now ? i18n.t({ th: 'รอบ ', en: 'Round ' }) : i18n.t({ th: 'รอบหน้า ', en: 'Next ' }) }}{{ r.label }}
              </span>
            }
            @if (missedToday() > 0) {
              <span class="chip danger">{{ i18n.t({ th: 'พลาดวันนี้', en: 'Missed today' }) }} {{ missedToday() }}</span>
            }
          </div>
          <h2>
            {{ i18n.t({ th: 'ตรวจแล้ว', en: 'Checked' }) }}
            <span class="num">{{ doneTotal() }}</span> {{ i18n.t({ th: 'จาก', en: 'of' }) }}
            <span class="num">{{ pointTotal() }}</span> {{ i18n.t({ th: 'จุด', en: 'checkpoints' }) }}
          </h2>
          @if (pointTotal()) {
            <div class="progress"><span [style.width.%]="(doneTotal() / pointTotal()) * 100"></span></div>
          }
          <div class="meta">
            <span>{{ sites().length }} {{ i18n.t({ th: 'สถานที่', en: 'sites' }) }} · {{ i18n.t({ th: 'ยาม', en: 'guards' }) }} {{ guardsCount() }} {{ i18n.t({ th: 'คน', en: 'people' }) }}</span>
            <span>{{ i18n.t({ th: 'พลาดวันนี้', en: 'Missed today' }) }} {{ missedToday() }}</span>
          </div>
        </section>

        <div class="m-section">{{ i18n.t({ th: 'สถานที่ของฉัน', en: 'My sites' }) }}</div>
        <div class="ios-group">
          @for (s of sites(); track s.id; let i = $index) {
            <a class="row" [routerLink]="['/site/s', s.id]" data-testid="site-row">
              <app-icon class="ico" [name]="i % 2 === 0 ? 'flag' : 'building'" [size]="16" />
              <span class="grow">
                {{ s.name }}
                <span class="sub">
                  {{ s.progress.total }} {{ i18n.t({ th: 'จุด', en: 'checkpoints' }) }} · {{ i18n.t({ th: 'รอบนี้', en: 'This round' }) }} {{ s.progress.done }}/{{ s.progress.total }}@if ((s.today?.rounds_missed ?? 0) > 0) { · <span class="text-bad">{{ i18n.t({ th: 'พลาด', en: 'Missed' }) }} {{ s.today!.rounds_missed }}</span> }
                </span>
              </span>
              <app-icon class="chev" name="chevronRight" [size]="18" />
            </a>
          }
        </div>

        <a class="btn ghost" style="margin-top: 12px; inline-size: 100%; block-size: 44px" routerLink="/site/new" data-testid="site-add">
          <app-icon name="plus" [size]="20" /> {{ i18n.t({ th: 'เพิ่มสถานที่', en: 'Add a site' }) }}
        </a>
      }
    </div>
  `,
})
export class TourSiteHome implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  protected readonly sites = signal<TourSite[]>([]);
  protected readonly guardsCount = signal(0);
  protected readonly loading = signal(true);
  protected readonly error = signal<Tr | null>(null);

  protected readonly caption = computed(() => this.session.me()?.name ?? '');
  protected readonly doneTotal = computed(() => this.sites().reduce((n, s) => n + s.progress.done, 0));
  protected readonly pointTotal = computed(() => this.sites().reduce((n, s) => n + s.progress.total, 0));
  protected readonly missedToday = computed(() => this.sites().reduce((n, s) => n + (s.today?.rounds_missed ?? 0), 0));
  protected readonly heroRound = computed<{ now: boolean; label: string } | null>(() => {
    const cur = this.sites().map((s) => s.current_round).find(Boolean);
    if (cur) return { now: true, label: `${fmtTime(cur.start_at)}–${fmtTime(cur.end_at)}` };
    const next = this.sites().map((s) => s.next_round).find(Boolean);
    if (next) return { now: false, label: `${fmtTime(next.start_at)}–${fmtTime(next.end_at)}` };
    return null;
  });

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [sites, guards] = await Promise.all([this.api.sites(), this.api.guards().catch(() => null)]);
      this.sites.set(sites);
      this.guardsCount.set(guards?.guards.length ?? 0);
    } catch (err) {
      const e = apiError(err);
      if (e.status === 401) void this.router.navigate(['/auth/signin'], { queryParams: { next: '/site' } });
      else this.error.set({ th: 'โหลดสถานที่ไม่สำเร็จ', en: 'Could not load sites' });
    } finally {
      this.loading.set(false);
    }
  }
}

/** P02 · เพิ่มสถานที่ */
@Component({
  selector: 'app-tour-site-new',
  imports: [PageHeader, TourMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'เพิ่มสถานที่', en: 'New site' })" back="/site" />
    <form class="stack" (submit)="$event.preventDefault(); save()" data-testid="site-new-form">
      <label class="field">
        <span>{{ i18n.t({ th: 'ชื่อสถานที่', en: 'Site name' }) }}</span>
        <input maxlength="80" [value]="name()" (input)="name.set($any($event.target).value)" />
      </label>

      <div class="field">
        <span>{{ i18n.t({ th: 'ขอบเขตบนแผนที่', en: 'Boundary on the map' }) }}</span>
        <app-tour-map [center]="center()" [radius]="radius()" [editable]="true" [height]="220" (pointPicked)="pickCenter($event)" />
        <p class="m-foot" style="margin-inline: 0">{{ i18n.t({ th: 'แตะบนแผนที่เพื่อย้ายจุดกลางวง · ยามสแกนนอกวงจะไม่นับ', en: 'Tap the map to move the circle centre · scans outside the circle do not count' }) }}</p>
      </div>

      <details class="site-details" open>
        <summary>{{ i18n.t({ th: 'ระบุพิกัดและรัศมีเอง', en: 'Enter coordinates and radius manually' }) }}</summary>
        <div class="stack">
          <div class="site-inline-fields">
            <label class="field"><span>{{ i18n.t({ th: 'ละติจูด', en: 'Latitude' }) }}</span><input type="number" step="0.000001" [value]="lat()" (input)="lat.set(+$any($event.target).value)" /></label>
            <label class="field"><span>{{ i18n.t({ th: 'ลองจิจูด', en: 'Longitude' }) }}</span><input type="number" step="0.000001" [value]="lng()" (input)="lng.set(+$any($event.target).value)" /></label>
          </div>
          <button type="button" class="btn secondary" (click)="locate()">{{ i18n.t({ th: 'ใช้ตำแหน่งปัจจุบัน', en: 'Use my location' }) }}</button>
          <label class="field"><span>{{ i18n.t({ th: 'รัศมีขอบเขต (เมตร)', en: 'Boundary radius (m)' }) }}</span><input type="number" min="20" max="5000" [value]="radius()" (input)="radius.set(+$any($event.target).value)" /></label>
          <p class="m-foot" style="margin-inline: 0">{{ i18n.t({ th: 'ยามต้องอยู่ภายในรัศมีนี้จึงสแกนได้', en: 'Guards must be inside this radius to scan' }) }}</p>
        </div>
      </details>

      <div class="m-section">{{ i18n.t({ th: 'รอบตรวจ', en: 'Inspection rounds' }) }}</div>
      <div class="ios-group site-form-group">
        <div class="field">
          <span>{{ i18n.t({ th: 'วันตรวจ', en: 'Days' }) }}</span>
          <div class="site-daychips" role="group" [attr.aria-label]="i18n.t({ th: 'วันตรวจ', en: 'Days' })">
            @for (d of daysOf; track d.n) {
              <button type="button" class="site-chip-toggle" [class.on]="days().includes(d.n)" [attr.aria-pressed]="days().includes(d.n)" (click)="toggleDay(d.n)">{{ i18n.t({ th: d.th, en: d.en }) }}</button>
            }
          </div>
        </div>
        <div class="site-inline-fields">
          <label class="field"><span>{{ i18n.t({ th: 'ทุกกี่ชั่วโมง', en: 'Every (hours)' }) }}</span><input type="number" min="0.5" max="12" step="0.5" [value]="everyH()" (input)="everyH.set(+$any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'เริ่ม', en: 'From' }) }}</span><input type="time" [value]="from()" (input)="from.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'ถึง', en: 'To' }) }}</span><input type="time" [value]="to()" (input)="to.set($any($event.target).value)" /></label>
        </div>
        <p class="m-foot" style="margin-inline: 0">{{ i18n.t({ th: 'ข้ามเที่ยงคืนได้ · แก้ตารางเพิ่มเติมได้หลังสร้างสถานที่', en: 'Overnight is allowed · you can refine the schedule after creating the site' }) }}</p>
      </div>

      @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
      <div class="bottom-actions">
        <button class="btn big-btn" type="submit" [disabled]="busy() || !name().trim()" data-testid="site-create-submit">
          {{ busy() ? '…' : i18n.t({ th: 'สร้างสถานที่', en: 'Create site' }) }}
        </button>
      </div>
    </form>
  `,
})
export class TourSiteNew {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  protected readonly daysOf = DAYS;
  protected readonly name = signal('');
  protected readonly lat = signal(13.7563);
  protected readonly lng = signal(100.5018);
  protected readonly radius = signal(150);
  protected readonly days = signal<number[]>([0, 1, 2, 3, 4, 5, 6]);
  protected readonly everyH = signal(1);
  protected readonly from = signal('00:00');
  protected readonly to = signal('23:59');
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);
  protected readonly center = computed(() => ({ lat: this.lat(), lng: this.lng() }));

  protected pickCenter(p: { lat: number; lng: number }): void {
    this.lat.set(p.lat);
    this.lng.set(p.lng);
  }

  protected toggleDay(n: number): void {
    this.days.update((d) => (d.includes(n) ? d.filter((x) => x !== n) : [...d, n].sort((a, b) => a - b)));
  }

  protected locate(): void {
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        this.lat.set(Number(p.coords.latitude.toFixed(6)));
        this.lng.set(Number(p.coords.longitude.toFixed(6)));
      },
      () => this.error.set({ th: 'อ่านตำแหน่งไม่สำเร็จ', en: 'Could not read your location' }),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    if (!this.days().length) {
      this.error.set({ th: 'เลือกวันตรวจอย่างน้อย 1 วัน', en: 'Choose at least one day' });
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      const out = await this.api.createSite({
        name: this.name().trim(),
        lat: this.lat(),
        lng: this.lng(),
        radius_m: this.radius(),
        days: this.days(),
        every_h: this.everyH(),
        from: this.from(),
        to: this.to(),
      });
      await this.router.navigate(['/site/s', out.id]);
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'SITE_LIMIT'
          ? { th: 'มีสถานที่ครบเพดานแล้ว', en: 'You reached the site limit' }
          : e.code === 'INVALID_SCHEDULE'
            ? { th: 'ตารางรอบไม่ถูกต้อง — ตรวจวัน/ทุกกี่ชั่วโมง/ช่วงเวลา', en: 'Invalid schedule — check days, hours and time range' }
            : { th: 'บันทึกไม่สำเร็จ', en: 'Could not save' },
      );
    } finally {
      this.busy.set(false);
    }
  }
}

/** P00 · รออนุมัติ / ถูกปฏิเสธ */
@Component({
  selector: 'app-tour-site-pending',
  imports: [PageHeader, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'คำขอเปิดใช้แพ็กเกจ', en: 'Guard-tour request' })" />
    @if (status() === null) {
      <div class="card">
        <p class="muted">{{ i18n.t({ th: 'ยังไม่มีคำขอ — สมัครได้ที่หน้าเจ้าของสถานที่', en: 'No request yet — sign up as a site owner' }) }}</p>
        <a class="btn mt-2" routerLink="/join/site">{{ i18n.t({ th: 'สมัคร', en: 'Sign up' }) }}</a>
      </div>
    } @else {
      <div class="site-pending" data-testid="site-pending">
        <div class="big-ico" [class.warn]="status() === 'rejected'" [class.ok]="status() === 'approved'">
          <app-icon [name]="status() === 'rejected' ? 'close' : status() === 'approved' ? 'check' : 'clock'" [size]="44" />
        </div>
        <h2>
          @switch (status()) {
            @case ('pending') { {{ i18n.t({ th: 'รอผู้ดูแลระบบอนุมัติ', en: 'Waiting for administrator approval' }) }} }
            @case ('approved') { {{ i18n.t({ th: 'อนุมัติแล้ว', en: 'Approved' }) }} }
            @case ('rejected') { {{ i18n.t({ th: 'ไม่ผ่านการอนุมัติ', en: 'Not approved' }) }} }
            @default { {{ status() }} }
          }
        </h2>
        <p>
          @if (status() === 'pending') {
            {{ i18n.t({ th: 'เราจะโทรยืนยันภายใน 1–2 วันทำการ ระหว่างนี้ยังสร้างสถานที่ไม่ได้', en: 'We will call to confirm within 1–2 business days. You cannot create sites yet.' }) }}
          } @else if (status() === 'rejected' && reason()) {
            {{ reason() }}
          } @else {
            {{ i18n.t({ th: 'ติดต่อผู้ดูแลระบบหากต้องการสอบถาม', en: 'Contact the administrator if you have questions' }) }}
          }
        </p>
        <div class="ios-group">
          @if (status() === 'pending') {
            <div class="row"><span class="grow">{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}<span class="sub">{{ i18n.t({ th: 'รอแอดมินอนุมัติ', en: 'Waiting for admin approval' }) }}</span></span></div>
          }
          <div class="row"><span class="grow">{{ i18n.t({ th: 'ธุรกิจ', en: 'Business' }) }}<span class="sub">{{ siteName() || i18n.t({ th: 'ยังไม่ได้ระบุชื่อสถานที่', en: 'No site name given' }) }}</span></span></div>
          @if (createdAt()) {
            <div class="row"><span class="grow">{{ i18n.t({ th: 'ส่งเมื่อ', en: 'Submitted' }) }}<span class="sub">{{ when(createdAt()!) }}</span></span></div>
          }
        </div>
        <div class="grow"></div>
        @if (contactOpen()) {
          <div class="ios-group">
            @if (contact() === undefined) {
              <div class="row"><span class="grow muted">{{ i18n.t({ th: 'กำลังโหลดช่องทางติดต่อ…', en: 'Loading contact channel…' }) }}</span></div>
            } @else if (contact()) {
              <div class="row">
                <span class="grow">{{ i18n.t({ th: 'ช่องทางติดต่อผู้ดูแลระบบ', en: 'Administrator contact' }) }}<span class="sub">{{ contact() }}</span></span>
                <button type="button" class="btn secondary sm" (click)="copyContact()">
                  <app-icon name="copy" [size]="16" />{{ copied() ? i18n.t({ th: 'คัดลอกแล้ว', en: 'Copied' }) : i18n.t({ th: 'คัดลอก', en: 'Copy' }) }}
                </button>
              </div>
            } @else {
              <div class="row"><span class="grow">{{ i18n.t({ th: 'ยังไม่ได้ตั้งค่าช่องทางติดต่อ — ติดต่อผู้ดูแลระบบผ่านช่องทางที่ใช้สมัคร', en: 'No contact channel configured — reach the administrator through the channel you signed up with' }) }}</span></div>
            }
          </div>
        }
        <button type="button" class="btn ghost big-btn" (click)="openContact()" data-testid="site-contact-admin">
          <app-icon name="phone-call" [size]="20" />{{ i18n.t({ th: 'ติดต่อผู้ดูแลระบบ', en: 'Contact administrator' }) }}
        </button>
        @if (status() === 'approved') {
          <a class="btn big-btn" routerLink="/site">{{ i18n.t({ th: 'เริ่มใช้งาน', en: 'Start' }) }}</a>
        }
      </div>
    }
  `,
})
export class TourSitePending implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly status = signal<string | null>(null);
  protected readonly reason = signal<string | null>(null);
  protected readonly siteName = signal<string | null>(null);
  protected readonly createdAt = signal<string | null>(null);
  protected readonly contactOpen = signal(false);
  protected readonly contact = signal<string | null | undefined>(undefined);
  protected readonly copied = signal(false);

  async ngOnInit(): Promise<void> {
    const r = await this.api.ownerRequestStatus().catch(() => null);
    this.status.set(r?.status ?? null);
    this.reason.set(r?.reason ?? null);
    this.siteName.set(r?.site_name ?? null);
    this.createdAt.set(r?.created_at ?? null);
    if (r?.status === 'approved') {
      await this.session.refresh();
      void this.router.navigate(['/site'], { replaceUrl: true });
    }
  }

  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  protected async openContact(): Promise<void> {
    this.contactOpen.set(true);
    if (this.contact() === undefined) {
      const out = await this.api.supportContact();
      this.contact.set(out.contact);
    }
  }

  protected async copyContact(): Promise<void> {
    const c = this.contact();
    if (!c) return;
    await navigator.clipboard?.writeText(c).catch(() => undefined);
    this.copied.set(true);
  }
}

/** P03 · ภาพรวมสถานที่ */
@Component({
  selector: 'app-tour-site-detail',
  imports: [PageHeader, RouterLink, LoadingRows, LoadError, TourMap, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="detail()?.site?.name ?? i18n.t({ th: 'สถานที่', en: 'Site' })" back="/site" />
    @if (loading()) {
      <app-loading-rows />
    } @else if (error()) {
      <app-load-error (retry)="load()" />
    } @else if (detail(); as d) {
      <div class="stack">
        <section class="card hero-m" data-testid="site-detail-hero">
          <div class="top">
            @if (d.site.current_round) {
              <span class="chip now">
                <app-icon name="clock" [size]="14" />
                {{ i18n.t({ th: 'รอบ ', en: 'Round ' }) }}{{ roundRange(d.site.current_round.start_at, d.site.current_round.end_at) }}
              </span>
              @if (minutesLeft() !== null) {
                <span class="chip">{{ i18n.t({ th: 'เหลือ ', en: 'Left ' }) }}{{ minutesLeft() }} {{ i18n.t({ th: 'นาที', en: 'min' }) }}</span>
              }
            } @else if (d.site.next_round) {
              <span class="chip">
                <app-icon name="clock" [size]="14" />
                {{ i18n.t({ th: 'รอบหน้า ', en: 'Next ' }) }}{{ roundRange(d.site.next_round.start_at, d.site.next_round.end_at) }}
              </span>
            }
            @if (d.site.missed_24h > 0) {
              <span class="chip danger">{{ i18n.t({ th: 'พลาด 24 ชม.', en: 'Missed 24h' }) }} {{ d.site.missed_24h }}</span>
            }
          </div>
          <h2>
            {{ i18n.t({ th: 'ตรวจแล้ว', en: 'Checked' }) }}
            <span class="num">{{ d.site.progress.done }}</span> {{ i18n.t({ th: 'จาก', en: 'of' }) }}
            <span class="num">{{ d.site.progress.total }}</span> {{ i18n.t({ th: 'จุด', en: 'checkpoints' }) }}
          </h2>
          @if (d.site.progress.total) {
            <div class="progress"><span [style.width.%]="(d.site.progress.done / d.site.progress.total) * 100"></span></div>
          }
          <div class="meta">
            <span>{{ i18n.t({ th: 'ยามเวรนี้', en: 'On shift' }) }} {{ d.site.guards_on_shift ?? 0 }} {{ i18n.t({ th: 'คน', en: 'people' }) }}</span>
            <span>{{ i18n.t({ th: 'ล่าสุด', en: 'Last' }) }} {{ lastScanLabel() }}</span>
          </div>
        </section>

        <div class="m-section" role="heading" aria-level="2">{{ i18n.t({ th: 'จุดตรวจ', en: 'Checkpoints' }) }}</div>
        <section class="site-map-card">
          <app-tour-map [center]="d.site.center" [radius]="d.site.radius_m" [checkpoints]="mapPoints()" [height]="260" />
          <div class="site-legend" aria-hidden="true">
            <span><i style="background: var(--ui-ok)"></i>{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }}</span>
            <span><i style="background: var(--ui-placeholder)"></i>{{ i18n.t({ th: 'ยังไม่ตรวจ', en: 'Not yet' }) }}</span>
            <span><i style="background: var(--ui-bad)"></i>{{ i18n.t({ th: 'มีปัญหา', en: 'Issue' }) }}</span>
          </div>
        </section>

        <div class="m-section">{{ i18n.t({ th: 'ต้องดู', en: 'Needs attention' }) }}</div>
        <div class="ios-group" data-testid="site-needs-attention">
          @for (i of openIssues(); track i.id) {
            <a class="row" [routerLink]="['/site/s', d.site.id, 'log']">
              <span class="status-ico miss"><app-icon name="close" [size]="13" /></span>
              <span class="grow">
                {{ i.checkpoint_name }}
                <span class="sub">{{ i.guard_name }}: {{ i.note }} · {{ time(i.created_at) }}</span>
              </span>
              <app-icon class="chev" name="chevronRight" [size]="18" />
            </a>
          } @empty {
            <div class="row">
              <span class="status-ico done"><app-icon name="check" [size]="13" /></span>
              <span class="grow">{{ i18n.t({ th: 'ไม่มีจุดที่มีปัญหาตอนนี้', en: 'No open issues right now' }) }}</span>
            </div>
          }
        </div>

        <div class="m-section">{{ i18n.t({ th: 'จัดการ', en: 'Manage' }) }}</div>
        <div class="ios-group">
          <a class="row" [routerLink]="['/site/s', d.site.id, 'edit']" data-testid="site-edit-link">
            <app-icon class="ico" name="edit" [size]="16" />
            <span class="grow">{{ i18n.t({ th: 'แก้สถานที่และจุดตรวจ', en: 'Edit site and checkpoints' }) }}</span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
          <a class="row" [routerLink]="['/site/s', d.site.id, 'qr']">
            <app-icon class="ico" name="printer" [size]="16" />
            <span class="grow">{{ i18n.t({ th: 'พิมพ์ QR', en: 'Print QR' }) }}</span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
          <a class="row" [routerLink]="['/site/s', d.site.id, 'log']">
            <app-icon class="ico" name="list" [size]="16" />
            <span class="grow">{{ i18n.t({ th: 'บันทึกการสแกน', en: 'Scan logs' }) }}</span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
        </div>
      </div>
    }
  `,
})
export class TourSiteDetail implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly detail = signal<TourSiteDetailData | null>(null);
  protected readonly issues = signal<{ id: string; checkpoint_name: string; guard_name: string; note: string; status: string; created_at: string }[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly mapPoints = computed<TourMapPoint[]>(() =>
    (this.detail()?.checkpoints ?? []).map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng, status: c.status })),
  );
  protected readonly openIssues = computed(() => this.issues().filter((i) => i.status === 'open').slice(0, 5));
  protected readonly minutesLeft = computed<number | null>(() => {
    const end = this.detail()?.site.current_round?.end_at;
    if (!end) return null;
    const ms = Date.parse(end) - Date.now();
    return ms > 0 ? Math.ceil(ms / 60_000) : 0;
  });
  protected readonly lastScanLabel = computed(() => {
    const times = (this.detail()?.checkpoints ?? []).map((c) => c.last_scan_at).filter((x): x is string => !!x).sort();
    return times.length ? fmtTime(times[times.length - 1]) : this.i18n.t({ th: 'ยังไม่มีการสแกน', en: 'No scans yet' });
  });

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const siteId = this.id() ?? '';
      const [d, logs] = await Promise.all([this.api.site(siteId), this.api.logs(siteId, 'issues', 1).catch(() => ({ data: [] as any[] }))]);
      this.detail.set(d);
      this.issues.set(logs.data ?? []);
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  protected time(iso: string): string {
    return fmtTime(iso);
  }
  protected roundRange(start: string, end: string): string {
    return `${fmtTime(start)}–${fmtTime(end)}`;
  }
}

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

/** P01 · รายการสถานที่ของเจ้าของ + การ์ด "วันนี้" */
@Component({
  selector: 'app-tour-site-home',
  imports: [PageHeader, RouterLink, EmptyState, LoadError, LoadingRows, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'สถานที่', en: 'Sites' })" [bell]="'/site/notifications'" />
    <div class="stack">
      <a class="btn" routerLink="/site/new"><app-icon name="plus" [size]="20" /> {{ i18n.t({ th: 'เพิ่มสถานที่', en: 'Add a site' }) }}</a>
      @if (loading()) {
        <app-loading-rows />
      } @else if (error(); as e) {
        <app-load-error (retry)="load()" />
      } @else if (!sites().length) {
        <app-empty-state [title]="i18n.t({ th: 'ยังไม่มีสถานที่', en: 'No sites yet' })" [hint]="i18n.t({ th: 'สร้างสถานที่แรก แล้วปักจุดตรวจ', en: 'Create your first site, then pin checkpoints' })" />
      } @else {
        @for (s of sites(); track s.id) {
          <a class="card block text-inherit no-underline" [routerLink]="['/site/s', s.id]">
            <div class="flex items-start justify-between gap-2">
              <strong class="text-lg">{{ s.name }}</strong>
              @if (s.missed_24h) { <span class="chip danger">{{ i18n.t({ th: 'พลาด', en: 'Missed' }) }} {{ s.missed_24h }}</span> }
              @if (s.open_issues) { <span class="chip warn">{{ i18n.t({ th: 'ปัญหา', en: 'Issues' }) }} {{ s.open_issues }}</span> }
            </div>
            <p class="muted small mt-1">
              {{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ s.progress.done }}/{{ s.progress.total }}
              @if (s.current_round) { · {{ i18n.t({ th: 'รอบนี้ถึง', en: 'Round ends' }) }} {{ time(s.current_round.end_at) }} }
              @else if (s.next_round) { · {{ i18n.t({ th: 'รอบหน้า', en: 'Next' }) }} {{ when(s.next_round.start_at) }} }
            </p>
            @if (s.today; as t) {
              <div class="flex gap-3 mt-2 text-sm easy-hide">
                <span class="chip">{{ i18n.t({ th: 'รอบวันนี้', en: 'Rounds today' }) }} {{ t.rounds_ended }}</span>
                <span class="chip" [class.danger]="t.rounds_missed > 0">{{ i18n.t({ th: 'จุดพลาด', en: 'Missed' }) }} {{ t.rounds_missed }}</span>
              </div>
            }
            @if (s.progress.total) {
              <div class="progress mt-2"><span [style.width.%]="(s.progress.done / s.progress.total) * 100"></span></div>
            }
          </a>
        }
      }
    </div>
  `,
})
export class TourSiteHome implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  protected readonly sites = signal<TourSite[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.sites.set(await this.api.sites());
    } catch (err) {
      const e = apiError(err);
      if (e.status === 401) void this.router.navigate(['/auth/signin'], { queryParams: { next: '/site' } });
      else this.error.set({ th: 'โหลดสถานที่ไม่สำเร็จ', en: 'Could not load sites' });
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

/** P02 · เพิ่มสถานที่ */
@Component({
  selector: 'app-tour-site-new',
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'เพิ่มสถานที่', en: 'New site' })" back="/site" />
    <form class="stack" (submit)="$event.preventDefault(); save()">
      <label class="field"><span>{{ i18n.t({ th: 'ชื่อสถานที่', en: 'Site name' }) }}</span><input maxlength="80" [value]="name()" (input)="name.set($any($event.target).value)" /></label>
      <div class="grid grid-cols-2 gap-2">
        <label class="field"><span>{{ i18n.t({ th: 'ละติจูด', en: 'Latitude' }) }}</span><input type="number" step="0.000001" [value]="lat()" (input)="lat.set(+$any($event.target).value)" /></label>
        <label class="field"><span>{{ i18n.t({ th: 'ลองจิจูด', en: 'Longitude' }) }}</span><input type="number" step="0.000001" [value]="lng()" (input)="lng.set(+$any($event.target).value)" /></label>
      </div>
      <button type="button" class="btn secondary" (click)="locate()">{{ i18n.t({ th: 'ใช้ตำแหน่งปัจจุบัน', en: 'Use my location' }) }}</button>
      <label class="field"><span>{{ i18n.t({ th: 'รัศมีขอบเขต (เมตร)', en: 'Boundary radius (m)' }) }}</span><input type="number" min="20" max="5000" [value]="radius()" (input)="radius.set(+$any($event.target).value)" /></label>
      <p class="muted small">{{ i18n.t({ th: 'ยามต้องอยู่ภายในรัศมีนี้จึงสแกนได้', en: 'Guards must be inside this radius to scan' }) }}</p>
      @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
      <button class="btn" type="submit" [disabled]="busy() || !name().trim()">{{ busy() ? '…' : i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
    </form>
  `,
})
export class TourSiteNew {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  protected readonly name = signal('');
  protected readonly lat = signal(13.7563);
  protected readonly lng = signal(100.5018);
  protected readonly radius = signal(150);
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);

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
    this.busy.set(true);
    this.error.set(null);
    try {
      const out = await this.api.createSite({
        name: this.name().trim(),
        lat: this.lat(),
        lng: this.lng(),
        radius_m: this.radius(),
      });
      await this.router.navigate(['/site/s', out.id]);
    } catch (err) {
      const e = apiError(err);
      this.error.set(e.code === 'SITE_LIMIT' ? { th: 'มีสถานที่ครบเพดานแล้ว', en: 'You reached the site limit' } : { th: 'บันทึกไม่สำเร็จ', en: 'Could not save' });
    } finally {
      this.busy.set(false);
    }
  }
}

/** P00 · รออนุมัติ / ถูกปฏิเสธ */
@Component({
  selector: 'app-tour-site-pending',
  imports: [PageHeader, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'คำขอเปิดใช้แพ็กเกจ', en: 'Guard-tour request' })" />
    <div class="stack">
      @if (status() === null) {
        <div class="card"><p class="muted">{{ i18n.t({ th: 'ยังไม่มีคำขอ — สมัครได้ที่หน้าเจ้าของสถานที่', en: 'No request yet — sign up as a site owner' }) }}</p><a class="btn mt-2" routerLink="/join/site">{{ i18n.t({ th: 'สมัคร', en: 'Sign up' }) }}</a></div>
      } @else {
        <div class="card">
          <strong>
            @switch (status()) {
              @case ('pending') { {{ i18n.t({ th: 'รอแอดมินอนุมัติ', en: 'Waiting for admin approval' }) }} }
              @case ('approved') { {{ i18n.t({ th: 'อนุมัติแล้ว', en: 'Approved' }) }} }
              @case ('rejected') { {{ i18n.t({ th: 'ไม่ผ่านการอนุมัติ', en: 'Not approved' }) }} }
              @default { {{ status() }} }
            }
          </strong>
          @if (reason()) { <p class="muted small mt-1">{{ reason() }}</p> }
          <p class="muted small mt-2">{{ i18n.t({ th: 'ติดต่อผู้ดูแลระบบหากต้องการสอบถาม', en: 'Contact the administrator if you have questions' }) }}</p>
        </div>
        @if (status() === 'approved') { <a class="btn" routerLink="/site">{{ i18n.t({ th: 'เริ่มใช้งาน', en: 'Start' }) }}</a> }
      }
    </div>
  `,
})
export class TourSitePending implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly status = signal<string | null>(null);
  protected readonly reason = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    const r = await this.api.ownerRequestStatus().catch(() => null);
    this.status.set(r?.status ?? null);
    this.reason.set(r?.reason ?? null);
    if (r?.status === 'approved') {
      await this.session.refresh();
      void this.router.navigate(['/site'], { replaceUrl: true });
    }
  }
}

/** P03 · ภาพรวมสถานที่ */
@Component({
  selector: 'app-tour-site-detail',
  imports: [PageHeader, RouterLink, LoadingRows, LoadError, TourMap],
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
        <section class="card">
          <div class="flex items-start justify-between gap-2">
            <div>
              <p class="muted small">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ d.site.progress.done }}/{{ d.site.progress.total }}</p>
              @if (d.site.current_round) { <p class="muted small">{{ i18n.t({ th: 'รอบนี้ถึง', en: 'Ends' }) }} {{ time(d.site.current_round.end_at) }}</p> }
            </div>
            <span class="chip" [class.danger]="d.site.missed_24h > 0">{{ i18n.t({ th: 'พลาด 24 ชม.', en: 'Missed 24h' }) }} {{ d.site.missed_24h }}</span>
          </div>
          @if (d.site.progress.total) { <div class="progress mt-2"><span [style.width.%]="(d.site.progress.done / d.site.progress.total) * 100"></span></div> }
          <div class="flex flex-wrap gap-2 mt-3">
            <a class="btn secondary" [routerLink]="['/site/s', d.site.id, 'edit']">{{ i18n.t({ th: 'แก้ไข', en: 'Edit' }) }}</a>
            <a class="btn secondary" [routerLink]="['/site/s', d.site.id, 'qr']">{{ i18n.t({ th: 'พิมพ์ QR', en: 'Print QR' }) }}</a>
            <a class="btn secondary" [routerLink]="['/site/s', d.site.id, 'log']">{{ i18n.t({ th: 'บันทึก', en: 'Logs' }) }}</a>
          </div>
        </section>
        <section class="card">
          <h2 class="text-base">{{ i18n.t({ th: 'จุดตรวจ', en: 'Checkpoints' }) }}</h2>
          <app-tour-map [center]="d.site.center" [radius]="d.site.radius_m" [checkpoints]="mapPoints()" [height]="300" />
        </section>
        <section class="card">
          @if (!d.checkpoints.length) {
            <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีจุดตรวจ — เพิ่มที่หน้าแก้ไข', en: 'No checkpoints yet — add them on the edit page' }) }}</p>
          } @else {
            @for (c of d.checkpoints; track c.id) {
              <div class="row">
                <span class="chip" [class.ok]="c.status === 'done'" [class.warn]="c.status === 'issue'">{{ c.status === 'done' ? '✓' : c.status === 'issue' ? '!' : '·' }}</span>
                <div class="min-w-0">
                  <strong>{{ c.name }}</strong>
                  @if (c.last_scan_at) { <p class="muted small">{{ i18n.t({ th: 'ล่าสุด', en: 'Last' }) }} {{ when(c.last_scan_at) }}</p> }
                </div>
              </div>
            }
          }
        </section>
      </div>
    }
  `,
})
export class TourSiteDetail implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly detail = signal<TourSiteDetailData | null>(null);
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
      this.detail.set(await this.api.site(this.id() ?? ''));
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

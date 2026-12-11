import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { fmtTime, fmtWhen } from '../../core/time';
import { TourApi, type TourGuardList, type TourQrSheet, type TourSiteDetail as TourSiteDetailData } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { screenUrl } from '../../screens/registry';
import { LoadingRows, LoadError } from '../../shared/state-view';
import { NotificationList } from '../../shared/notification-list';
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

/** P04 · แก้ไขสถานที่ (ข้อมูล/จุดตรวจ/รอบ/ยาม) */
@Component({
  selector: 'app-tour-site-edit',
  imports: [PageHeader, RouterLink, LoadingRows, LoadError, TourMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'แก้ไขสถานที่', en: 'Edit site' })" [back]="'/site/s/' + (id() ?? '')" />
    @if (loading()) { <app-loading-rows /> }
    @else if (error()) { <app-load-error (retry)="load()" /> }
    @else if (detail(); as d) {
      <div class="stack">
        <div class="segmented" role="tablist">
          @for (t of tabs; track t.id) {
            <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" [class.on]="tab() === t.id" (click)="tab.set(t.id)">{{ i18n.t(t.label) }}</button>
          }
        </div>

        @if (tab() === 'data') {
          <section class="stack">
            <label class="field"><span>{{ i18n.t({ th: 'ชื่อสถานที่', en: 'Site name' }) }}</span><input maxlength="80" [value]="name()" (input)="name.set($any($event.target).value)" /></label>
            <label class="field"><span>{{ i18n.t({ th: 'รัศมีขอบเขต (เมตร)', en: 'Boundary radius (m)' }) }}</span><input type="number" min="20" max="5000" [value]="radius()" (input)="radius.set(+$any($event.target).value)" /></label>
            <button class="btn" (click)="saveSite()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
            <button class="btn secondary danger-text" (click)="removeSite()">{{ i18n.t({ th: 'ลบสถานที่', en: 'Delete site' }) }}</button>
          </section>
        }

        @if (tab() === 'points') {
          <section class="stack">
            @if (detail(); as d) {
              <app-tour-map
                [center]="d.site.center"
                [radius]="d.site.radius_m"
                [checkpoints]="mapPoints()"
                [editable]="true"
                [height]="320"
                (pointPicked)="cpLat.set($event.lat); cpLng.set($event.lng)"
              />
            }
            @for (c of d.checkpoints; track c.id) {
              <div class="card">
                <div class="flex items-start justify-between gap-2">
                  <div><strong>{{ c.name }}</strong><p class="muted small">{{ c.lat.toFixed(5) }}, {{ c.lng.toFixed(5) }} · {{ c.radius_m === null ? i18n.t({ th: 'ไม่เช็กรัศมี', en: 'No radius check' }) : c.radius_m + ' m' }}</p></div>
                  <div class="flex gap-1">
                    <button class="btn secondary small" (click)="reissue(c.id)">{{ i18n.t({ th: 'ออก QR ใหม่', en: 'Reissue QR' }) }}</button>
                    <button class="btn secondary small danger-text" (click)="removePoint(c.id)">{{ i18n.t({ th: 'ลบ', en: 'Delete' }) }}</button>
                  </div>
                </div>
                @if (c.qr_print_code) { <p class="small mono mt-1">{{ c.qr_print_code }}</p> }
              </div>
            }
            <details class="card" open>
              <summary><strong>{{ i18n.t({ th: 'เพิ่มจุดตรวจ', en: 'Add checkpoint' }) }}</strong></summary>
              <div class="stack mt-3">
                <label class="field"><span>{{ i18n.t({ th: 'ชื่อจุด', en: 'Checkpoint name' }) }}</span><input maxlength="80" [value]="cpName()" (input)="cpName.set($any($event.target).value)" /></label>
                <div class="grid grid-cols-2 gap-2">
                  <label class="field"><span>{{ i18n.t({ th: 'ละติจูด', en: 'Latitude' }) }}</span><input type="number" step="0.000001" [value]="cpLat()" (input)="cpLat.set(+$any($event.target).value)" /></label>
                  <label class="field"><span>{{ i18n.t({ th: 'ลองจิจูด', en: 'Longitude' }) }}</span><input type="number" step="0.000001" [value]="cpLng()" (input)="cpLng.set(+$any($event.target).value)" /></label>
                </div>
                <button type="button" class="btn secondary" (click)="locate()">{{ i18n.t({ th: 'ใช้ตำแหน่งปัจจุบัน', en: 'Use my location' }) }}</button>
                <label class="field"><span>{{ i18n.t({ th: 'รัศมีจุด (เมตร · 0 = ไม่เช็ค)', en: 'Checkpoint radius (m · 0 = off)' }) }}</span><input type="number" min="0" max="500" [value]="cpRadius()" (input)="cpRadius.set(+$any($event.target).value)" /></label>
                <button class="btn" [disabled]="!cpName().trim()" (click)="addPoint()">{{ i18n.t({ th: 'เพิ่มจุด', en: 'Add checkpoint' }) }}</button>
              </div>
            </details>
            @if (pointError(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
          </section>
        }

        @if (tab() === 'schedule') {
          <section class="stack">
            <div class="flex flex-wrap gap-1">
              @for (d of days; track d.n) {
                <button type="button" class="chip" [class.on]="selectedDays().includes(d.n)" (click)="toggleDay(d.n)">{{ i18n.t({ th: d.th, en: d.en }) }}</button>
              }
            </div>
            <label class="field"><span>{{ i18n.t({ th: 'ทุกกี่ชั่วโมง', en: 'Every (hours)' }) }}</span><input type="number" min="0.5" max="12" step="0.5" [value]="everyH()" (input)="everyH.set(+$any($event.target).value)" /></label>
            <div class="grid grid-cols-2 gap-2">
              <label class="field"><span>{{ i18n.t({ th: 'เริ่ม', en: 'From' }) }}</span><input type="time" [value]="from()" (input)="from.set($any($event.target).value)" /></label>
              <label class="field"><span>{{ i18n.t({ th: 'ถึง', en: 'To' }) }}</span><input type="time" [value]="to() === '24:00' ? '23:59' : to()" (input)="to.set($any($event.target).value)" /></label>
            </div>
            <p class="muted small easy-hide">{{ i18n.t({ th: 'ข้ามเที่ยงคืนได้ · 1 ชุดต่อสถานที่', en: 'Overnight is allowed · one schedule per site' }) }}</p>
            <button class="btn" (click)="saveSchedule()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
          </section>
        }

        @if (tab() === 'guards') {
          <section class="stack">
            @if (!guards()?.guards?.length) {
              <p class="muted small">{{ i18n.t({ th: 'ยังไม่มียาม — เพิ่มที่หน้า “ยาม”', en: 'No guards yet — add them on the Guards page' }) }}</p>
              <a class="btn secondary" routerLink="/site/guards">{{ i18n.t({ th: 'ไปหน้ายาม', en: 'Go to guards' }) }}</a>
            } @else {
              @for (g of guards()!.guards; track g.id) {
                <label class="row">
                  <input type="checkbox" [checked]="assigned().includes(g.id)" (change)="toggleGuard(g.id)" />
                  <span>{{ g.name }}</span>
                </label>
              }
              <button class="btn" (click)="saveGuards()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
            }
          </section>
        }
        @if (msg(); as m) { <p class="ok-text small" role="status">{{ i18n.t(m) }}</p> }
      </div>
    }
  `,
})
export class TourSiteEdit implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  readonly id = input<string>();
  protected readonly days = DAYS;
  protected readonly tabs = [
    { id: 'data', label: { th: 'ข้อมูล', en: 'Details' } },
    { id: 'points', label: { th: 'จุดตรวจ', en: 'Checkpoints' } },
    { id: 'schedule', label: { th: 'รอบตรวจ', en: 'Rounds' } },
    { id: 'guards', label: { th: 'ยาม', en: 'Guards' } },
  ] as const;
  protected readonly tab = signal<'data' | 'points' | 'schedule' | 'guards'>('data');
  protected readonly detail = signal<TourSiteDetailData | null>(null);
  protected readonly guards = signal<TourGuardList | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly msg = signal<Tr | null>(null);
  protected readonly pointError = signal<Tr | null>(null);
  protected readonly name = signal('');
  protected readonly radius = signal(150);
  protected readonly selectedDays = signal<number[]>([0, 1, 2, 3, 4, 5, 6]);
  protected readonly everyH = signal(2);
  protected readonly from = signal('00:00');
  protected readonly to = signal('24:00');
  protected readonly assigned = signal<string[]>([]);
  protected readonly cpName = signal('');
  protected readonly cpLat = signal(13.7563);
  protected readonly cpLng = signal(100.5018);
  protected readonly cpRadius = signal(30);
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
      const d = await this.api.site(this.id() ?? '');
      this.detail.set(d);
      this.name.set(d.site.name);
      this.radius.set(d.site.radius_m);
      this.selectedDays.set([...d.site.schedule.days]);
      this.everyH.set(d.site.schedule.every_h);
      this.from.set(d.site.schedule.from);
      this.to.set(d.site.schedule.to);
      this.cpLat.set(d.site.center.lat);
      this.cpLng.set(d.site.center.lng);
      const g = await this.api.guards();
      this.guards.set(g);
      this.assigned.set(g.guards.filter((x) => x.sites.some((s) => s.id === d.site.id)).map((x) => x.id));
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected toggleDay(n: number): void {
    this.selectedDays.update((d) => (d.includes(n) ? d.filter((x) => x !== n) : [...d, n].sort((a, b) => a - b)));
  }
  protected toggleGuard(id: string): void {
    this.assigned.update((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  }

  protected async saveSite(confirm = false): Promise<void> {
    try {
      await this.api.updateSite(this.id() ?? '', { name: this.name().trim(), radius_m: this.radius(), confirm });
      this.msg.set({ th: 'บันทึกแล้ว', en: 'Saved' });
      await this.load();
    } catch (err) {
      const e = apiError(err);
      if (e.code === 'POINTS_OUTSIDE_SITE') {
        this.msg.set({ th: 'มีจุดนอกขอบเขต — กดบันทึกอีกครั้งเพื่อยืนยัน', en: 'Some checkpoints fall outside — tap Save again to confirm' });
      } else this.msg.set({ th: 'บันทึกไม่สำเร็จ', en: 'Could not save' });
    }
  }

  protected async saveSchedule(): Promise<void> {
    try {
      await this.api.updateSite(this.id() ?? '', {
        days: this.selectedDays(),
        every_h: this.everyH(),
        from: this.from(),
        to: this.to(),
      });
      this.msg.set({ th: 'บันทึกรอบแล้ว', en: 'Schedule saved' });
      await this.load();
    } catch {
      this.msg.set({ th: 'รอบตรวจไม่ถูกต้อง', en: 'Invalid schedule' });
    }
  }

  protected async saveGuards(): Promise<void> {
    await this.api.assignGuards(this.id() ?? '', this.assigned());
    this.msg.set({ th: 'มอบหมายยามแล้ว', en: 'Guards assigned' });
  }

  protected locate(): void {
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        this.cpLat.set(Number(p.coords.latitude.toFixed(6)));
        this.cpLng.set(Number(p.coords.longitude.toFixed(6)));
      },
      () => this.pointError.set({ th: 'อ่านตำแหน่งไม่สำเร็จ', en: 'Could not read your location' }),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  protected async addPoint(): Promise<void> {
    this.pointError.set(null);
    try {
      await this.api.addCheckpoint(this.id() ?? '', {
        name: this.cpName().trim(),
        lat: this.cpLat(),
        lng: this.cpLng(),
        radius_m: this.cpRadius() > 0 ? this.cpRadius() : null,
      });
      this.cpName.set('');
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.pointError.set(
        e.code === 'CHECKPOINT_OUTSIDE_SITE'
          ? { th: 'จุดอยู่นอกขอบเขตสถานที่ — ขยายขอบเขตหรือเลือกตำแหน่งใหม่', en: 'Checkpoint is outside the site boundary' }
          : e.code === 'CHECKPOINT_LIMIT'
            ? { th: 'จุดตรวจครบ 200 จุดแล้ว', en: 'This site already has 200 checkpoints' }
            : { th: 'เพิ่มจุดไม่สำเร็จ', en: 'Could not add the checkpoint' },
      );
    }
  }

  protected async removePoint(id: string): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ลบจุดตรวจนี้?', en: 'Delete this checkpoint?' }))) return;
    await this.api.deleteCheckpoint(id);
    await this.load();
  }

  protected async reissue(id: string): Promise<void> {
    await this.api.reissueCheckpoint(id);
    await this.load();
  }

  protected async removeSite(): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ลบสถานที่และจุดทั้งหมด?', en: 'Delete this site and all checkpoints?' }))) return;
    await this.api.deleteSite(this.id() ?? '');
    await this.router.navigate(['/site']);
  }
}

/** P05 · พิมพ์ QR */
@Component({
  selector: 'app-tour-site-qr',
  imports: [PageHeader, LoadingRows],  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'พิมพ์ QR', en: 'Print QR' })" [back]="'/site/s/' + (id() ?? '')" />
    @if (loading()) { <app-loading-rows /> }
    @else if (sheet(); as s) {
      <div class="stack">
        <p class="muted small">{{ i18n.t({ th: 'พิมพ์แล้วติดที่จุดตรวจ · มีรหัส 6 ตัวใต้ QR สำหรับพิมพ์เอง', en: 'Print and attach at each checkpoint · a 6-character code is printed under the QR' }) }}</p>
        <button class="btn" (click)="print()">{{ i18n.t({ th: 'พิมพ์', en: 'Print' }) }}</button>
        <button class="btn secondary" (click)="reissueAll()">{{ i18n.t({ th: 'ยกเลิก QR ทั้งหมดแล้วออกใหม่', en: 'Revoke all QR and reissue' }) }}</button>
        <section class="print-grid grid gap-3 grid-cols-2">
          @for (c of s.checkpoints; track c.id) {
            <div class="card text-center break-inside-avoid">
              <strong>{{ c.name }}</strong>
              <p class="mono text-lg mt-1">{{ c.print_code }}</p>
              <p class="small break-all">{{ c.url }}</p>
            </div>
          }
        </section>
      </div>
    }
  `,
})
export class TourSiteQr implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly sheet = signal<TourQrSheet | null>(null);
  protected readonly loading = signal(true);

  async ngOnInit(): Promise<void> {
    try {
      this.sheet.set(await this.api.qrSheet(this.id() ?? ''));
    } finally {
      this.loading.set(false);
    }
  }
  protected print(): void {
    window.print();
  }
  protected async reissueAll(): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'QR ใบเก่าจะใช้ไม่ได้ทันที — ยืนยัน?', en: 'Old QR codes stop working immediately — continue?' }))) return;
    await this.api.reissueAll(this.id() ?? '');
    this.sheet.set(await this.api.qrSheet(this.id() ?? ''));
  }
}

/** P06 · บันทึก (ปัญหา/รอบ/การสแกน) */
@Component({
  selector: 'app-tour-site-log',
  imports: [PageHeader, LoadingRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'บันทึก', en: 'Logs' })" [back]="'/site/s/' + (id() ?? '')" />
    <div class="stack">
      <div class="segmented" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" [class.on]="tab() === t.id" (click)="setTab(t.id)">{{ i18n.t(t.label) }}</button>
        }
      </div>
      @if (loading()) { <app-loading-rows /> }
      @else if (!rows().length) { <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีข้อมูล', en: 'Nothing here yet' }) }}</p> }
      @else {
        @for (r of rows(); track r.id) {
          <div class="card">
            @if (tab() === 'issues') {
              <div class="flex items-start justify-between gap-2">
                <div><strong>{{ r.checkpoint_name }}</strong><p class="small mt-1">{{ r.note }}</p><p class="muted small">{{ r.guard_name }} · {{ when(r.created_at) }}</p></div>
                @if (r.status === 'open') { <button class="btn secondary small" (click)="resolve(r.id)">{{ i18n.t({ th: 'ปิดปัญหา', en: 'Resolve' }) }}</button> }
                @else { <span class="chip ok">{{ i18n.t({ th: 'ปิดแล้ว', en: 'Resolved' }) }}</span> }
              </div>
            } @else if (tab() === 'rounds') {
              <strong>{{ when(r.start_at) }} – {{ time(r.end_at) }}</strong>
              <p class="small">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ r.done }}/{{ r.total }}@if (r.missed.length) { · {{ i18n.t({ th: 'พลาด', en: 'Missed' }) }} {{ r.missed.length }} }</p>
              @if (r.missed.length) { <p class="muted small">{{ r.missed[0].name }}@if (r.missed.length > 1) { +{{ r.missed.length - 1 }} }</p> }
            } @else {
              <strong>{{ r.checkpoint_name ?? '—' }} · {{ r.guard_name ?? '' }}</strong>
              <p class="small">{{ resultText(r) }} · {{ when(r.at) }}</p>
            }
          </div>
        }
        @if (total() > rows().length) { <button class="btn secondary" (click)="more()">{{ i18n.t({ th: 'ดูเพิ่ม', en: 'Load more' }) }}</button> }
      }
    </div>
  `,
})
export class TourSiteLog implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly tabs = [
    { id: 'issues', label: { th: 'ปัญหา', en: 'Issues' } },
    { id: 'rounds', label: { th: 'รอบ', en: 'Rounds' } },
    { id: 'scans', label: { th: 'การสแกน', en: 'Scans' } },
  ] as const;
  protected readonly tab = signal<'issues' | 'rounds' | 'scans'>('issues');
  protected readonly rows = signal<any[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  private page = 1;

  async ngOnInit(): Promise<void> {
    await this.load(true);
  }

  protected async setTab(t: 'issues' | 'rounds' | 'scans'): Promise<void> {
    this.tab.set(t);
    this.page = 1;
    await this.load(true);
  }

  protected async load(reset: boolean): Promise<void> {
    this.loading.set(true);
    try {
      const out = await this.api.logs(this.id() ?? '', this.tab(), this.page);
      this.rows.set(reset ? out.data : [...this.rows(), ...out.data]);
      this.total.set(out.total);
    } finally {
      this.loading.set(false);
    }
  }

  protected async more(): Promise<void> {
    this.page++;
    await this.load(false);
  }

  protected async resolve(id: string): Promise<void> {
    await this.api.resolveIssue(id);
    await this.load(true);
  }
  protected time(iso: string): string {
    return fmtTime(iso);
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
  protected resultText(r: any): string {
    const map: Record<string, Tr> = {
      pass: { th: 'ผ่าน', en: 'Pass' },
      REPEAT: { th: 'ผ่าน (ซ้ำในรอบ)', en: 'Pass (repeat)' },
      GPS_WEAK: { th: 'GPS ยังไม่แม่น', en: 'GPS weak' },
      OUT_OF_SITE: { th: 'นอกพื้นที่', en: 'Outside site' },
      OUT_OF_POINT: { th: 'ไกลจุดตรวจ', en: 'Too far from checkpoint' },
      OUTSIDE_ROUND: { th: 'นอกรอบ', en: 'Outside round' },
      BAD_QR: { th: 'QR ไม่ถูกต้อง', en: 'Bad QR' },
      OLD_QR: { th: 'QR เก่า', en: 'Old QR' },
      NO_LOCATION: { th: 'ไม่มีพิกัด', en: 'No location' },
      NOT_YOUR_SITE: { th: 'ไม่ใช่สถานที่ของคุณ', en: 'Not your site' },
    };
    if (r.reason && map[r.reason]) return this.i18n.t(map[r.reason]);
    return r.result === 'pass' ? this.i18n.t(map['pass']) : (r.result as string);
  }
}

/** P07 · ยาม */
@Component({
  selector: 'app-tour-site-guards',
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'ยาม', en: 'Guards' })" [bell]="'/site/notifications'" />
    <div class="stack">
      <details class="card" open>
        <summary><strong>{{ i18n.t({ th: 'เพิ่มยาม (ส่งลิงก์คำชวน 7 วัน)', en: 'Add a guard (7-day invite link)' }) }}</strong></summary>
        <div class="stack mt-3">
          <label class="field"><span>{{ i18n.t({ th: 'ชื่อ', en: 'Name' }) }}</span><input maxlength="80" [value]="gName()" (input)="gName.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'เบอร์โทร', en: 'Phone' }) }}</span><input type="tel" inputmode="tel" maxlength="20" [value]="gPhone()" (input)="gPhone.set($any($event.target).value)" /></label>
          <button class="btn" [disabled]="!gName().trim() || !gPhone().trim()" (click)="invite()">{{ i18n.t({ th: 'สร้างลิงก์คำชวน', en: 'Create invite link' }) }}</button>
          @if (inviteResult(); as r) {
            <div class="info-box">
              <p class="small">{{ i18n.t({ th: 'ส่งลิงก์นี้ให้ยาม', en: 'Send this link to the guard' }) }}</p>
              <p class="mono small break-all">{{ r.url }}</p>
              <p class="muted small">{{ r.kind === 'invited' ? i18n.t({ th: 'เบอร์นี้มีบัญชี — แจ้งเตือนในแอปแล้ว', en: 'Existing account — in-app notification sent' }) : i18n.t({ th: 'เบอร์ใหม่ — ยามจะตั้งรหัสเองเมื่อเปิดลิงก์', en: 'New number — the guard sets a password from the link' }) }}</p>
            </div>
          }
          @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
        </div>
      </details>
      @if (list(); as l) {
        @if (l.invites.length) {
          <section class="card">
            <h2 class="text-base">{{ i18n.t({ th: 'รอตอบรับ', en: 'Waiting' }) }}</h2>
            @for (i of l.invites; track i.id) {
              <div class="row">
                <div><strong>{{ i.name }}</strong><p class="muted small">{{ i.phone_masked }} · {{ i18n.t({ th: 'หมดอายุ', en: 'Expires' }) }} {{ when(i.expires_at) }}</p></div>
                <button class="btn secondary small" (click)="revoke(i.id)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
              </div>
            }
          </section>
        }
        @if (!l.guards.length) { <p class="muted small">{{ i18n.t({ th: 'ยังไม่มียาม', en: 'No guards yet' }) }}</p> }
        @for (g of l.guards; track g.id) {
          <div class="card">
            <strong>{{ g.name }}</strong>
            <p class="muted small">{{ g.phone }}</p>
            <p class="small mt-1">{{ i18n.t({ th: 'สถานที่', en: 'Sites' }) }}: {{ g.sites.length ? g.sites[0].name + (g.sites.length > 1 ? ' +' + (g.sites.length - 1) : '') : i18n.t({ th: 'ยังไม่มอบหมาย', en: 'Not assigned' }) }}</p>
          </div>
        }
      }
    </div>
  `,
})
export class TourSiteGuards implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  protected readonly list = signal<TourGuardList | null>(null);
  protected readonly gName = signal('');
  protected readonly gPhone = signal('');
  protected readonly inviteResult = signal<{ kind: string; url: string } | null>(null);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.list.set(await this.api.guards());
  }
  protected async invite(): Promise<void> {
    this.error.set(null);
    try {
      const r = await this.api.inviteGuard(this.gName().trim(), this.gPhone().trim());
      this.inviteResult.set(r);
      this.gName.set('');
      this.gPhone.set('');
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'GUARD_ALREADY_ADDED'
          ? { th: 'เบอร์นี้เป็นยามหรือมีคำชวนค้างแล้ว', en: 'This guard is already added or invited' }
          : e.code === 'ADMIN_ROLE_EXCLUSIVE'
            ? { th: 'เบอร์นี้เป็นแอดมิน', en: 'That number is an admin account' }
            : { th: 'สร้างคำชวนไม่สำเร็จ (ตรวจเบอร์)', en: 'Could not create the invite (check the phone)' },
      );
    }
  }
  protected async revoke(id: string): Promise<void> {
    await this.api.revokeInvite(id);
    await this.load();
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
}

/** P08 · ตั้งค่าเจ้าของสถานที่ */
@Component({
  selector: 'app-tour-site-settings',
  imports: [PageHeader, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })" />
    <div class="stack">
      <a class="menu-row" routerLink="/settings/notifications"><app-icon name="bell" /> {{ i18n.t({ th: 'การแจ้งเตือน', en: 'Notifications' }) }}</a>
      <a class="menu-row" routerLink="/settings/display"><app-icon name="monitor" /> {{ i18n.t({ th: 'แบบการใช้งาน', en: 'Display' }) }}</a>
      <a class="menu-row" routerLink="/settings/my-data"><app-icon name="user" /> {{ i18n.t({ th: 'ข้อมูลของฉัน', en: 'My data' }) }}</a>
      <a class="menu-row" [routerLink]="changePassword"><app-icon name="key" /> {{ i18n.t({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }) }}</a>
      <button class="menu-row" (click)="signout()"><app-icon name="signout" /> {{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
    </div>
  `,
})
export class TourSiteSettings {
  protected readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly changePassword = screenUrl('A14');
  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl('/auth/signin', { replaceUrl: true }));
  }
}

/** P09 · แจ้งเตือน */
@Component({
  selector: 'app-tour-site-notifications',
  imports: [PageHeader, NotificationList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' })" back="/site" />
    <app-notification-list />
  `,
})
export class TourSiteNotifications {
  protected readonly i18n = inject(I18n);
}

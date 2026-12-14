import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { TourApi, type RoutePreview, type TourCheckpoint, type TourRoute, type TourSite } from '../../core/tour-api';
import { TourMap, type TourMapArea, type TourMapPoint } from '../../shared/tour-map';

const DAYS = [
  { n: 0, th: 'อา', en: 'Sun' },
  { n: 1, th: 'จ', en: 'Mon' },
  { n: 2, th: 'อ', en: 'Tue' },
  { n: 3, th: 'พ', en: 'Wed' },
  { n: 4, th: 'พฤ', en: 'Thu' },
  { n: 5, th: 'ศ', en: 'Fri' },
  { n: 6, th: 'ส', en: 'Sat' },
];

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** เทมเพลตตารางรอบ (D-17a) */
const TEMPLATES = [
  { id: 'night', th: 'กลางคืนทุก 2 ชม.', en: 'Overnight every 2 h', days: ALL_DAYS, everyH: 2, from: '18:00', to: '06:00' },
  { id: 'full', th: '24 ชม. ทุก 1 ชม.', en: '24 h every hour', days: ALL_DAYS, everyH: 1, from: '00:00', to: '24:00' },
  { id: 'open', th: 'เปิด–ปิด (08:00–18:00)', en: 'Open–close (08:00–18:00)', days: ALL_DAYS, everyH: 2, from: '08:00', to: '18:00' },
] as const;

interface Draft {
  name: string;
  days: number[];
  everyH: number;
  from: string;
  to: string;
  points: string[];
}

const nextDraft = (over: Partial<Draft> = {}): Draft => ({
  name: '',
  days: [...ALL_DAYS],
  everyH: 2,
  from: '00:00',
  to: '24:00',
  points: [],
  ...over,
});

/**
 * P04 · แท็บ "รอบตรวจ" (D-17 · D-17a · R1-E2)
 * - เส้นทางเดียว → เรียกว่า "ตารางรอบ" ไม่มีคำว่าเส้นทาง
 * - "แยกเป็นหลายเส้นทาง" → รายการเส้นทาง + เทมเพลต + เลือกจุด (ติ๊ก/แตะหมุด/วงพื้นที่) + พรีวิวจำนวนสแกน
 * - แพ็กฟรี 1 เส้นทาง → ปุ่มเพิ่มถูกล็อก (server บังคับซ้ำด้วย PLAN_LIMIT_ROUTES)
 */
@Component({
  selector: 'app-tour-route-editor',
  imports: [TourMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack" data-testid="route-editor">
      @if (!multi()) {
        <section class="stack">
          <div class="flex flex-wrap gap-1" role="group" [attr.aria-label]="i18n.t({ th: 'วันตรวจ', en: 'Days' })">
            @for (d of daysOf; track d.n) {
              <button type="button" class="chip" [class.on]="days().includes(d.n)" (click)="toggleSingleDay(d.n)">{{ i18n.t({ th: d.th, en: d.en }) }}</button>
            }
          </div>
          <label class="field">
            <span>{{ i18n.t({ th: 'ทุกกี่ชั่วโมง', en: 'Every (hours)' }) }}</span>
            <input type="number" min="0.5" max="12" step="0.5" [value]="everyH()" (input)="everyH.set(+$any($event.target).value)" />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="field"><span>{{ i18n.t({ th: 'เริ่ม', en: 'From' }) }}</span><input type="time" [value]="from()" (input)="from.set($any($event.target).value)" /></label>
            <label class="field"><span>{{ i18n.t({ th: 'ถึง', en: 'To' }) }}</span><input type="time" [value]="to() === '24:00' ? '23:59' : to()" (input)="to.set($any($event.target).value)" /></label>
          </div>
          <p class="muted small easy-hide">{{ i18n.t({ th: 'ข้ามเที่ยงคืนได้ · 1 ชุดต่อวัน', en: 'Overnight is allowed · one schedule per day' }) }}</p>
          <button class="btn" data-testid="route-save-single" (click)="saveSingle()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
          @if (!canAdd()) {
            <p class="notice" data-testid="route-locked">
              🔒 {{ i18n.t({ th: 'แพ็กฟรีใช้ได้ 1 เส้นทาง — อัปเกรดแพ็กจุดตรวจเพื่อแยกหลายเส้นทาง (ติดต่อแอดมิน)', en: 'The free plan includes 1 route — upgrade the patrol plan to split routes (contact an admin)' }) }}
            </p>
          } @else {
            <button class="btn secondary" data-testid="route-split" (click)="startSplit()">{{ i18n.t({ th: 'แยกเป็นหลายเส้นทาง', en: 'Split into routes' }) }}</button>
          }
        </section>
      } @else {
        <section class="stack" data-testid="route-list">
          @for (r of routes(); track r.id) {
            <article class="card stack" data-testid="route-card">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <strong>{{ r.name }}</strong>
                  @if (r.is_default) { <span class="chip">{{ i18n.t({ th: 'เส้นทางหลัก', en: 'Main route' }) }}</span> }
                  <p class="muted small m-0!">{{ scheduleText(r) }}</p>
                  <p class="muted small m-0!">{{ i18n.t({ th: 'จุดตรวจ', en: 'Checkpoints' }) }} {{ r.checkpoint_ids.length }}</p>
                </div>
                <div class="flex gap-1">
                  <button type="button" class="btn secondary small" (click)="edit(r)">{{ i18n.t({ th: 'แก้ไข', en: 'Edit' }) }}</button>
                  @if (!r.is_default) {
                    <button type="button" class="btn secondary small danger-text" (click)="remove(r)">{{ i18n.t({ th: 'ลบ', en: 'Delete' }) }}</button>
                  }
                </div>
              </div>
            </article>
          }
          @if (!editing()) {
            @if (canAdd()) {
              <button class="btn secondary" data-testid="route-add" (click)="startNew()">{{ i18n.t({ th: 'เพิ่มเส้นทาง', en: 'Add route' }) }}</button>
            } @else {
              <p class="notice" data-testid="route-locked">
                🔒 {{ i18n.t({ th: 'แพ็กฟรีใช้ได้ 1 เส้นทาง — อัปเกรดแพ็กจุดตรวจเพื่อเพิ่มเส้นทาง (ติดต่อแอดมิน)', en: 'The free plan includes 1 route — upgrade the patrol plan to add routes (contact an admin)' }) }}
              </p>
            }
          }
        </section>

        @if (editing()) {
          <section class="card stack" [attr.data-testid]="editing() === 'new' ? 'route-new' : 'route-edit'">
            <strong>{{ editing() === 'new' ? i18n.t({ th: 'เพิ่มเส้นทาง', en: 'Add route' }) : i18n.t({ th: 'แก้ไขเส้นทาง', en: 'Edit route' }) }}</strong>
            <label class="field">
              <span>{{ i18n.t({ th: 'ชื่อเส้นทาง', en: 'Route name' }) }}</span>
              <input maxlength="80" data-testid="route-name" [value]="draft().name" (input)="patchDraft({ name: $any($event.target).value })" />
            </label>
            <div class="flex flex-wrap gap-1">
              @for (t of templates; track t.id) {
                <button type="button" class="chip" [attr.data-testid]="'route-template-' + t.id" (click)="applyTemplate(t.id)">{{ i18n.t({ th: t.th, en: t.en }) }}</button>
              }
            </div>
            <div class="flex flex-wrap gap-1" role="group" [attr.aria-label]="i18n.t({ th: 'วันตรวจ', en: 'Days' })">
              @for (d of daysOf; track d.n) {
                <button type="button" class="chip" [class.on]="draft().days.includes(d.n)" (click)="toggleDraftDay(d.n)">{{ i18n.t({ th: d.th, en: d.en }) }}</button>
              }
            </div>
            <div class="grid grid-cols-2 gap-2">
              <label class="field"><span>{{ i18n.t({ th: 'ทุกกี่ชั่วโมง', en: 'Every (hours)' }) }}</span><input type="number" min="0.5" max="12" step="0.5" [value]="draft().everyH" (input)="patchDraft({ everyH: +$any($event.target).value })" /></label>
              <label class="field"><span>{{ i18n.t({ th: 'เริ่ม', en: 'From' }) }}</span><input type="time" [value]="draft().from" (input)="patchDraft({ from: $any($event.target).value })" /></label>
              <label class="field"><span>{{ i18n.t({ th: 'ถึง', en: 'To' }) }}</span><input type="time" [value]="draft().to === '24:00' ? '23:59' : draft().to" (input)="patchDraft({ to: $any($event.target).value })" /></label>
            </div>

            <app-tour-map
              [center]="site().center"
              [radius]="site().radius_m"
              [checkpoints]="mapPoints()"
              [selectMode]="true"
              [selectedIds]="draft().points"
              [area]="area()"
              [height]="280"
              (areaPicked)="pickArea($event)"
              (pointClicked)="toggleDraftPoint($event)"
            />
            <label class="field">
              <span>{{ i18n.t({ th: 'รัศมีวงเลือกจุด (เมตร)', en: 'Selection circle radius (m)' }) }}</span>
              <input type="number" min="10" max="200" step="5" [value]="areaRadius()" (input)="areaRadius.set(+$any($event.target).value)" />
            </label>

            <div class="flex gap-1">
              <button type="button" class="btn secondary small" (click)="selectAllPoints()">{{ i18n.t({ th: 'เลือกทั้งหมด', en: 'Select all' }) }}</button>
              <button type="button" class="btn secondary small" (click)="clearPoints()">{{ i18n.t({ th: 'ไม่เลือกเลย', en: 'Clear' }) }}</button>
            </div>
            <div class="stack" data-testid="route-points">
              @for (c of checkpoints(); track c.id) {
                <label class="row items-center gap-2">
                  <input type="checkbox" [checked]="draft().points.includes(c.id)" (change)="toggleDraftPoint(c.id)" />
                  <span>{{ c.name }}@if (c.is_indoor) { <span class="chip">{{ i18n.t({ th: 'ในอาคาร', en: 'Indoor' }) }}</span> }</span>
                </label>
              } @empty {
                <p class="muted small m-0!">{{ i18n.t({ th: 'ยังไม่มีจุดตรวจ — เพิ่มที่แท็บ “จุดตรวจ”', en: 'No checkpoints yet — add them on the Checkpoints tab' }) }}</p>
              }
            </div>
            <div class="flex flex-wrap gap-2">
              <button class="btn" data-testid="route-save" (click)="saveDraft()">{{ i18n.t({ th: 'บันทึกเส้นทาง', en: 'Save route' }) }}</button>
              <button type="button" class="btn secondary" (click)="cancel()">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
            </div>
          </section>
        }

        @if (orphans().length) {
          <section class="card stack" data-testid="route-orphans">
            <strong>{{ i18n.t({ th: 'จุดที่ยังไม่อยู่ในเส้นทางไหน', en: 'Checkpoints in no route' }) }}: {{ orphans().length }}</strong>
            <p class="muted small m-0!">{{ i18n.t({ th: 'จุดเหล่านี้จะไม่ถูกตรวจ — เพิ่มเข้าเส้นทางหลักเพื่อให้ยามสแกนทุกวัน', en: 'These points will not be checked — add them to the main route so guards scan them' }) }}</p>
            <button class="btn secondary" (click)="addOrphansToDefault()">{{ i18n.t({ th: 'เพิ่มเข้าเส้นทางหลัก', en: 'Add to main route' }) }}</button>
          </section>
        }
      }

      @if (preview(); as p) {
        <p class="small" data-testid="route-preview" role="status">
          {{ i18n.t({ th: 'วันนี้ต้องสแกนรวม', en: 'Today’s total scans' }) }} <strong>{{ p.scans_today }}</strong>
          {{ i18n.t({ th: 'ครั้ง', en: 'scans' }) }} · {{ p.rounds_today }} {{ i18n.t({ th: 'รอบ', en: 'rounds' }) }}
        </p>
      }
      @if (msg(); as m) { <p class="ok-text small" role="status">{{ i18n.t(m) }}</p> }
    </div>
  `,
})
export class TourRouteEditor implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);

  readonly siteId = input.required<string>();
  readonly site = input.required<TourSite>();
  readonly checkpoints = input<TourCheckpoint[]>([]);
  /** เพดานเส้นทางของแพ็ก (0 = ไม่จำกัด) */
  readonly routesLimit = input(0);

  readonly saved = output<void>();

  protected readonly daysOf = DAYS;
  protected readonly templates = TEMPLATES;
  protected readonly days = signal<number[]>([...ALL_DAYS]);
  protected readonly everyH = signal(2);
  protected readonly from = signal('00:00');
  protected readonly to = signal('24:00');
  protected readonly multi = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal<Draft>(nextDraft());
  protected readonly area = signal<TourMapArea | null>(null);
  protected readonly areaRadius = signal(30);
  protected readonly preview = signal<RoutePreview | null>(null);
  protected readonly msg = signal<Tr | null>(null);

  protected readonly routes = computed<TourRoute[]>(() => this.site().routes ?? []);
  private readonly defaultRoute = computed<TourRoute | null>(() => this.routes().find((r) => r.is_default) ?? this.routes()[0] ?? null);
  protected readonly canAdd = computed(() => {
    const limit = this.routesLimit();
    return !limit || this.routes().length < limit;
  });
  protected readonly orphans = computed(() => {
    const used = new Set<string>();
    for (const r of this.routes()) for (const id of r.checkpoint_ids) used.add(id);
    return this.checkpoints().filter((c) => !used.has(c.id));
  });
  protected readonly mapPoints = computed<TourMapPoint[]>(() =>
    this.checkpoints().map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng, status: c.status })),
  );

  private previewTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit(): void {
    const def = this.defaultRoute();
    if (def) {
      this.days.set([...def.schedule.days]);
      this.everyH.set(def.schedule.every_h);
      this.from.set(def.schedule.from);
      this.to.set(def.schedule.to);
    }
    this.multi.set(this.routes().length > 1);
  }

  // ── โหมดเส้นทางเดียว ─────────────────────────────────────────────────────

  protected toggleSingleDay(n: number): void {
    this.days.update((d) => (d.includes(n) ? d.filter((x) => x !== n) : [...d, n].sort((a, b) => a - b)));
  }

  protected async saveSingle(): Promise<void> {
    try {
      await this.api.updateSite(this.siteId(), { days: this.days(), every_h: this.everyH(), from: this.from(), to: this.to() });
      this.msg.set({ th: 'บันทึกรอบแล้ว', en: 'Schedule saved' });
      this.saved.emit();
    } catch (err) {
      const e = apiError(err);
      this.msg.set(e.code === 'INVALID_SCHEDULE' ? { th: 'รอบตรวจไม่ถูกต้อง', en: 'Invalid schedule' } : { th: 'บันทึกไม่สำเร็จ', en: 'Could not save' });
    }
  }

  protected startSplit(): void {
    if (!this.canAdd()) return;
    this.multi.set(true);
    this.msg.set(null);
  }

  // ── โหมดหลายเส้นทาง ──────────────────────────────────────────────────────

  protected scheduleText(r: TourRoute): string {
    const dayNames =
      r.schedule.days.length === 7
        ? this.i18n.t({ th: 'ทุกวัน', en: 'Every day' })
        : r.schedule.days.map((n) => DAYS[n]?.th ?? n).join(' ');
    return `${dayNames} · ${this.i18n.t({ th: 'ทุก', en: 'every' })} ${r.schedule.every_h} ${this.i18n.t({ th: 'ชม.', en: 'h' })} · ${r.schedule.from}–${r.schedule.to}`;
  }

  protected startNew(): void {
    if (!this.canAdd()) return;
    this.area.set(null);
    this.preview.set(null);
    this.editing.set('new');
    this.draft.set(nextDraft({ points: this.checkpoints().map((c) => c.id) }));
  }

  protected edit(r: TourRoute): void {
    this.area.set(null);
    this.editing.set(r.id);
    this.draft.set(
      nextDraft({
        name: r.name,
        days: [...r.schedule.days],
        everyH: r.schedule.every_h,
        from: r.schedule.from,
        to: r.schedule.to,
        points: [...r.checkpoint_ids],
      }),
    );
    this.queuePreview(r.id);
  }

  protected cancel(): void {
    this.editing.set(null);
    this.preview.set(null);
    this.area.set(null);
  }

  protected patchDraft(patch: Partial<Draft>): void {
    this.draft.update((d) => ({ ...d, ...patch }));
    this.queuePreview(this.editing() === 'new' ? undefined : (this.editing() ?? undefined));
  }

  protected applyTemplate(id: string): void {
    const t = TEMPLATES.find((x) => x.id === id);
    if (!t) return;
    this.patchDraft({ days: [...t.days], everyH: t.everyH, from: t.from, to: t.to });
  }

  protected toggleDraftDay(n: number): void {
    const d = this.draft();
    const days = d.days.includes(n) ? d.days.filter((x) => x !== n) : [...d.days, n].sort((a, b) => a - b);
    if (!days.length) return; // ต้องมีอย่างน้อย 1 วัน
    this.patchDraft({ days });
  }

  protected toggleDraftPoint(id: string): void {
    const d = this.draft();
    this.patchDraft({ points: d.points.includes(id) ? d.points.filter((x) => x !== id) : [...d.points, id] });
    this.area.set(null);
  }

  protected selectAllPoints(): void {
    this.patchDraft({ points: this.checkpoints().map((c) => c.id) });
    this.area.set(null);
  }

  protected clearPoints(): void {
    this.patchDraft({ points: [] });
    this.area.set(null);
  }

  /** แตะแผนที่ → วางวงแล้วเลือกจุดที่อยู่ในรัศมี (เพิ่มเข้าชุดที่เลือก) */
  protected pickArea(center: { lat: number; lng: number }): void {
    const radius = this.areaRadius();
    this.area.set({ lat: center.lat, lng: center.lng, radius_m: radius });
    const inside = this.checkpoints()
      .filter((c) => distanceM(center.lat, center.lng, c.lat, c.lng) <= radius)
      .map((c) => c.id);
    if (!inside.length) {
      this.msg.set({ th: 'ไม่มีจุดในวงนี้', en: 'No checkpoints inside this circle' });
      return;
    }
    const current = new Set(this.draft().points);
    for (const id of inside) current.add(id);
    this.patchDraft({ points: [...current] });
    this.msg.set({ th: `เลือกเพิ่ม ${inside.length} จุด`, en: `Added ${inside.length} checkpoints` });
  }

  protected async saveDraft(): Promise<void> {
    const d = this.draft();
    const editing = this.editing();
    if (!editing) return;
    const body = {
      name: d.name.trim() || this.i18n.t({ th: 'เส้นทางใหม่', en: 'New route' }),
      days: d.days,
      every_h: d.everyH,
      from: d.from,
      to: d.to,
      checkpoint_ids: d.points,
    };
    try {
      if (editing === 'new') await this.api.createRoute(this.siteId(), body);
      else await this.api.updateRoute(editing, body);
      this.msg.set({ th: 'บันทึกเส้นทางแล้ว', en: 'Route saved' });
      this.editing.set(null);
      this.preview.set(null);
      this.area.set(null);
      this.multi.set(true);
      this.saved.emit();
    } catch (err) {
      const e = apiError(err);
      this.msg.set(
        e.code === 'PLAN_LIMIT_ROUTES'
          ? { th: 'แพ็กนี้เพิ่มเส้นทางไม่ได้แล้ว', en: 'This plan cannot add more routes' }
          : e.code === 'ROUTE_POINT_INVALID'
            ? { th: 'มีจุดที่ไม่ใช่ของสถานที่นี้', en: 'Some checkpoints belong to another site' }
            : e.code === 'INVALID_SCHEDULE'
              ? { th: 'รอบตรวจไม่ถูกต้อง', en: 'Invalid schedule' }
              : { th: 'บันทึกเส้นทางไม่สำเร็จ', en: 'Could not save the route' },
      );
    }
  }

  protected async remove(r: TourRoute): Promise<void> {
    if (!confirm(this.i18n.t({ th: `ลบเส้นทาง “${r.name}”?`, en: `Delete route “${r.name}”?` }))) return;
    try {
      await this.api.deleteRoute(r.id);
      this.msg.set({ th: 'ลบเส้นทางแล้ว', en: 'Route deleted' });
      if (this.editing() === r.id) this.editing.set(null);
      this.saved.emit();
    } catch (err) {
      const e = apiError(err);
      this.msg.set(
        e.code === 'ROUTE_DEFAULT_REQUIRED'
          ? { th: 'ลบเส้นทางหลักไม่ได้', en: 'The main route cannot be deleted' }
          : { th: 'ลบไม่สำเร็จ', en: 'Could not delete' },
      );
    }
  }

  protected async addOrphansToDefault(): Promise<void> {
    const def = this.defaultRoute();
    if (!def) return;
    const union = [...new Set([...def.checkpoint_ids, ...this.orphans().map((c) => c.id)])];
    try {
      await this.api.updateRoute(def.id, { checkpoint_ids: union });
      this.msg.set({ th: 'เพิ่มจุดเข้าเส้นทางหลักแล้ว', en: 'Checkpoints added to the main route' });
      this.saved.emit();
    } catch {
      this.msg.set({ th: 'เพิ่มจุดไม่สำเร็จ', en: 'Could not add the checkpoints' });
    }
  }

  /** พรีวิวหน่วง 400ms — ไม่ยิงทุกคีย์ */
  private queuePreview(excludeRouteId?: string): void {
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.previewTimer = setTimeout(() => void this.runPreview(excludeRouteId), 400);
  }

  private async runPreview(excludeRouteId?: string): Promise<void> {
    const d = this.draft();
    try {
      const p = await this.api.previewRoute(this.siteId(), {
        days: d.days,
        every_h: d.everyH,
        from: d.from,
        to: d.to,
        checkpoint_ids: d.points,
        exclude_route_id: excludeRouteId,
      });
      this.preview.set(p);
    } catch {
      this.preview.set(null);
    }
  }
}

/** ระยะเมตรระหว่างสองพิกัด (Haversine) */
function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

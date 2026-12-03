import { ChangeDetectionStrategy, Component, computed, effect, inject, Injectable, input, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AppReset } from '../../core/app-reset';
import { SelectedBox } from '../../core/selected-box';
import { DisplaySettings } from '../../core/display-settings';
import { I18n, type Tr } from '../../core/i18n';
import { OwnerApi, type BoxDetail, type BoxEvent, type BoxSummary } from '../../core/owner-api';
import { screenUrl } from '../../screens/registry';
import { BoxPicker } from '../../shared/box-picker';
import { Icon, type IconName } from '../../shared/icon';
import { PrivatePhoto } from '../../shared/private-photo';
import { bkkClock, bkkDay, fmtDay, fmtTime, fmtWhen } from '../../core/time';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';

// เจ้าของบ้าน: H12 ประวัติ (การตรวจ · ของมาส่ง) · H12-b / H12-c รายละเอียด · H12-d ตู้ไม่ออนไลน์ · H12-e ช่วงวันที่
// ใช้ API จริง GET /boxes/:box_id/events (api.md §4.3)

type Range = 'today' | '7d' | '30d' | 'all' | 'custom';

const RANGES: { v: Range; label: Tr; days: number | null }[] = [
  { v: 'today', label: { th: 'วันนี้', en: 'Today' }, days: 0 },
  { v: '7d', label: { th: '7 วัน', en: '7 days' }, days: 7 },
  { v: '30d', label: { th: '30 วัน', en: '30 days' }, days: 30 },
  { v: 'all', label: { th: 'ทั้งหมด', en: 'All time' }, days: null },
  { v: 'custom', label: { th: 'เลือกวันที่', en: 'Pick dates' }, days: null },
];

const KIND: Record<BoxEvent['type'], { icon: IconName; tone: '' | 'plain'; title: Tr; detail: string }> = {
  inspected: { icon: 'shield', tone: '', title: { th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer checked' }, detail: 'H12-b' },
  delivered: { icon: 'box', tone: 'plain', title: { th: 'มีของมาส่ง', en: 'Parcel delivered' }, detail: 'H12-c' },
};

/** "วันนี้" ตามเวลาไทย */

/** ช่วงวันที่ (เวลาไทย) ของแต่ละปุ่ม — ส่งให้เซิร์ฟเวอร์กรอง · all/custom ไม่มีช่วงในตัว */
const rangeOf = (days: number | null): { from?: string } => (days === null ? {} : { from: bkkDay(new Date(Date.now() - days * 86_400_000)) });

/** เหตุการณ์ที่โหลดแล้ว — หน้ารายละเอียดหยิบจากที่นี่ (ไม่ต้องโหลดใหม่) */
@Injectable({ providedIn: 'root' })
export class OwnerHistoryStore {
  private readonly api = inject(OwnerApi);
  private readonly remembered = inject(SelectedBox);
  readonly boxes = signal<BoxSummary[]>([]);
  readonly boxId = signal<string | null>(null);
  readonly events = signal<BoxEvent[]>([]);
  readonly more = signal(false);
  readonly loading = signal(false);
  /** โหลดครั้งแรกไม่สำเร็จ (แยกจาก "ไม่มีข้อมูลจริง") */
  readonly loadFailed = signal(false);
  readonly initialized = signal(false);
  readonly selection = signal<Range>('7d');
  readonly customFrom = signal('');
  readonly customTo = signal('');
  /** ชนิดเหตุการณ์ที่กรองอยู่ — เก็บที่นี่เพื่อให้ย้อนกลับจากหน้ารายละเอียดแล้วตัวกรองยังอยู่ */
  readonly typeFilter = signal<'all' | BoxEvent['type'] | 'photo'>('all');
  private page = 1;

  constructor() {
    // ออกจากระบบ/สลับบัญชี → ล้างประวัติของเจ้าของเดิม (เครื่องใช้ร่วม)
    inject(AppReset).register(() => {
      this.boxes.set([]);
      this.boxId.set(null);
      this.events.set([]);
      this.more.set(false);
      this.loading.set(false);
      this.loadFailed.set(false);
      this.initialized.set(false);
      this.selection.set('7d');
      this.customFrom.set('');
      this.customTo.set('');
      this.typeFilter.set('all');
      this.range.set({});
      this.page = 1;
    });
  }

  /** ช่วงวันที่ที่กรองอยู่ (ว่าง = ทั้งหมด) */
  readonly range = signal<{ from?: string; to?: string }>({});

  async load(boxId?: string, range?: { from?: string; to?: string }): Promise<void> {
    if (range) this.range.set(range);
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      if (!this.boxes().length) this.boxes.set(await this.api.boxes());
      // ?box= / ตัวเลือกบนหน้านี้ → ตู้ที่เลือกไว้จากหน้าอื่น → ตู้แรก (ต้องเป็นตู้ของบัญชีนี้)
      const want = boxId ?? this.remembered.id() ?? this.boxId();
      const id = this.boxes().find((x) => x.id === want)?.id ?? (boxId ? boxId : (this.boxes()[0]?.id ?? null));
      this.boxId.set(id);
      if (id) this.remembered.id.set(id);
      this.page = 1;
      if (!id) {
        this.events.set([]);
        return;
      }
      const r = await this.api.events(id, 1, this.range());
      this.events.set(r.data);
      this.more.set(r.data.length === r.per_page);
    } catch {
      // ไม่มีข้อมูลเดิม → แสดง error+retry (ห้ามขึ้น "ยังไม่มีเหตุการณ์")
      if (!this.events().length) this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
      this.initialized.set(true);
    }
  }

  async loadMore(): Promise<void> {
    const id = this.boxId();
    if (!id) return;
    const next = this.page + 1;
    try {
      const r = await this.api.events(id, next, this.range());
      this.page = next;
      this.events.update((e) => [...e, ...r.data]);
      this.more.set(r.data.length === r.per_page);
    } catch {
      // เก็บหน้าเดิมไว้ให้กดซ้ำได้
    }
  }

  async find(id: string | undefined): Promise<BoxEvent | null> {
    if (!this.events().length) await this.load();
    return this.events().find((e) => e.id === id) ?? null;
  }
}

/** วัน + เวลา 24 ชม. ตามรูปแบบกลาง (A8) */
const dateTime = (iso: string, lang: 'th' | 'en') => fmtWhen(iso, lang);

/** เวลาแบบมีวินาที (โหมดละเอียด) */
const clockSec = bkkClock;

// ── H12 · ประวัติ ──────────────────────────────────────────────

@Component({
  selector: 'app-owner-history',
  imports: [RouterLink, PageHeader, Icon, LoadingRows, EmptyState, LoadError, BoxPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="caption()" [title]="i18n.t({ th: 'ประวัติ', en: 'History' })" [bell]="url('H14')" />
    <div class="stack">
      @if (store.boxes().length > 1) {
        <app-box-picker [boxes]="store.boxes()" [value]="store.boxId()" (pick)="store.load($event)" />
      }
      <!-- โหมดง่ายซ่อนตัวกรอง แต่ถ้ามีตัวกรองใช้อยู่ (เช่นมาจากปุ่ม "ดูประวัติส่งของ") ต้องเห็นและล้างได้ -->
      <div class="segmented chips" [class.easy-hide]="typeFilter() === 'all'" role="group" [attr.aria-label]="i18n.t({ th: 'ประเภท', en: 'Type' })">
        @for (t of types; track t.v) {
          <button type="button" [attr.aria-pressed]="typeFilter() === t.v" (click)="typeFilter.set(t.v)">{{ i18n.t(t.label) }}</button>
        }
      </div>
      <div class="meta easy-hide">
        <p class="sum" role="status">{{ items().length ? summary() : '' }}</p>
        <select class="period" [attr.aria-label]="i18n.t({ th: 'ช่วงเวลา', en: 'Period' })" (change)="pick($any($event.target).value)">
          @for (r of ranges; track r.v) {
            <option [value]="r.v" [selected]="range() === r.v">{{ i18n.t(r.label) }}</option>
          }
        </select>
      </div>
      @if (range() === 'custom') {
        <form class="dates card easy-hide" (submit)="$event.preventDefault(); applyCustom()">
          <label class="field">
            <span>{{ i18n.t({ th: 'ตั้งแต่วันที่', en: 'From' }) }}</span>
            <input type="date" [max]="today" [value]="from()" (input)="from.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span>{{ i18n.t({ th: 'ถึงวันที่', en: 'To' }) }}</span>
            <input type="date" [max]="today" [value]="to()" (input)="to.set($any($event.target).value)" />
          </label>
          @if (rangeError()) {
            <p class="danger-text small" role="alert">{{ i18n.t(rangeError()!) }}</p>
          }
          <button type="submit" class="btn" [disabled]="!from() && !to()">{{ i18n.t({ th: 'ดูช่วงนี้', en: 'Show' }) }}</button>
        </form>
      }

      <!-- สมุดบันทึกรายวัน: เวลา · จุดบนเส้น · เรื่อง — ใช้ร่วมทั้งโหมดง่ายและปกติ (โหมดง่ายขยายตัวอักษร/แถว) -->
      @for (g of groups(); track g.key) {
        <h2 class="day">{{ g.label }}</h2>
        <nav class="list log" [class.easy]="display.easyMode()">
          @for (h of g.items; track h.id) {
            @let k = kind[h.type];
            <a class="ev" [routerLink]="url(k.detail)" [queryParams]="{ id: h.id, box: store.boxId() }">
              <time class="when" [attr.datetime]="h.at">{{ time(h.at) }}</time>
              <span class="pin" [class.plain]="k.tone === 'plain'" aria-hidden="true"></span>
              <span class="grow">
                <strong>{{ i18n.t(k.title) }}</strong>
                <span class="muted small block easy-hide">{{ sub(h) }}</span>
              </span>
              <app-icon class="chev" name="chevronRight" [size]="16" />
            </a>
          }
        </nav>
      } @empty {
        @if (store.loading()) {
          <app-loading-rows [rows]="5" [label]="i18n.t({ th: 'กำลังโหลดประวัติ', en: 'Loading history' })" />
        } @else if (store.loadFailed()) {
          <app-load-error (retry)="store.load()" />
        } @else {
          <app-empty-state
            icon="list"
            [title]="i18n.t({ th: 'ยังไม่มีเหตุการณ์ในช่วงนี้', en: 'No activity in this period' })"
            [hint]="i18n.t({ th: 'ลองเลือกช่วงเวลากว้างขึ้น หรือรอเจ้าหน้าที่มาตรวจครั้งถัดไป', en: 'Try a wider date range, or wait for the next patrol check.' })"
          />
        }
      }
      @if (store.more()) {
        <button type="button" class="btn secondary" (click)="store.loadMore()">{{ i18n.t({ th: 'ดูเก่ากว่านี้', en: 'Older' }) }}</button>
      }
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .block {
      display: block;
    }
    .segmented {
      flex-wrap: wrap;
    }
    .dates {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .day {
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
      color: var(--text-muted);
      margin: 6px 4px -4px;
    }
    .when {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      font-weight: var(--fw-strong);
      color: var(--text);
    }
    .chev {
      flex: none;
      color: var(--text-muted);
    }
    /* ปุ่มประเภทอยู่แถวเดียวเสมอ — จอแคบเลื่อนแนวนอน ไม่ตกบรรทัด */
    .segmented.chips {
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      min-inline-size: 0;
    }
    .segmented.chips button {
      min-block-size: 44px;
    }
    .meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .period {
      flex: 0 0 auto;
      min-block-size: 44px;
      padding-inline: 12px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-sm);
    }
    /* รายการตัวเลือกตามธีมของแอป (Chrome 135+ ตกแต่ง popup ได้ · เบราว์เซอร์อื่นใช้ popup ปกติของระบบ) */
    @supports (appearance: base-select) {
      .period,
      .period::picker(select) {
        appearance: base-select;
      }
      .period {
        padding-inline: 14px 10px;
        gap: 8px;
      }
      .period::picker-icon {
        color: var(--text-muted);
      }
      .period::picker(select) {
        margin-block-start: 4px;
        padding: 4px;
        border: 1px solid var(--line);
        border-radius: var(--radius-sm);
        background: var(--surface);
        box-shadow: var(--shadow);
      }
      .period option {
        display: flex;
        align-items: center;
        gap: 8px;
        min-block-size: 44px;
        padding-inline: 12px;
        border-radius: var(--radius-xs);
        color: var(--text);
        font-size: var(--fs-sm);
      }
      .period option:hover,
      .period option:focus-visible {
        background: var(--brand-lighter);
        outline: 0;
      }
      .period option:checked {
        color: var(--brand-text);
        font-weight: var(--fw-strong);
      }
      .period option::checkmark {
        order: 1;
        margin-inline-start: auto;
        color: var(--brand-text);
      }
    }
    .sum {
      margin: 0 4px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    /* สมุดบันทึกรายวัน — เส้นเวลาเป็นพื้นของแถว ไม่ใช่ขอบกล่อง */
    .log {
      --tc: 48px;
      --dot: 10px;
      --gx: 12px;
      --px: 16px;
    }
    .log.easy {
      --tc: 64px;
      --dot: 14px;
      --gx: 18px;
    }
    .log > * + * {
      border-block-start: 0;
    }
    .ev {
      position: relative;
      display: grid;
      grid-template-columns: var(--tc) var(--dot) minmax(0, 1fr) auto;
      align-items: center;
      column-gap: var(--gx);
      padding: 14px var(--px);
      min-block-size: 56px;
      color: inherit;
      text-decoration: none;
    }
    .ev:active {
      background: var(--brand-lighter);
    }
    .ev::before {
      content: '';
      position: absolute;
      inset-block: 0;
      inset-inline-start: calc(var(--px) + var(--tc) + var(--gx) + var(--dot) / 2 - 1px);
      inline-size: 2px;
      background: var(--line);
    }
    .ev:first-child::before {
      inset-block-start: 50%;
    }
    .ev:last-child::before {
      inset-block-end: 50%;
    }
    .ev:only-child::before {
      display: none;
    }
    .pin {
      position: relative;
      inline-size: var(--dot);
      block-size: var(--dot);
      border-radius: 50%;
      background: var(--ok);
      box-shadow: 0 0 0 3px var(--surface);
    }
    .ev:active .pin {
      box-shadow: 0 0 0 3px var(--brand-lighter);
    }
    .pin.plain {
      background: var(--text-muted);
    }
    .log.easy .ev {
      padding-block: 20px;
      min-block-size: 72px;
    }
    .log.easy strong {
      font-size: var(--fs-lg);
    }
    .log.easy .when {
      font-size: var(--fs-md);
    }
    @media (min-width: 768px) {
      .log {
        --tc: 56px;
        --px: 20px;
        --gx: 16px;
      }
      .log.easy {
        --tc: 72px;
      }
    }
    .counts {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding-inline: 4px;
      font-size: var(--fs-xs);
      color: var(--text-muted);
    }
  `,
})
export class OwnerHistory {
  protected readonly i18n = inject(I18n);
  protected readonly store = inject(OwnerHistoryStore);
  protected readonly url = screenUrl;
  protected readonly ranges = RANGES;
  protected readonly kind = KIND;
  protected readonly range = this.store.selection;
  protected readonly caption = computed(() => {
    const b = this.store.boxes().find((x) => x.id === this.store.boxId());
    return b ? this.i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) + b.house_no : '';
  });
  /** รายการที่เซิร์ฟเวอร์กรองตามช่วงมาให้แล้ว */
  protected readonly display = inject(DisplaySettings);
  protected readonly typeFilter = this.store.typeFilter;
  protected readonly types: { v: 'all' | BoxEvent['type'] | 'photo'; label: Tr }[] = [
    { v: 'all', label: { th: 'ทั้งหมด', en: 'All' } },
    { v: 'inspected', label: { th: 'เจ้าหน้าที่ตรวจ', en: 'Officer checks' } },
    { v: 'delivered', label: { th: 'ของมาส่ง', en: 'Parcels' } },
  ];
  protected readonly items = computed(() =>
    this.store.events().filter((e) =>
      this.typeFilter() === 'all'
        ? true
        : this.typeFilter() === 'photo'
          ? e.has_photo === true
          : e.type === this.typeFilter(),
    ),
  );
  protected readonly count = computed(() => {
    const ev = this.items();
    return { inspected: ev.filter((e) => e.type === 'inspected').length, delivered: ev.filter((e) => e.type === 'delivered').length };
  });
  protected readonly summary = computed(() => {
    const c = this.count();
    return this.i18n.t({ th: `ตรวจ ${c.inspected} · ส่งของ ${c.delivered}`, en: `${c.inspected} checks · ${c.delivered} parcels` });
  });
  /** แบ่งหัววัน: วันนี้ / เมื่อวาน / วันที่ */
  protected readonly groups = computed(() => {
    const out: { key: string; label: string; items: BoxEvent[] }[] = [];
    const now = new Date();
    const today = bkkDay(now);
    const yesterday = bkkDay(new Date(now.getTime() - 86_400_000));
    for (const e of this.items()) {
      const key = bkkDay(new Date(e.at));
      let g = out.find((x) => x.key === key);
      if (!g) {
        const label = key === today ? this.i18n.t({ th: 'วันนี้', en: 'Today' }) : key === yesterday ? this.i18n.t({ th: 'เมื่อวาน', en: 'Yesterday' }) : fmtDay(e.at, this.i18n.lang());
        g = { key, label, items: [] };
        out.push(g);
      }
      g.items.push(e);
    }
    return out;
  });
  /** เวลา 24 ชม. (รูปแบบกลาง A8) */
  protected readonly time = fmtTime;
  protected readonly today = bkkDay(new Date());
  protected readonly from = this.store.customFrom;
  protected readonly to = this.store.customTo;
  protected readonly rangeError = signal<Tr | null>(null);

  /** เลือกปุ่มช่วงเวลา — ปุ่มสำเร็จรูปโหลดใหม่ทันที · "เลือกวันที่" รอให้กรอกก่อน */
  protected pick(v: Range): void {
    this.store.selection.set(v);
    this.rangeError.set(null);
    if (v === 'custom') return;
    const days = RANGES.find((r) => r.v === v)!.days;
    void this.store.load(undefined, rangeOf(days));
  }

  protected applyCustom(): void {
    const from = this.from();
    const to = this.to();
    if (from && to && from > to) {
      this.rangeError.set({ th: 'วันที่เริ่มต้องไม่เกินวันที่สิ้นสุด', en: '“From” must not be after “To”' });
      return;
    }
    this.rangeError.set(null);
    void this.store.load(undefined, { ...(from ? { from } : {}), ...(to ? { to } : {}) });
  }

  constructor() {
    // Keep the selected mailbox and date range when returning from an event detail.
    const range = this.store.initialized()
      ? this.store.range()
      : rangeOf(RANGES.find((r) => r.v === this.range())!.days);
    const route = inject(ActivatedRoute);
    // ?type=delivered จากปุ่ม "ของมาส่ง" บนหน้าหลัก (โหมดง่าย)
    const wanted = route.snapshot.queryParamMap.get('type');
    if (wanted === 'inspected' || wanted === 'delivered') this.typeFilter.set(wanted);
    // ?box= จาก push/ลิงก์ของตู้ที่ 2 — ต้องเปิดตู้นั้น ไม่ใช่ตู้แรก
    const wantedBox = route.snapshot.queryParamMap.get('box') ?? undefined;
    void this.store.load(wantedBox, range);
  }

  protected sub(h: BoxEvent): string {
    if (h.type === 'inspected') return `${h.officer?.agency_name ?? ''} · ${h.officer?.display_name ?? ''}`;
    return `${this.i18n.t(h.method === 'code' ? { th: 'ไรเดอร์พิมพ์รหัส', en: 'rider typed the code' } : { th: 'ไรเดอร์สแกน QR', en: 'rider scanned the QR' })}`;
  }

  /** OwnHistory_A: ข้อมูลเพิ่มเติมแบบอ่านรู้เรื่อง (ไม่มีรหัสภายใน) */
  protected tech(h: BoxEvent): string {
    const qr = h.qr_slot === 2
      ? this.i18n.t({ th: 'QR สำรอง', en: 'Backup QR' })
      : this.i18n.t({ th: 'QR หน้าตู้', en: 'Front QR' });
    if (h.type === 'inspected') {
      return [qr, h.has_photo ? this.i18n.t({ th: 'มีรูปยืนยัน', en: 'photo attached' }) : '', clockSec(h.at)].filter((x) => x).join(' · ');
    }
    return [
      this.i18n.t(h.method === 'code' ? { th: 'พิมพ์รหัส', en: 'typed code' } : { th: 'สแกน QR', en: 'QR scan' }),
      clockSec(h.at),
    ].filter((x) => x).join(' · ');
  }

  protected countType(t: BoxEvent['type']): number {
    return this.items().filter((e) => e.type === t).length;
  }

  /** "เมื่อวาน 21:40" สำหรับการ์ดโหมดง่าย — ใช้รูปแบบกลาง (A8) */
  protected whenDay(iso: string): string {
    return fmtDay(iso, this.i18n.lang());
  }
}

/** หยิบเหตุการณ์ตาม ?id= — ไม่เจอ → ลองโหลดของตู้ที่ระบุ (?box=) ก่อน แล้วค่อยกลับหน้าประวัติ */
function useEvent(type: BoxEvent['type']) {
  const store = inject(OwnerHistoryStore);
  const router = inject(Router);
  const event = signal<BoxEvent | null>(null);
  const missing = signal(false);
  return {
    event,
    missing,
    load: async (id: string | undefined, boxId?: string) => {
      if (!id) {
        void router.navigateByUrl(screenUrl('H12'));
        return;
      }
      let e = await store.find(id);
      // เหตุการณ์เก่ากว่าช่วงที่โหลดไว้ หรืออยู่ตู้ที่ 2 → โหลดของตู้นั้นแบบไม่กรองช่วงแล้วหาใหม่
      if (!e && boxId) {
        await store.load(boxId, {});
        e = store.events().find((x) => x.id === id) ?? null;
      }
      if (e && e.type === type) event.set(e);
      else missing.set(true);
    },
  };
}

// ── H12-b · รายละเอียดการตรวจ ─────────────────────────────────

@Component({
  selector: 'app-owner-inspection',
  imports: [PageHeader, PrivatePhoto, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'ประวัติ', en: 'History' })" [title]="i18n.t({ th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer checked' })" [back]="url('H12')" />
    @if (ev.event(); as h) {
      <div class="stack">
        @if (h.has_photo) {
          <section class="card stack photo-card">
            <app-private-photo [src]="'/api/v1/me/inspection-photos/' + h.id" [alt]="i18n.t({ th: 'รูปเจ้าหน้าที่ที่มาตรวจ', en: 'Photo of the inspecting officer' })" />
            <span class="muted small">{{ i18n.t({ th: 'รูปยืนยันตัวเจ้าหน้าที่ · ', en: 'Officer confirmation photo · ' }) }}{{ when(h.at) }}</span>
          </section>
        }
        @if (display.easyMode()) {
          <section class="ok-hero">
            <span class="okc"><app-icon name="check" [size]="28" /></span>
            <div>
              <strong>{{ i18n.t({ th: 'ตรวจผ่านเรียบร้อย', en: 'Checked and passed' }) }}</strong>
              <span class="muted small block">{{ when(h.at) }}</span>
              @if (h.officer?.display_name; as n) { <span class="small block">{{ n }}</span> }
            </div>
          </section>
        } @else {
          <section class="card result-card">
            <div class="result-head">
              <span class="okc compact"><app-icon name="check" [size]="20" /></span>
              <div class="grow">
                <strong>{{ i18n.t({ th: 'ตรวจผ่านเรียบร้อย', en: 'Checked and passed' }) }}</strong>
                <span class="muted small block">{{ when(h.at) }}</span>
              </div>
            </div>
            <dl class="kv">
              <dt>{{ i18n.t({ th: 'เจ้าหน้าที่', en: 'Officer' }) }}</dt><dd>{{ h.officer?.display_name || '—' }}</dd>
              <dt>{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}</dt><dd>{{ h.officer?.agency_name || '—' }}</dd>
            </dl>
          </section>
        }
        @if (!h.has_photo) {
          <p class="muted small">{{ i18n.t({ th: 'ไม่มีรูปยืนยันสำหรับการตรวจนี้ ผลตรวจยังใช้ได้ตามปกติ', en: 'No photo for this check. The result is still valid.' }) }}</p>
        }
        <p class="muted small foot">
          <span class="easy-hide">{{ i18n.t({ th: 'ตู้อ่าน QR ประจำตัวเจ้าหน้าที่ได้ → ตรวจผ่าน · เห็นเฉพาะคุณและผู้ดูแลระบบ · ', en: 'Box read the officer’s personal QR → passed · Visible only to you and the admin · ' }) }}</span>{{ i18n.t({ th: 'รูปลบเองใน 30 วัน', en: 'Photos are deleted after 30 days' }) }}
        </p>
      </div>
    } @else if (ev.missing()) {
      <p class="card muted" role="status">{{ i18n.t({ th: 'ไม่พบรายการนี้ อาจถูกลบหรือเก่ากว่าที่เก็บไว้ — กลับไปที่ประวัติได้เลย', en: 'This entry was not found. It may be older than what we keep — go back to History.' }) }}</p>
    }
  `,
  styles: `
    .ok-hero {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 20px;
      border-radius: var(--radius-lg);
      background: var(--ok-bg);
      color: var(--ok);
      strong { font-size: var(--fs-md); }
    }
    .photo-card {
      padding: 12px;
      gap: 8px;
    }
    .foot {
      order: 2;
    }
    /* จอแคบ: ตอบก่อนว่า "ผ่านไหม" แล้วค่อยเลื่อนไปดูรูป */
    @media (max-width: 767px) {
      .photo-card {
        order: 1;
      }
    }
    .okc {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 48px;
      block-size: 48px;
      border-radius: 50%;
      background: var(--ok);
      color: var(--surface);
    }
    .okc.compact {
      inline-size: 36px;
      block-size: 36px;
    }
    .result-card {
      padding: 16px;
    }
    .result-head {
      display: flex;
      align-items: center;
      gap: 12px;
      padding-block-end: 12px;
      margin-block-end: 12px;
      border-block-end: 1px solid var(--line);
    }
    .result-head strong {
      font-size: var(--fs-base);
    }
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
  `,
})
export class OwnerInspection {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly display = inject(DisplaySettings);
  readonly id = input<string>();
  readonly box = input<string>();
  protected readonly ev = useEvent('inspected');

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.ev.load(id, this.box()));
    });
  }

  protected when(iso: string): string {
    return dateTime(iso, this.i18n.lang());
  }

  protected exact(iso: string): string {
    return clockSec(iso);
  }
}

// ── H12-c · รายละเอียดของมาส่ง ─────────────────────────────────

@Component({
  selector: 'app-owner-delivery',
  imports: [PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'ประวัติ', en: 'History' })" [title]="i18n.t({ th: 'มีของมาส่ง', en: 'Parcel delivered' })" [back]="url('H12')" />
    @if (ev.event(); as h) {
      <div class="stack">
        @if (display.easyMode()) {
          <section class="ok-hero info">
            <span class="okc"><app-icon name="box" [size]="28" /></span>
            <div>
              <strong>{{ i18n.t({ th: 'มีของมาส่งที่ตู้', en: 'A parcel arrived' }) }}</strong>
              <span class="muted small block">{{ when(h.at) }}</span>
            </div>
          </section>
        } @else {
          <section class="card result-card">
            <div class="result-head">
              <span class="okc compact"><app-icon name="box" [size]="20" /></span>
              <div class="grow">
                <strong>{{ i18n.t({ th: 'มีของมาส่งที่ตู้', en: 'A parcel arrived' }) }}</strong>
                <span class="muted small block">{{ when(h.at) }}</span>
              </div>
              <span class="chip">{{ i18n.t({ th: 'แจ้งแล้ว', en: 'Delivered' }) }}</span>
            </div>
            <dl class="kv">
              <dt>{{ i18n.t({ th: 'แจ้งโดย', en: 'Reported by' }) }}</dt><dd>{{ i18n.t({ th: 'ไรเดอร์', en: 'Rider' }) }}</dd>
            </dl>
          </section>
        }
        <p class="muted small">{{ i18n.t({ th: 'ไม่เก็บข้อมูลตัวตนไรเดอร์ · ไม่ได้สั่งของหรือไม่มีของในตู้ แจ้งผู้ดูแลได้ บันทึกนี้แก้ไม่ได้', en: 'No rider identity is stored. Not expecting a parcel, or the box is empty? Tell the admin; this log cannot be edited.' }) }}</p>
      </div>
    } @else if (ev.missing()) {
      <p class="card muted" role="status">{{ i18n.t({ th: 'ไม่พบรายการนี้ อาจถูกลบหรือเก่ากว่าที่เก็บไว้ — กลับไปที่ประวัติได้เลย', en: 'This entry was not found. It may be older than what we keep — go back to History.' }) }}</p>
    }
  `,
  styles: `
    .ok-hero {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 18px;
      border-radius: var(--radius-lg);
      background: var(--bg);
      strong { font-size: var(--fs-md); }
    }
    .okc {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 48px;
      block-size: 48px;
      border-radius: 50%;
      background: var(--action-bg);
      color: var(--action-fg);
    }
    .okc.compact {
      inline-size: 36px;
      block-size: 36px;
    }
    .result-card {
      padding: 16px;
    }
    .result-head {
      display: flex;
      align-items: center;
      gap: 12px;
      padding-block-end: 12px;
      margin-block-end: 12px;
      border-block-end: 1px solid var(--line);
    }
    .result-head strong {
      font-size: var(--fs-base);
    }
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
  `,
})
export class OwnerDelivery {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly display = inject(DisplaySettings);
  readonly id = input<string>();
  readonly box = input<string>();
  protected readonly ev = useEvent('delivered');

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.ev.load(id, this.box()));
    });
  }

  protected when(iso: string): string {
    return dateTime(iso, this.i18n.lang());
  }

  protected exact(iso: string): string {
    return clockSec(iso);
  }
}

// ── H12-d · ตู้ไม่ออนไลน์ (เปิดจากแจ้งเตือน · ตามแคนวาสดีไซน์ OwnOffline) ────────────

@Component({
  selector: 'app-owner-offline',
  imports: [PageHeader, RouterLink, Icon, LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'ตู้ไม่ออนไลน์', en: 'Mailbox offline' })" [back]="url('H12')" />
    <div class="stack grow">
      @if (failed()) {
        <app-load-error (retry)="load()" />
      } @else {
      @if (display.easyMode()) {
        <!-- OwnOffline_E: ข้อความใหญ่ + เช็กสั้น ๆ -->
        <section class="easy-warn">
          <strong>{{ i18n.t({ th: 'ตู้ติดต่อไม่ได้', en: 'The mailbox is offline' }) }}</strong>
          <span>{{ i18n.t({ th: 'ตอนนี้ตรวจตู้และรับของไม่ได้ แต่ปุ่ม SOS ยังใช้ได้ตามปกติ', en: 'Checks and parcels cannot be recorded now, but SOS still works' }) }}</span>
        </section>
        <section class="card easy-check">
          <strong>{{ i18n.t({ th: 'ลองดูก่อน', en: 'Try this first' }) }}</strong>
          <span>{{ i18n.t({ th: 'ไฟตู้ติดอยู่ไหม', en: 'Is the box powered on?' }) }}</span>
          <span>{{ i18n.t({ th: 'Wi-Fi ที่บ้านใช้ได้ไหม', en: 'Is your home Wi-Fi working?' }) }}</span>
        </section>
      } @else {
        <section class="hero-warn">
          <span class="circ"><app-icon name="wifi" [size]="30" /></span>
          <strong>{{ headline() }}</strong>
          <span>{{ i18n.t({ th: 'ระหว่างนี้ตรวจตู้และรับของไม่ได้ SOS ยังใช้ได้ตามปกติ', en: 'Until it is back, inspections and parcels cannot be recorded. SOS still works.' }) }}</span>
        </section>
        <section class="card stack easy-hide">
          <strong>{{ i18n.t({ th: 'ลองเช็กตามนี้ก่อน', en: 'Try these first' }) }}</strong>
          <ol class="steps">
            <li><span class="n">1</span><span><strong>{{ i18n.t({ th: 'ตรวจไฟของตู้', en: 'Check the box power' }) }}</strong><small>{{ i18n.t({ th: 'มีคนถอดปลั๊กหรือปิดสวิตช์หรือเปล่า', en: 'Was it unplugged or switched off?' }) }}</small></span></li>
            <li><span class="n">2</span><span><strong>{{ i18n.t({ th: 'ตรวจ Wi-Fi บ้าน', en: 'Check your home Wi-Fi' }) }}</strong><small>{{ i18n.t({ th: 'ลองรีสตาร์ตเราเตอร์ ตู้ต่อได้เฉพาะ 2.4 GHz', en: 'Restart the router — the box only works on 2.4 GHz' }) }}</small></span></li>
            <li><span class="n">3</span><span><strong>{{ i18n.t({ th: 'รอสักครู่', en: 'Wait a little' }) }}</strong><small>{{ i18n.t({ th: 'แผงโซลาร์ต้องได้รับแดดในตอนกลางวัน', en: 'The solar panel needs daylight' }) }}</small></span></li>
          </ol>
        </section>
      }
      <section class="card stack wifi" [class.big]="display.easyMode()">
        <strong class="wifi-title">{{ i18n.t({ th: 'เปลี่ยนเราเตอร์หรือรหัส Wi-Fi', en: 'New router or Wi-Fi password?' }) }}</strong>
        <ol class="steps">
          @for (s of wifiSteps(); track $index; let i = $index) {
            <li><span class="n">{{ i + 1 }}</span><span><strong>{{ i18n.t(s.title) }}</strong><small>{{ i18n.t(s.sub) }}</small></span></li>
          }
        </ol>
      </section>
      <section class="card last">
        <span class="muted small">{{ i18n.t({ th: 'ติดต่อล่าสุด', en: 'Last contact' }) }}</span>
        <strong>{{ lastText() }}</strong>
      </section>
      <div class="stack push-end">
        <p class="muted small help">{{ i18n.t({ th: 'ทำแล้วยังไม่ได้ ให้ช่างช่วย', en: 'Still not working? A technician can help.' }) }}</p>
        <a class="btn" [routerLink]="url('H13-c')" [queryParams]="box() ? { box: box()!.id } : null">{{ i18n.t({ th: 'แจ้งช่างมาดู', en: 'Ask a technician' }) }}</a>
      </div>
      }
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
    }
    .hero-warn {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      text-align: center;
      padding: 20px;
      border-radius: var(--radius-lg);
      background: var(--ib-warn-bg);
      color: var(--ib-warn-fg);
    }
    .circ {
      display: grid;
      place-items: center;
      inline-size: 64px;
      block-size: 64px;
      border-radius: 50%;
      background: var(--warn);
      color: var(--surface);
    }
    .hero-warn strong {
      font-size: var(--fs-lg);
      line-height: 1.35;
    }
    .easy-warn {
      display: flex;
      flex-direction: column;
      gap: 8px;
      text-align: center;
      padding: 26px 20px;
      border-radius: var(--radius);
      background: var(--ib-warn-bg);
      color: var(--ib-warn-fg);
      strong { font-size: var(--fs-xl); line-height: 1.3; }
      span { font-size: var(--fs-md); line-height: 1.5; }
    }
    .easy-check {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: var(--fs-md);
      line-height: 1.55;
      strong { font-size: var(--fs-lg); }
    }
    .cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px;
      border-radius: var(--radius-sm);
      background: var(--surface);
      box-shadow: var(--shadow);
    }
    .label { font-size: var(--fs-xs); color: var(--text-muted); }
    .adv-cause ol { margin: 6px 0 0; padding-inline-start: 20px; font-size: var(--fs-sm); line-height: 1.7; }
    .steps {
      margin: 0;
      padding: 0;
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .steps li {
      display: flex;
      gap: 12px;
      align-items: flex-start;
    }
    .steps .n {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 28px;
      block-size: 28px;
      border-radius: 50%;
      background: var(--ib-bg);
      color: var(--ib-fg);
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
    }
    .steps strong,
    .steps small {
      display: block;
      overflow-wrap: anywhere;
    }
    .steps small {
      color: var(--text-muted);
    }
    .wifi-title {
      font-size: var(--fs-base);
    }
    .wifi.big {
      .wifi-title { font-size: var(--fs-lg); }
      .steps li strong { font-size: var(--fs-md); }
      .steps small { font-size: var(--fs-base); }
      .steps .n { inline-size: 40px; block-size: 40px; font-size: var(--fs-md); }
    }
    .help {
      margin: 0;
      text-align: center;
    }
    .last {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
  `,
})
export class OwnerOffline {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(OwnerApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly url = screenUrl;
  protected readonly box = signal<BoxDetail | null>(null);
  protected readonly failed = signal(false);

  protected readonly headline = computed(() => {
    const b = this.box();
    const name = b?.name ?? this.i18n.t({ th: 'ตู้', en: 'The mailbox' });
    const m = b?.last_seen_at ? Math.max(1, Math.round((Date.now() - new Date(b.last_seen_at).getTime()) / 60000)) : null;
    return m === null
      ? this.i18n.t({ th: name + 'ยังไม่เคยติดต่อมา', en: name + ' has not connected yet' })
      : this.i18n.t({ th: name + 'ไม่ติดต่อมา ' + m + ' นาที', en: name + ' last connected ' + m + ' min ago' });
  });

  protected readonly lastText = computed(() => {
    const b = this.box();
    if (!b?.last_seen_at) return '—';
    return fmtWhen(b.last_seen_at, this.i18n.lang());
  });

  protected exact(iso: string): string {
    return clockSec(iso);
  }

  /** ตั้ง Wi-Fi ใหม่ด้วยตัวเอง — ตู้ที่เปิดเครื่องแล้วต่อ Wi-Fi เดิมไม่ได้จะปล่อย Wi-Fi ของตัวเอง 10 นาที */
  protected readonly wifiSteps = computed<{ title: Tr; sub: Tr }[]>(() => {
    const ap = this.box()?.wifi_reset.ap_name ?? 'MAILBOX-xxxxxx';
    return [
      { title: { th: 'ถอดไฟตู้ แล้วเสียบใหม่', en: 'Unplug the box, then plug it back in' }, sub: { th: 'ตู้จะเริ่มทำงานใหม่', en: 'The box restarts' } },
      { title: { th: `รอ Wi-Fi ชื่อ ${ap}`, en: `Wait for the Wi-Fi “${ap}”` }, sub: { th: 'ดูในรายการ Wi-Fi ของมือถือ อาจใช้เวลาประมาณ 1 นาที', en: 'Watch the Wi-Fi list on your phone. It can take about a minute.' } },
      { title: { th: 'ต่อมือถือ แล้วเลือก Wi-Fi ใหม่', en: 'Connect your phone and pick the new Wi-Fi' }, sub: { th: 'ถ้าหน้าตั้งค่าไม่ขึ้นเอง เปิด 192.168.4.1 · ใช้ 2.4 GHz · ทำภายใน 10 นาที', en: 'If the setup page does not open, go to 192.168.4.1 · 2.4 GHz only · within 10 minutes' } },
    ];
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      const list = await this.api.boxes();
      const wanted = this.route.snapshot.queryParamMap.get('box');
      const id = list.find((x) => x.id === wanted)?.id ?? list[0]?.id;
      this.box.set(id ? await this.api.box(id) : null);
    } catch {
      this.failed.set(true);
    }
  }
}

// ── H12-e · เลือกช่วงวันที่ — ใช้ปุ่มช่วงเวลาในหน้า H12 แทน ──────────

@Component({
  selector: 'app-owner-range',
  template: '',
})
export class OwnerRange {
  constructor() {
    void inject(Router).navigateByUrl(screenUrl('H12'), { replaceUrl: true });
  }
}



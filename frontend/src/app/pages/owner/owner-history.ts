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
  readonly typeFilter = signal<'all' | BoxEvent['type'] | 'photo' | 'mailbox'>('all');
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
      <!-- แท็บประเภทตามต้นแบบ H12: ทั้งหมด / การตรวจ / ส่งของ / ตู้ -->
      <div class="segfull" role="group" [attr.aria-label]="i18n.t({ th: 'ประเภท', en: 'Type' })">
        @for (t of types; track t.v) {
          <button type="button" [class.on]="typeFilter() === t.v" [attr.aria-pressed]="typeFilter() === t.v" (click)="typeFilter.set(t.v)">
            {{ i18n.t(t.label) }}
          </button>
        }
      </div>
      <button type="button" class="range-row" (click)="openRange()">
        <app-icon name="sliders" [size]="18" />
        <span class="grow">{{ rangeLabel() }}</span>
        <app-icon class="chev" name="chevronRight" [size]="16" />
      </button>
      <span class="sr-only" role="status">{{ items().length ? summary() : '' }}</span>

      @for (g of groups(); track g.key) {
        <div class="m-section">{{ g.label }}</div>
        <ul class="ios-group loglist list-none m-0 p-0">
          @for (h of g.items; track h.id) {
            @let k = kind[h.type];
            <li>
              <a class="row" [routerLink]="url(k.detail)" [queryParams]="{ id: h.id, box: store.boxId() }">
                @if (h.type === 'inspected') {
                  <span class="status-ico done" aria-hidden="true"><app-icon name="check" [size]="13" /></span>
                } @else {
                  <span class="ico" aria-hidden="true"><app-icon name="box" [size]="18" /></span>
                }
                <span class="grow">
                  <b class="font-strong!">{{ i18n.t(k.title) }}</b>
                  <span class="sub">{{ sub(h) }}</span>
                </span>
                <time class="val" [attr.datetime]="h.at">{{ time(h.at) }}</time>
                <app-icon class="chev" name="chevronRight" [size]="16" />
              </a>
            </li>
          }
        </ul>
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
      <p class="m-foot">{{ i18n.t({ th: 'แพ็กฟรีเก็บประวัติ 30 วัน', en: 'Free plan keeps 30 days of history' }) }}</p>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .range-row {
      display: flex;
      align-items: center;
      gap: 10px;
      inline-size: 100%;
      min-block-size: 48px;
      padding: 10px 16px;
      border: 0;
      border-radius: 16px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-sm);
      box-shadow: var(--shadow);
      cursor: pointer;
      text-align: start;
    }
    .range-row:active {
      transform: scale(0.99);
    }
    .range-row .chev {
      color: var(--ui-placeholder, var(--text-muted));
    }
    .chev {
      flex: none;
      color: var(--text-muted);
    }
    .loglist .row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 56px;
      padding: 10px 16px;
      color: inherit;
      text-decoration: none;
    }
    .loglist .row .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .loglist .row .sub {
      display: block;
      margin-block-start: 1px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .loglist .row .val {
      flex: none;
      font-size: var(--fs-sm);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .loglist li + li {
      border-block-start: 1px solid var(--ui-edge-soft, var(--line));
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
  protected readonly types: { v: 'all' | BoxEvent['type'] | 'mailbox'; label: Tr }[] = [
    { v: 'all', label: { th: 'ทั้งหมด', en: 'All' } },
    { v: 'inspected', label: { th: 'การตรวจ', en: 'Checks' } },
    { v: 'delivered', label: { th: 'ส่งของ', en: 'Deliveries' } },
    { v: 'mailbox', label: { th: 'ตู้', en: 'Mailbox' } },
  ];
  protected readonly items = computed(() =>
    this.store.events().filter((e) => {
      const f = this.typeFilter();
      if (f === 'all') return true;
      // "ตู้" = เหตุการณ์ของตู้ (ออฟไลน์/เปิด-ปิดบริการ) — API ยังไม่มีข้อมูลชนิดนี้ → แสดงว่างไว้ก่อน
      if (f === 'mailbox') return false;
      if (f === 'photo') return e.has_photo === true;
      return e.type === f;
    }),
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

  /** เปิดหน้า H12-e เลือกช่วงวันที่ */
  protected openRange(): void {
    void this.router.navigateByUrl(screenUrl('H12-e'));
  }

  /** ข้อความช่วงวันที่ปัจจุบันบนแถบเลือกช่วง */
  protected rangeLabel(): string {
    const sel = this.range();
    const r = RANGES.find((x) => x.v === sel);
    if (sel === 'custom') {
      const from = this.store.range().from;
      const to = this.store.range().to;
      if (from && to) return `${fmtDay(from, this.i18n.lang())} – ${fmtDay(to, this.i18n.lang())}`;
      if (from) return `${this.i18n.t({ th: 'ตั้งแต่ ', en: 'From ' })}${fmtDay(from, this.i18n.lang())}`;
      if (to) return `${this.i18n.t({ th: 'ถึง ', en: 'To ' })}${fmtDay(to, this.i18n.lang())}`;
      return this.i18n.t({ th: 'เลือกช่วงวันที่', en: 'Pick a date range' });
    }
    if (sel === '7d') return this.i18n.t({ th: '7 วันล่าสุด', en: 'Last 7 days' });
    if (sel === '30d') return this.i18n.t({ th: '30 วันล่าสุด', en: 'Last 30 days' });
    return this.i18n.t(r?.label ?? { th: 'ทั้งหมด', en: 'All time' });
  }

  private readonly router = inject(Router);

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
        <section class="card result-card">
          <div class="result-head">
            <span class="okc"><app-icon name="check" [size]="24" /></span>
            <div class="grow">
              <strong>{{ i18n.t({ th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer checked' }) }}</strong>
              <span class="muted small block">{{ when(h.at) }}</span>
            </div>
            <span class="chip ok">{{ i18n.t({ th: 'ผ่าน', en: 'Passed' }) }}</span>
          </div>
          <ul class="ios-group detail-list list-none m-0 p-0">
            <li class="row">
              <span class="grow">{{ i18n.t({ th: 'เจ้าหน้าที่', en: 'Officer' }) }}<span class="sub">{{ h.officer?.display_name || '—' }}</span></span>
            </li>
            <li class="row">
              <span class="grow">{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}<span class="sub">{{ h.officer?.agency_name || '—' }}</span></span>
            </li>
            <li class="row">
              <span class="grow">{{ i18n.t({ th: 'เวลาที่ตรวจ', en: 'Checked at' }) }}<span class="sub">{{ when(h.at) }}</span></span>
            </li>
          </ul>
        </section>
        <div class="m-section">{{ i18n.t({ th: 'ขั้นตอน', en: 'Steps' }) }}</div>
        <ul class="ios-group detail-list list-none m-0 p-0">
          <li class="row">
            <span class="status-ico done" aria-hidden="true"><app-icon name="check" [size]="13" /></span>
            <span class="grow">{{ i18n.t({ th: 'ตู้อ่าน QR ประจำตัวผ่าน', en: 'Box read the badge QR' }) }}<span class="sub">{{ when(h.at) }}</span></span>
          </li>
        </ul>
        <div class="m-section">{{ i18n.t({ th: 'ภาพจากกล้องตู้', en: 'Photo from the mailbox' }) }}</div>
        @if (h.has_photo) {
          <section class="card stack photo-card">
            <app-private-photo [src]="'/api/v1/me/inspection-photos/' + h.id" [alt]="i18n.t({ th: 'รูปเจ้าหน้าที่ที่มาตรวจ', en: 'Photo of the inspecting officer' })" />
            <span class="muted small">{{ i18n.t({ th: 'ภาพหน้าตู้หลังตรวจ · เห็นเฉพาะคุณและผู้ดูแลระบบ · เก็บ 30 วัน', en: 'Photo after the check · visible only to you and the admin · kept 30 days' }) }}</span>
          </section>
        } @else {
          <p class="muted small">{{ i18n.t({ th: 'ไม่มีรูปยืนยันสำหรับการตรวจนี้ ผลตรวจยังใช้ได้ตามปกติ', en: 'No photo for this check. The result is still valid.' }) }}</p>
        }
      </div>
    } @else if (ev.missing()) {
      <p class="card muted" role="status">{{ i18n.t({ th: 'ไม่พบรายการนี้ อาจถูกลบหรือเก่ากว่าที่เก็บไว้ — กลับไปที่ประวัติได้เลย', en: 'This entry was not found. It may be older than what we keep — go back to History.' }) }}</p>
    }
  `,
  styles: `
    /* จอคอม: คอลัมน์เดียวกว้างพอดีรูป ไม่ให้การ์ดยืดจนเหลือที่ว่างข้างรูป */
    :host {
      display: block;
      inline-size: 100%;
      max-inline-size: 560px;
      margin-inline: auto;
    }
    .photo-card {
      padding: 12px;
      gap: 8px;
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
    .detail-list .row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 52px;
      padding: 10px 16px;
    }
    .detail-list li + li {
      border-block-start: 1px solid var(--ui-edge-soft, var(--line));
    }
    .detail-list .row .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .detail-list .row .sub {
      display: block;
      margin-block-start: 2px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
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
        <section class="card result-card">
          <div class="result-head">
            <span class="okc"><app-icon name="box" [size]="22" /></span>
            <div class="grow">
              <strong>{{ i18n.t({ th: 'ไรเดอร์แจ้งส่งของ', en: 'Delivery notice' }) }}</strong>
              <span class="muted small block">{{ when(h.at) }}</span>
            </div>
          </div>
          <ul class="ios-group detail-list list-none m-0 p-0">
            <li class="row">
              <span class="grow">{{ i18n.t({ th: 'แจ้งผ่าน', en: 'Reported via' }) }}<span class="sub">{{ h.method === 'code' ? i18n.t({ th: 'พิมพ์รหัสใต้ QR หน้าตู้', en: 'Typed the code below the QR' }) : i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scanned the mailbox QR' }) }}</span></span>
            </li>
            @if (h.message) {
              <li class="row">
                <span class="grow">{{ i18n.t({ th: 'ข้อความถึงเจ้าของ', en: 'Message to the owner' }) }}<span class="sub msg-text" data-testid="delivery-message">{{ h.message }}</span></span>
              </li>
            }
            <li class="row">
              <span class="grow">{{ i18n.t({ th: 'ผู้แจ้ง', en: 'Reported by' }) }}<span class="sub">{{ i18n.t({ th: 'ไรเดอร์ · ไม่เก็บข้อมูลตัวตนไรเดอร์', en: 'Rider · no rider identity is stored' }) }}</span></span>
            </li>
          </ul>
        </section>
        <p class="m-foot">{{ i18n.t({ th: 'ระบบแค่แจ้งว่ามีคนบอกว่าส่งของ ไม่ได้ยืนยันว่าของอยู่ในตู้ · ไม่ได้สั่งของหรือไม่มีของในตู้ แจ้งผู้ดูแลได้ บันทึกนี้แก้ไม่ได้', en: 'This only records that a rider said they delivered — it does not confirm a parcel is in the box. Not expecting one? Tell the admin; this log cannot be edited.' }) }}</p>
      </div>
    } @else if (ev.missing()) {
      <p class="card muted" role="status">{{ i18n.t({ th: 'ไม่พบรายการนี้ อาจถูกลบหรือเก่ากว่าที่เก็บไว้ — กลับไปที่ประวัติได้เลย', en: 'This entry was not found. It may be older than what we keep — go back to History.' }) }}</p>
    }
  `,
  styles: `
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
    .detail-list .row {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 52px;
      padding: 10px 16px;
    }
    .detail-list li + li {
      border-block-start: 1px solid var(--ui-edge-soft, var(--line));
    }
    .detail-list .row .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .detail-list .row .sub {
      display: block;
      margin-block-start: 2px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .detail-list .row .msg-text {
      margin-block-start: 4px;
      font-size: var(--fs-base);
      color: var(--text);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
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
        <div class="easy-only stack">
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
        </div>
        <div class="easy-hide stack">
        <section class="hero-warn">
          <span class="circ"><app-icon name="wifi" [size]="30" /></span>
          <strong>{{ headline() }}</strong>
          <span>{{ i18n.t({ th: 'ระหว่างนี้ตรวจตู้และรับของไม่ได้ SOS ยังใช้ได้ตามปกติ', en: 'Until it is back, inspections and parcels cannot be recorded. SOS still works.' }) }}</span>
        </section>
        <section class="card stack">
          <strong>{{ i18n.t({ th: 'ลองเช็กตามนี้ก่อน', en: 'Try these first' }) }}</strong>
          <ol class="steps">
            <li><span class="n">1</span><span><strong>{{ i18n.t({ th: 'ตรวจไฟของตู้', en: 'Check the box power' }) }}</strong><small>{{ i18n.t({ th: 'มีคนถอดปลั๊กหรือปิดสวิตช์หรือเปล่า', en: 'Was it unplugged or switched off?' }) }}</small></span></li>
            <li><span class="n">2</span><span><strong>{{ i18n.t({ th: 'ตรวจ Wi-Fi บ้าน', en: 'Check your home Wi-Fi' }) }}</strong><small>{{ i18n.t({ th: 'ลองรีสตาร์ตเราเตอร์ ตู้ต่อได้เฉพาะ 2.4 GHz', en: 'Restart the router — the box only works on 2.4 GHz' }) }}</small></span></li>
            <li><span class="n">3</span><span><strong>{{ i18n.t({ th: 'รอสักครู่', en: 'Wait a little' }) }}</strong><small>{{ i18n.t({ th: 'แผงโซลาร์ต้องได้รับแดดในตอนกลางวัน', en: 'The solar panel needs daylight' }) }}</small></span></li>
          </ol>
        </section>
        </div>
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

// ── H12-e · เลือกช่วงวันที่ (ปฏิทินเต็มจอ ตามต้นแบบ) ─────────────

type Preset = 'today' | '7d' | '30d';

const DAY_MS = 86_400_000;

/** YYYY-MM-DD → Date (เที่ยงวัน UTC = วันเดียวกันตามเวลาไทย) */
const utcDay = (ymd: string): Date => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1, 12));
};
const addDays = (ymd: string, days: number): string => bkkDay(new Date(utcDay(ymd).getTime() + days * DAY_MS));
const ymdOf = (d: Date): string => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

@Component({
  selector: 'app-owner-range',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rangepage">
      <header class="topbar">
        <button type="button" class="tbtn" (click)="close()">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
        <h1>{{ i18n.t({ th: 'เลือกช่วงวันที่', en: 'Pick a date range' }) }}</h1>
        <button type="button" class="tbtn strong" [disabled]="!canApply()" (click)="apply()">{{ i18n.t({ th: 'ตกลง', en: 'Done' }) }}</button>
      </header>
      <div class="presets">
        @for (p of presets; track p.v) {
          <button type="button" class="chip-btn" [class.on]="preset() === p.v" (click)="pickPreset(p.v)">{{ i18n.t(p.label) }}</button>
        }
      </div>
      <section class="card cal-card">
        <div class="month-row">
          <button type="button" class="nav" [attr.aria-label]="i18n.t({ th: 'เดือนก่อน', en: 'Previous month' })" (click)="moveMonth(-1)">
            <app-icon name="chevronLeft" [size]="20" />
          </button>
          <strong>{{ monthLabel() }}</strong>
          <button type="button" class="nav" [disabled]="!canNext()" [attr.aria-label]="i18n.t({ th: 'เดือนถัดไป', en: 'Next month' })" (click)="moveMonth(1)">
            <app-icon name="chevronRight" [size]="20" />
          </button>
        </div>
        <div class="cal">
          @for (h of heads; track h) {
            <span class="h">{{ i18n.t(h) }}</span>
          }
          @for (b of blanks(); track $index) {
            <span></span>
          }
          @for (d of cells(); track d.date) {
            <button
              type="button"
              [class]="d.cls"
              [disabled]="d.disabled"
              [attr.aria-label]="d.date"
              [attr.aria-pressed]="d.date === from() || d.date === to()"
              (click)="tap(d.date)"
            >{{ d.n }}</button>
          }
        </div>
      </section>
      <p class="m-foot">{{ i18n.t({ th: 'ย้อนได้ไม่เกิน 30 วันตามแพ็กฟรี', en: 'Free plan keeps 30 days of history' }) }}</p>
    </div>
  `,
  styles: `
    :host {
      display: block;
      background: var(--bg);
      min-block-size: 100dvh;
    }
    .rangepage {
      max-inline-size: 560px;
      margin-inline: auto;
      padding: calc(16px + env(safe-area-inset-top)) 20px calc(24px + env(safe-area-inset-bottom));
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .topbar {
      display: grid;
      grid-template-columns: 72px 1fr 72px;
      align-items: center;
      gap: 8px;
    }
    .topbar h1 {
      margin: 0;
      text-align: center;
      font-size: var(--fs-md);
      font-weight: 600;
    }
    .tbtn {
      min-block-size: 44px;
      border: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: var(--fs-base);
      cursor: pointer;
      text-align: start;
    }
    .tbtn.strong {
      font-weight: 600;
      text-align: end;
    }
    .tbtn:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .presets {
      display: flex;
      gap: 8px;
      justify-content: center;
    }
    .chip-btn {
      min-block-size: 40px;
      padding-inline: 16px;
      border: 0;
      border-radius: 999px;
      background: var(--ui-b300);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-sm);
      font-weight: 500;
      cursor: pointer;
    }
    .chip-btn.on {
      background: var(--ui-primary);
      color: var(--ui-primary-ink);
    }
    .cal-card {
      padding: 16px;
      display: grid;
      gap: 12px;
    }
    .month-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .month-row strong {
      font-size: var(--fs-base);
      font-weight: 600;
    }
    .nav {
      inline-size: 40px;
      block-size: 40px;
      border: 0;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: transparent;
      color: var(--text);
      cursor: pointer;
    }
    .nav:disabled {
      opacity: 0.3;
      cursor: default;
    }
    .cal {
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 4px;
      text-align: center;
      font-size: var(--fs-sm);
    }
    .cal > span,
    .cal > button {
      block-size: 40px;
      display: grid;
      place-items: center;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-variant-numeric: tabular-nums;
    }
    .cal > button {
      cursor: pointer;
    }
    .cal > button:disabled {
      color: var(--ui-placeholder, var(--text-muted));
      cursor: default;
      opacity: 0.55;
    }
    .cal > .h {
      block-size: 24px;
      font-size: var(--fs-xs);
      color: var(--text-muted);
    }
    .cal > .in {
      background: color-mix(in srgb, var(--ui-ink, var(--text)) 8%, transparent);
      border-radius: 0;
    }
    .cal > .edge {
      background: var(--ui-primary);
      color: var(--ui-primary-ink);
    }
  `,
})
export class OwnerRange {
  protected readonly i18n = inject(I18n);
  private readonly store = inject(OwnerHistoryStore);
  private readonly router = inject(Router);
  protected readonly heads: Tr[] = [
    { th: 'จ', en: 'Mo' },
    { th: 'อ', en: 'Tu' },
    { th: 'พ', en: 'We' },
    { th: 'พฤ', en: 'Th' },
    { th: 'ศ', en: 'Fr' },
    { th: 'ส', en: 'Sa' },
    { th: 'อา', en: 'Su' },
  ];
  protected readonly presets: { v: Preset; label: Tr }[] = [
    { v: 'today', label: { th: 'วันนี้', en: 'Today' } },
    { v: '7d', label: { th: '7 วัน', en: '7 days' } },
    { v: '30d', label: { th: '30 วัน', en: '30 days' } },
  ];
  protected readonly today = bkkDay();
  protected readonly minDay = addDays(this.today, -30);
  protected readonly from = signal(this.initialFrom());
  protected readonly to = signal(this.initialTo());
  protected readonly preset = signal<Preset | null>(this.initialPreset());
  private readonly cursor = signal(this.initialCursor());

  private initialFrom(): string {
    const r = this.store.range();
    if (r.from) return r.from;
    const sel = this.store.selection();
    if (sel === 'today') return this.today;
    if (sel === '7d') return addDays(this.today, -6);
    if (sel === '30d') return addDays(this.today, -29);
    return '';
  }

  private initialTo(): string {
    const r = this.store.range();
    if (r.to) return r.to;
    const sel = this.store.selection();
    return sel === 'today' || sel === '7d' || sel === '30d' ? this.today : '';
  }

  private initialPreset(): Preset | null {
    const sel = this.store.selection();
    return sel === 'today' || sel === '7d' || sel === '30d' ? sel : null;
  }

  private initialCursor(): { y: number; m: number } {
    const seed = this.initialFrom() || this.today;
    const d = utcDay(seed);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
  }

  protected monthLabel(): string {
    const c = this.cursor();
    return new Intl.DateTimeFormat(this.i18n.lang() === 'th' ? 'th-TH' : 'en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(c.y, c.m, 15)));
  }

  protected canNext(): boolean {
    const c = this.cursor();
    const t = utcDay(this.today);
    return c.y < t.getUTCFullYear() || (c.y === t.getUTCFullYear() && c.m < t.getUTCMonth());
  }

  protected moveMonth(delta: number): void {
    if (delta > 0 && !this.canNext()) return;
    this.cursor.update((c) => {
      const d = new Date(Date.UTC(c.y, c.m + delta, 1));
      return { y: d.getUTCFullYear(), m: d.getUTCMonth() };
    });
  }

  protected blanks(): number[] {
    const c = this.cursor();
    const firstDow = new Date(Date.UTC(c.y, c.m, 1)).getUTCDay(); // 0 = Sun
    const lead = (firstDow + 6) % 7; // Monday first
    return Array.from({ length: lead }, (_, i) => i);
  }

  protected cells(): { date: string; n: number; cls: string; disabled: boolean }[] {
    const c = this.cursor();
    const total = new Date(Date.UTC(c.y, c.m + 1, 0)).getUTCDate();
    const from = this.from();
    const to = this.to();
    return Array.from({ length: total }, (_, i) => {
      const n = i + 1;
      const date = ymdOf(new Date(Date.UTC(c.y, c.m, n, 12)));
      const disabled = date > this.today || date < this.minDay;
      const edge = date === from || date === to;
      const inside = !!from && !!to && date > from && date < to;
      return { date, n, cls: disabled ? 'mute' : edge ? 'edge' : inside ? 'in' : '', disabled };
    });
  }

  protected pickPreset(v: Preset): void {
    this.preset.set(v);
    const back = v === 'today' ? 0 : v === '7d' ? 6 : 29;
    const from = addDays(this.today, -back);
    this.from.set(from);
    this.to.set(this.today);
    const [y, m] = from.split('-').map(Number);
    this.cursor.set({ y, m: m - 1 });
  }

  protected tap(date: string): void {
    if (!date || date > this.today || date < this.minDay) return;
    this.preset.set(null);
    const from = this.from();
    const to = this.to();
    if (!from || (from && to) || date < from) {
      this.from.set(date);
      this.to.set('');
    } else if (date === from) {
      this.to.set(date);
    } else {
      this.to.set(date);
    }
  }

  protected canApply(): boolean {
    return !!this.from();
  }

  protected close(): void {
    void this.router.navigateByUrl(screenUrl('H12'));
  }

  protected apply(): void {
    const from = this.from();
    const to = this.to();
    if (!from || (to && from > to)) return;
    this.store.selection.set('custom');
    this.store.customFrom.set(from);
    this.store.customTo.set(to);
    this.store.range.set({ from, ...(to ? { to } : {}) });
    void this.router.navigateByUrl(screenUrl('H12'));
  }
}



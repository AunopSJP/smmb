import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { HeadApi, zoneMissing } from '../core/head-api';
import { I18n, type Tr } from '../core/i18n';
import { liveRefresh } from '../core/live-refresh';
import { fmtTime } from '../core/time';
import { screenUrl } from '../screens/registry';
import { Icon } from '../shared/icon';
import { PageHeader } from '../shared/page-header';
import { PushStatus } from '../shared/push-status';
import { LoadError } from '../shared/state-view';

/** api.md §8.1 GET /agency/today */
interface ZoneToday {
  id: string;
  name: string;
  is_mine: boolean;
  windows: [string, string][];
  houses_total: number;
  houses_checked: number;
  houses_offline: number;
  officers: { id: string; display_name: string }[];
}
interface Today {
  date: string;
  zones: ZoneToday[];
  sos_today: number;
  sos_open: number;
  members_pending: number;
}

const toMin = (hm: string): number => {
  const [h, m] = hm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};

/**
 * L04 หน้าหลักหัวหน้า — ภาพรวมวันนี้ · ใช้ API จริง
 * หน้าตาตามต้นแบบ ui-direction-v1 (หมวดหัวหน้า): segfull → hero-m → kpi-strip → ตามโซน
 * ถ้ามี SOS เปิดอยู่ การ์ด SOS ขึ้นบนสุด · โหมดง่ายซ่อนตัวกรอง/รายการโซน (.easy-hide)
 * ตัวเลขขณะโหลด/โหลดพลาดเป็น "—" เสมอ (ห้ามแสดง 0 แทนไม่รู้)
 */
@Component({
  selector: 'app-head-home',
  imports: [RouterLink, PageHeader, Icon, LoadError, PushStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      [caption]="(api.agency()?.name ?? i18n.t({ th: 'หัวหน้าหน่วยงาน', en: 'Agency head' })) + ' · ' + i18n.t({ th: 'หัวหน้า', en: 'Head' })"
      [title]="i18n.t({ th: 'ภาพรวมวันนี้', en: 'Today’s overview' })"
      [bell]="url('L09')"
    />

    <div class="stack">
      <app-push-status [compact]="true" [required]="true" deviceLabel="head" />
      @if (failed()) {
        <app-load-error (retry)="retry()" />
      }

      @if (ready() && sosOpen() > 0) {
        <a class="sos-now" [routerLink]="url('O12')" [queryParams]="{ from: 'L04' }">
          <span class="sos-ic" aria-hidden="true"><app-icon name="shield" [size]="24" /></span>
          <span class="grow">
            <strong>{{ i18n.t({ th: 'SOS เปิดอยู่', en: 'SOS open' }) }}</strong>
            <span>{{ i18n.t(sosText()) }}</span>
          </span>
          <span class="sos-n">{{ sosOpen() }}</span>
          <app-icon name="chevronRight" [size]="18" />
        </a>
      }

      <div class="segfull easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'ขอบเขตข้อมูล', en: 'Scope' })">
        <button type="button" data-testid="head-scope-mine" [attr.aria-pressed]="scope() === 'mine'" (click)="scope.set('mine')">{{ i18n.t({ th: 'โซนของฉัน', en: 'My zones' }) }}</button>
        <button type="button" data-testid="head-scope-all" [attr.aria-pressed]="scope() === 'all'" (click)="scope.set('all')">{{ i18n.t({ th: 'ทุกโซน', en: 'All zones' }) }}</button>
      </div>
      @if (zoneOptions().length > 1) {
        <label class="field zone-pick easy-hide">
          <span>{{ i18n.t({ th: 'เลือกโซนเดียว', en: 'Choose one zone' }) }}</span>
          <select [value]="scope()" (change)="scope.set($any($event.target).value)">
            <option value="mine" [selected]="scope() === 'mine'">{{ i18n.t({ th: 'โซนของฉัน', en: 'My zones' }) }}</option>
            <option value="all" [selected]="scope() === 'all'">{{ i18n.t({ th: 'ทุกโซน', en: 'All zones' }) }}</option>
            @for (z of zoneOptions(); track z.id) {
              <option [value]="z.id" [selected]="scope() === z.id">{{ z.name }}</option>
            }
          </select>
        </label>
      }

      <div class="overview-grid">
        <div class="col">
          <section class="hero-m" data-testid="head-hero">
            <div class="top">
              @if (activeWindow(); as w) {
                <span class="chip now"><app-icon name="clock" [size]="14" />{{ i18n.t({ th: 'ช่วงตรวจ ', en: 'Window ' }) }}{{ w.label }}</span>
              }
              @if (pending() > 0) {
                <span class="chip warn">{{ i18n.t({ th: 'รออนุมัติ ' + pending() + ' คน', en: pending() + ' waiting' }) }}</span>
              }
            </div>
            <h2>
              {{ i18n.t({ th: 'ตรวจแล้ว ', en: 'Checked ' }) }}<span class="num">{{ ready() ? checked() : '—' }}</span>
              {{ i18n.t({ th: ' จาก ', en: ' of ' }) }}<span class="num">{{ ready() ? total() : '—' }}</span>
              {{ i18n.t({ th: ' หลัง', en: ' houses' }) }}
            </h2>
            <span class="bar acc" role="progressbar" [attr.aria-hidden]="ready() ? null : 'true'" aria-valuemin="0" [attr.aria-label]="i18n.t({ th: 'ตรวจแล้ววันนี้', en: 'Checked today' })" [attr.aria-valuenow]="checked()" [attr.aria-valuemax]="total()"><i [style.width.%]="pctTotal()"></i></span>
            <div class="meta">
              <span>{{ i18n.t(officersText()) }}</span>
              <span>
                @if (activeWindow(); as w) {
                  {{ i18n.t({ th: 'เหลือ ', en: 'Left ' }) }}{{ w.remaining }} {{ i18n.t({ th: 'นาที', en: 'min' }) }}
                } @else if (updated(); as at) {
                  {{ i18n.t({ th: 'อัปเดต ', en: 'Updated ' }) }}{{ fmtTime(at) }}
                }
              </span>
            </div>
          </section>

          <div class="kpi-strip">
            <a data-testid="head-kpi-sos" [routerLink]="url('O12')" [queryParams]="{ from: 'L04' }">
              <span class="k-label">{{ i18n.t({ th: 'SOS เปิดอยู่', en: 'SOS open' }) }}</span>
              <span class="k-val" [class.bad]="ready() && sosOpen() > 0">{{ ready() ? sosOpen() : '—' }}</span>
            </a>
            <a data-testid="head-kpi-offline" [routerLink]="url('L06')">
              <span class="k-label">{{ i18n.t({ th: 'ตู้ไม่ออนไลน์', en: 'Boxes offline' }) }}</span>
              <span class="k-val" [class.bad]="ready() && offline() > 0">{{ ready() ? offline() : '—' }}</span>
            </a>
          </div>
        </div>

        <div class="col">
          @if (hasActions()) {
            <section [attr.aria-label]="i18n.t({ th: 'ต้องจัดการ', en: 'Needs attention' })">
              <h2 class="m-section">{{ i18n.t({ th: 'ต้องจัดการ', en: 'Needs attention' }) }}</h2>
              <div class="ios-group">
                @for (n of notReadyTop(); track n.id) {
                  <a class="row" [routerLink]="url('L07')" [queryParams]="{ zone: n.id, tab: n.tab }">
                    <span class="ico"><app-icon name="alert" [size]="18" /></span>
                    <span class="grow">
                      <strong>{{ n.name }}</strong>
                      <span class="sub">{{ i18n.t({ th: 'ยังตรวจไม่ได้: ', en: 'Can’t be inspected: ' }) }}{{ i18n.t(n.why) }}</span>
                    </span>
                    <app-icon class="chev" name="chevronRight" [size]="18" />
                  </a>
                }
                @if (notReadyMore() > 0) {
                  <a class="row" [routerLink]="url('L06')">
                    <span class="ico"><app-icon name="alert" [size]="18" /></span>
                    <span class="grow"><strong>{{ i18n.t({ th: 'อีก ' + notReadyMore() + ' โซนที่ยังตรวจไม่ได้', en: notReadyMore() + ' more zones can’t be inspected' }) }}</strong></span>
                    <app-icon class="chev" name="chevronRight" [size]="18" />
                  </a>
                }
                @if (offline() > 0) {
                  <a class="row" [routerLink]="url('L06')">
                    <span class="ico"><app-icon name="wifi-off" [size]="18" /></span>
                    <span class="grow">
                      <strong>{{ i18n.t({ th: 'ตู้ออฟไลน์', en: 'Offline boxes' }) }}</strong>
                      <span class="sub">{{ i18n.t({ th: 'ตรวจไม่ได้จนกว่าตู้จะกลับมาออนไลน์', en: 'Can’t be inspected until back online' }) }}</span>
                    </span>
                    <span class="val">{{ offline() }}</span>
                  </a>
                }
                @if (pending() > 0) {
                  <a class="row" [routerLink]="url('L05')">
                    <span class="ico"><app-icon name="user" [size]="18" /></span>
                    <span class="grow">
                      <strong>{{ i18n.t({ th: 'คนรออนุมัติ', en: 'Waiting for approval' }) }}</strong>
                      <span class="sub">{{ i18n.t({ th: 'เจ้าหน้าที่ขอเข้าหน่วยงาน', en: 'Officers asking to join' }) }}</span>
                    </span>
                    <span class="val">{{ pending() }}</span>
                  </a>
                }
              </div>
            </section>
          }

          @if (today(); as t) {
            <section class="easy-hide" [attr.aria-label]="i18n.t({ th: 'ตามโซน', en: 'By zone' })">
              <h2 class="m-section">{{ i18n.t({ th: 'ตามโซน', en: 'By zone' }) }}</h2>
              <div class="ios-group">
                @for (z of t.zones; track z.id) {
                  <a class="row" data-testid="head-zone-row" [routerLink]="url('L07')" [queryParams]="{ zone: z.id }">
                    <span class="grow">
                      <strong>{{ z.name }}</strong>
                      <span class="sub">{{ officersNames(z) }}</span>
                      @if (z.windows.length) {
                        <span class="sub">{{ windows(z.windows) }}</span>
                      }
                      @if (z.houses_offline) {
                        <span class="sub warn">{{ i18n.t({ th: 'ออฟไลน์ ' + z.houses_offline + ' ตู้', en: z.houses_offline + ' offline' }) }}</span>
                      }
                    </span>
                    <span class="val num">{{ z.houses_checked }}/{{ z.houses_total }}</span>
                    <app-icon class="chev" name="chevronRight" [size]="18" />
                  </a>
                } @empty {
                  <div class="row">
                    <span class="grow">
                      <strong>{{ i18n.t({ th: 'ยังไม่มีโซน', en: 'No zones yet' }) }}</strong>
                      <span class="sub">{{ i18n.t({ th: 'สร้างโซนแรกเพื่อให้เจ้าหน้าที่เริ่มตรวจ', en: 'Create the first zone so officers can start checking' }) }}</span>
                    </span>
                    <a class="btn sm secondary" [routerLink]="url('L06')">{{ i18n.t({ th: 'สร้างโซน', en: 'Create a zone' }) }}</a>
                  </div>
                }
              </div>
            </section>
          }

          <!-- หัวหน้าตรวจตู้เองได้ (เฉพาะโซนที่ตัวเองอยู่) · ปุ่มรองอยู่ท้ายสุดเสมอ -->
          <a class="btn secondary scan" data-testid="head-scan" [routerLink]="url('O02')">
            <app-icon name="scan" [size]="20" />
            {{ i18n.t({ th: 'สแกนตรวจตู้เอง', en: 'Inspect a box myself' }) }}
          </a>
        </div>
      </div>
    </div>
  `,
  styles: `
    .overview-grid,
    .col {
      display: contents;
    }
    .col > * {
      min-inline-size: 0;
    }
    @media (min-width: 1280px) {
      .overview-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 24px;
        align-items: start;
      }
      .col {
        display: grid;
        gap: 16px;
        align-content: start;
        min-inline-size: 0;
      }
    }
    .zone-pick {
      max-inline-size: 360px;
    }
    .sos-now {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 20px;
      background: var(--ui-sos);
      color: #ffffff;
      text-decoration: none;
      box-shadow: var(--ui-ring);
    }
    .sos-now .sos-ic {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 44px;
      block-size: 44px;
      border-radius: 50%;
      background: rgb(255 255 255 / 16%);
      color: #ffffff;
    }
    .sos-now .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .sos-now strong {
      display: block;
      font-size: var(--fs-base);
      font-weight: 600;
    }
    .sos-now .grow > span {
      display: block;
      font-size: var(--fs-sm);
      opacity: 0.9;
    }
    .sos-now .sos-n {
      display: grid;
      place-items: center;
      min-inline-size: 36px;
      block-size: 36px;
      padding: 0 8px;
      border-radius: 999px;
      background: #ffffff;
      color: var(--ui-sos);
      font-size: var(--fs-base);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .sos-now app-icon {
      flex: none;
      color: #ffffff;
    }
    .row .warn {
      color: var(--ui-warn);
    }
  `,
})
export class HeadHome {
  protected readonly i18n = inject(I18n);
  protected readonly api = inject(HeadApi);
  private readonly http = inject(HttpClient);
  protected readonly url = screenUrl;
  protected readonly fmtTime = fmtTime;
  /** 'mine' | 'all' | รหัสโซนเดียว — ตัวกรองเดียวของหน้า */
  protected readonly scope = signal('all');
  /** โซนของหน่วยงานที่ยังตรวจไม่ได้ (ทุกโซน ไม่ขึ้นกับตัวกรอง) */
  protected readonly notReady = signal<{ id: string; name: string; tab: string; why: Tr }[]>([]);
  protected readonly notReadyTop = computed(() => this.notReady().slice(0, 3));
  protected readonly notReadyMore = computed(() => Math.max(0, this.notReady().length - 3));
  /** รายชื่อโซนทั้งหมดไว้ให้เลือก (ไม่เปลี่ยนตามตัวกรอง) */
  protected readonly zoneOptions = signal<{ id: string; name: string }[]>([]);
  protected readonly today = signal<Today | null>(null);
  protected readonly failed = signal(false);
  /** เวลาโหลดสำเร็จล่าสุด (ISO) */
  protected readonly updated = signal<string | null>(null);
  protected readonly ready = computed(() => this.today() !== null);
  private readonly zones = computed(() => this.today()?.zones ?? []);
  protected readonly checked = computed(() => this.zones().reduce((n, z) => n + z.houses_checked, 0));
  protected readonly total = computed(() => this.zones().reduce((n, z) => n + z.houses_total, 0));
  protected readonly offline = computed(() => this.zones().reduce((n, z) => n + z.houses_offline, 0));
  protected readonly sosOpen = computed(() => this.today()?.sos_open ?? 0);
  protected readonly pending = computed(() => this.today()?.members_pending ?? 0);
  protected readonly hasActions = computed(() => this.notReady().length > 0 || this.offline() > 0 || this.pending() > 0);
  protected readonly sosText = computed<Tr>(() => {
    if (!this.today()) {
      return this.failed() ? { th: 'โหลดสถานะ SOS ไม่ได้', en: 'Could not load SOS status' } : { th: 'กำลังโหลด…', en: 'Loading…' };
    }
    return this.sosOpen() > 0 ? { th: 'มีเคสเปิดอยู่ตอนนี้', en: 'A case is open now' } : { th: 'ตอนนี้ไม่มีเคสเปิดอยู่', en: 'No case open right now' };
  });

  /** เจ้าหน้าที่ในโซนที่กำลังดูอยู่ (นับคนไม่ซ้ำ) — ข้อมูลจริงจาก /agency/today */
  private readonly officerCount = computed(() => {
    const ids = new Set<string>();
    for (const z of this.zones()) for (const o of z.officers) ids.add(o.id);
    return ids.size;
  });
  protected readonly officersText = computed<Tr>(() => {
    if (!this.ready()) return { th: 'เจ้าหน้าที่ในโซน —', en: 'Officers in zone —' };
    const n = this.officerCount();
    return n
      ? { th: `เจ้าหน้าที่ในโซน ${n} คน`, en: `${n} ${n === 1 ? 'officer' : 'officers'} in zone` }
      : { th: 'ยังไม่มีเจ้าหน้าที่ในโซน', en: 'No officers in the zones yet' };
  });

  /**
   * ช่วงตรวจที่กำลังเกิดขึ้น (เวลาไทย) — คำนวณจาก windows จริงของโซนที่แสดง ·
   * ถ้าไม่ใช่ช่วงตรวจจะคืน null (ไม่แสดงชิป)
   */
  protected readonly activeWindow = computed<{ label: string; remaining: number } | null>(() => {
    this.updated();
    const t = this.today();
    if (!t) return null;
    const now = fmtTime(new Date());
    const seen = new Set<string>();
    for (const z of t.zones) {
      for (const w of z.windows) {
        const key = w.join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        if (now >= w[0] && now < w[1]) {
          const remaining = Math.max(0, toMin(w[1]) - toMin(now));
          return { label: `${w[0]}–${w[1]}`, remaining };
        }
      }
    }
    return null;
  });

  constructor() {
    void this.api.loadAgency().catch(() => undefined);
    void this.loadReadiness();
    effect(() => {
      const f = this.scope();
      untracked(() => void this.load(f));
    });
    // SOS / ตรวจแล้ว / คำขอเข้าทีม ของทั้งหน่วยงาน ขึ้นเองโดยไม่ต้องรีเฟรช
    liveRefresh(() => this.refreshAll(), 10_000);
  }

  private async loadReadiness(): Promise<void> {
    // โหลดไม่ได้ = คงค่าเดิมไว้
    const zones = await this.api.zones('all').catch(() => null);
    if (!zones) return;
    this.zoneOptions.set(zones.map((x) => ({ id: x.id, name: x.name })));
    this.notReady.set(
      zones.flatMap((z) => {
        const m = zoneMissing(z);
        return m.length ? [{ id: z.id, name: z.name, tab: m[0].tab, why: { th: m.map((x) => x.th).join(' · '), en: m.map((x) => x.en).join(' · ') } }] : [];
      }),
    );
  }

  protected pctTotal(): number {
    return this.total() ? Math.round((this.checked() / this.total()) * 100) : 0;
  }

  protected windows(w: [string, string][]): string {
    return w.map((x) => x.join('–')).join(' · ');
  }

  protected officersNames(z: ZoneToday): string {
    const names = z.officers.map((o) => o.display_name);
    return names.length ? names.join(', ') : this.i18n.t({ th: 'ยังไม่มีเจ้าหน้าที่', en: 'No officers yet' });
  }

  private async refreshAll(): Promise<void> {
    await Promise.all([this.load(this.scope()), this.loadReadiness()]);
  }

  private async load(f: string): Promise<void> {
    try {
      this.today.set(await firstValueFrom(this.http.get<Today>(`/api/v1/agency/today?zone=${f}`)));
      this.failed.set(false);
      this.updated.set(new Date().toISOString());
    } catch {
      // คงข้อมูลเดิมไว้ — ห้ามแทนด้วย 0/“ไม่มี SOS” เพราะหัวหน้าอาจตัดสินใจผิด
      this.failed.set(true);
    }
  }

  protected retry(): void {
    void this.refreshAll();
  }
}

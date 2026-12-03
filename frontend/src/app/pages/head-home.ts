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
import { EmptyState, LoadError } from '../shared/state-view';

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

/**
 * L04 หน้าหลักหัวหน้า — ภาพรวมทีมวันนี้ · ใช้ API จริง
 * ลำดับเดียวกันทุกโหมดเรียงตามความเร่งด่วน: SOS → ต้องจัดการ → ความคืบหน้า → โซน
 * โหมดง่ายซ่อนตัวกรองกับรายการโซน (.easy-hide) · ตัวเลขขณะโหลด/โหลดพลาดเป็น "—" เสมอ (ห้ามแสดง 0 แทนไม่รู้)
 */
@Component({
  selector: 'app-head-home',
  imports: [RouterLink, PageHeader, Icon, LoadError, EmptyState, PushStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="api.agency()?.name ?? i18n.t({ th: 'หัวหน้าหน่วยงาน', en: 'Agency head' })" [title]="i18n.t({ th: 'หน้าหลัก', en: 'Home' })" [bell]="url('L09')" />

    <div class="stack">
      <app-push-status [compact]="true" [required]="true" deviceLabel="head" />
      @if (failed()) {
        <app-load-error (retry)="retry()" />
      }

      <div class="top">
        <label class="field easy-hide">
          <span>{{ i18n.t({ th: 'ดูข้อมูลของ', en: 'Show' }) }}</span>
          <select [value]="scope()" (change)="scope.set($any($event.target).value)">
            <option value="mine" [selected]="scope() === 'mine'">{{ i18n.t({ th: 'โซนของฉัน', en: 'My zones' }) }}</option>
            <option value="all" [selected]="scope() === 'all'">{{ i18n.t({ th: 'ทุกโซน', en: 'All zones' }) }}</option>
            @if (zoneOptions().length > 1) {
              <optgroup [label]="i18n.t({ th: 'เลือกโซนเดียว', en: 'One zone' })">
                @for (z of zoneOptions(); track z.id) {
                  <option [value]="z.id" [selected]="scope() === z.id">{{ z.name }}</option>
                }
              </optgroup>
            }
          </select>
        </label>
        @if (updated(); as at) {
          <p class="stamp"><span class="dot" [class.off]="failed()" aria-hidden="true"></span>{{ i18n.t({ th: 'อัปเดต ', en: 'Updated ' }) }}{{ fmtTime(at) }}</p>
        }
      </div>

      <div class="cols">
        <div class="col">
          <a class="big" [class.sos]="sosOpen() > 0" [routerLink]="url('O12')" [queryParams]="{ from: 'L04' }">
            <span class="big-ic"><app-icon name="shield" [size]="26" /></span>
            <span class="grow">
              <b>SOS</b>
              <span role="status">{{ i18n.t(sosText()) }}</span>
            </span>
            <span class="big-n">{{ ready() ? sosOpen() : '—' }}</span>
          </a>

          @if (hasActions()) {
            <section class="acts stack" [attr.aria-label]="i18n.t({ th: 'ต้องจัดการ', en: 'Needs attention' })">
              <h2 class="section-title">{{ i18n.t({ th: 'ต้องจัดการ', en: 'Needs attention' }) }}</h2>
              @for (n of notReadyTop(); track n.id) {
                <a class="big warn" [routerLink]="url('L07')" [queryParams]="{ zone: n.id, tab: n.tab }">
                  <span class="big-ic"><app-icon name="alert" [size]="26" /></span>
                  <span class="grow">
                    <b>{{ n.name }}</b>
                    <span>{{ i18n.t({ th: 'ยังตรวจไม่ได้: ', en: 'Can’t be inspected: ' }) }}{{ i18n.t(n.why) }}</span>
                  </span>
                  <app-icon name="chevronRight" [size]="18" />
                </a>
              }
              @if (notReadyMore() > 0) {
                <a class="big warn" [routerLink]="url('L06')">
                  <span class="big-ic"><app-icon name="alert" [size]="26" /></span>
                  <span class="grow"><b>{{ i18n.t({ th: 'อีก ' + notReadyMore() + ' โซนที่ยังตรวจไม่ได้', en: notReadyMore() + ' more zones can’t be inspected' }) }}</b></span>
                  <app-icon name="chevronRight" [size]="18" />
                </a>
              }
              @if (offline() > 0) {
                <a class="big warn" [routerLink]="url('L06')">
                  <span class="big-ic"><app-icon name="alert" [size]="26" /></span>
                  <span class="grow">
                    <b>{{ i18n.t({ th: 'ตู้ออฟไลน์', en: 'Offline boxes' }) }}</b>
                    <span>{{ i18n.t({ th: 'ตรวจไม่ได้จนกว่าตู้จะกลับมาออนไลน์', en: 'Can’t be inspected until back online' }) }}</span>
                  </span>
                  <span class="big-n">{{ offline() }}</span>
                </a>
              }
              @if (pending() > 0) {
                <a class="big" [routerLink]="url('L05')">
                  <span class="big-ic"><app-icon name="user" [size]="26" /></span>
                  <span class="grow">
                    <b>{{ i18n.t({ th: 'คนรออนุมัติ', en: 'Waiting for approval' }) }}</b>
                    <span>{{ i18n.t({ th: 'เจ้าหน้าที่ขอเข้าหน่วยงาน', en: 'Officers asking to join' }) }}</span>
                  </span>
                  <span class="big-n">{{ pending() }}</span>
                </a>
              }
            </section>
          }

          <section class="hero">
            <p class="hero-n">{{ ready() ? checked() : '—' }} <small>{{ ready() ? i18n.t({ th: 'จาก ' + total() + ' บ้าน · ' + pctTotal() + '%', en: 'of ' + total() + ' houses · ' + pctTotal() + '%' }) : '' }}</small></p>
            <p class="hero-label">{{ i18n.t({ th: 'ตรวจแล้ววันนี้', en: 'Checked today' }) }}</p>
            <span class="hero-bar" role="progressbar" [attr.aria-hidden]="ready() ? null : 'true'" aria-valuemin="0" [attr.aria-label]="i18n.t({ th: 'ตรวจแล้ววันนี้', en: 'Checked today' })" [attr.aria-valuenow]="checked()" [attr.aria-valuemax]="total()"><span [style.width.%]="pctTotal()"></span></span>
          </section>
        </div>

        <div class="col">
          @if (today(); as t) {
            <h2 class="section-title easy-hide">{{ i18n.t({ th: 'โซนวันนี้', en: 'Zones today' }) }}</h2>
            <nav class="list zones easy-hide" [attr.aria-label]="i18n.t({ th: 'โซนวันนี้', en: 'Zones today' })">
              @for (z of t.zones; track z.id) {
                <a class="row zone" [routerLink]="url('L07')" [queryParams]="{ zone: z.id }">
                  <span class="grow">
                    <span class="zt">
                      <span class="zn"><span class="dot" [attr.data-s]="zoneState(z)" aria-hidden="true"></span><strong>{{ z.name }}</strong></span>
                      <span class="zc">{{ z.houses_checked }}/{{ z.houses_total }}</span>
                    </span>
                    <span class="bar" role="progressbar" aria-valuemin="0" [attr.aria-label]="i18n.t({ th: 'บ้านที่ตรวจแล้วในโซน', en: 'Houses checked in zone' })" [attr.aria-valuenow]="z.houses_checked" [attr.aria-valuemax]="z.houses_total"><span [style.width.%]="pct(z)"></span></span>
                    <span class="zm small">
                      @if (z.windows.length) {
                        <span>{{ windows(z.windows) }}</span>
                      }
                      <span>{{ officersText(z) }}</span>
                      @if (z.houses_offline) {
                        <span class="warn">{{ i18n.t({ th: 'ออฟไลน์ ' + z.houses_offline + ' ตู้', en: z.houses_offline + ' offline' }) }}</span>
                      }
                    </span>
                  </span>
                  <app-icon name="chevronRight" [size]="18" />
                </a>
              } @empty {
                <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มีโซน', en: 'No zones yet' })" [hint]="i18n.t({ th: 'สร้างโซนแรกเพื่อให้เจ้าหน้าที่เริ่มตรวจ', en: 'Create the first zone so officers can start checking' })">
                  <a class="btn secondary" [routerLink]="url('L06')">{{ i18n.t({ th: 'สร้างโซน', en: 'Create a zone' }) }}</a>
                </app-empty-state>
              }
            </nav>
          }
        </div>
      </div>

      <!-- หัวหน้าตรวจตู้เองได้ (เฉพาะโซนที่ตัวเองอยู่) · ปุ่มรองอยู่ท้ายสุดเสมอ -->
      <a class="btn secondary scan" [routerLink]="url('O02')">
        <app-icon name="scan" [size]="20" />
        {{ i18n.t({ th: 'สแกนตรวจตู้เอง', en: 'Inspect a box myself' }) }}
      </a>
    </div>
  `,
  styles: `
    /* ≥1280px (คอม): ซ้าย = SOS/ต้องจัดการ/ความคืบหน้า · ขวา = โซนวันนี้ · ต่ำกว่านั้นเรียงต่อกัน (display: contents) */
    .cols,
    .col {
      display: contents;
    }
    .col > * {
      min-inline-size: 0;
    }
    @media (min-width: 1280px) {
      .cols {
        display: grid;
        grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
        gap: 24px;
        align-items: start;
      }
      .col {
        display: flex;
        flex-direction: column;
        gap: 16px;
        min-inline-size: 0;
      }
    }
    /* ตัวกรอง + เวลาอัปเดตล่าสุด */
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 8px 16px;
    }
    .top .field {
      flex: 1 1 220px;
    }
    .stamp {
      margin: 0 0 0 auto;
      display: flex;
      align-items: center;
      gap: 6px;
      color: var(--text-muted);
      font-size: var(--fs-sm);
      font-variant-numeric: tabular-nums;
    }
    .dot.off,
    .dot[data-s='warn'] {
      background: var(--ib-warn-fg);
    }
    .dot[data-s='idle'],
    .dot[data-s='run'] {
      background: var(--text-muted);
    }
    /* ตัวเลขขอบเขตเดียวกันทั้งหน้า */
    .hero-n,
    .big-n,
    .zc {
      font-variant-numeric: tabular-nums;
    }
    .hero {
      background: var(--surface);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      padding: 20px;
    }
    .hero-n {
      margin: 0;
      font-size: var(--fs-3xl);
      font-weight: var(--fw-strong);
      line-height: 1;
      color: var(--text);
    }
    .hero-n small {
      font-size: var(--fs-lg);
      color: var(--text-muted);
      font-weight: var(--fw-strong);
    }
    .hero-label {
      margin: 8px 0 0;
      color: var(--text-muted);
      font-size: var(--fs-md);
    }
    .hero-bar {
      display: block;
      block-size: 10px;
      border-radius: var(--radius-xs);
      background: var(--line);
      margin-block-start: 16px;
      overflow: hidden;
    }
    /* ความคืบหน้า = เขียว --ok (ผ่าน 3:1 กับรางทั้งสองธีม · --success-bg ในโหมดมืดได้แค่ 2.3:1) ไม่ใช้แดงแบรนด์ */
    .hero-bar > span {
      display: block;
      block-size: 100%;
      background: var(--ok);
    }
    .acts {
      gap: 8px;
    }
    .acts .section-title {
      margin-block-end: 0;
    }
    .big {
      display: flex;
      align-items: center;
      gap: 12px;
      min-block-size: 72px;
      padding: 12px 16px;
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
      text-decoration: none;
      color: inherit;
    }
    :root[data-mode='easy'] .big {
      min-block-size: 88px;
    }
    a.big:not(.sos):active {
      background: var(--brand-lighter);
    }
    .big-ic {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 52px;
      block-size: 52px;
      border-radius: var(--radius);
      background: var(--icon-bg);
      color: var(--brand-text);
    }
    .big.warn .big-ic {
      background: var(--ib-warn-bg);
      color: var(--ib-warn-fg);
    }
    .big b {
      display: block;
      font-size: var(--fs-lg);
      overflow-wrap: anywhere;
    }
    .big .grow > span {
      display: block;
      color: var(--text-muted);
      font-size: var(--fs-base);
    }
    /* จำนวนนับ = ข้อมูล ไม่ใช่ปุ่ม → พื้นกลาง · แดงสงวนให้ SOS ที่เปิดอยู่เท่านั้น */
    .big-n {
      margin-inline-start: auto;
      display: grid;
      place-items: center;
      min-inline-size: 40px;
      block-size: 40px;
      padding: 0 8px;
      border-radius: var(--radius-lg);
      background: var(--icon-bg);
      color: var(--text);
      font-size: var(--fs-lg);
      font-weight: var(--fw-strong);
    }
    .big.warn .big-n {
      background: var(--ib-warn-bg);
      color: var(--ib-warn-fg);
    }
    .big.sos {
      background: var(--sos-bg);
      color: var(--sos-fg);
      box-shadow: none;
    }
    .big.sos .grow > span {
      color: inherit;
    }
    .big.sos .big-ic {
      background: var(--sos-fg-soft);
      color: var(--sos-fg);
    }
    .big.sos .big-n {
      background: var(--sos-fg);
      color: var(--sos-bg);
    }
    .zone {
      align-items: stretch;
    }
    .zone > app-icon {
      align-self: center;
      color: var(--text-muted);
    }
    .zt {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
    }
    .zn {
      display: flex;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
    }
    .zn strong {
      overflow-wrap: anywhere;
    }
    .zc {
      flex: none;
      font-weight: var(--fw-strong);
    }
    .zone .bar {
      display: block;
      block-size: 8px;
      border-radius: var(--radius-xs);
      background: var(--line);
      margin-block: 8px;
      overflow: hidden;
    }
    .zone .bar > span {
      display: block;
      block-size: 100%;
      background: var(--ok);
    }
    .zm {
      display: flex;
      flex-wrap: wrap;
      gap: 2px 12px;
      color: var(--text-muted);
    }
    .zm .warn {
      color: var(--ib-warn-fg);
      font-weight: var(--fw-strong);
    }
    /* แท็บเล็ต: โซนเรียง 2 คอลัมน์ (เส้นคั่นบางด้วย gap 1px) · คอมกลับเป็นคอลัมน์เดียวเพราะคอลัมน์ขวาแคบ */
    @media (min-width: 768px) and (max-width: 1279px) {
      .zones {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 1px;
        background: var(--line);
      }
      .zones > * {
        background: var(--surface);
      }
      .zones > * + * {
        border-block-start: 0;
      }
      .zones > :last-child:nth-child(odd) {
        grid-column: 1 / -1;
      }
    }
    .scan {
      order: 1;
    }
    .grow {
      flex: 1;
      min-inline-size: 0;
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

  protected pct(z: { houses_checked: number; houses_total: number }): number {
    return z.houses_total ? Math.round((z.houses_checked / z.houses_total) * 100) : 0;
  }

  protected pctTotal(): number {
    return this.total() ? Math.round((this.checked() / this.total()) * 100) : 0;
  }

  protected windows(w: [string, string][]): string {
    return w.map((x) => x.join('–')).join(' · ');
  }

  protected officersText(z: ZoneToday): string {
    const n = z.officers.length;
    return this.i18n.t(n ? { th: `เจ้าหน้าที่ ${n} คน`, en: n === 1 ? '1 officer' : `${n} officers` } : { th: 'ยังไม่มีเจ้าหน้าที่', en: 'No officers yet' });
  }

  /** จุดสถานะโซน: ส้ม = มีตู้ออฟไลน์ · เขียว = ตรวจครบ · เทา = อื่น ๆ (ข้อความในแถวบอกเหตุเสมอ ไม่พึ่งสีอย่างเดียว) */
  protected zoneState(z: ZoneToday): 'warn' | 'ok' | 'idle' | 'run' {
    if (z.houses_offline > 0) return 'warn';
    if (!z.officers.length) return 'idle';
    return z.houses_total > 0 && z.houses_checked >= z.houses_total ? 'ok' : 'run';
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

import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Icon } from '../../shared/icon';
import { DisplaySettings } from '../../core/display-settings';
import { I18n } from '../../core/i18n';
import { EmptyState, LoadError } from '../../shared/state-view';
import { OwnerApi } from '../../core/owner-api';
import { SelectedBox } from '../../core/selected-box';
import { screenUrl } from '../../screens/registry';
import { AgencyMap, type AgencyMapItem } from '../../shared/agency-map';
import { directionsUrl, type LatLng } from '../../shared/map-pin';
import { PageHeader } from '../../shared/page-header';

const TYPE_LABEL: Record<string, { th: string; en: string }> = {
  police: { th: 'ตำรวจ', en: 'Police' },
  guard: { th: 'รปภ.', en: 'Security guards' },
  other: { th: 'หน่วยงานอื่น', en: 'Other agency' },
};

const km = (a: LatLng, b: LatLng): number => {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/**
 * H16 · หน่วยงานใกล้บ้านบนแผนที่ (✅ 2026-11-06) — เจ้าของบ้านดูว่าแต่ละหน่วยงานอยู่ตรงไหน เพื่อเลือกว่าควรไปอยู่กับหน่วยงานไหน
 * เรียงตามระยะจากหมุดบ้านของตัวเอง (ไม่มีหมุด = เรียงตามชื่อ) · ข้อมูลเป็นสิ่งที่หน่วยงานตั้งใจเปิดเผย
 */
@Component({
  selector: 'app-owner-agencies',
  imports: [RouterLink, PageHeader, AgencyMap, LoadError, EmptyState, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'หน่วยงานใกล้บ้าน', en: 'Agencies near you' })" [back]="url('H13')" />
    <div class="stack">
      <p class="m-foot">{{ i18n.t({ th: 'เลือกหน่วยงานใกล้บ้านเพื่อให้มาตรวจตามเวลา และรับเรื่องเมื่อกด SOS', en: 'Pick an agency near you to check on schedule and receive your SOS' }) }}</p>
      @if (!home() && agencies().length) {
        <p class="info-box small easy-hide" role="status">
          {{ i18n.t({ th: 'ปักหมุดบ้านของคุณ จะเห็นระยะห่างจากแต่ละหน่วยงาน', en: 'Pin your house to see the distance to each agency' }) }}
          <a class="tap" [routerLink]="url('H13')">{{ i18n.t({ th: 'ไปปักหมุด', en: 'Pin it' }) }}</a>
        </p>
      }
      <!-- แผนที่พับไว้ก่อน (ผู้ใช้เลือก 2026-11-18): รายการเรียงตามระยะคือข้อมูลหลัก · ไม่มีหน่วยงาน = ไม่แสดงแผนที่ว่าง ๆ -->
      <div class="cols">
      <div class="map-col">
      @if (loaded() && !failed() && agencies().length) {
        <button type="button" class="map-toggle" (click)="mapOpen.set(!mapOpen())" [attr.aria-expanded]="mapOpen()">
          <span>{{ mapOpen() ? i18n.t({ th: 'ซ่อนแผนที่', en: 'Hide map' }) : i18n.t({ th: 'ดูแผนที่', en: 'Show map' }) }}</span>
          <app-icon [name]="mapOpen() ? 'chevronUp' : 'chevronDown'" [size]="18" />
        </button>
        @if (mapOpen()) {
          <app-agency-map [agencies]="items()" [home]="home()" [(selected)]="selected" [height]="display.easyMode() ? 200 : 240" />
        }
      }
      </div>
      @if (failed()) {
        <app-load-error (retry)="load()" />
      } @else if (loaded() && !agencies().length) {
        <app-empty-state
          icon="pin"
          [title]="i18n.t({ th: 'ยังไม่มีหน่วยงานที่ปักหมุดไว้', en: 'No agency has put a pin on the map yet' })"
          [hint]="i18n.t({ th: 'เมื่อมีหน่วยงานปักหมุด จะเห็นตำแหน่งและระยะจากบ้านคุณที่นี่', en: 'Once an agency adds its pin, you will see where it is and how far from your home' })"
        >
          @if (!home()) {
            <a class="btn secondary" [routerLink]="url('H13')">{{ i18n.t({ th: 'ปักหมุดบ้านของคุณ', en: 'Pin your house' }) }}</a>
          }
        </app-empty-state>
      }
      <div class="list-col">
      @if (sorted().length) {
        <h2 class="list-title m-section m-[8px_4px_4px]!">
          {{ i18n.t({ th: 'ใกล้บ้าน ' + sorted().length + ' หน่วยงาน', en: sorted().length + ' agencies near you' }) }}
          @if (home()) { <span class="muted"> · {{ i18n.t({ th: 'เรียงตามระยะจากบ้านคุณ', en: 'nearest first' }) }}</span> }
        </h2>
      }
      <div class="ag-list flex flex-col gap-[12px]">
        @for (a of sorted(); track a.item.id; let i = $index) {
          <article class="ag card" [class.on]="selected() === a.item.id">
            <button type="button" class="ag-head" (click)="toggle(a.item.id)" [attr.aria-expanded]="selected() === a.item.id">
              <span class="num" aria-hidden="true">{{ i + 1 }}</span>
              <span>
                <strong>{{ a.item.name }}</strong>
                <span class="meta flex flex-wrap items-center gap-[4px_8px] [margin-block-start:4px]">
                  <span class="chip">{{ typeLabel(a.item.type) }}</span>
                  @if (a.cov) { <span class="chip"><app-icon name="check" [size]="14" />{{ i18n.t({ th: 'ดูแลบ้านคุณอยู่', en: 'Covers your home' }) }}</span> }
                  @if (a.item.id === nearestId()) { <span class="chip">{{ i18n.t({ th: 'ใกล้ที่สุด', en: 'Nearest' }) }}</span> }
                  @if (a.item.locality) { <span class="muted small">{{ a.item.locality }}</span> }
                </span>
              </span>
              @if (a.km !== null) {
                <span class="dist"><b>{{ a.km < 10 ? a.km.toFixed(1) : a.km.toFixed(0) }}</b><small>{{ i18n.t({ th: 'กม.', en: 'km' }) }}</small></span>
              }
              <app-icon class="chev" [name]="selected() === a.item.id ? 'chevronUp' : 'chevronDown'" [size]="18" />
            </button>
            @if (selected() === a.item.id) {
              <div class="ag-body">
                @if (a.item.address || a.item.coverage_note || a.item.contact) {
                  <dl>
                    @if (a.item.address) { <dt>{{ i18n.t({ th: 'ที่อยู่', en: 'Address' }) }}</dt><dd>{{ a.item.address }}</dd> }
                    @if (a.item.coverage_note) { <dt>{{ i18n.t({ th: 'พื้นที่ดูแล', en: 'Covers' }) }}</dt><dd>{{ a.item.coverage_note }}</dd> }
                    @if (a.item.contact) { <dt>{{ i18n.t({ th: 'ผู้ประสาน', en: 'Contact' }) }}</dt><dd>{{ a.item.contact }}</dd> }
                  </dl>
                }
                <div class="two">
                  @if (a.item.phone) {
                    <a class="btn" [href]="'tel:' + a.item.phone">{{ i18n.t({ th: 'โทร ', en: 'Call ' }) }}{{ a.item.phone }}</a>
                  }
                  <a class="btn secondary" [href]="dir(a.item)" target="_blank" rel="noopener">{{ i18n.t({ th: 'นำทาง', en: 'Directions' }) }}</a>
                </div>
                @if (!a.cov && boxId()) {
                  @if (requested().has(a.item.id)) {
                    <p class="info-box small m-0!" role="status">{{ i18n.t({ th: 'ส่งคำขอแล้ว — รอหัวหน้าหน่วยงานรับเข้าโซน', en: 'Request sent — waiting for the agency head to accept' }) }}</p>
                  } @else {
                    <button type="button" class="btn" [disabled]="requesting() === a.item.id" (click)="request(a.item)">
                      {{ i18n.t({ th: 'ขอให้ดูแลบ้านนี้', en: 'Ask this agency to cover my home' }) }}
                    </button>
                  }
                }
              </div>
            }
          </article>
        }
      </div>
      </div>
      </div>
    </div>
  `,
  styles: `
    /* บรรทัดประเภท/ย่านขึ้นบรรทัดใหม่ใต้ชื่อหน่วยงาน — เดิมไม่มีกฎนี้ ชื่อกับประเภทต่อกันเป็นพืด */
    /* มือถือ/แท็บเล็ต: แผนที่(พับได้) แล้วตามด้วยรายการ · จอกว้าง ≥1024: รายการซ้าย แผนที่ขวา ติดบนจอ เปิดอยู่เสมอ */
    .cols {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .map-col,
    .list-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-inline-size: 0;
    }
    @media (min-width: 1024px) {
      .cols {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 24px;
        align-items: start;
      }
      .cols > :not(.map-col):not(.list-col) {
        grid-column: 1 / -1;
      }
      .list-col {
        grid-column: 1;
        grid-row: 2;
      }
      .map-col {
        grid-column: 2;
        grid-row: 2;
        position: sticky;
        inset-block-start: 16px;
      }
      /* เฉพาะเจาะจงกว่ากฎ .map-toggle ด้านล่าง (ไม่งั้นถูกทับ — เห็นปุ่มซ่อนแผนที่บนจอกว้าง) */
      .map-col .map-toggle {
        display: none;
      }
    }
    .list-title {
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
    }
    .dist {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      line-height: 1.3;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }
    .dist b {
      font-size: var(--fs-lg);
    }
    .dist small {
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .chev {
      flex: none;
      color: var(--text-muted);
    }
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 8px 16px;
      margin: 0;
      font-size: var(--fs-sm);
    }
    dt {
      color: var(--text-muted);
    }
    dd {
      margin: 0;
    }
    .map-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      inline-size: 100%;
      min-block-size: 48px;
      padding: 0 16px;
      border: 0;
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
      color: var(--brand-text);
      font: inherit;
      font-weight: var(--fw-strong);
      cursor: pointer;
      transition: transform var(--dur-fast) var(--ease-out);
    }
    .map-toggle:active {
      transform: scale(0.98);
    }
    .ag {
      padding: 0;
      overflow: hidden;
    }
    /* เลือกอยู่ = ขอบกลางบาง ๆ ชั้นเดียว (ไม่ใช้พื้นผสมแดง/วงแดง/เงาซ้อนกัน) */
    .ag.on {
      box-shadow: inset 0 0 0 1.5px var(--text-muted);
    }
    .ag-head {
      display: flex;
      align-items: center;
      gap: 12px;
      inline-size: 100%;
      padding: 16px 16px;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .ag-head:active {
      background: var(--brand-lighter);
    }
    .num {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 30px;
      block-size: 30px;
      border-radius: 50%;
      background: var(--icon-bg);
      color: var(--brand-text);
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
    }
    .ag.on .num {
      background: var(--text);
      color: var(--surface);
    }
    .ag-body {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 0 16px 16px;
      border-block-start: 1px solid var(--line);
      padding-block-start: 12px;
    }
    .ag-body .two {
      display: flex;
      gap: 12px;
      margin-block-start: 8px;
    }
    .ag-body .two .btn {
      flex: 1;
    }
    :host-context([data-mode='easy']) .ag-head {
      min-block-size: 84px;
      padding: 20px;
    }
    /* โหมดง่าย: ปุ่มโทร/นำทางซ้อนแนวตั้ง เบอร์โทรจะได้อยู่บรรทัดเดียว */
    :host-context([data-mode='easy']) .ag-body .two {
      flex-direction: column;
    }
    :host-context([data-mode='easy']) .ag-body .two .btn {
      flex: none;
      inline-size: 100%;
    }
    :host-context([data-mode='easy']) .ag-head strong {
      font-size: var(--fs-lg);
    }
    :host-context([data-mode='easy']) .num {
      inline-size: 36px;
      block-size: 36px;
      font-size: var(--fs-base);
    }
  `,
})
export class OwnerAgencies {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly display = inject(DisplaySettings);
  private readonly http = inject(HttpClient);
  private readonly owner = inject(OwnerApi);
  protected readonly agencies = signal<AgencyMapItem[]>([]);
  protected readonly home = signal<LatLng | null>(null);
  protected readonly selected = signal<string | null>(null);
  /** จอกว้างเปิดแผนที่ไว้ข้างรายการ · มือถือพับไว้ก่อน (ผู้ใช้เลือก 2026-11-18) */
  protected readonly mapOpen = signal(typeof matchMedia !== 'undefined' && matchMedia('(min-width: 1024px)').matches);
  private readonly remembered = inject(SelectedBox);
  /** ตู้ที่กำลังดูอยู่ (ใช้ส่งคำขอ D-09) */
  protected readonly boxId = signal<string | null>(null);
  protected readonly requesting = signal<string | null>(null);
  protected readonly requested = signal<Set<string>>(new Set());
  /** ชื่อหน่วยงานที่ดูแลตู้ที่เลือกอยู่แล้ว */
  protected readonly covering = signal<string[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly dir = (a: AgencyMapItem) => directionsUrl({ lat: a.lat, lng: a.lng });

  protected readonly sorted = computed(() => {
    const h = this.home();
    const cov = this.covering();
    return this.agencies()
      .map((item) => ({ item, cov: cov.includes(item.name), km: h ? km(h, { lat: item.lat, lng: item.lng }) : null }))
      // หน่วยงานที่ดูแลอยู่ขึ้นก่อน แล้วเรียงตามระยะ (ไม่มีหมุด = ตามชื่อ)
      .sort((a, b) => Number(b.cov) - Number(a.cov) || (a.km !== null && b.km !== null ? a.km - b.km : a.item.name.localeCompare(b.item.name)));
  });
  protected readonly nearestId = computed(() => {
    const withKm = this.sorted().filter((a) => a.km !== null);
    return withKm.length ? withKm.reduce((m, a) => (a.km! < m.km! ? a : m)).item.id : null;
  });
  /** ส่งให้แผนที่ตามลำดับเดียวกับลิสต์ — หมุดมีเลข 1,2,3 ตรงกัน */
  protected readonly items = computed(() => this.sorted().map((a) => a.item));

  constructor() {
    void this.load();
    void this.owner
      .boxes()
      // หมุดบ้าน/ผู้ดูแลของตู้ที่เลือกอยู่ (ไม่ใช่ตู้แรกเสมอ)
      .then(async (b) => {
        const pick = b.find((x) => x.id === this.remembered.id()) ?? b[0];
        this.boxId.set(pick?.id ?? null);
        return pick ? this.owner.box(pick.id) : null;
      })
      .then((d) => {
        this.home.set(d?.location ?? null);
        this.covering.set(d?.coverage.agency_names ?? []);
        this.openFirst();
      })
      .catch(() => undefined);
  }

  private touched = false;
  /** เปิดอันดับแรกให้เองจนกว่าผู้ใช้จะแตะเอง (ลำดับเปลี่ยนเมื่อพิกัดบ้านมาถึงทีหลัง) */
  private openFirst(): void {
    if (!this.touched) this.selected.set(this.sorted()[0]?.item.id ?? null);
  }

  protected toggle(id: string): void {
    this.touched = true;
    this.selected.set(this.selected() === id ? null : id);
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.agencies.set(await firstValueFrom(this.http.get<AgencyMapItem[]>('/api/v1/agencies/map')));
      // เปิดรายละเอียดของอันดับแรกไว้เลย — ปุ่มโทร/นำทางเห็นทันที
      this.openFirst();
    } catch {
      this.failed.set(true);
    } finally {
      this.loaded.set(true);
    }
  }

  protected typeLabel(t: string): string {
    const l = TYPE_LABEL[t] ?? TYPE_LABEL['other'];
    return this.i18n.t(l);
  }

  /** D-09: ขอให้หน่วยงานนี้ดูแลบ้านที่เลือกอยู่ */
  protected async request(a: AgencyMapItem): Promise<void> {
    const box = this.boxId();
    if (!box || this.requesting()) return;
    this.requesting.set(a.id);
    try {
      await this.owner.requestAgency(box, a.id);
      this.requested.update((s) => new Set(s).add(a.id));
    } catch {
      // แจ้งผ่าน API interceptor; ปุ่มกลับมากดได้
    } finally {
      this.requesting.set(null);
    }
  }
}

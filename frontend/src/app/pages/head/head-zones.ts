import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked, type OnInit, linkedSignal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { HeadApi, type AgencyRequest, type HouseHit, type Member, type Zone, type ZoneDetail, type ZoneHouse, zoneMissing } from '../../core/head-api';
import { DisplaySettings } from '../../core/display-settings';
import { I18n, type Tr } from '../../core/i18n';
import { fmtWhen } from '../../core/time';
import { Toast } from '../../core/toast';
import { Confirm } from '../../shared/confirm-dialog';
import { HousesMap, type HouseMapPoint } from '../../shared/houses-map';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';
import { screenUrl } from '../../screens/registry';
import { PageHeader } from '../../shared/page-header';
import { PlacePicker, type PlaceChange } from '../../shared/place-picker';
import { TimeSelect } from '../../shared/time-select';
import { Icon } from '../../shared/icon';
import { liveRefresh } from '../../core/live-refresh';

// หัวหน้า: L06 โซนทั้งหมด · L07 แก้โซน (ชื่อ · เวลาตรวจ · บ้าน · เจ้าหน้าที่) — ใช้ API จริง (api.md §8.3)
// บ้านหลังเดียวอยู่ในโซนของหลายหน่วยงานได้ · ตู้รับเวลาตรวจใหม่ตอน boot / รายงานรายวัน

const MAX_WINDOWS = 4;
/** ความยาวสูงสุดของแต่ละช่วงเวลาตรวจ (นาที) — ตรงกับ backend MAX_WINDOW_MINUTES (✅ ผู้ใช้สั่ง 2026-11-20) */
export const MAX_WINDOW_MINUTES = 30;

/**
 * ตรวจช่วงเวลาตรวจใหม่ก่อนเพิ่ม: "HH:mm" ถูกต้อง · เริ่มก่อนจบ · ยาวไม่เกิน 30 นาที · ไม่ทับช่วงที่มีอยู่
 * เทียบสตริงได้ตรง ๆ เพราะ 24 ชม. ความยาวเท่ากัน (ช่วงที่ชิดกัน เช่น 06–09 กับ 09–10 ถือว่าไม่ทับ)
 */
export function windowProblem(from: string, to: string, existing: [string, string][]): boolean {
  if (!/^\d{2}:\d{2}$/.test(from) || !/^\d{2}:\d{2}$/.test(to) || from >= to) return true;
  if (tooLong(from, to)) return true;
  return existing.some(([a, b]) => from < b && a < to);
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** ช่วงยาวเกิน 30 นาทีหรือไม่ (ใช้ทั้งตอนตรวจแถวและก่อนบันทึก) */
export function tooLong(from: string, to: string): boolean {
  return toMinutes(to) - toMinutes(from) > MAX_WINDOW_MINUTES;
}

function toHhmm(mins: number): string {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/**
 * ช่วงใหม่ที่จะเพิ่ม: ยังไม่มี → 06:00–06:30 · มีแล้ว → ต่อจากช่วงที่จบช้าสุด 30 นาที (ไม่เกิน 23:59)
 * ถ้าท้ายวันเต็มแล้วให้ไปเริ่มก่อนช่วงแรก — ผู้ใช้ปรับต่อในแถวได้เสมอ
 */
export function nextWindow(existing: [string, string][]): [string, string] {
  const len = MAX_WINDOW_MINUTES;
  if (!existing.length) return ['06:00', '06:30'];
  const lastEnd = Math.max(...existing.map(([, t]) => toMinutes(t)));
  if (lastEnd < 23 * 60 + 59) return [toHhmm(lastEnd), toHhmm(Math.min(lastEnd + len, 23 * 60 + 59))];
  const firstStart = Math.min(...existing.map(([f]) => toMinutes(f)));
  if (firstStart >= len) return [toHhmm(firstStart - len), toHhmm(firstStart)];
  return ['06:00', '06:30']; // ไม่มีช่องว่าง — แถวจะขึ้น "ทับกับช่วงอื่น" ให้ผู้ใช้ปรับเอง
}

const ZONE_ERROR: Record<string, Tr> = {
  ZONE_AREA_INVALID: { th: 'ต้องใส่จังหวัดและเขต/อำเภอคู่กัน (หรือเว้นว่างทั้งหมด)', en: 'Province and district are required together (or leave all blank)' },
  WINDOWS_INVALID: { th: 'เวลาตรวจไม่ถูกต้อง (ไม่ทับกัน · เริ่มก่อนจบ · ไม่ข้ามเที่ยงคืน · ช่วงละไม่เกิน 30 นาที · ไม่เกิน 4 ช่วง)', en: 'Invalid patrol hours (no overlap · start before end · no midnight crossing · max 30 min each · max 4)' },
  ZONE_NAME_TAKEN: { th: 'มีโซนชื่อนี้แล้ว', en: 'A zone with this name exists' },
  HOUSE_NOT_FOUND: { th: 'เพิ่มไม่ได้ เพราะมีบ้านที่ไม่พบหรือยังไม่ผูกตู้ — ค้นบ้านใหม่แล้วเลือกอีกครั้ง', en: 'Can’t add: a house was not found or has no mailbox yet — search again and re-select' },
  HOUSE_INCOMPLETE: { th: 'เพิ่มไม่ได้ เพราะมีบ้านที่ข้อมูลยังไม่ครบ (ที่อยู่ / จังหวัด-เขต-แขวง / หมุด) — ให้เจ้าของบ้านกรอกให้ครบก่อน', en: 'Can’t add: a house has incomplete details (address / province-district-subdistrict / pin) — ask the owner to complete them first' },
  PLACE_INVALID: { th: 'พื้นที่ไม่ตรงรายชื่อมาตรฐาน — เลือกจังหวัด เขต/อำเภอ แขวง/ตำบลจากรายการ', en: 'Area is not in the standard list — pick province, district and subdistrict from the dropdowns' },
  PATROL_HOURS_LIMIT: { th: 'เวลาตรวจรวมต่อวันของบางตู้จะเกินเพดาน (ตู้ตื่นกินไฟมาก) — ลดเวลาตรวจลง หรือให้แอดมินขยายเพดานของตู้นั้น', en: 'A box would exceed its daily patrol-hours limit (an awake box uses a lot of power) — shorten the hours, or ask the admin to raise that box’s limit' },
  OFFICER_NOT_MEMBER: { th: 'เพิ่มไม่ได้ เพราะมีคนที่ไม่ได้เป็นสมาชิกของหน่วยงาน — โหลดรายชื่อใหม่แล้วเลือกอีกครั้ง', en: 'Can’t add: someone is not a member of this agency — reload the list and re-select' },
};

// ── L06 · โซน ───────────────────────────────────────────────

@Component({
  selector: 'app-head-zones',
  imports: [RouterLink, PageHeader, EmptyState, LoadingRows, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'โซน', en: 'Zones' })" [bell]="url('L09')" />
    <div class="stack flex-1 min-w-0">
      @if (requests().length) {
        <section class="card stack">
          <h2 class="text-base m-0!">{{ i18n.t({ th: 'คำขอจากเจ้าของบ้าน', en: 'Coverage requests' }) }}</h2>
          @for (r of requests(); track r.id) {
            <div class="row">
              <div class="min-w-0 flex-1">
                <strong>{{ r.box.house_no || r.box.name || r.box.id }}</strong>
                <p class="muted small m-0!">{{ r.owner_name }} · {{ when(r.created_at) }}</p>
              </div>
              <select class="field" [value]="zonePick()[r.id] ?? ''" (change)="pickZone(r.id, $any($event.target).value)" [attr.aria-label]="i18n.t({ th: 'เลือกโซน', en: 'Choose zone' })">
                <option value="">{{ i18n.t({ th: 'เลือกโซน', en: 'Choose zone' }) }}</option>
                @for (z of zones(); track z.id) { <option [value]="z.id">{{ z.name }}</option> }
              </select>
              <button type="button" class="btn small" [disabled]="!zonePick()[r.id] || busyReq() === r.id" (click)="decideRequest(r, true)">{{ i18n.t({ th: 'รับเข้าโซน', en: 'Accept' }) }}</button>
              <button type="button" class="btn secondary small danger-text" [disabled]="busyReq() === r.id" (click)="decideRequest(r, false)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Reject' }) }}</button>
            </div>
          }
        </section>
      }
      <div class="filter-row flex gap-[12px] items-center">
        <div class="segmented grow-seg flex-1 easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'ขอบเขตโซน', en: 'Zone scope' })">
          <button type="button" [attr.aria-pressed]="scope() === 'mine'" (click)="scope.set('mine')">{{ i18n.t({ th: 'โซนของฉัน', en: 'My zones' }) }}</button>
          <button type="button" [attr.aria-pressed]="scope() === 'all'" (click)="scope.set('all')">{{ i18n.t({ th: 'ทุกโซน', en: 'All zones' }) }}</button>
        </div>
        <a class="btn add w-auto! min-h-11! py-2! px-4! text-sm! easy:min-h-15! easy:text-md!" [routerLink]="url('L07')" [queryParams]="{ zone: 'new' }"><app-icon name="plus" [size]="18" />{{ i18n.t({ th: 'สร้างโซน', en: 'New zone' }) }}</a>
      </div>
      @if (shown().length) {
        <!-- แถวเดียวกับ L04: จุดสถานะ + ชื่อ + จำนวนบ้าน · ข้อความบอกเหตุเสมอ ไม่พึ่งสีอย่างเดียว -->
        <nav class="list zones" [attr.aria-label]="i18n.t({ th: 'โซนทั้งหมด', en: 'All zones' })">
          @for (z of shown(); track z.id) {
            @let miss = missing(z);
            <a class="row zone items-stretch! [&>app-icon]:self-center [&>app-icon]:text-text-muted" [routerLink]="url('L07')" [queryParams]="miss.length ? { zone: z.id, tab: miss[0].tab } : { zone: z.id }">
              <span class="flex-1 min-w-0">
                <span class="zt flex justify-between items-baseline gap-[12px]">
                  <span class="zn flex flex-wrap items-center gap-2 min-w-0 [&_strong]:text-md [&_strong]:[overflow-wrap:anywhere]">
                    <span class="dot" [attr.data-s]="miss.length ? 'warn' : z.officers_count ? 'run' : 'idle'" aria-hidden="true"></span>
                    <strong>{{ z.name }}</strong>
                    @if (z.is_mine) {
                      <span class="chip">{{ i18n.t({ th: 'โซนที่ฉันอยู่', en: 'My zone' }) }}</span>
                    }
                  </span>
                  <span class="zc tabular-nums flex-none text-text-muted">{{ z.houses_count }} {{ i18n.t({ th: 'หลัง', en: 'houses' }) }}</span>
                </span>
                @if (miss.length) {
                  <span class="muted small block">{{ i18n.t({ th: 'ยังตรวจไม่ได้ · ', en: 'Not inspectable · ' }) }}{{ missingText(miss) }}</span>
                }
                <span class="zm flex flex-wrap gap-[2px_12px] text-text-muted small">
                  @if (z.windows.length) { <span>{{ i18n.t({ th: 'เวลาตรวจ ', en: 'Patrol ' }) }}{{ windows(z) }}</span> }
                  @if (z.officers_count) { <span>{{ z.officers_count }}{{ i18n.t({ th: ' เจ้าหน้าที่', en: ' officers' }) }}</span> }
                  @if (!z.area) {
                    <span>{{ i18n.t({ th: 'ยังไม่ได้ตั้งพื้นที่', en: 'No area set yet' }) }}</span>
                  }
                </span>
              </span>
              <app-icon name="chevronRight" [size]="18" />
            </a>
          }
        </nav>
      } @else {
        @if (zonesFailed()) {
          <app-empty-state kind="error" [title]="i18n.t({ th: 'โหลดรายการโซนไม่สำเร็จ', en: 'Couldn’t load zones' })" (retry)="ngOnInit()" />
        } @else if (loading()) {
          <app-loading-rows [rows]="2" [label]="i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' })" />
        } @else {
          <app-empty-state [title]="i18n.t({ th: 'ยังไม่มีโซน', en: 'No zones yet' })" [hint]="i18n.t({ th: 'โซนคือกลุ่มบ้านที่เจ้าหน้าที่ดูแล — สร้างโซนแรกเพื่อเริ่ม', en: 'A zone is a group of houses your officers cover — create the first one to begin' })">
            <a class="btn" [routerLink]="url('L07')" [queryParams]="{ zone: 'new' }">{{ i18n.t({ th: 'สร้างโซน', en: 'Create a zone' }) }}</a>
          </app-empty-state>
        }
      }
    </div>
  `,
  styles: `
    /* คง CSS: จุดสถานะใช้ attribute selector ทับ .dot ส่วนกลาง + media 2 คอลัมน์ใช้ selector ลูก (> * + *, :last-child:nth-child) */
    .dot[data-s='warn'] {
      background: var(--ib-warn-fg);
    }
    .dot[data-s='idle'],
    .dot[data-s='run'] {
      background: var(--text-muted);
    }
    /* แท็บเล็ต: 2 คอลัมน์ (เส้นคั่นบางด้วย gap 1px) · คอมกลับเป็นคอลัมน์เดียว */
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
  `,
})
export class HeadZones implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly api = inject(HeadApi);
  protected readonly url = screenUrl;
  protected readonly zones = signal<Zone[]>([]);
  protected readonly scope = signal<'mine' | 'all'>('all');
  protected readonly shown = computed(() => (this.scope() === 'mine' ? this.zones().filter((z) => z.is_mine) : this.zones()));
  protected readonly loading = signal(true);
  /** โหลดโซนไม่สำเร็จ (ห้ามขึ้น "ยังไม่มีโซน") */
  protected readonly zonesFailed = signal(false);
  /** D-09: คำขอจากเจ้าของบ้าน + โซนที่หัวหน้าเลือกให้แต่ละคำขอ */
  protected readonly requests = signal<AgencyRequest[]>([]);
  protected readonly zonePick = signal<Record<string, string>>({});
  protected readonly busyReq = signal<string | null>(null);

  /** หัวหน้าคนอื่นแก้โซน → ขึ้นเองโดยไม่ต้องรีเฟรช */
  private readonly _live = liveRefresh(async () => this.zones.set(await this.api.zones('all').catch(() => this.zones())), 15_000);

  async ngOnInit(): Promise<void> {
    void this.api.loadAgency().catch(() => undefined);
    try {
      this.zones.set(await this.api.zones('all'));
      this.requests.set(await this.api.agencyRequests().catch(() => []));
      this.zonesFailed.set(false);
    } catch {
      if (!this.zones().length) this.zonesFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected readonly missing = zoneMissing;
  protected missingText(m: ReturnType<typeof zoneMissing>): string {
    return m.map((x) => this.i18n.t(x)).join(' · ');
  }

  protected windows(z: Zone): string {
    return z.windows.map((w) => w.join('–')).join(' · ') || '—';
  }

  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  protected pickZone(id: string, zoneId: string): void {
    this.zonePick.update((m) => ({ ...m, [id]: zoneId }));
  }

  protected async decideRequest(r: AgencyRequest, accept: boolean): Promise<void> {
    const zoneId = this.zonePick()[r.id];
    if (accept && !zoneId) return;
    this.busyReq.set(r.id);
    try {
      await this.api.decideAgencyRequest(r.id, accept, accept ? zoneId : undefined);
      this.requests.update((list) => list.filter((x) => x.id !== r.id));
    } catch {
      // API interceptor แจ้ง error; คงการ์ดไว้ให้ลองใหม่
    } finally {
      this.busyReq.set(null);
    }
  }

}

// ── L07 · แก้โซน / สร้างโซน ──────────────────────────────────────

@Component({
  selector: 'app-head-zone-edit',
  imports: [PageHeader, RouterLink, LoadError, EmptyState, LoadingRows, HousesMap, PlacePicker, TimeSelect, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './head-zone-edit.css',
  template: `
    <app-page-header [caption]="isNew() ? i18n.t({ th: 'สร้างโซน', en: 'New zone' }) : i18n.t({ th: 'แก้ไขโซน', en: 'Edit zone' })" [title]="name() || i18n.t({ th: 'โซนใหม่', en: 'New zone' })" [back]="url('L06')" />
    <div class="stack flex-1">
      @if (zone(); as z) {
        <div class="tabs" role="tablist" [attr.aria-label]="i18n.t({ th: 'แท็บของโซน', en: 'Zone tabs' })">
          <button type="button" role="tab" [attr.aria-selected]="tab() === 'settings'" [class.active]="tab() === 'settings'" (click)="tab.set('settings')">{{ i18n.t({ th: 'ตั้งค่า', en: 'Settings' }) }}</button>
          <button type="button" role="tab" [attr.aria-selected]="tab() === 'houses'" [class.active]="tab() === 'houses'" (click)="tab.set('houses')">{{ i18n.t({ th: 'บ้าน', en: 'Houses' }) }} ({{ activeCount(z.houses) }})</button>
          <button type="button" role="tab" [attr.aria-selected]="tab() === 'officers'" [class.active]="tab() === 'officers'" (click)="tab.set('officers')">{{ i18n.t({ th: 'เจ้าหน้าที่', en: 'Officers' }) }} ({{ z.officers.length }})</button>
        </div>
      }
      @if (!isNew() && !zone()) {
        <!-- ระหว่างโหลดโซนเดิม ห้ามโชว์ฟอร์มว่าง (ดูเหมือนโซนใหม่ แล้วกดบันทึกทับได้) -->
        <app-loading-rows [rows]="3" [label]="i18n.t({ th: 'กำลังโหลดโซน…', en: 'Loading zone…' })" />
      } @else if (tab() === 'settings' || isNew()) {
      <section class="card stack">
        <label class="field">
          <span>{{ i18n.t({ th: 'ชื่อโซน', en: 'Zone name' }) }}</span>
          <input maxlength="50" [value]="name()" (input)="name.set($any($event.target).value)" />
        </label>
        <fieldset class="stack area" id="zone-area">
          <legend><strong>{{ i18n.t({ th: 'พื้นที่ที่โซนนี้ดูแล', en: 'Area this zone covers' }) }}</strong></legend>
          <span class="muted small easy-hide">{{ i18n.t({ th: 'ตอนเพิ่มบ้าน จะเห็นเฉพาะบ้านที่อยู่ในพื้นที่นี้', en: 'When adding houses you will only see houses inside this area' }) }}</span>
          <app-place-picker [province]="province()" [district]="district()" [subdistrict]="subdistrict()" [subdistrictRequired]="false" (changed)="setArea($event)" />
          @if (zone()?.area; as a) {
          }
        </fieldset>
        <fieldset class="stack hours border-0 p-0 m-0 min-w-0 [&>legend]:w-full [&>legend]:p-0 [&>legend]:mb-2">
          <legend class="head flex items-center justify-between">
            <strong>{{ i18n.t({ th: 'เวลาตรวจ', en: 'Patrol hours' }) }}</strong>
            <span class="muted small">{{ i18n.t({ th: 'เวลาไทย · 24 ชม.', en: 'Thai time · 24 h' }) }}</span>
          </legend>
          <!-- แก้ช่วงเวลาตรงในแถวได้เลย (เดิมต้องเลือกเวลาแล้วกด "เพิ่มช่วง" อีกปุ่มก่อนบันทึก — ลืมกดแล้วเวลาหาย) -->
          <div class="flex flex-col gap-2" aria-live="polite">
            @for (w of windows(); track $index; let i = $index) {
              @let bad = rowProblem(i);
              <div class="win-row" [class.bad]="bad">
                <span class="win-n" aria-hidden="true">{{ i + 1 }}</span>
                <span class="win-from" aria-hidden="true">{{ i18n.t({ th: 'เริ่ม', en: 'from' }) }}</span>
                <app-time-select [value]="w[0]" [label]="i18n.t({ th: 'ช่วงที่ ' + (i + 1) + ' เริ่ม', en: 'Window ' + (i + 1) + ' from' })" (changed)="setWindow(i, 0, $event)" />
                <span class="win-to">{{ i18n.t({ th: 'ถึง', en: 'to' }) }}</span>
                <app-time-select [value]="w[1]" [label]="i18n.t({ th: 'ช่วงที่ ' + (i + 1) + ' ถึง', en: 'Window ' + (i + 1) + ' to' })" (changed)="setWindow(i, 1, $event)" />
                <button type="button" class="icon-btn grid place-items-center flex-none size-11 border border-line rounded-control bg-surface text-text-muted cursor-pointer hover:text-sos hover:border-sos" (click)="removeWindow(i)" [attr.aria-label]="i18n.t({ th: 'ลบช่วงที่ ', en: 'Remove window ' }) + (i + 1)">
                  <app-icon name="close" [size]="18" />
                </button>
                @if (bad) {
                  <span class="win-err small">{{ i18n.t(bad) }}</span>
                }
              </div>
            } @empty {
              <p class="warn-text small">{{ i18n.t({ th: 'ยังไม่มีเวลาตรวจ — ตู้จะไม่รับงานตรวจ', en: 'No patrol hours — boxes won’t take inspections' }) }}</p>
            }
          </div>
          @if (windows().length < maxWindows) {
            <button type="button" class="btn secondary inline-flex! items-center! justify-center! gap-1.5!" (click)="addWindow()">
              <app-icon name="plus" [size]="18" />{{ i18n.t({ th: 'เพิ่มช่วงเวลา', en: 'Add a window' }) }}
            </button>
          }
          <p class="muted small">
            @if (windows().length) {
              <span [class.warn-text]="overLimit()">{{ i18n.t({ th: 'รวม ', en: 'Total ' }) }}{{ durationText() }}{{ i18n.t({ th: '/วัน', en: '/day' }) }}@if (zone()?.patrol_limit_hours; as lim) { {{ i18n.t({ th: '(เพดาน ', en: '(limit ' }) }}{{ lim }} {{ i18n.t({ th: 'ชม.)', en: 'h)' }) }} }</span> ·
            }
            {{ i18n.t({ th: 'ข้ามเที่ยงคืนให้แยกเป็น 2 ช่วง', en: 'Split overnight hours into 2 windows' }) }}
          </p>
        </fieldset>
        @if (error(); as e) {
          <p class="err small text-sos" role="alert">{{ i18n.t(e) }}</p>
        }
        @if (dirty() && !isNew()) {
          <p class="small m-0 text-orange font-strong" role="status">{{ i18n.t({ th: 'มีการแก้ไขที่ยังไม่บันทึก', en: 'You have unsaved changes' }) }}</p>
        }
        <button type="button" class="btn" [disabled]="busy() || !name().trim() || (!isNew() && !dirty())" (click)="saveBasics()">
          {{ busy() ? i18n.t({ th: 'กำลังบันทึก…', en: 'Saving…' }) : isNew() ? i18n.t({ th: 'สร้างโซน', en: 'Create zone' }) : i18n.t({ th: 'บันทึกการตั้งค่า', en: 'Save settings' }) }}
        </button>
      </section>

      @if (isNew()) {
        <p class="muted small">{{ i18n.t({ th: 'กด "สร้างโซน" ก่อน แล้วจะเพิ่มบ้านและเจ้าหน้าที่ได้ในหน้านี้', en: 'Press “Create zone” first — then you can add houses and officers here' }) }}</p>
      }
      @if (zone()) {
        <button type="button" class="btn secondary danger-outline easy-hide" (click)="remove()">{{ i18n.t({ th: 'ลบโซนนี้', en: 'Delete this zone' }) }}</button>
      }
      }
      @if (zone(); as z) {
        @if (tab() === 'houses') {
        <div class="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
        <section class="card stack">
          <div class="head flex items-center justify-between">
            <strong>{{ i18n.t({ th: 'บ้านในโซน', en: 'Houses' }) }} ({{ activeCount(z.houses) }})</strong>
            @if (z.houses.length - activeCount(z.houses); as wait) {
              <span class="muted small">{{ i18n.t({ th: 'รอเจ้าของยืนยัน ', en: 'Awaiting owner ' }) }}{{ wait }}</span>
            }
          </div>
          @if (areaReady()) {
            @if (mapPoints().length) {
              <app-houses-map [points]="mapPoints()" [(selected)]="mapSelected" (toggle)="togglePick($event)" [height]="display.easyMode() ? 200 : 260" />
              <div class="map-legend muted small" [attr.aria-label]="i18n.t({ th: 'คำอธิบายหมุด', en: 'Pin legend' })">
                <span><i class="lg ok"></i>{{ i18n.t({ th: 'อยู่ในโซนนี้', en: 'In this zone' }) }}</span>
                <span><i class="lg warn"></i>{{ i18n.t({ th: 'รอเจ้าของยืนยัน', en: 'Waiting for owner' }) }}</span>
                <span><i class="lg picked"></i>{{ i18n.t({ th: 'เลือกอยู่', en: 'Selected' }) }}</span>
              </div>
            } @else {
              <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีบ้านที่ปักหมุด — แผนที่จะแสดงเมื่อเจ้าของบ้านปักหมุดแล้ว', en: 'No pinned houses yet — the map shows them once owners pin their house' }) }}</p>
            }
          }
          <div class="flex flex-col">
            @for (h of z.houses; track h.box_id) {
              <div class="house-row flex items-center gap-2.5 py-2.5 not-first:border-t not-first:border-line easy:min-h-16" [class.pending]="h.pending">
                <span class="flex-1">
                  <strong>{{ h.house_no ?? h.box_id }}</strong>
                  @if (h.area) { <span class="muted small block">{{ h.area }}</span> }
                  <span class="muted small block whitespace-nowrap">{{ h.box_id }}</span>
                  @if (h.pending) {
                    <span class="chip warn mt-1">{{ i18n.t({ th: 'รอเจ้าของบ้านยืนยัน', en: 'Awaiting owner' }) }}</span>
                  }
                </span>
                <button type="button" class="icon-btn grid place-items-center flex-none size-11 border border-line rounded-control bg-surface text-text-muted cursor-pointer hover:text-sos hover:border-sos" (click)="askRemoveHouse(h)" [attr.aria-label]="(h.pending ? i18n.t({ th: 'ถอนคำขอ ', en: 'Withdraw request ' }) : i18n.t({ th: 'นำออก ', en: 'Remove ' })) + (h.house_no ?? h.box_id) + (h.box_name ? ' ' + h.box_name : '')">
                  <app-icon name="close" [size]="18" />
                </button>
              </div>
            } @empty {
              <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มีบ้านในโซน', en: 'No houses in this zone yet' })" [hint]="areaReady() ? i18n.t({ th: 'เลือกบ้านจากรายการด้านล่าง แล้วกดส่งคำขอ', en: 'Pick houses from the list below, then send requests' }) : ''" />
            }
          </div>
        </section>

        <!-- เพิ่มบ้าน แยกการ์ดจากรายการบ้านในโซน — ไม่ปนกันว่าแถวไหน "อยู่แล้ว" แถวไหน "เลือกเพื่อเพิ่ม" -->
        <section class="card stack">
          <div class="head flex items-center justify-between">
            <strong>{{ i18n.t({ th: 'เพิ่มบ้านเข้าโซน', en: 'Add houses' }) }}</strong>
            @if (zone()?.area; as a) {
              <span class="muted small overflow-hidden text-ellipsis whitespace-nowrap">{{ a.district }}</span>
            }
          </div>
          @if (!areaReady()) {
            <p class="info-box small" role="status">
              {{ i18n.t({ th: 'โซนนี้ยังไม่ตั้งจังหวัด/อำเภอ — ตั้งพื้นที่ในแท็บ “ตั้งค่า” ก่อนจึงจะเพิ่มบ้านได้', en: 'Set the area in the “Settings” tab first to add houses' }) }}
              <button type="button" class="see-all" (click)="goArea()">{{ i18n.t({ th: 'ไปตั้งพื้นที่', en: 'Set the area' }) }}</button>
            </p>
          } @else {
          @if (overLimit()) {
            <!-- เซิร์ฟเวอร์จะตีกลับ PATROL_HOURS_LIMIT ตอนส่งคำขอ — บอกก่อนให้แก้ต้นเหตุ ไม่ต้องรอเลือกบ้านแล้วล้ม -->
            <p class="info-box small bg-warn-bg! border-[color-mix(in_srgb,var(--orange-line)_45%,transparent)]!" role="status">
              {{ i18n.t({ th: 'เวลาตรวจรวมเกินเพดานของตู้ — ลดเวลาตรวจก่อน ไม่งั้นส่งคำขอเพิ่มบ้านไม่ผ่าน', en: 'Patrol hours exceed the box limit — shorten them or add-house requests will fail' }) }}
              <button type="button" class="see-all" (click)="tab.set('settings')">{{ i18n.t({ th: 'ไปแก้เวลาตรวจ', en: 'Edit patrol hours' }) }}</button>
            </p>
          }
          <form class="flex items-stretch gap-2 [&_input]:flex-1! [&_input]:min-w-0! [&_input]:[font:inherit]! [&_input]:min-h-12! [&_input]:px-3.5! [&_input]:py-1.5! [&_input]:rounded-control! [&_input]:border-[1.5px]! [&_input]:border-[color-mix(in_srgb,var(--text-muted)_38%,transparent)]! [&_input]:bg-bg! [&_input]:text-text! easy:[&_input]:min-h-[52px]! easy:[&_input]:text-md!" (submit)="$event.preventDefault(); search()">
            <input type="search" [attr.aria-label]="i18n.t({ th: 'ค้นบ้าน', en: 'Search houses' })" [placeholder]="i18n.t({ th: 'เลขที่ หรือหมู่บ้าน', en: 'House no. or village' })" [value]="q()" (input)="q.set($any($event.target).value)" />
            <button type="submit" class="btn secondary w-auto! min-h-11! px-3.5! py-2!" [disabled]="searching()">{{ i18n.t({ th: 'ค้น', en: 'Search' }) }}</button>
          </form>
          <!-- แหล่งรายการ: แนะนำ (ค่าเริ่ม) / ยังไม่มีใครดูแล / ผลค้น — แทนปุ่มใหญ่ 2 ปุ่มที่ดูเหมือนคำสั่งคนละอย่าง -->
          <div class="segmented easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'แสดงบ้าน', en: 'Show houses' })">
            <button type="button" [attr.aria-pressed]="mode() === 'suggest'" [disabled]="searching()" (click)="suggest()">{{ i18n.t({ th: 'แนะนำ', en: 'Suggested' }) }}</button>
            <button type="button" [attr.aria-pressed]="mode() === 'browse'" [disabled]="searching()" (click)="browse()">{{ i18n.t({ th: 'ยังไม่มีใครดูแล', en: 'Not covered' }) }}</button>
          </div>
          @if (mode() === 'search') {
            <button type="button" class="see-all self-start" (click)="q.set(''); suggest()">{{ i18n.t({ th: 'ล้างคำค้น · กลับไปบ้านที่แนะนำ', en: 'Clear search · back to suggestions' }) }}</button>
          }
          <div class="flex gap-2 flex-wrap easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'ตัวกรอง', en: 'Filters' })">
            @if (mode() === 'search') {
              <label class="chip-toggle"><input type="checkbox" [checked]="onlyUnzoned()" (change)="onlyUnzoned.set($any($event.target).checked); refilter()" />{{ i18n.t({ th: 'ยังไม่มีใครดูแล', en: 'Not covered yet' }) }}</label>
            }
            <label class="chip-toggle"><input type="checkbox" [checked]="onlyOnline()" (change)="onlyOnline.set($any($event.target).checked); refilter()" />{{ i18n.t({ th: 'เฉพาะตู้ออนไลน์', en: 'Online boxes only' }) }}</label>
          </div>
          @if (searchFailed()) {
            <app-load-error (retry)="rerun()" />
          } @else if (searched()) {
            <div class="flex items-center justify-between gap-2">
              <span class="muted small">{{ i18n.t({ th: 'พบ ', en: 'Found ' }) }}{{ hits().length }}{{ hitTotal() > hits().length ? ' / ' + hitTotal() : '' }}{{ i18n.t({ th: ' หลัง', en: ' houses' }) }}{{ picked().size ? i18n.t({ th: ' · เลือก ', en: ' · selected ' }) + picked().size : '' }}</span>
              @if (hitTotal() > hits().length) {
                <span class="muted small">{{ i18n.t({ th: 'แสดง 20 หลังแรก — พิมพ์คำค้นให้แคบลงเพื่อดูที่เหลือ', en: 'Showing the first 20 — narrow the search to see more' }) }}</span>
              }
              @if (addable().length > 1) {
                <button type="button" class="see-all" (click)="selectAllPicks()">{{ i18n.t({ th: 'เลือกที่แสดงทั้งหมด', en: 'Select all shown' }) }}</button>
              }
            </div>
            <div class="flex flex-col">
              @for (h of hits(); track h.box_id) {
                @let canPick = selectable(h);
                <label class="hit easy:min-h-16 {{ !canPick ? 'opacity-[0.72]' : '' }} {{ picked().has(h.box_id) ? 'bg-brand-lighter rounded-control px-2 -mx-2' : '' }}" [class.done]="!canPick" [class.picked]="picked().has(h.box_id)">
                  <input type="checkbox" [checked]="picked().has(h.box_id)" [disabled]="!canPick" (change)="togglePick(h.box_id)" />
                  <span class="flex-1">
                    <!-- เลขเดียวกับหมุดบนแผนที่ -->
                    @if (pinNo().get(h.box_id); as n) {
                      <span class="hit-n inline-grid place-items-center min-w-[22px] h-[22px] px-[5px] me-1.5 rounded-[11px] bg-action-bg text-action-fg text-xs font-strong tabular-nums align-[1px]" [attr.aria-label]="i18n.t({ th: 'หมุดที่ ', en: 'Pin ' }) + n">{{ n }}</span>
                    }
                    <strong>{{ h.house_no ?? h.box_id }}</strong>
                    @if (h.area) { <span class="chip">{{ h.area }}</span> }
                    <span class="muted small block">@if (h.locality) { {{ h.locality }} · }<span class="whitespace-nowrap">{{ h.box_id }}</span></span>
                    @if (h.complete === false) {
                      <span class="warn-text small block">{{ i18n.t({ th: 'เพิ่มไม่ได้ · ขาด ', en: 'Can’t add · missing ' }) }}{{ missingText(h) }}</span>
                    }
                    <span class="muted small block">
                      {{ statusText(h) }} ·
                      @if (!h.zones.length) {
                        <span class="warn-text">{{ i18n.t({ th: 'ยังไม่มีใครดูแล', en: 'nobody covers it yet' }) }}</span>
                      } @else {
                        {{ i18n.t({ th: 'อยู่ในโซน: ', en: 'In zones: ' }) }}{{ zonesOf(h) }}
                      }
                    </span>
                  </span>
                  @if (pendingHere(h.box_id)) {
                    <span class="chip warn">{{ i18n.t({ th: 'รอเจ้าของบ้านยืนยัน', en: 'Awaiting owner' }) }}</span>
                  } @else if (inZone(h.box_id)) {
                    <span class="chip">{{ i18n.t({ th: 'อยู่ในโซนนี้แล้ว', en: 'In this zone' }) }}</span>
                  }
                </label>
              }
            </div>
            @if (picked().size) {
              <!-- ติดล่างจอระหว่างเลื่อนรายการ — ไม่ต้องเลื่อนกลับขึ้นไปหาปุ่มส่ง -->
              <div class="sticky bottom-3 z-2 flex flex-wrap items-center gap-2 px-3 py-2.5 border border-[color-mix(in_srgb,var(--brand)_30%,var(--line))] rounded-control bg-surface shadow-[0_6px_18px_rgb(0_0_0/18%)] [&_.btn]:w-auto! [&_.btn]:min-h-11! [&_.btn]:px-4! [&_.btn]:py-2! [&_.btn]:ms-auto">
                <span><strong>{{ picked().size }}</strong>{{ i18n.t({ th: ' หลังที่เลือก', en: ' selected' }) }}</span>
                <button type="button" class="see-all" (click)="clearPicks()">{{ i18n.t({ th: 'ล้าง', en: 'Clear' }) }}</button>
                <button type="button" class="btn" [disabled]="savingHouses()" (click)="addPicked()">{{ savingHouses() ? i18n.t({ th: 'กำลังส่ง…', en: 'Sending…' }) : i18n.t({ th: 'ส่งคำขอ', en: 'Send requests' }) }}</button>
              </div>
            }
            @if (!hits().length) {
              <p class="muted small">
                {{ mode() === 'suggest'
                  ? i18n.t({ th: 'ไม่มีบ้านแนะนำเพิ่ม — ลองพิมพ์ค้นบ้านเอง', en: 'No more suggestions — try searching' })
                  : mode() === 'browse'
                  ? i18n.t({ th: 'ไม่มีบ้านที่รอเพิ่ม — ทุกหลังมีหน่วยงานดูแลแล้ว', en: 'Nothing waiting — every house is covered' })
                  : i18n.t({ th: 'ไม่พบ — ค้นได้เฉพาะบ้านที่เจ้าของผูกตู้แล้ว และเลขที่ต้องตรงกับที่เจ้าของกรอก', en: 'Nothing found — only houses with a bound box, and the number must match what the owner entered' }) }}
              </p>
            }
          }
          <p class="muted small easy-hide">{{ i18n.t({ th: 'เจ้าของบ้านต้องกดยอมรับก่อน', en: 'The owner must accept first' }) }}</p>
          }
        </section>
        </div>
        }

        @if (tab() === 'officers') {
        <section class="card stack">
          <div class="section-head">
            <div>
              <strong>{{ i18n.t({ th: 'เจ้าหน้าที่ในโซน', en: 'Officers in this zone' }) }}</strong>
              <span class="muted small block">{{ i18n.t({ th: 'เลือกคนที่จะมาตรวจโซนนี้', en: 'Choose who patrols this zone' }) }}</span>
            </div>
            <span class="chip brand">{{ z.officers.length }} {{ i18n.t({ th: 'คน', en: 'people' }) }}</span>
          </div>
          <div class="flex items-stretch gap-2 [&_input]:flex-1! [&_input]:min-w-0! [&_input]:[font:inherit]! [&_input]:min-h-12! [&_input]:px-3.5! [&_input]:py-1.5! [&_input]:rounded-control! [&_input]:border-[1.5px]! [&_input]:border-[color-mix(in_srgb,var(--text-muted)_38%,transparent)]! [&_input]:bg-bg! [&_input]:text-text! easy:[&_input]:min-h-[52px]! easy:[&_input]:text-md!">
            <input type="search" [attr.aria-label]="i18n.t({ th: 'ค้นเจ้าหน้าที่', en: 'Search officers' })" [placeholder]="i18n.t({ th: 'ค้นชื่อ / ตำแหน่ง / เลขประจำตัว', en: 'Name / position / staff no.' })" [value]="memberQ()" (input)="memberQ.set($any($event.target).value)" />
          </div>
          @if (savingOfficers()) {
            <p class="muted small" role="status">{{ i18n.t({ th: 'กำลังบันทึก…', en: 'Saving…' }) }}</p>
          }
          <div class="flex flex-col gap-2">
            @for (m of filteredMembers(); track m.id) {
              <label class="member flex items-center gap-3 p-3 border border-line rounded-control bg-surface cursor-pointer easy:min-h-18 easy:p-3.5 {{ inOfficers(m.id) ? 'border-brand! bg-[color-mix(in_srgb,var(--surface)_94%,var(--brand)_6%)]!' : '' }}">
                <span class="avatar grid place-items-center flex-none size-[42px] rounded-full bg-brand-lighter text-brand-text font-strong text-sm easy:size-12 easy:text-base" aria-hidden="true">{{ memberInitials(m.display_name) }}</span>
                <span class="flex-1">
                  <span class="flex items-center flex-wrap gap-1.5">
                    <strong>{{ m.display_name }}</strong>
                    @if (m.is_head) { <span class="chip brand">{{ i18n.t({ th: 'หัวหน้า', en: 'Head' }) }}</span> }
                  </span>
                  <span class="muted small block">{{ m.position || i18n.t({ th: 'เจ้าหน้าที่', en: 'Officer' }) }}@if (m.staff_no) { · {{ m.staff_no }} }</span>
                  @if (m.zones.length || m.last_inspection_at) {
                    <span class="muted small block">@if (m.zones.length) {{{ i18n.t({ th: 'อยู่ ', en: 'In ' }) }}{{ m.zones.length }}{{ i18n.t({ th: ' โซน', en: ' zones' }) }}}@if (m.zones.length && m.last_inspection_at) { · }@if (m.last_inspection_at) {{{ i18n.t({ th: 'ตรวจล่าสุด ', en: 'last check ' }) }}{{ updated(m.last_inspection_at) }}}</span>
                  }
                </span>
                <input class="flex-none size-[22px]! accent-brand" type="checkbox" [checked]="inOfficers(m.id)" (change)="toggleOfficer(m.id, $any($event.target).checked, $event)" [attr.aria-label]="m.display_name" />
              </label>
            } @empty {
              @if (memberQ().trim()) {
                <app-empty-state kind="search" compact [hint]="i18n.t({ th: 'ลองพิมพ์ชื่อหรือเลขประจำตัวบางส่วน', en: 'Try part of the name or staff no.' })" />
              } @else {
                <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มีสมาชิกที่ใช้งานได้', en: 'No active members yet' })" [hint]="i18n.t({ th: 'ให้เจ้าหน้าที่สมัครด้วยรหัสกลุ่ม แล้วอนุมัติที่หน้าสมาชิก', en: 'Officers sign up with the group code, then you approve them on the Members page' })">
                  <a class="btn secondary" [routerLink]="url('L05')">{{ i18n.t({ th: 'สมาชิก', en: 'Members' }) }}</a>
                </app-empty-state>
              }
            }
          </div>
        </section>
        }
      }
    </div>
  `,
  styles: `
    .browse {
      align-self: flex-start;
    }
    .map-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 14px;
      padding-block-start: 6px;
    }
    .map-legend span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .lg {
      display: inline-block;
      inline-size: 10px;
      block-size: 10px;
      border-radius: 50%;
      border: 2px solid var(--map-ring);
      box-shadow: 0 0 0 1px var(--line);
    }
    .lg.ok { background: var(--ok); }
    .lg.warn { background: var(--warn); }
    .lg.picked { background: var(--map-picked); }
    .warn-text {
      color: var(--orange);
      font-weight: var(--fw-strong);
    }
    .hit,
    .officer {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 0;
      border-block-start: 1px solid var(--line);
    }
    .officer input {
      inline-size: 22px;
      block-size: 22px;
    }
    .block {
      display: block;
    }
    .danger-outline {
      color: var(--sos);
    }
  `,
})
export class HeadZoneEdit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(HeadApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly router = inject(Router);
  protected readonly display = inject(DisplaySettings);
  protected readonly url = screenUrl;
  protected readonly maxWindows = MAX_WINDOWS;
  /** ?tab= — เปิดแท็บที่ต้องแก้ได้ตรง (จากป้าย "ยังตรวจไม่ได้") */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly tab = linkedSignal<'settings' | 'houses' | 'officers'>(() => {
    const t = this.tabParam();
    return t === 'houses' || t === 'officers' ? t : 'settings';
  });
  protected readonly mapSelected = signal<string | null>(null);
  protected readonly memberQ = signal('');
  protected readonly savingOfficers = signal(false);
  private initialTabSet = false;

  protected readonly filteredMembers = computed(() => {
    const q = this.memberQ().trim().toLowerCase();
    if (!q) return this.members();
    return this.members().filter((m) => `${m.display_name} ${m.position} ${m.staff_no}`.toLowerCase().includes(q));
  });
  /** ?zone=<uuid>|new */
  readonly zoneParam = input<string | undefined>(undefined, { alias: 'zone' });
  protected readonly isNew = computed(() => !this.zoneParam() || this.zoneParam() === 'new');

  protected readonly zone = signal<ZoneDetail | null>(null);
  protected readonly members = signal<Member[]>([]);
  protected readonly name = signal('');
  protected readonly windows = signal<[string, string][]>([]);
  protected readonly province = signal('');
  protected readonly district = signal('');
  protected readonly subdistrict = signal('');

  /** เลือกพื้นที่โซนจาก dropdown (จังหวัด → เขต/อำเภอ → แขวง/ตำบล) */
  protected setArea(c: PlaceChange): void {
    this.province.set(c.province);
    this.district.set(c.district);
    this.subdistrict.set(c.subdistrict);
  }
  protected readonly error = signal<Tr | null>(null);
  protected readonly busy = signal(false);
  protected readonly q = signal('');
  protected readonly hits = signal<HouseHit[]>([]);
  protected readonly hitTotal = signal(0);
  protected readonly searched = signal(false);
  protected readonly onlyUnzoned = signal(false);
  protected readonly onlyOnline = signal(false);
  protected readonly mode = signal<'search' | 'browse' | 'suggest'>('search');
  protected readonly searchedFor = signal('');
  protected readonly addable = computed(() => this.hits().filter((h) => this.selectable(h)));
  /** ติ๊กบ้านหลายหลังแล้วส่งคำขอครั้งเดียว (แทนการกด + ทีละหลัง) */
  protected readonly picked = signal<Set<string>>(new Set());
  protected readonly searching = signal(false);
  protected readonly searchFailed = signal(false);
  protected readonly savingHouses = signal(false);
  private autoBrowsed = false;

  /** หมุดแผนที่: บ้านในโซน + ผลค้นหา (เฉพาะที่มีพิกัด) */
  protected readonly mapPoints = computed<HouseMapPoint[]>(() => {
    const pts: HouseMapPoint[] = [];
    const zoneIds = new Set<string>();
    for (const h of this.zone()?.houses ?? []) {
      if (h.lat == null || h.lng == null) continue;
      zoneIds.add(h.box_id);
      pts.push({ box_id: h.box_id, label: h.house_no ?? h.box_id, lat: Number(h.lat), lng: Number(h.lng), kind: h.pending ? 'pending' : 'zone' });
    }
    let n = 0;
    for (const h of this.hits()) {
      if (h.lat == null || h.lng == null || zoneIds.has(h.box_id)) continue;
      n += 1;
      pts.push({
        box_id: h.box_id,
        label: h.house_no ?? h.box_id,
        lat: Number(h.lat),
        lng: Number(h.lng),
        kind: 'hit',
        n,
        picked: this.picked().has(h.box_id),
      });
    }
    return pts;
  });

  /** box_id → เลขหมุดบนแผนที่ (ผลค้นที่มีพิกัด) */
  protected readonly pinNo = computed(() => new Map(this.mapPoints().filter((p) => p.n).map((p) => [p.box_id, p.n!])));

  constructor() {
    effect(() => {
      const id = this.zoneParam();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string | undefined): Promise<void> {
    // โหลดซ้ำโซนเดิม (หลังบันทึก) ไม่ล้างจอ — ล้างเฉพาะตอนเปลี่ยนโซน ไม่งั้นจอว่างชั่วครู่และปุ่มที่กดระหว่างนั้นหาย
    if (this.zone()?.id !== id) {
      this.zone.set(null);
      this.mapSelected.set(null);
    }
    this.error.set(null);
    this.members.set(await this.api.members('active').catch(() => this.members()));
    if (!id || id === 'new') {
      this.name.set('');
      this.windows.set([]);
      this.province.set('');
      this.district.set('');
      this.subdistrict.set('');
      this.saved.set(this.snapshot());
      if (!this.initialTabSet) {
        this.initialTabSet = true;
        this.tab.set('settings');
      }
      return;
    }
    try {
      const z = await this.api.zone(id);
      this.zone.set(z);
      if (!this.initialTabSet) {
        this.initialTabSet = true;
        this.tab.set((this.tabParam() as 'settings' | 'houses' | 'officers' | undefined) ?? 'houses');
      }
      this.name.set(z.name);
      this.windows.set(z.windows);
      this.province.set(z.area?.province ?? '');
      this.district.set(z.area?.district ?? '');
      this.subdistrict.set(z.area?.subdistrict ?? '');
      this.saved.set(this.snapshot());
      // เปิดโซนครั้งแรก → โชว์บ้านที่ยังไม่มีใครดูแลเลย (ไม่ต้องกดปุ่มก่อน)
      if (!this.autoBrowsed && z.area) {
        this.autoBrowsed = true;
        void this.suggest();
      }
    } catch {
      // โซนถูกลบ / ไม่อยู่ในหน่วยงาน — บอกเหตุผลก่อนพากลับ (เดิมเด้งกลับเงียบ ๆ)
      this.toast.error({ th: 'เปิดโซนนี้ไม่ได้ — อาจถูกลบไปแล้ว หรืออินเทอร์เน็ตขัดข้อง', en: 'Couldn’t open this zone — it may have been deleted, or the connection failed' });
      void this.router.navigateByUrl(screenUrl('L06'), { replaceUrl: true });
    }
  }

  /** เพิ่มแถวใหม่ต่อจากช่วงสุดท้าย (3 ชม.) — ผู้ใช้ปรับเวลาในแถวได้ทันที */
  protected addWindow(): void {
    this.error.set(null);
    this.windows.update((w) => [...w, nextWindow(w)]);
  }

  protected removeWindow(i: number): void {
    this.error.set(null);
    this.windows.update((w) => w.filter((_, j) => j !== i));
  }

  protected setWindow(i: number, part: 0 | 1, value: string): void {
    this.error.set(null);
    this.windows.update((w) => w.map((x, j) => (j === i ? ((part === 0 ? [value, x[1]] : [x[0], value]) as [string, string]) : x)));
  }

  /** ปัญหาของแถว i (เริ่มไม่ก่อนจบ / ทับแถวอื่น) — ขึ้นใต้แถวทันที ไม่ต้องรอกดบันทึก */
  protected rowProblem(i: number): Tr | null {
    const w = this.windows();
    const [f, t] = w[i];
    if (f >= t) return { th: 'เวลาเริ่มต้องก่อนเวลาสิ้นสุด', en: 'Start must be before end' };
    if (tooLong(f, t)) return { th: 'ช่วงละไม่เกิน 30 นาที', en: 'Each window can be at most 30 minutes' };
    if (windowProblem(f, t, w.filter((_, j) => j !== i))) return { th: 'ทับกับช่วงอื่น', en: 'Overlaps another window' };
    return null;
  }

  /** ค่าที่โหลดมาล่าสุด — ใช้บอก "ยังไม่บันทึก" และปิดปุ่มบันทึกเมื่อไม่มีอะไรเปลี่ยน */
  private readonly saved = signal('');
  private snapshot(): string {
    return JSON.stringify([this.name().trim(), [...this.windows()].sort(), this.areaBody()]);
  }
  protected readonly dirty = computed(() => this.snapshot() !== this.saved());
  protected readonly overLimit = computed(() => {
    const lim = this.zone()?.patrol_limit_hours;
    return !!lim && this.totalMinutes() > lim * 60;
  });

  /** POST /agency/zones (สร้าง) · PATCH /agency/zones/:id (ชื่อ + เวลาตรวจ) */
  protected async saveBasics(): Promise<void> {
    if (this.windows().some((_, i) => this.rowProblem(i))) {
      this.error.set({ th: 'แก้ช่วงเวลาที่ขึ้นสีแดงก่อนบันทึก', en: 'Fix the highlighted windows before saving' });
      return;
    }
    const windows = [...this.windows()].sort((a, b) => a[0].localeCompare(b[0]));
    this.windows.set(windows);
    this.busy.set(true);
    this.error.set(null);
    try {
      if (this.isNew()) {
        const z = await this.api.createZone(this.name().trim(), windows, this.areaBody());
        this.toast.show({ th: 'สร้างโซนแล้ว — เพิ่มบ้านและเจ้าหน้าที่ต่อ', en: 'Zone created — now add houses and officers' });
        void this.router.navigate([screenUrl('L07')], { queryParams: { zone: z.id }, replaceUrl: true });
      } else {
        await this.api.updateZone(this.zone()!.id, { name: this.name().trim(), windows, ...this.areaBody() });
        this.toast.show({ th: 'บันทึกแล้ว — ตู้ได้เวลาตรวจใหม่ตอนรายงานครั้งถัดไป', en: 'Saved — boxes get the new hours at their next report' });
        await this.load(this.zone()!.id);
      }
    } catch (err) {
      const e = apiError(err);
      this.error.set(ZONE_ERROR[e.code ?? ''] ?? { th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t save — check your connection and try again' });
    } finally {
      this.busy.set(false);
    }
  }

  /** ว่างทั้งสามช่อง = ล้างพื้นที่ · ต้องมีจังหวัดและเขต/อำเภอคู่กัน */
  private areaBody(): { province: string; district: string; subdistrict: string } {
    return { province: this.province().trim(), district: this.district().trim(), subdistrict: this.subdistrict().trim() };
  }

  /** ปุ่ม "ไปตั้งพื้นที่" — สลับไปแท็บตั้งค่าแล้วเลื่อนไปการ์ดพื้นที่ */
  protected goArea(): void {
    this.tab.set('settings');
    setTimeout(() => document.getElementById('zone-area')?.scrollIntoView({ block: 'start' }), 0);
  }

  protected readonly areaReady = computed(() => !!this.zone()?.area);

  protected async search(): Promise<void> {
    const q = this.q().trim();
    if (!q) return this.browse();
    this.mode.set('search');
    this.searchedFor.set(q);
    this.picked.set(new Set());
    this.searching.set(true);
    this.searchFailed.set(false);
    try {
      const r = await this.api.searchHouses(q, { unzoned: this.onlyUnzoned(), online: this.onlyOnline(), zone: this.zone()?.id });
      this.hits.set(r.data);
      this.hitTotal.set(r.total);
    } catch {
      this.hits.set([]);
      this.hitTotal.set(0);
      this.searchFailed.set(true);
    } finally {
      this.searched.set(true);
      this.searching.set(false);
    }
  }

  /** บ้านที่เจ้าของผูกตู้แล้วแต่ยังไม่มีหน่วยงานไหนดูแล */
  protected async browse(): Promise<void> {
    this.mode.set('browse');
    this.picked.set(new Set());
    this.searching.set(true);
    this.searchFailed.set(false);
    try {
      const r = await this.api.searchHouses('', { unzoned: true, online: this.onlyOnline(), zone: this.zone()?.id });
      this.hits.set(r.data);
      this.hitTotal.set(r.total);
    } catch {
      this.hits.set([]);
      this.hitTotal.set(0);
      this.searchFailed.set(true);
    } finally {
      this.searched.set(true);
      this.searching.set(false);
    }
  }

  /** ✅ 2026-11-16 บ้านที่แนะนำ: ข้อมูลครบ อยู่ในพื้นที่โซน ยังไม่อยู่ในโซนนี้ · บ้านที่ยังไม่มีใครดูแลขึ้นก่อน */
  protected async suggest(): Promise<void> {
    this.mode.set('suggest');
    this.picked.set(new Set());
    this.searching.set(true);
    this.searchFailed.set(false);
    try {
      const r = await this.api.searchHouses('', { suggest: true, online: this.onlyOnline(), zone: this.zone()?.id });
      this.hits.set(r.data);
      this.hitTotal.set(r.total);
    } catch {
      this.hits.set([]);
      this.hitTotal.set(0);
      this.searchFailed.set(true);
    } finally {
      this.searched.set(true);
      this.searching.set(false);
    }
  }

  /** รันรอบเดิมซ้ำ (ลองใหม่ / เปลี่ยนตัวกรอง) */
  protected rerun(): void {
    void (this.mode() === 'suggest' ? this.suggest() : this.mode() === 'browse' ? this.browse() : this.search());
  }

  /** ข้อมูลที่ยังขาดของบ้าน เป็นข้อความอ่านง่าย */
  protected missingText(h: HouseHit): string {
    const label = { address: { th: 'ที่อยู่', en: 'address' }, place: { th: 'จังหวัด/เขต/แขวง', en: 'province/district/subdistrict' }, pin: { th: 'หมุดบ้าน', en: 'pin' } } as const;
    return (h.missing ?? []).map((m) => this.i18n.t(label[m])).join(', ');
  }

  /** เปลี่ยนตัวกรอง → ค้นรอบเดิมใหม่ */
  protected refilter(): void {
    if (!this.searched()) return;
    this.rerun();
  }

  protected activeCount(houses: { pending: boolean }[]): number {
    return houses.filter((h) => !h.pending).length;
  }

  protected pendingHere(boxId: string): boolean {
    return !!this.zone()?.houses.some((h) => h.box_id === boxId && h.pending);
  }

  protected statusText(h: HouseHit): string {
    const t: Record<string, Tr> = {
      online: { th: 'ตู้ออนไลน์', en: 'box online' },
      sleeping: { th: 'ตู้พัก', en: 'box resting' },
      offline: { th: 'ตู้ไม่ออนไลน์', en: 'box offline' },
      service_closed: { th: 'ปิดบริการ', en: 'service closed' },
      unbound: { th: 'ยังไม่ผูก', en: 'not bound' },
    };
    return this.i18n.t(t[h.box_status] ?? { th: h.box_status, en: h.box_status });
  }

  protected inZone(boxId: string): boolean {
    return !!this.zone()?.houses.some((h) => h.box_id === boxId);
  }

  protected zonesOf(h: HouseHit): string {
    return h.zones.map((z) => (z.mine ? z.zone_name + this.i18n.t({ th: ' (ของเรา)', en: ' (ours)' }) : `${z.agency_name} / ${z.zone_name}`)).join(', ');
  }

  /** ชุดบ้านล่าสุดที่กดไว้ (ก่อนโหลดใหม่เสร็จ) + คิวบันทึก — กดเพิ่ม/เอาออกหลายหลังติดกันต้องไม่หาย */
  private houseIds: string[] | null = null;
  private houseSave: Promise<void> = Promise.resolve();
  private currentHouses(): string[] {
    return this.houseIds ?? this.zone()?.houses.map((h) => h.box_id) ?? [];
  }

  /** เลือกได้เฉพาะบ้านที่ยังไม่อยู่ในโซนนี้และยังไม่มีคำขอค้าง */
  protected selectable(h: HouseHit): boolean {
    // ข้อมูลบ้านไม่ครบ = เลือกไม่ได้ (เซิร์ฟเวอร์ก็ปฏิเสธด้วย HOUSE_INCOMPLETE)
    return !this.inZone(h.box_id) && !this.pendingHere(h.box_id) && h.complete !== false;
  }

  protected togglePick(boxId: string): void {
    this.mapSelected.set(boxId);
    this.picked.update((set) => {
      const next = new Set(set);
      if (next.has(boxId)) next.delete(boxId);
      else next.add(boxId);
      return next;
    });
  }

  protected selectAllPicks(): void {
    this.picked.set(new Set(this.addable().map((h) => h.box_id)));
  }

  protected clearPicks(): void {
    this.picked.set(new Set());
  }

  /** ส่งคำขอทั้งหมดที่ติ๊กในครั้งเดียว (เจ้าของบ้านต้องกดยอมรับก่อน) */
  protected async addPicked(): Promise<void> {
    const ids = [...this.picked()].filter((id) => !this.currentHouses().includes(id));
    if (!ids.length || this.savingHouses()) return;
    const ok = await this.confirm.ask({
      title: { th: `ส่งคำขอเพิ่ม ${ids.length} หลัง?`, en: `Send requests for ${ids.length} ${ids.length === 1 ? 'house' : 'houses'}?` },
      body: {
        th: 'เจ้าของบ้านแต่ละหลังต้องกดยอมรับก่อน บ้านจึงเข้าโซน — ระหว่างรอจะแสดงเป็น “รอเจ้าของบ้านยืนยัน”',
        en: 'Each owner must accept before the house joins the zone. Until then it shows as “awaiting owner”.',
      },
      confirm: { th: 'ส่งคำขอ', en: 'Send requests' },
    });
    if (!ok) return;
    this.savingHouses.set(true);
    const saved = await this.setHouses([...this.currentHouses(), ...ids]);
    // ส่งไม่ผ่าน → เก็บที่เลือกไว้ ให้แก้สาเหตุแล้วกดส่งซ้ำได้ (เดิมล้างทิ้งทุกกรณี)
    if (saved) {
      this.picked.set(new Set());
      this.toast.show({ th: `ส่งคำขอ ${ids.length} หลังแล้ว — รอเจ้าของบ้านกดยอมรับ`, en: `Sent ${ids.length} ${ids.length === 1 ? 'request' : 'requests'} — waiting for owners to accept` }, 'ok');
    }
    this.savingHouses.set(false);
  }

  /** ลบบ้าน/ยกเลิกคำขอ — ต้องยืนยัน (แตะพลาดแล้วบ้านหลุดจากโซน) */
  protected async askRemoveHouse(h: ZoneHouse): Promise<void> {
    // บ้านเลขที่ซ้ำกันได้ (เจ้าของคนเดียวมีหลายตู้) — ใส่ชื่อตู้เพื่อให้ยืนยันถูกหลัง
    const name = h.house_no ?? h.box_id;
    const label = h.box_name ? `${name} (${h.box_name})` : name;
    const ok = await this.confirm.ask({
      title: h.pending
        ? { th: `ถอนคำขอของบ้าน ${label}?`, en: `Withdraw the request for ${label}?` }
        : { th: `นำบ้าน ${label} ออกจากโซน?`, en: `Remove ${label} from this zone?` },
      body: h.pending
        ? { th: 'เจ้าของบ้านจะไม่ได้รับคำขอให้ยอมรับอีก (เพิ่มใหม่ได้ภายหลัง)', en: 'The owner will no longer see this request (you can add it again later).' }
        : { th: 'บ้านหลังนี้จะไม่ถูกตรวจและไม่รับ SOS ของโซนนี้ (ประวัติเดิมยังอยู่)', en: 'This house will no longer be inspected or receive SOS for this zone (history is kept).' },
      // "ถอนคำขอ" ไม่ใช่ "ยกเลิกคำขอ" — กันสับสนกับปุ่ม "ยกเลิก" (ปิดหน้าต่าง) ที่อยู่ติดกัน
      confirm: h.pending ? { th: 'ถอนคำขอ', en: 'Withdraw' } : { th: 'นำออก', en: 'Remove' },
      danger: true,
    });
    if (ok && (await this.setHouses(this.currentHouses().filter((id) => id !== h.box_id)))) {
      this.toast.show(h.pending ? { th: `ถอนคำขอของบ้าน ${label} แล้ว`, en: `Withdrew the request for ${label}` } : { th: `นำบ้าน ${label} ออกจากโซนแล้ว`, en: `Removed ${label} from the zone` }, 'ok');
    }
  }

  /** PUT /agency/zones/:id/houses — แทนที่ทั้งชุด (ทีละคำขอ ใช้ชุดล่าสุดเสมอ) · คืน false ถ้าบันทึกไม่ผ่าน */
  private async setHouses(ids: string[]): Promise<boolean> {
    const z = this.zone();
    if (!z) return false;
    this.houseIds = ids;
    let ok = true;
    this.houseSave = this.houseSave.then(async () => {
      if (this.houseIds !== ids) return; // มีการกดใหม่กว่า — รอบนั้นบันทึกชุดล่าสุดเอง
      try {
        await this.api.setHouses(z.id, ids);
        if (this.houseIds !== ids) return;
        this.houseIds = null;
        await this.load(z.id);
        // รันรายการเดิมซ้ำ (เดิมโหมด "แนะนำ" กลายเป็น "ยังไม่มีใครดูแล" หลังส่งคำขอ)
        if (this.searched()) this.rerun();
      } catch (err) {
        ok = false;
        this.houseIds = null;
        await this.load(z.id).catch(() => undefined);
        const e = apiError(err);
        this.toast.error(ZONE_ERROR[e.code ?? ''] ?? { th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t save — check your connection and try again' });
      } finally {
        if (this.houseIds === null) this.savingHouses.set(false);
      }
    });
    await this.houseSave;
    return ok;
  }

  protected inOfficers(id: string): boolean {
    return !!this.zone()?.officers.some((o) => o.id === id);
  }

  /** ชุดเจ้าหน้าที่ล่าสุดที่ติ๊กไว้ (ก่อนโหลดใหม่เสร็จ) + คิวบันทึก — ติ๊กหลายคนติดกันต้องไม่หายคนใดคนหนึ่ง */
  private officerIds: string[] | null = null;
  private officerSave: Promise<void> = Promise.resolve();

  protected memberInitials(name: string): string {
    return name.replace(/[.\s]/g, '').slice(0, 2).toUpperCase();
  }

  /** PUT /agency/zones/:id/officers — แทนที่ทั้งชุด */
  protected async toggleOfficer(id: string, on: boolean, event?: Event): Promise<void> {
    const z = this.zone();
    if (!z) return;
    const current = this.officerIds ?? z.officers.map((o) => o.id);
    const next = current.filter((x) => x !== id);
    if (on) next.push(id);
    // ถอดเจ้าหน้าที่ที่ยังเหลือคนอื่นในโซน = ย้อนได้ด้วยการเพิ่มกลับ → ทำเลย + "เลิกทำ" · ถ้าโซนจะว่างเจ้าหน้าที่ยังถามก่อน
    if (!on && next.length === 0) {
      const leavingNone = true;
      const ok = await this.confirm.ask({
        title: { th: 'นำเจ้าหน้าที่ออกจากโซน?', en: 'Remove this officer from the zone?' },
        body: leavingNone
          ? { th: 'โซนนี้จะไม่มีเจ้าหน้าที่ตรวจเลย — บ้านในโซนจะไม่ถูกตรวจและไม่ได้รับ SOS', en: 'This zone will have no officers — houses will not be inspected and SOS will not reach anyone.' }
          : { th: 'เจ้าหน้าที่คนนี้จะไม่เห็นบ้านในโซนและไม่ได้รับ SOS ของโซนนี้อีก', en: 'They will no longer see houses in this zone or receive its SOS.' },
        confirm: { th: 'นำออก', en: 'Remove' },
        danger: true,
      });
      if (!ok) {
        if (event?.target instanceof HTMLInputElement) event.target.checked = true;
        return;
      }
    }
    this.savingOfficers.set(true);
    const ids = current.filter((x) => x !== id);
    if (on) ids.push(id);
    this.officerIds = ids;
    this.officerSave = this.officerSave.then(async () => {
      if (this.officerIds !== ids) return; // มีการติ๊กใหม่กว่า — รอบนั้นบันทึกชุดล่าสุดเอง
      try {
        await this.api.setOfficers(z.id, ids);
        if (this.officerIds === ids) {
          this.officerIds = null;
          await this.load(z.id);
        }
        if (!on) {
          this.toast.showUndo({ th: 'นำเจ้าหน้าที่ออกจากโซนแล้ว', en: 'Officer removed from the zone' }, () => this.toggleOfficer(id, true));
        }
      } catch {
        this.officerIds = null;
        await this.load(z.id).catch(() => undefined);
        this.toast.error({ th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t save — check your connection and try again' });
      } finally {
        if (this.officerIds === null) this.savingOfficers.set(false);
      }
    });
    return this.officerSave;
  }

  /** โหมดละเอียด: เวลารวมของทุกช่วงในหนึ่งวัน (คำนวณจากช่วงที่ตั้งไว้จริง) */
  private readonly totalMinutes = computed(() => this.windows().reduce((n, [f, t]) => n + Math.max(0, toMinutes(t) - toMinutes(f)), 0));

  protected durationText(): string {
    const mins = this.totalMinutes();
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? this.i18n.t({ th: `${h} ชม. ${m} น.`, en: `${h} h ${m} m` }) : this.i18n.t({ th: `${h} ชม.`, en: `${h} h` });
  }

  protected updated(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  protected async remove(): Promise<void> {
    const z = this.zone();
    if (
      !z ||
      !(await this.confirm.ask({
        title: { th: `ลบโซน "${z.name}"?`, en: `Delete zone "${z.name}"?` },
        body: {
          th: 'บ้านและเจ้าหน้าที่ในโซนนี้จะถูกถอดออกจากโซน (ข้อมูลบ้านไม่ถูกลบ)',
          en: 'Houses and officers are removed from this zone (house records are kept).',
        },
        confirm: { th: 'ลบโซน', en: 'Delete zone' },
        danger: true,
      }))
    )
      return;
    try {
      await this.api.removeZone(z.id);
      this.toast.show({ th: `ลบโซน "${z.name}" แล้ว`, en: `Deleted zone "${z.name}"` });
      // replaceUrl: กดย้อนกลับแล้วไม่ไปเจอหน้าแก้โซนที่ถูกลบไปแล้ว
      void this.router.navigateByUrl(screenUrl('L06'), { replaceUrl: true });
    } catch {
      this.toast.error({ th: 'ลบไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t delete — check your connection and try again' });
    }
  }
}

/** L07-b / L07-c (เพิ่มบ้าน / เพิ่มเจ้าหน้าที่) — รวมอยู่ในหน้า L07 แล้ว */
@Component({
  selector: 'app-head-zone-picker',
  template: '',
})
export class HeadZonePicker {
  constructor() {
    const router = inject(Router);
    const zone = new URLSearchParams(location.search).get('zone');
    void router.navigate([screenUrl('L07')], { queryParams: zone ? { zone } : {}, replaceUrl: true });
  }
}

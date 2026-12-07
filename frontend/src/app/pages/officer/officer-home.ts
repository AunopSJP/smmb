import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { DisplaySettings } from '../../core/display-settings';
import { HouseNav } from '../../core/house-nav';
import { I18n } from '../../core/i18n';
import { hhmm, InspectionApi, type MyLog, type OfficerSummary } from '../../core/inspection-api';
import { houseHead, houseRest, noneReadyNow, notReadyLabel, orderHouses } from './officer-summary';
import { Session } from '../../core/session';
import { fmtWhen } from '../../core/time';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { PushStatus } from '../../shared/push-status';
import { EmptyState, LoadingRows } from '../../shared/state-view';
import { liveRefresh } from '../../core/live-refresh';

/** SOS ต้องขึ้นเร็ว — ดึงหน้าหลักใหม่ทุก 5 วิ (และทันทีเมื่อมีแจ้งเตือนเข้า/กลับมาที่แอป) */
const REFRESH_MS = 5_000;

/** นาทีของวันเวลาไทย (0–1439) — ใช้วาดแถบเวลาตรวจในโหมดละเอียด */
const bkkMinutes = (): number => {
  const [h, m] = new Date()
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' })
    .split(':')
    .map(Number);
  return h * 60 + m;
};

const toMinutes = (hhmm: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** O01 หน้าหลักเจ้าหน้าที่ (api.md §6.1) · O01-d นอกเวลาตรวจ · O01-e ตรวจครบแล้ว — ข้อมูลจริง */
@Component({
  selector: 'app-officer-home',
  imports: [NgTemplateOutlet, RouterLink, PageHeader, Icon, LoadingRows, EmptyState, PushStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="caption()" [title]="i18n.t({ th: 'หน้าหลัก', en: 'Home' })" [bell]="url('O14')" />


    <div class="stack">
      <app-push-status [compact]="true" [required]="true" deviceLabel="officer" />
      @if (error()) {
        <p class="card err" role="alert">
          {{ i18n.t({ th: 'โหลดข้อมูลไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t load — try again' }) }}
          <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
        </p>
      }
      @if (s(); as s) {
        @for (c of s.open_sos; track c.id) {
          @if (c.mine) {
            <!-- O01-c -->
            <a class="handling-bar flex items-center gap-2.5 -mx-4 -mt-2 mb-1 px-4 py-2.5 bg-sos-bg text-sos-fg no-underline" [routerLink]="url('O10')" [queryParams]="{ id: c.id }">
              <span class="dot white bg-sos-fg!"></span>
              <span class="flex-1 min-w-0">
                <strong>{{ i18n.t({ th: 'คุณกำลังดูแล SOS', en: 'You are handling an SOS' }) }}</strong>
                <span class="small block">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</span>
              </span>
              <span class="open font-strong text-sm px-2.5 py-0.5 rounded-sheet bg-[rgb(255_255_255/20%)]">{{ i18n.t({ th: 'เปิด', en: 'Open' }) }}</span>
            </a>
          } @else {
            <!-- O01-b -->
            <section class="sos-card flex flex-col gap-2 p-4 rounded-card bg-sos-bg text-sos-fg" role="alert">
              <p class="sos-title flex items-center gap-2 font-strong"><app-icon name="alert" [size]="20" />{{ i18n.t({ th: 'SOS ขอความช่วยเหลือ', en: 'SOS — help needed' }) }}</p>
              <h2 class="text-xl!">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</h2>
              <p class="small">{{ time(c.created_at) }} · {{ i18n.t(c.returned_by_me ? { th: 'คุณคืนแล้ว รอคนอื่นรับ', en: 'you returned it, waiting' } : { th: 'ยังไม่มีคนรับ', en: 'not accepted yet' }) }}</p>
              <a class="btn on-color" [routerLink]="url('O09')" [queryParams]="{ id: c.id }">{{ i18n.t({ th: 'ดูและรับเรื่อง', en: 'View and accept' }) }}</a>
            </section>
          }
        }
        @if (!s.window) {
          <!-- ยังไม่ถูกใส่เข้าโซน — ต้องบอกให้ชัด ไม่ใช่ "นอกเวลาตรวจ" (looks like the box is asleep) -->
          <section class="card center stack">
            <span class="zz self-center grid place-items-center size-14 rounded-full bg-icon-bg font-strong text-text-muted" aria-hidden="true"><app-icon name="pin" [size]="24" /></span>
            <h2>{{ i18n.t({ th: 'ยังไม่ได้อยู่ในโซน', en: 'You’re not in a zone yet' }) }}</h2>
            <p class="muted small">{{ i18n.t({ th: 'หัวหน้าต้องใส่คุณเข้าโซนก่อน จึงจะเริ่มตรวจตู้ได้', en: 'Your head must add you to a zone before you can inspect mailboxes' }) }}</p>
            <p class="sos-note flex items-center gap-2 px-3 py-2.5 rounded-control bg-icon-bg text-text text-sm"><app-icon name="bell" [size]="18" />{{ i18n.t({ th: 'SOS ยังรับได้ตลอด 24 ชม.', en: 'SOS still comes in 24/7' }) }}</p>
          </section>
        } @else if (!s.in_window) {
          <!-- O01-d -->
          <section class="card center stack">
            <span class="zz self-center grid place-items-center size-14 rounded-full bg-icon-bg font-strong text-text-muted" aria-hidden="true">Zz</span>
            <h2>{{ i18n.t({ th: 'ตอนนี้นอกเวลาตรวจ', en: 'Outside patrol hours' }) }}</h2>
            <p class="muted small">{{ i18n.t({ th: 'ตู้พักอยู่ สแกนตรวจไม่ได้', en: 'Mailboxes are asleep and can’t be inspected' }) }}</p>
            @if (s.window; as w) {
              <div class="next-round bg-bg rounded-control p-2.5">
                <p class="muted small">{{ i18n.t({ th: 'รอบถัดไป', en: 'Next round' }) }} · {{ w.zone_name }}</p>
                <p class="round text-lg font-strong">{{ w.start }}–{{ w.end }}</p>
              </div>
            } @else {
              <p class="muted small">{{ i18n.t({ th: 'วันนี้ไม่มีรอบตรวจแล้ว', en: 'No more rounds today' }) }}</p>
            }
          </section>
          <p class="sos-note flex items-center gap-2 px-3 py-2.5 rounded-control bg-icon-bg text-text text-sm"><app-icon name="bell" [size]="18" />{{ i18n.t({ th: 'SOS ยังรับได้ตลอด 24 ชม.', en: 'SOS still comes in 24/7' }) }}</p>
        } @else if (s.houses_total > 0 && s.houses_checked === s.houses_total) {
          <!-- O01-e -->
          <section class="done-card flex items-center gap-3.5 p-4 rounded-card bg-success-bg text-success-fg">
            <span class="done-ic grid place-items-center flex-none size-11 rounded-full bg-[color-mix(in_srgb,var(--success-fg)_20%,transparent)]"><app-icon name="check" [size]="26" /></span>
            <div>
              <h2 class="text-lg!">{{ i18n.t({ th: 'ตรวจครบทุกหลังแล้ว', en: 'Every house checked' }) }}</h2>
              <p class="small">{{ s.houses_total }} / {{ s.houses_total }} {{ i18n.t({ th: 'หลัง · ตรวจครบวันนี้', en: 'houses · all checked today' }) }} {{ windowText() }}</p>
            </div>
          </section>
          <a class="btn secondary" [routerLink]="url('O02')">{{ i18n.t({ th: 'สแกนตรวจซ้ำ', en: 'Scan again' }) }}</a>
        } @else {
          <!-- O01 -->
          <section class="card stack">
            @if (s.next_house; as next) {
              <div class="next flex flex-wrap items-center gap-2 bg-bg rounded-control px-3 py-2.5 easy:text-md">
                <app-icon name="pin" [size]="20" />
                <span class="flex-1 min-w-0 wrap-anywhere"><span class="muted small block">{{ i18n.t({ th: 'หลังถัดไป บ้านเลขที่', en: 'Next house' }) }}</span><strong class="next-no text-xl leading-[1.2]">{{ next.house_no }}</strong></span>
                <!-- นำทาง: มีเฉพาะบ้านที่เจ้าของปักหมุดไว้ · พิกัดขอจาก server ตอนกด (เฉพาะในเวลาตรวจ) -->
                @if (hasPin(next.box_id)) {
                  <button type="button" class="nav-btn flex-none min-h-11 px-3.5 py-1.5 border-[1.5px] border-line rounded-control bg-surface text-brand-text [font-family:inherit] text-sm font-strong cursor-pointer disabled:opacity-60 max-[391px]:w-full" [disabled]="nav.busy() === next.box_id" (click)="nav.open(next.box_id)">
                    {{ i18n.t({ th: 'นำทาง', en: 'Directions' }) }}
                  </button>
                }
              </div>
            } @else if (noReady()) {
              <!-- เซิร์ฟเวอร์ยืนยันได้ว่าทุกตู้ที่ค้างยังสแกนไม่ได้ → บอกตรง ๆ ไม่ชี้ตู้ผิด -->
              <p class="muted small">{{ i18n.t({ th: 'ตอนนี้ยังไม่มีตู้พร้อมสแกน — ดูเหตุผลของแต่ละตู้ด้านล่าง', en: 'No box is ready to scan right now — see the reason for each below' }) }}</p>
            }
            <span class="chip ok window self-start">{{ i18n.t({ th: 'อยู่ในเวลาตรวจ', en: 'Patrol hours' }) }} {{ windowText() }}</span>
            <a class="btn big" [routerLink]="url('O02')">
              <app-icon name="scan" [size]="26" />
              {{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan mailbox QR' }) }}
            </a>
            <p class="count flex items-baseline gap-2">
              <strong class="text-2xl leading-none easy:text-3xl">{{ s.houses_checked }}</strong>
              <span class="muted easy:text-md">/ {{ s.houses_total }} {{ i18n.t({ th: 'หลัง · ตรวจแล้ววันนี้', en: 'houses · checked today' }) }}</span>
            </p>
            <p class="muted easy-only remain text-md">{{ i18n.t({ th: 'เหลืออีก', en: 'Left:' }) }} {{ pending() }} {{ i18n.t({ th: 'หลัง', en: 'houses' }) }}</p>
            <span class="bar easy-hide h-2 rounded-chip bg-line overflow-hidden easy:h-3" role="progressbar" aria-valuemin="0" [attr.aria-label]="i18n.t({ th: 'บ้านที่ตรวจแล้ววันนี้', en: 'Houses checked today' })" [attr.aria-valuenow]="s.houses_checked" [attr.aria-valuemax]="s.houses_total">
              <span class="block h-full bg-success-bg" [style.width.%]="percent()"></span>
            </span>
          </section>
        }

        @if (s.houses.length) {
          <h2 class="section-title easy-hide">
            {{ pendingList().length ? i18n.t({ th: 'ยังไม่ตรวจวันนี้', en: 'Not checked today' }) : i18n.t({ th: 'ตรวจครบแล้ววันนี้', en: 'All checked today' }) }}
            <span class="muted small"> · {{ pendingList().length || s.houses_total }}</span>
          </h2>
          @if (pendingList().length) {
            <ul class="list list-none m-0! p-0! easy-hide">
              @for (h of pendingList(); track h.box_id) {
                <ng-container [ngTemplateOutlet]="row" [ngTemplateOutletContext]="{ $implicit: h }" />
              }
            </ul>
          }
          @if (doneList().length) {
            @if (pendingList().length) {
              <!-- ตรวจแล้วพับไว้ ตัวเลขในหัวข้อจึงตรงกับรายการที่เห็น -->
              <details class="done-group easy-hide">
                <summary class="flex items-center min-h-11 px-1 font-strong cursor-pointer">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Checked' }) }} · {{ doneList().length }}</summary>
                <ul class="list list-none m-0! mt-1! p-0!">
                  @for (h of doneList(); track h.box_id) {
                    <ng-container [ngTemplateOutlet]="row" [ngTemplateOutletContext]="{ $implicit: h }" />
                  }
                </ul>
              </details>
            } @else {
              <ul class="list list-none m-0! p-0! easy-hide">
                @for (h of doneList(); track h.box_id) {
                  <ng-container [ngTemplateOutlet]="row" [ngTemplateOutletContext]="{ $implicit: h }" />
                }
              </ul>
            }
          }
        } @else if (s.window) {
          <app-empty-state [title]="i18n.t({ th: 'ยังไม่มีบ้านในโซนของคุณ', en: 'No houses in your zone yet' })" [hint]="i18n.t({ th: 'หัวหน้าเป็นคนใส่บ้านและเจ้าหน้าที่เข้าโซน — ติดต่อหัวหน้าของคุณ', en: 'Your head assigns houses and officers — contact your head' })" />
        }
        <ng-template #row let-h>
          <li>
            <a class="row" [routerLink]="['/officer/box', h.box_id]">
              <span class="hn grid place-items-center flex-none w-auto min-w-[46px] max-w-[84px] h-auto min-h-11 px-2 py-1.5 rounded-control bg-icon-bg text-brand-text font-strong text-sm leading-[1.35] text-center wrap-break-word" [attr.title]="h.house_no">{{ houseHead(h.house_no) }}</span>
              <span class="flex-1 min-w-0">
                <strong class="block name wrap-break-word">{{ h.box_name }}</strong>
                @if (houseRest(h.house_no); as area) {
                  <span class="muted small block">{{ area }}</span>
                }
              </span>
              @if (h.checked_at) {
                <span class="stamp inline-flex flex-col items-center flex-none px-[9px] py-[3px] border-[1.5px] border-ok rounded-chip text-ok text-xs font-strong leading-[1.25] -rotate-3"><span>{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Checked' }) }}</span><span class="stamp-t tabular-nums font-semibold">{{ time(h.checked_at) }}</span></span>
              } @else if (notReady(h.status); as why) {
                <!-- ตู้ตรวจไม่ได้ตอนนี้ — บอกก่อนเดินไป · เฉพาะ "ไม่ออนไลน์" เป็นสีเตือน (พัก/ปิดบริการเป็นสถานะตามแผน) -->
                <span class="chip" [class.danger]="h.status === 'offline'">{{ i18n.t(why) }}</span>
              } @else {
                <span class="chip warn">{{ i18n.t({ th: 'ยังไม่ตรวจ', en: 'Not yet' }) }}</span>
              }
            </a>
          </li>
        </ng-template>
      } @else if (!error()) {
        <app-loading-rows [rows]="4" [label]="i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' })" />
      }
    </div>
  `,
})
export class OfficerHome {
  protected readonly i18n = inject(I18n);
  protected readonly session = inject(Session);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(InspectionApi);
  protected readonly nav = inject(HouseNav);
  protected readonly url = screenUrl;
  protected readonly time = hhmm;
  protected readonly s = signal<OfficerSummary | null>(null);
  protected readonly logs = signal<MyLog[]>([]);
  protected readonly error = signal(false);
  private readonly nowMin = signal(bkkMinutes());
  private logsAt = 0;
  protected readonly caption = computed(() => this.session.me()?.agency?.name ?? '');
  protected readonly windowText = computed(() => {
    const w = this.s()?.window;
    return w ? `${w.start}–${w.end}` : '';
  });
  protected readonly zoneLabel = computed(() => this.s()?.window?.zone_name ?? '—');
  protected readonly pushOn = computed(() => this.session.me()?.push.subscribed === true);
  protected readonly percent = computed(() => {
    const s = this.s();
    return s && s.houses_total ? Math.round((s.houses_checked / s.houses_total) * 100) : 0;
  });
  protected readonly pending = computed(() => {
    const s = this.s();
    return s ? Math.max(0, s.houses_total - s.houses_checked) : 0;
  });
  /** ยังไม่ตรวจขึ้นก่อน แล้วค่อยของที่ตรวจแล้ว (ใหม่ → เก่า) — ตามแคนวาส "เรียงตามที่ควรไปก่อน" */
  protected readonly orderedHouses = computed(() => orderHouses(this.s()?.houses ?? []));
  protected readonly pendingList = computed(() => this.orderedHouses().filter((h) => !h.checked_at));
  protected readonly doneList = computed(() => this.orderedHouses().filter((h) => !!h.checked_at));
  /** ยืนยันได้ว่าตอนนี้ยังไม่มีตู้ให้สแกน (ทุกตู้ที่ค้างบอกเหตุผลได้ว่าไม่พร้อม) */
  protected readonly noReady = computed(() => {
    const s = this.s();
    return !!s && noneReadyNow(s.houses, s.in_window);
  });
  /** ช่วงเวลาตรวจบนแถบ 24 ชม. (รอบข้ามเที่ยงคืน = สองช่วง) */
  protected readonly windowSegments = computed(() => {
    const w = this.s()?.window;
    if (!w) return [];
    const start = toMinutes(w.start);
    const end = toMinutes(w.end);
    if (start === null || end === null) return [];
    const pct = (n: number) => (n / 1440) * 100;
    return end >= start
      ? [{ left: pct(start), width: pct(end - start) }]
      : [
          { left: pct(start), width: pct(1440 - start) },
          { left: 0, width: pct(end) },
        ];
  });
  protected readonly nowPct = computed(() => (this.nowMin() / 1440) * 100);

  constructor() {
    void this.load();
    liveRefresh(() => this.load(), REFRESH_MS);
  }

  async load(): Promise<void> {
    try {
      this.s.set(await this.api.summary());
      this.nowMin.set(bkkMinutes());
      this.error.set(false);
    } catch (err) {
      if (apiError(err).status !== 401) this.error.set(true);
    }
  }

  /** บ้านนี้เจ้าของปักหมุดไว้ไหม (มี = แสดงปุ่ม "นำทาง") */
  protected hasPin(boxId: string): boolean {
    return this.s()?.houses.find((h) => h.box_id === boxId)?.has_pin === true;
  }

  /** ป้ายของตู้ที่ตรวจไม่ได้ตอนนี้ (null = ตรวจได้ · backend รุ่นเก่าที่ยังไม่ส่ง status ก็ถือว่าตรวจได้) */
  protected readonly notReady = notReadyLabel;

  /** แยกเลขที่บ้านออกจากชื่อหมู่บ้าน/รายละเอียด (ข้อมูลจริงอาจมาเป็น "110/55 หมู่บ้าน…") */
  protected readonly houseHead = houseHead;

  protected readonly houseRest = houseRest;

  /** เวลาเต็ม (วันที่ + เวลา) สำหรับโหมดละเอียด */
  protected fullStamp(iso: string | null): string {
    return iso ? fmtWhen(iso, this.i18n.lang()) : '';
  }
}

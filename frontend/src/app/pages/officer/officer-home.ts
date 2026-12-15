import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { DisplaySettings } from '../../core/display-settings';
import { HouseNav } from '../../core/house-nav';
import { I18n } from '../../core/i18n';
import { hhmm, InspectionApi, type OfficerSummary } from '../../core/inspection-api';
import { houseHead, houseRest, noneReadyNow, notReadyLabel, orderHouses } from './officer-summary';
import { Session } from '../../core/session';
import { SosAlarm } from '../../core/sos-alarm';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { PushStatus } from '../../shared/push-status';
import { EmptyState, LoadingRows } from '../../shared/state-view';
import { liveRefresh } from '../../core/live-refresh';

/** SOS ต้องขึ้นเร็ว — ดึงหน้าหลักใหม่ทุก 5 วิ (และทันทีเมื่อมีแจ้งเตือนเข้า/กลับมาที่แอป) */
const REFRESH_MS = 5_000;

/** นาทีคงเหลือถึงเวลาสิ้นสุดช่วงตรวจ (เวลาไทย = UTC+7) · 0 = หมดเวลา/ไม่รู้ */
function minutesUntil(time: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return 0;
  const now = new Date(Date.now() + 7 * 3_600_000);
  return Math.max(0, Number(m[1]) * 60 + Number(m[2]) - (now.getUTCHours() * 60 + now.getUTCMinutes()));
}

/** O01 หน้าหลักเจ้าหน้าที่ (api.md §6.1) · O01-d นอกเวลาตรวจ · O01-e ตรวจครบแล้ว — ข้อมูลจริง */
@Component({
  selector: 'app-officer-home',
  imports: [RouterLink, PageHeader, Icon, LoadingRows, EmptyState, PushStatus],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="caption()" [title]="greeting()" [bell]="url('O14')" />

    <div class="stack o-page">
      <app-push-status [compact]="true" [required]="true" deviceLabel="officer" />
      @if (alarm.needsTap()) {
        <button type="button" class="o-sound-pill" data-testid="officer-sound-enable" (click)="alarm.unlock()">
          <app-icon name="volume" [size]="18" />
          {{ i18n.t({ th: 'แตะเพื่อเปิดเสียงเตือน', en: 'Tap to turn on the alert sound' }) }}
        </button>
      }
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
            <section class="o-sos-handling" aria-label="{{ i18n.t({ th: 'คุณกำลังดูแล SOS', en: 'You are handling an SOS' }) }}">
              <div class="top">
                <span class="chip danger"><app-icon name="siren" [size]="14" />{{ i18n.t({ th: 'คุณกำลังดูแล SOS', en: 'You are handling an SOS' }) }}</span>
                <span class="muted small">{{ time(c.created_at) }}</span>
              </div>
              <strong class="text-lg">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</strong>
              <div class="actions">
                @if (c.house?.location; as loc) {
                  <button type="button" class="btn secondary" (click)="navigate(loc)">
                    <app-icon name="nav" [size]="16" />{{ i18n.t({ th: 'นำทาง', en: 'Directions' }) }}
                  </button>
                }
                <a class="btn" [routerLink]="url('O10')" [queryParams]="{ id: c.id }">{{ i18n.t({ th: 'เปิดเรื่อง', en: 'Open case' }) }}</a>
              </div>
            </section>
          } @else {
            <!-- O01-b -->
            <section class="o-sos-card" role="alert">
              <p class="o-sos-head"><app-icon name="siren" [size]="20" />{{ i18n.t({ th: 'SOS · บ้านเลขที่ ', en: 'SOS · House ' }) }}{{ c.house_no }}</p>
              <span class="sub">
                {{ c.house?.area || c.house?.address || '' }}{{ c.house?.area || c.house?.address ? ' · ' : '' }}{{ time(c.created_at) }} ·
                {{ i18n.t(c.returned_by_me ? { th: 'คุณคืนแล้ว รอคนอื่นรับ', en: 'you returned it, waiting' } : { th: 'ยังไม่มีคนรับ', en: 'not accepted yet' }) }}
              </span>
              <a class="btn on-color" data-testid="officer-sos-card" [routerLink]="url('O09')" [queryParams]="{ id: c.id }">{{ i18n.t({ th: 'ดูและรับเรื่อง', en: 'View and accept' }) }}</a>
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
          <section class="card hero-m">
            <div class="top"><span class="chip"><app-icon name="clock" [size]="14" />{{ i18n.t({ th: 'นอกเวลาตรวจ', en: 'Outside patrol hours' }) }}</span></div>
            @if (s.window; as w) {
              <h2>{{ i18n.t({ th: 'ช่วงถัดไป ', en: 'Next window ' }) }}<span class="num">{{ w.start }}–{{ w.end }}</span></h2>
              <div class="meta">
                <span>{{ w.zone_name }}</span>
                <span>{{ remainingText() }}</span>
              </div>
            } @else {
              <h2>{{ i18n.t({ th: 'วันนี้ไม่มีรอบตรวจแล้ว', en: 'No more rounds today' }) }}</h2>
            }
          </section>
          <button type="button" class="btn big o-hero-scan" disabled>
            <app-icon name="scan" [size]="22" />{{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan mailbox QR' }) }}
          </button>
          <p class="m-foot text-center">{{ i18n.t({ th: 'ตรวจได้เฉพาะในเวลาตรวจของโซน', en: 'Inspections only count during your zone’s patrol hours' }) }}</p>
          <p class="sos-note flex items-center gap-2 px-3 py-2.5 rounded-control bg-icon-bg text-text text-sm"><app-icon name="bell" [size]="18" />{{ i18n.t({ th: 'SOS ยังรับได้ตลอด 24 ชม.', en: 'SOS still comes in 24/7' }) }}</p>
        } @else if (s.houses_total > 0 && s.houses_checked === s.houses_total) {
          <!-- O01-e -->
          <section class="card hero-m">
            <div class="top">
              <span class="chip ok"><app-icon name="check" [size]="14" />{{ i18n.t({ th: 'ตรวจครบแล้ว', en: 'All checked' }) }}</span>
              <span class="chip now"><app-icon name="clock" [size]="14" />{{ windowText() }}</span>
            </div>
            <h2>{{ i18n.t({ th: 'ครบ ', en: 'All ' }) }}<span class="num">{{ s.houses_total }}</span> {{ i18n.t({ th: 'หลังในช่วงนี้', en: 'houses this window' }) }}</h2>
            <span class="bar" aria-hidden="true"><i [style.width.%]="100" style="background: var(--ui-ok)"></i></span>
            <div class="meta">
              <span>{{ i18n.t({ th: 'ตรวจครบวันนี้', en: 'All checked today' }) }}</span>
              <span>{{ windowText() }}</span>
            </div>
          </section>
          <a class="btn secondary" [routerLink]="url('O02')">{{ i18n.t({ th: 'สแกนตรวจซ้ำ', en: 'Scan again' }) }}</a>
        } @else {
          <!-- O01 -->
          <section class="card hero-m">
            <div class="top"><span class="chip now"><app-icon name="clock" [size]="14" />{{ i18n.t({ th: 'ช่วงตรวจ ', en: 'Patrol window ' }) }}{{ windowText() }}</span></div>
            <h2>
              {{ i18n.t({ th: 'ตรวจแล้ว ', en: 'Checked ' }) }}<span class="num">{{ s.houses_checked }}</span>
              {{ i18n.t({ th: ' จาก ', en: ' of ' }) }}<span class="num">{{ s.houses_total }}</span> {{ i18n.t({ th: 'หลัง', en: 'houses' }) }}
            </h2>
            <span class="bar acc" role="progressbar" [attr.aria-valuemin]="0" [attr.aria-label]="i18n.t({ th: 'บ้านที่ตรวจแล้ววันนี้', en: 'Houses checked today' })" [attr.aria-valuenow]="s.houses_checked" [attr.aria-valuemax]="s.houses_total">
              <i class="block h-full rounded-full" [style.width.%]="percent()"></i>
            </span>
            <div class="meta">
              <span>{{ remainingText() }}</span>
              @if (offlineCount()) {
                <span>{{ i18n.t({ th: 'ตู้ไม่ออนไลน์ ', en: 'Offline boxes ' }) }}{{ offlineCount() }}</span>
              }
            </div>
          </section>
          <a class="btn big o-hero-scan" data-testid="officer-scan-start" [class.disabled]="hasWaiting()" [attr.aria-disabled]="hasWaiting()" [routerLink]="hasWaiting() ? null : url('O02')">
            <app-icon name="scan" [size]="22" />
            {{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan mailbox QR' }) }}
          </a>
          @if (hasWaiting()) {
            <p class="m-foot text-center">{{ i18n.t({ th: 'ระหว่างมี SOS ที่ยังไม่มีคนรับ ปุ่มสแกนปิดไว้ก่อน', en: 'Scanning is paused while an SOS is waiting to be accepted' }) }}</p>
          }
          <a class="o-link-btn" data-testid="officer-type-code" [routerLink]="url('O02-b')">
            <app-icon name="keyboard" [size]="18" />
            {{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code under the QR' }) }}
          </a>
          @if (noReady()) {
            <p class="muted small">{{ i18n.t({ th: 'ตอนนี้ยังไม่มีตู้พร้อมสแกน — ดูเหตุผลของแต่ละตู้ด้านล่าง', en: 'No box is ready to scan right now — see the reason for each below' }) }}</p>
          }
        }

        @if (s.window && s.in_window && s.houses.length) {
          @if (s.next_house; as next) {
            <h2 class="m-section">{{ i18n.t({ th: 'หลังถัดไป', en: 'Next house' }) }}</h2>
            <ul class="list ios-group">
              <li class="row">
                <span class="o-house-badge" [attr.title]="next.house_no">{{ houseHead(next.house_no) }}</span>
                <span class="grow">
                  <span class="block">{{ i18n.t({ th: 'ยังไม่ตรวจ', en: 'Not checked' }) }}</span>
                  @if (houseRest(next.house_no) || next.box_name; as area) {
                    <span class="sub">{{ area }}</span>
                  }
                </span>
                @if (hasPin(next.box_id)) {
                  <button type="button" class="btn ghost" data-testid="officer-next-nav" [disabled]="nav.busy() === next.box_id" (click)="nav.open(next.box_id)">
                    <app-icon name="nav" [size]="16" />{{ i18n.t({ th: 'นำทาง', en: 'Directions' }) }}
                  </button>
                }
              </li>
            </ul>
          }
          <h2 class="m-section">
            {{ i18n.t({ th: 'บ้านในโซน', en: 'Houses in your zone' }) }}
            <span class="muted"> · {{ s.houses_total }}</span>
          </h2>
          <ul class="list ios-group">
            @for (h of orderedHouses(); track h.box_id) {
              @let why = notReady(h.status);
              <li>
                <a class="row" [attr.data-testid]="'officer-house-' + h.box_id" [routerLink]="['/officer/box', h.box_id]">
                  <span class="o-house-badge" [attr.title]="h.house_no">{{ houseHead(h.house_no) }}</span>
                  <span class="grow">
                    @if (h.checked_at) {
                      <span class="block">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Checked' }) }}</span>
                      <span class="sub">{{ time(h.checked_at) }}</span>
                    } @else if (why; as whyLabel) {
                      <span class="block">{{ i18n.t(whyLabel) }}</span>
                      <span class="sub">{{ houseRest(h.house_no) || h.box_name }}</span>
                    } @else {
                      <span class="block">{{ i18n.t({ th: 'ยังไม่ตรวจ', en: 'Not checked' }) }}</span>
                      <span class="sub">{{ houseRest(h.house_no) || h.box_name }}</span>
                    }
                  </span>
                  @if (h.checked_at) {
                    <span class="chip ok"><span class="dot" aria-hidden="true"></span>{{ i18n.t({ th: 'ผ่าน', en: 'Passed' }) }}</span>
                  } @else if (h.status === 'offline') {
                    <span class="chip danger">{{ i18n.t({ th: 'ออฟไลน์', en: 'Offline' }) }}</span>
                  } @else if (why; as whyLabel) {
                    <span class="chip">{{ i18n.t(whyLabel) }}</span>
                  } @else {
                    <app-icon class="chev" name="chevronRight" [size]="16" />
                  }
                </a>
              </li>
            }
          </ul>
        } @else if (s.window && s.in_window) {
          <app-empty-state [title]="i18n.t({ th: 'ยังไม่มีบ้านในโซนของคุณ', en: 'No houses in your zone yet' })" [hint]="i18n.t({ th: 'หัวหน้าเป็นคนใส่บ้านและเจ้าหน้าที่เข้าโซน — ติดต่อหัวหน้าของคุณ', en: 'Your head assigns houses and officers — contact your head' })" />
        }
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
  protected readonly alarm = inject(SosAlarm);
  protected readonly url = screenUrl;
  protected readonly time = hhmm;
  protected readonly s = signal<OfficerSummary | null>(null);
  protected readonly error = signal(false);
  protected readonly caption = computed(() => {
    const agency = this.session.me()?.agency?.name ?? '';
    const zone = this.s()?.window?.zone_name;
    return [agency, zone].filter(Boolean).join(' · ');
  });
  protected readonly greeting = computed(() => {
    const name = (this.session.me()?.display_name || this.session.me()?.name || '').trim();
    return this.i18n.t({ th: 'สวัสดี ', en: 'Hello ' }) + name;
  });
  protected readonly windowText = computed(() => {
    const w = this.s()?.window;
    return w ? `${w.start}–${w.end}` : '';
  });
  /** "เหลือเวลา 18 นาที" (นับจากเวลาปัจจุบันถึง end ของช่วงตรวจ) */
  protected readonly remainingText = computed(() => {
    const left = minutesUntil(this.s()?.window?.end ?? '');
    return left > 0
      ? this.i18n.t({ th: `เหลือเวลา ${left} นาที`, en: `${left} min left` })
      : '';
  });
  protected readonly percent = computed(() => {
    const s = this.s();
    return s && s.houses_total ? Math.round((s.houses_checked / s.houses_total) * 100) : 0;
  });
  protected readonly offlineCount = computed(() => (this.s()?.houses ?? []).filter((h) => h.status === 'offline').length);
  /** มี SOS ที่ยังไม่มีคนรับ → ปิดปุ่มสแกนตามต้นแบบ (กัน distracted ระหว่างเหตุ) */
  protected readonly hasWaiting = computed(() => (this.s()?.open_sos ?? []).some((c) => !c.mine));
  protected readonly pending = computed(() => {
    const s = this.s();
    return s ? Math.max(0, s.houses_total - s.houses_checked) : 0;
  });
  protected readonly orderedHouses = computed(() => orderHouses(this.s()?.houses ?? []));
  protected readonly noReady = computed(() => {
    const s = this.s();
    return !!s && noneReadyNow(s.houses, s.in_window);
  });
  constructor() {
    void this.load();
    liveRefresh(() => this.load(), REFRESH_MS);
  }

  async load(): Promise<void> {
    try {
      this.s.set(await this.api.summary());
      this.error.set(false);
    } catch (err) {
      if (apiError(err).status !== 401) this.error.set(true);
    }
  }

  /** เปิดเส้นทางใน Google Maps จากพิกัดบ้านช่วง SOS */
  protected navigate(loc: { lat: number; lng: number }): void {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`;
    window.open(url, '_blank', 'noopener');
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
}

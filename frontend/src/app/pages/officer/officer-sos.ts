import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, signal, effect, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { DisplaySettings } from '../../core/display-settings';
import { I18n, type Tr } from '../../core/i18n';
import { hhmm } from '../../core/inspection-api';
import { MapPin } from '../../shared/map-pin';
import { SosHouseDetails } from '../../shared/profile-extras';
import { OfficerSosApi, secondsSince, type SosCard } from '../../core/owner-api';
import { Session } from '../../core/session';
import { fmtWhen } from '../../core/time';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, LoadError } from '../../shared/state-view';
import { Toast } from '../../core/toast';
import { LiveRefresh, liveRefresh } from '../../core/live-refresh';
import { afterReturn, elapsedLabel, LatestCardRequest, phaseLabel, RETURN_HINT, returnedNote, sosActions, sosPhase } from './officer-sos-state';

/** หน้ารับเรื่อง / รายการ SOS ถามสถานะทุกกี่วินาที */
const POLL_MS = 2000;

const go = (router: Router, code: string, id?: string) =>
  void router.navigate([screenUrl(code)], { queryParams: id ? { id } : undefined, replaceUrl: true });

// ── O12 · รายการ SOS (แท็บ) ───────────────────────────────────

@Component({
  selector: 'app-officer-sos-list',
  imports: [RouterLink, PageHeader, Icon, LoadError, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="'SOS'" [back]="from() === 'L04' ? url('L04') : undefined" [bell]="url('O14')" />
    <div class="stack o-page">
      <div class="segfull easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'มุมมอง SOS', en: 'SOS view' })">
        <button type="button" [class.on]="view() === 'open'" [attr.aria-pressed]="view() === 'open'" (click)="view.set('open')">{{ i18n.t({ th: 'เปิดอยู่', en: 'Open' }) }} {{ open().length }}</button>
        <button type="button" [class.on]="view() === 'closed'" [attr.aria-pressed]="view() === 'closed'" (click)="view.set('closed')">{{ i18n.t({ th: 'ปิดแล้ว', en: 'Closed' }) }}</button>
      </div>
      @if (failed()) {
        <app-load-error (retry)="reload()" />
      } @else if (view() === 'open' && !open().length) {
        <app-empty-state kind="cleared" icon="check" [title]="i18n.t({ th: 'ไม่มี SOS ที่เปิดอยู่ตอนนี้', en: 'No open SOS right now' })" [hint]="i18n.t({ th: 'มีเหตุใหม่เมื่อไรจะขึ้นที่นี่และแจ้งเตือนทันที', en: 'New alerts appear here and notify you right away' })" />
      }
      @for (c of open(); track c.id) {
        @if (view() === 'open' || display.easyMode()) {
          @if (c.mine) {
            <h2 class="m-section">{{ i18n.t({ th: 'กำลังดูแล', en: 'Handling' }) }}</h2>
            <ul class="list ios-group">
              <li>
                <a class="row" [attr.data-testid]="'officer-sos-mine-' + c.id" [routerLink]="url('O10')" [queryParams]="{ id: c.id }">
                  <span class="ico" style="background: #9e2227; color: #fff"><app-icon name="siren" [size]="18" /></span>
                  <span class="grow">
                    <strong>{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</strong>
                    <span class="sub">{{ c.owner?.name }}</span>
                  </span>
                  <span class="chip">{{ i18n.t({ th: 'รับแล้วโดยคุณ', en: 'Yours' }) }}</span>
                  <app-icon class="chev" name="chevronRight" [size]="16" />
                </a>
              </li>
            </ul>
          } @else {
            <h2 class="m-section danger-text">{{ i18n.t(c.returned_at ? { th: 'SOS ถูกคืน รอคนรับ', en: 'Returned SOS, waiting' } : { th: 'SOS ใหม่ รอรับเรื่อง', en: 'New SOS — waiting' }) }}</h2>
            <ul class="list ios-group">
              <li>
                <a class="row" [attr.data-testid]="'officer-sos-row-' + c.id" [routerLink]="url('O09')" [queryParams]="{ id: c.id }">
                  <span class="ico" style="background: #9e2227; color: #fff"><app-icon name="siren" [size]="18" /></span>
                  <span class="grow">
                    <strong>{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</strong>
                    <span class="sub">{{ i18n.t(waited(c)) }}@if (c.owner?.name) { · {{ c.owner?.name }} }</span>
                  </span>
                  <span class="chip danger">{{ i18n.t(c.returned_by_me ? { th: 'คุณคืนแล้ว', en: 'You returned it' } : { th: 'ยังไม่มีคนรับ', en: 'Not accepted' }) }}</span>
                </a>
              </li>
            </ul>
          }
        }
      }
      @if (view() === 'closed' && !display.easyMode()) {
        <h2 class="m-section">{{ i18n.t({ th: 'ย้อนหลัง 30 วัน', en: 'Last 30 days' }) }}</h2>
        @if (!closed().length && !failed()) {
          <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มี SOS ย้อนหลัง', en: 'No past SOS yet' })" [hint]="i18n.t({ th: 'เหตุที่ปิดแล้วใน 30 วันจะแสดงที่นี่', en: 'Closed alerts from the last 30 days appear here' })" />
        }
        <ul class="list ios-group">
          @for (h of closed(); track h.id) {
            <li class="row">
              <span class="status-ico" [class.done]="h.status === 'closed'" [class.miss]="h.status !== 'closed'">
                <app-icon [name]="h.status === 'closed' ? 'check' : 'close'" [size]="13" />
              </span>
              <span class="grow">
                <strong>{{ h.house_no }} · {{ day(h.created_at) }}</strong>
                <span class="sub">
                  @if (h.status === 'closed') {
                    {{ i18n.t({ th: 'รับโดย ', en: 'By ' }) }}{{ h.accepted_by?.display_name }} · {{ i18n.t({ th: 'ปิดเรื่องแล้ว', en: 'closed' }) }}
                  } @else {
                    {{ i18n.t({ th: 'เจ้าของบ้านยกเลิก', en: 'Owner cancelled' }) }}
                  }
                </span>
              </span>
              <span class="chip" [class.ok]="h.status === 'closed'">
                {{ h.status === 'closed' ? i18n.t({ th: 'ปิดแล้ว', en: 'Closed' }) : i18n.t({ th: 'ยกเลิก', en: 'Cancelled' }) }}
              </span>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    .danger-text {
      color: var(--ui-bad);
    }
  `,
})
export class OfficerSosList {
  protected readonly i18n = inject(I18n);
  readonly from = input<string>();
  protected readonly session = inject(Session);
  protected readonly display = inject(DisplaySettings);
  private readonly api = inject(OfficerSosApi);
  protected readonly url = screenUrl;
  protected readonly time = hhmm;
  /** เวลารอของเรื่องที่ยังไม่มีคนรับ ("3 นาทีที่แล้ว") — เปลี่ยนทุกรอบที่โหลดรายการใหม่ */
  protected waited(c: SosCard): Tr {
    return elapsedLabel(secondsSince(c.created_at));
  }
  protected readonly open = signal<SosCard[]>([]);
  protected readonly view = signal<'open' | 'closed'>('open');
  protected readonly closed = signal<SosCard[]>([]);
  protected readonly failed = signal(false);

  constructor() {
    void this.reload();
    liveRefresh(() => this.reload(), POLL_MS * 2);
  }

  protected async reload(): Promise<void> {
    const [open, closed] = await Promise.all([this.api.list('open').catch(() => null), this.api.list('closed').catch(() => null)]);
    if (open) this.open.set(open);
    if (closed) this.closed.set(closed);
    this.failed.set(!open || !closed);
  }

  protected day(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
}

// ── O09 · SOS เข้า / O09-b มีคนรับแล้ว / O09-c เจ้าของยกเลิก ────────

@Component({
  selector: 'app-officer-sos-case',
  imports: [RouterLink, SosHouseDetails, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (card(); as c) {
      @switch (phase()) {
        @case ('waiting') {
          <div class="o-full sos">
            <span class="sr-only" role="alert">{{ i18n.t({ th: 'SOS บ้านเลขที่ ', en: 'SOS at house ' }) }}{{ c.house_no }}{{ i18n.t({ th: ' ยังไม่มีคนรับ', en: ' — nobody has accepted yet' }) }}</span>
            <div class="flex items-center justify-between gap-2">
              <span class="chip" style="background: rgb(0 0 0 / 24%); color: #fff">{{ i18n.t(label()) }}</span>
              <span class="small" style="opacity: 0.85">{{ i18n.t(elapsed()) }} · {{ time(c.created_at) }}</span>
            </div>
            <h2>{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</h2>
            @if (returned(); as note) {
              <p class="notice" role="status">{{ i18n.t(note) }}</p>
            }
            <div class="w-group">
              <div class="row">
                <span class="grow">{{ c.owner?.name }}<span class="sub">{{ i18n.t({ th: 'เจ้าของบ้าน', en: 'Owner' }) }}</span></span>
                @if (c.owner?.phone; as p) {
                  <a class="btn" [href]="'tel:' + p"><app-icon name="phone-call" [size]="16" />{{ i18n.t({ th: 'โทร', en: 'Call' }) }}</a>
                }
              </div>
              @if (c.owner?.phone; as p) {
                <div class="row">
                  <span class="grow">{{ p }}<span class="sub">{{ i18n.t({ th: 'เบอร์เจ้าของบ้าน', en: 'Owner’s phone' }) }}</span></span>
                </div>
              }
              @if (c.house?.address || c.house?.area) {
                <div class="row">
                  <span class="grow">{{ c.house?.address }} {{ c.house?.area }}</span>
                </div>
              }
              <div class="row">
                <span class="grow">{{ i18n.t(stageLabel(c)) }}<span class="sub easy-hide">{{ i18n.t({ th: 'ขั้นการแจ้ง', en: 'Alert stage' }) }}</span></span>
              </div>
            </div>
            <div class="o-w-details card">
              <app-sos-house-details [house]="c.house" />
            </div>
            <p class="o-foot">{{ i18n.t({ th: 'ข้อมูลบ้านเห็นได้เฉพาะตอน SOS เปิดอยู่', en: 'House details are only visible while the SOS is open' }) }}</p>
            <div class="grow"></div>
            @if (failed()) {
              <p class="notice" role="alert">{{ i18n.t({ th: 'รับเรื่องไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t accept — try again' }) }}</p>
            }
            <div class="o-actions">
              @if (actions().accept) {
                <button type="button" class="btn big" data-testid="officer-sos-accept" [disabled]="busy()" (click)="accept()">{{ i18n.t(busy() ? { th: 'กำลังรับเรื่อง…', en: 'Accepting…' } : { th: 'รับเรื่อง', en: 'Accept' }) }}</button>
              }
              <a class="btn link" [routerLink]="url('O01')">{{ i18n.t({ th: 'ไว้ก่อน กลับหน้าหลัก', en: 'Not now — back to home' }) }}</a>
            </div>
          </div>
        }
        @case ('taken') {
          <div class="o-full plain o-center">
            <span class="big-ico"><app-icon name="shield" [size]="40" /></span>
            <h2>{{ i18n.t({ th: 'มีคนรับเรื่องแล้ว · บ้านเลขที่ ', en: 'Already accepted · House ' }) }}{{ c.house_no }}</h2>
            <p class="muted">{{ i18n.t({ th: 'เจ้าหน้าที่คนอื่นรับเรื่องนี้แล้ว · คุณไม่ต้องเข้าไป', en: 'Another officer accepted this case · you don’t need to go' }) }}</p>
            <ul class="list ios-group w-full">
              <li class="row">
                <span class="avatar" style="width: 36px; height: 36px; font-size: 13px">{{ (c.accepted_by?.display_name ?? takenBy() ?? '—').slice(0, 2) }}</span>
                <span class="grow">
                  {{ c.accepted_by?.display_name ?? takenBy() ?? '—' }}
                  <span class="sub">
                    {{ c.accepted_by?.agency_name || i18n.t({ th: 'รับเรื่องแล้ว', en: 'Accepted' }) }}
                  </span>
                </span>
              </li>
            </ul>
            <div class="grow"></div>
            <a class="btn big" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
          </div>
        }
        @case ('closed') {
          <div class="o-full plain o-center">
            <span class="big-ico ok"><app-icon name="check" [size]="40" /></span>
            <h2>{{ i18n.t({ th: 'SOS นี้ปิดเรื่องแล้ว', en: 'This SOS is closed' }) }}</h2>
            <p class="muted">{{ i18n.t({ th: 'ไม่ต้องทำอะไรเพิ่ม', en: 'No action needed' }) }}</p>
            <ul class="list ios-group w-full">
              <li class="row"><span class="grow">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</span></li>
              @if (c.accepted_by; as a) {
                <li class="row"><span class="grow">{{ a.display_name }} · {{ a.agency_name }}<span class="sub">{{ i18n.t({ th: 'ดูแลโดย', en: 'Handled by' }) }}</span></span></li>
              }
            </ul>
            <div class="grow"></div>
            <a class="btn big" [routerLink]="url('O12')">{{ i18n.t({ th: 'ดูรายการ SOS', en: 'SOS list' }) }}</a>
          </div>
        }
        @case ('cancelled') {
          <div class="o-full plain o-center">
            <span class="big-ico"><app-icon name="close" [size]="40" /></span>
            <h2>{{ i18n.t({ th: 'เจ้าของบ้านยกเลิก SOS แล้ว', en: 'The owner cancelled the SOS' }) }}</h2>
            <p class="muted">{{ i18n.t({ th: 'ไม่ต้องไปที่บ้านนี้แล้ว', en: 'You no longer need to go' }) }}</p>
            <p class="small">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }} · {{ time(c.created_at) }}</p>
            <div class="grow"></div>
            <a class="btn big" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
          </div>
        }
        @case ('mine') {
          <div class="o-full plain o-center">
            <span class="big-ico ok"><app-icon name="check" [size]="40" /></span>
            <h2>{{ i18n.t({ th: 'คุณรับเรื่องแล้ว', en: 'You accepted this case' }) }}</h2>
            <p class="muted">{{ i18n.t({ th: 'เปิดหน้าดูแลเหตุเพื่อดูเส้นทางและปิดเรื่อง', en: 'Open the handling screen for directions and closing' }) }}</p>
            <div class="grow"></div>
            <a class="btn big" [routerLink]="url('O10')" [queryParams]="{ id: c.id }">{{ i18n.t({ th: 'เปิดหน้าดูแลเหตุ', en: 'Open handling' }) }}</a>
          </div>
        }
        @default {
          <div class="o-full plain"><p class="muted">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p></div>
        }
      }
    } @else if (phase() === 'taken') {
      <div class="o-full plain o-center">
        <span class="big-ico"><app-icon name="shield" [size]="40" /></span>
        <h2>{{ i18n.t({ th: 'มีเจ้าหน้าที่รับเรื่องแล้ว', en: 'Another officer accepted' }) }}</h2>
        <p class="muted">{{ i18n.t({ th: 'คุณไม่ต้องเข้าไป ทำงานต่อได้ตามปกติ', en: 'You don’t need to go — carry on' }) }}</p>
        <div class="grow"></div>
        <a class="btn big" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      </div>
    } @else {
      <div class="o-full plain"><p class="muted">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p></div>
    }
  `,
  styles: `
    .w-group .row {
      min-block-size: 52px;
      padding: 10px 16px;
    }
    .w-group .btn {
      min-block-size: 36px;
      inline-size: auto;
      padding-inline: 14px;
      background: #fff;
      color: #9e2227;
      font-size: var(--fs-sm);
    }
    .o-w-details {
      padding: 14px 16px;
      border-radius: 20px;
      background: rgb(255 255 255 / 94%);
      color: #1f1f1f;
    }
  `,
})
export class OfficerSosCase {
  protected readonly i18n = inject(I18n);
  private readonly live = inject(LiveRefresh);
  private readonly api = inject(OfficerSosApi);
  private readonly requests = new LatestCardRequest();
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  protected readonly time = hhmm;
  readonly id = input<string>('');
  protected readonly card = signal<SosCard | null>(null);
  protected readonly taken = signal(false);
  protected readonly takenBy = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  private readonly now = signal(Date.now());
  protected readonly ago = computed(() => (this.now(), this.card() ? secondsSince(this.card()!.created_at) : 0));
  /** สถานะที่แสดง — อ่านจาก server เท่านั้น (409 = มีคนรับไปแล้วระหว่างที่เรากด) */
  protected readonly phase = computed(() => sosPhase(this.card(), this.taken()));
  protected readonly label = computed(() => phaseLabel(this.phase()));
  protected readonly actions = computed(() => sosActions(this.phase()));
  protected readonly elapsed = computed(() => elapsedLabel(this.ago()));
  protected readonly returned = computed(() => {
    const c = this.card();
    return c ? returnedNote(c) : null;
  });

  constructor() {
    // เปลี่ยนเรื่องในหน้าเดิม (แตะแถบ SOS ขณะดูอีกเรื่อง) → Angular ใช้ component ซ้ำ จึงต้องเริ่มใหม่ตาม ?id
    effect((onCleanup) => {
      const id = this.id();
      untracked(() => {
        this.card.set(null);
        this.taken.set(false);
        this.takenBy.set(null);
        this.failed.set(false);
        this.busy.set(false);
      });
      let stale = false;
      const tick = async () => {
        const c = await this.requests.run(() => this.api.card(id)).catch(() => null);
        if (stale) return;
        this.now.set(Date.now());
        if (!c) return;
        this.card.set(c);
        // server บอกว่ากลับมารอคนรับแล้ว (เช่น ถูกคืน) → เลิกถือ 409 เดิม
        if (c.status === 'open') this.taken.set(false);
        if (c.mine && c.status === 'accepted') go(this.router, 'O10', c.id);
        // ปิด/ยกเลิกแล้ว = จบ ไม่ต้องถามต่อ
        if (c.status === 'closed' || c.status === 'cancelled') clearInterval(t);
      };
      const t = setInterval(() => void tick(), POLL_MS);
      // แจ้งเตือน sos_taken / กลับมาที่แอป → อัปเดตทันที ไม่รอรอบถัดไป (เปิดสองเครื่องพร้อมกัน)
      const sub = this.live.ticks.subscribe(() => void tick());
      untracked(() => void tick());
      onCleanup(() => {
        stale = true;
        this.requests.invalidate();
        clearInterval(t);
        sub.unsubscribe();
      });
    });
  }

  /** คนแรกที่กดได้เรื่อง — server ล็อก · 409 = มีคนรับไปแล้ว · 410 = เจ้าของยกเลิก */
  protected async accept(): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    try {
      const c = await this.api.accept(this.id());
      this.live.changed(); // ให้ไซเรน/แถบ SOS ถามใหม่ทันที ไม่รอรอบถัดไป
      go(this.router, 'O10', c.id);
    } catch (err) {
      const e = apiError(err);
      if (e.code === 'SOS_ALREADY_TAKEN') {
        this.requests.invalidate();
        this.takenBy.set((e.body['accepted_by'] as { display_name?: string } | null)?.display_name ?? null);
        this.taken.set(true);
        // โหลดการ์ดล่าสุดแทนการเดา — หน้าจะแสดงผู้รับจริงจาก server
        await this.reloadCard();
      } else if (e.code === 'SOS_CANCELLED') {
        this.requests.invalidate();
        await this.reloadCard('cancelled');
      } else {
        this.failed.set(true);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** อ่านการ์ดล่าสุด · ถ้าอ่านไม่ได้ให้ใช้สถานะที่รู้แน่จาก error เป็นทางสุดท้าย */
  private async reloadCard(fallback?: 'cancelled'): Promise<void> {
    const c = await this.requests.run(() => this.api.card(this.id())).catch(() => null);
    if (c) {
      this.card.set(c);
      if (c.status === 'open') this.taken.set(false);
      return;
    }
    if (fallback) this.card.update((old) => (old ? { ...old, status: fallback } : old));
  }

  protected stageLabel(c: SosCard): Tr {
    return c.stage === 'zone'
      ? { th: 'เจ้าหน้าที่ในโซน', en: 'Zone officers' }
      : { th: 'ทุกคนในหน่วยงาน', en: 'Whole agency' };
  }
}

// ── O10 · กำลังดูแล ──────────────────────────────────────────

@Component({
  selector: 'app-officer-sos-handling',
  imports: [RouterLink, Icon, MapPin, SosHouseDetails],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let c = card();
    @if (c?.status === 'cancelled') {
      <div class="o-full plain o-center">
        <span class="big-ico"><app-icon name="close" [size]="40" /></span>
        <h2>{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c?.house_no }}</h2>
        <p class="notice" role="alert">{{ i18n.t({ th: 'เจ้าของบ้านยกเลิก SOS แล้ว — ไม่ต้องเข้าไป', en: 'The owner cancelled the SOS — no need to go' }) }}</p>
        <div class="grow"></div>
        <a class="btn big" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      </div>
    } @else if (phase() === 'mine') {
      <div class="o-full plain">
        <div class="flex items-center justify-between gap-2">
          <span class="chip danger"><app-icon name="siren" [size]="14" />{{ i18n.t(label()) }}</span>
          @if (c) {
            <span class="muted small">{{ i18n.t({ th: 'แจ้งเมื่อ ', en: 'Reported ' }) }}{{ time(c.created_at) }}</span>
          }
        </div>
        <h2>{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c?.house_no }}</h2>
        @if (c?.house?.location; as loc) {
          <div class="o-mapbox"><app-map-pin [value]="loc" [height]="170" /></div>
        }
        <ul class="list ios-group">
          <li class="row">
            <span class="grow">
              {{ c?.owner?.name }}
              @if (c?.owner?.phone; as p) { <span class="sub mono">{{ p }}</span> }
            </span>
            @if (c?.owner?.phone; as p) {
              <a class="btn ghost" [href]="'tel:' + p"><app-icon name="phone-call" [size]="16" />{{ i18n.t({ th: 'โทร', en: 'Call' }) }}</a>
            }
          </li>
          @if (c?.house?.address || c?.house?.area) {
            <li class="row">
              <span class="grow">{{ c?.house?.address }} {{ c?.house?.area }}<span class="sub">{{ i18n.t({ th: 'ที่อยู่', en: 'Address' }) }}</span></span>
            </li>
          } @else if (c && !c.house?.location) {
            <li class="row"><span class="grow muted">{{ i18n.t({ th: 'เจ้าของบ้านยังไม่ได้กรอก — โทรถามทาง', en: 'Not provided — call for directions' }) }}</span></li>
          }
          <li class="row easy-hide">
            <span class="grow">{{ session.me()?.display_name ?? c?.accepted_by?.display_name ?? '—' }}<span class="sub">{{ i18n.t({ th: 'ผู้รับเรื่อง', en: 'Accepted by' }) }}</span></span>
          </li>
          <li class="row easy-hide">
            <span class="grow ok">{{ i18n.t({ th: 'เจ้าของบ้านเห็นว่าคุณรับแล้ว', en: 'The owner sees you accepted' }) }}<span class="sub muted">{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</span></span>
          </li>
        </ul>
        @if (c?.house?.details) {
          <div class="card">
            <app-sos-house-details [house]="c?.house ?? null" />
          </div>
        }
        @if (failed()) {
          <p class="danger-text small" role="alert">{{ i18n.t({ th: 'คืนเรื่องไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t return the case. Try again.' }) }}</p>
        }
        <div class="grow"></div>
        <div class="o-split">
          @if (c?.house?.location; as loc) {
            <button type="button" class="btn secondary big" data-testid="officer-sos-nav" (click)="navigate(loc)">
              <app-icon name="nav" [size]="18" />{{ i18n.t({ th: 'นำทาง', en: 'Directions' }) }}
            </button>
          }
          @if (actions().close) {
            <a class="btn big" data-testid="officer-sos-close" [routerLink]="url('O11')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ถึงแล้ว ปิดเรื่อง', en: 'Arrived — close the case' }) }}</a>
          }
        </div>
        @if (actions().close) {
          <p class="m-foot text-center">{{ i18n.t({ th: 'ปิดเรื่อง = จบเหตุ เจ้าของบ้านจะเห็นหมายเหตุของคุณ', en: 'Closing ends the case; the owner will see your note.' }) }}</p>
        }
        @if (actions().giveBack) {
          <section class="o-return">
            <p class="hint">{{ i18n.t(returnHint) }}</p>
            <button type="button" class="btn link" data-testid="officer-sos-return" [disabled]="busy() || !c" (click)="giveBack()">{{ i18n.t(busy() ? { th: 'กำลังคืนเรื่อง…', en: 'Returning…' } : { th: 'ไปไม่ได้ คืนเรื่อง', en: 'Can’t go, return the case' }) }}</button>
          </section>
        }
      </div>
    } @else {
      <div class="o-full plain"><p class="muted">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p></div>
    }
  `,
  styles: `
    .hint {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.5;
      color: var(--text-muted);
    }
    /* คืนเรื่องอยู่คนละโซนกับปิดเหตุ — กันกดผิด */
    .o-return {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-block-start: 10px;
      border-block-start: 1px solid var(--ui-edge-soft);
    }
    .danger-text {
      color: var(--sos);
    }
  `,
})
export class OfficerSosHandling implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(OfficerSosApi);
  private readonly destroy = inject(DestroyRef);
  protected readonly session = inject(Session);
  protected readonly url = screenUrl;
  protected readonly time = hhmm;
  protected readonly returnHint = RETURN_HINT;
  readonly id = input<string>('');
  protected readonly card = signal<SosCard | null>(null);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly phase = computed(() => sosPhase(this.card()));
  protected readonly label = computed(() => phaseLabel(this.phase()));
  protected readonly actions = computed(() => sosActions(this.phase()));
  /**
   * POST /sos/:id/return — ไม่ต้องยืนยัน (คำอธิบายใต้ปุ่มบอกผลแล้ว)
   * ใช้สถานะที่เซิร์ฟเวอร์ตอบเป็นตัวตั้ง: ยังรอคนรับ → กลับรายการ · สถานะอื่น → หน้าเหตุ
   */
  protected async giveBack(): Promise<void> {
    this.busy.set(true);
    this.failed.set(false);
    try {
      const returned = await this.api.giveBack(this.id());
      this.card.set(returned);
      this.leaving = true;
      if (afterReturn(returned) === 'list') {
        this.toast.show({ th: 'คืนเรื่องแล้ว · กำลังหาคนรับใหม่', en: 'Returned · finding someone else' }, 'ok');
        void this.router.navigateByUrl(screenUrl('O12'), { replaceUrl: true });
      } else {
        go(this.router, 'O09', this.id());
      }
    } catch (err) {
      const code = apiError(err).code;
      if (code === 'SOS_NOT_YOURS' || code === 'SOS_CLOSED' || code === 'SOS_CANCELLED') {
        // เซิร์ฟเวอร์บอกว่าเรื่องไม่อยู่ในมือเราแล้ว → อ่านการ์ดล่าสุดก่อนพาไปหน้าสถานะ
        await this.loadLatest();
        this.leaving = true;
        go(this.router, 'O09', this.id());
      } else {
        this.failed.set(true);
      }
    } finally {
      this.busy.set(false);
    }
  }

  /** เปิดเส้นทางใน Google Maps จากพิกัดบ้านช่วง SOS */
  protected navigate(loc: { lat: number; lng: number }): void {
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`, '_blank', 'noopener');
  }

  /** อ่านการ์ดล่าสุดจากเซิร์ฟเวอร์ — ไม่เดาสถานะเอง */
  private async loadLatest(): Promise<void> {
    const latest = await this.api.card(this.id()).catch(() => null);
    if (latest) this.card.set(latest);
  }

  /** คืนเรื่องเองสำเร็จแล้ว — poll ที่ค้างอยู่ห้ามพาไปหน้าอื่นแทน O12 */
  private leaving = false;

  ngOnInit(): void {
    const tick = async () => {
      const c = await this.api.card(this.id()).catch(() => null);
      if (c) this.card.set(c);
      // ปิดเรื่องแล้ว (เปิดจากลิงก์/แจ้งเตือนเก่า) → หน้าหลักเรื่องที่ปิดแล้ว ไม่ให้กดปิดซ้ำ
      // ถูกคืน (จากเครื่องอื่นหรือโดยระบบ) → ไม่ได้ดูแลแล้ว กลับไปหน้ารับเรื่อง
      if (c && !this.leaving && !this.busy() && (c.status === 'closed' || (c.status !== 'cancelled' && !c.mine))) go(this.router, 'O09', c.id);
    };
    void tick();
    const t = setInterval(() => void tick(), POLL_MS * 2);
    this.destroy.onDestroy(() => clearInterval(t));
  }
}

// ── O11 · ปิดเรื่อง + หมายเหตุ ─────────────────────────────────

const OUTCOMES: { v: string; label: Tr }[] = [
  { v: 'safe', label: { th: 'ไม่มีเหตุร้าย ปลอดภัย', en: 'No incident, all safe' } },
  { v: 'helped', label: { th: 'ช่วยเหลือเรียบร้อย', en: 'Helped, resolved' } },
  { v: 'handed_over', label: { th: 'ส่งต่อหน่วยอื่น', en: 'Handed to another unit' } },
];

@Component({
  selector: 'app-officer-sos-close',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="o-full plain" (submit)="close($event)">
      <header class="o-topbar">
        <a class="o-iconbtn" [routerLink]="url('O10')" [queryParams]="{ id: id() }" [attr.aria-label]="i18n.t({ th: 'ย้อนกลับ', en: 'Back' })">
          <app-icon name="chevronLeft" [size]="22" />
        </a>
        <b>{{ i18n.t({ th: 'ปิดเรื่อง SOS', en: 'Close the SOS' }) }}</b>
        <span class="size-11" aria-hidden="true"></span>
      </header>
      @if (house()) {
        <p class="muted small">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ house() }} · {{ i18n.t({ th: 'ปิดแล้วเรื่องจะจบ', en: 'Closing ends the case' }) }}</p>
      }
      <h2>{{ i18n.t({ th: 'เกิดอะไรขึ้น', en: 'What happened' }) }}</h2>
      <fieldset class="o-radio-rows">
        <legend>{{ i18n.t({ th: 'เกิดอะไรขึ้น', en: 'What happened' }) }}</legend>
        @for (o of outcomes; track o.v) {
          <label>
            <span class="grow">{{ i18n.t(o.label) }}</span>
            <input type="radio" name="outcome" [value]="o.v" [checked]="outcome() === o.v" (change)="outcome.set(o.v)" />
            <app-icon class="tick" name="check" [size]="18" />
          </label>
        }
      </fieldset>
      <label class="note">
        <strong>{{ i18n.t({ th: 'หมายเหตุ (เจ้าของบ้านจะเห็น)', en: 'Note (the owner will see it)' }) }}</strong>
        <textarea rows="4" maxlength="480" [value]="note()" (input)="note.set($any($event.target).value)" [placeholder]="i18n.t({ th: 'เช่น ตรวจรอบบ้านแล้ว ไม่พบสิ่งผิดปกติ', en: 'e.g. Checked around the house, nothing unusual' })"></textarea>
      </label>
      @if (failed()) {
        <p class="danger-text small" role="alert">{{ i18n.t({ th: 'ปิดเรื่องไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t close — try again' }) }}</p>
      }
      <div class="grow"></div>
      <button type="submit" class="btn big" data-testid="officer-sos-close-submit" [disabled]="busy()">{{ i18n.t(busy() ? { th: 'กำลังปิดเรื่อง…', en: 'Closing…' } : { th: 'ยืนยันปิดเรื่อง', en: 'Confirm and close' }) }}</button>
    </form>
  `,
  styles: `
    .note {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .note strong {
      font-size: var(--fs-sm);
      font-weight: 500;
      color: var(--text-muted);
      margin-inline-start: 4px;
    }
    textarea {
      font: inherit;
      padding: 12px 14px;
      border-radius: 16px;
      border: 1px solid var(--ui-edge);
      background: var(--ui-b100);
      color: var(--text);
      resize: vertical;
    }
    textarea:focus {
      outline: none;
      border-color: var(--ui-ink);
      box-shadow: 0 0 0 1px var(--ui-ink);
    }
    .danger-text {
      color: var(--sos);
    }
  `,
})
export class OfficerSosClose {
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  private readonly api = inject(OfficerSosApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  readonly id = input<string>('');
  protected readonly outcomes = OUTCOMES;
  protected readonly house = signal('');
  protected readonly outcome = signal('safe');
  protected readonly note = signal('');
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    // เรื่องปิด/ยกเลิก/ถูกคืนไปแล้ว → ไม่ให้ปิดซ้ำ ให้หน้าสถานะเหตุแสดงผลจริงจาก server
    queueMicrotask(() =>
      void this.api
        .card(this.id())
        .then((c) => {
          this.house.set(c.house_no);
          if (c.status !== 'accepted' || !c.mine) go(this.router, 'O09', c.id);
        })
        .catch(() => undefined),
    );
  }

  /** POST /sos/:id/close { note } — หมายเหตุ = ผลที่เลือก + ข้อความที่พิมพ์ · ใช้สถานะที่เซิร์ฟเวอร์ตอบ */
  protected async close(e: Event): Promise<void> {
    e.preventDefault();
    const outcome = OUTCOMES.find((o) => o.v === this.outcome())!;
    const note = [this.i18n.t(outcome.label), this.note().trim()].filter(Boolean).join(' · ');
    this.busy.set(true);
    this.failed.set(false);
    try {
      const closed = await this.api.close(this.id(), note.slice(0, 500));
      if (closed.status !== 'closed') {
        go(this.router, 'O09', closed.id);
        return;
      }
      this.toast.show({ th: 'ปิดเรื่อง SOS แล้ว · เจ้าของบ้านได้รับแจ้ง', en: 'SOS closed · the owner has been told' }, 'ok');
      void this.router.navigateByUrl(screenUrl('O12'), { replaceUrl: true });
    } catch (err) {
      const code = apiError(err).code;
      if (code === 'SOS_NOT_YOURS' || code === 'SOS_CLOSED' || code === 'SOS_CANCELLED') {
        // เซิร์ฟเวอร์บอกว่าเรื่องไม่อยู่ในมือเราแล้ว → หน้าสถานะเหตุอ่านการ์ดล่าสุดให้
        go(this.router, 'O09', this.id());
      } else {
        this.failed.set(true);
      }
    } finally {
      this.busy.set(false);
    }
  }
}

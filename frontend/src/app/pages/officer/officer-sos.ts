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
    <div class="stack">
      <div class="segmented easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'มุมมอง SOS', en: 'SOS view' })">
        <button type="button" [attr.aria-pressed]="view() === 'open'" (click)="view.set('open')">{{ i18n.t({ th: 'เปิดอยู่', en: 'Open' }) }} {{ open().length }}</button>
        <button type="button" [attr.aria-pressed]="view() === 'closed'" (click)="view.set('closed')">{{ i18n.t({ th: 'ปิดแล้ว', en: 'Closed' }) }}</button>
      </div>
      @if (failed()) {
        <app-load-error (retry)="reload()" />
      } @else if (view() === 'open' && !open().length) {
        <app-empty-state kind="cleared" icon="check" [title]="i18n.t({ th: 'ไม่มี SOS ที่เปิดอยู่ตอนนี้', en: 'No open SOS right now' })" [hint]="i18n.t({ th: 'มีเหตุใหม่เมื่อไรจะขึ้นที่นี่และแจ้งเตือนทันที', en: 'New alerts appear here and notify you right away' })" />
      }
      @for (c of open(); track c.id) {
        @if (view() === 'open' || display.easyMode()) {
        @if (c.mine) {
          <h2 class="section-title">{{ i18n.t({ th: 'กำลังดูแล', en: 'Handling' }) }}</h2>
          <a class="card current mine" [routerLink]="url('O10')" [queryParams]="{ id: c.id }">
            <span class="grow">
              <strong class="big">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</strong>
              <span class="muted small block [display:block]">{{ c.owner?.name }}</span>
            </span>
            <span class="chip">{{ i18n.t({ th: 'รับแล้วโดยคุณ', en: 'Yours' }) }}</span>
            <app-icon class="go" name="chevronRight" [size]="20" />
          </a>
        } @else {
          <h2 class="section-title danger-text">{{ i18n.t(c.returned_at ? { th: 'SOS ถูกคืน รอคนรับ', en: 'Returned SOS, waiting' } : { th: 'SOS ใหม่ รอรับเรื่อง', en: 'New SOS — waiting' }) }}</h2>
          <a class="card current" [routerLink]="url('O09')" [queryParams]="{ id: c.id }">
            <span class="grow">
              <strong class="big">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</strong>
              <span class="muted small block [display:block]">{{ i18n.t(waited(c)) }} · {{ c.owner?.name }}</span>
            </span>
            <span class="chip danger">{{ i18n.t(c.returned_by_me ? { th: 'คุณคืนแล้ว', en: 'You returned it' } : { th: 'ยังไม่มีคนรับ', en: 'Not accepted' }) }}</span>
            <app-icon class="go" name="chevronRight" [size]="20" />
          </a>
        }
      }

      }
      @if (view() === 'closed' && !display.easyMode()) {
      <h2 class="section-title">{{ i18n.t({ th: 'ย้อนหลัง 30 วัน', en: 'Last 30 days' }) }}</h2>
      @if (!closed().length && !failed()) {
        <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มี SOS ย้อนหลัง', en: 'No past SOS yet' })" [hint]="i18n.t({ th: 'เหตุที่ปิดแล้วใน 30 วันจะแสดงที่นี่', en: 'Closed alerts from the last 30 days appear here' })" />
      }
      <ul class="list">
        @for (h of closed(); track h.id) {
          <li class="row">
            <span class="icon-bubble" [class.ok]="h.status === 'closed'"><app-icon [name]="h.status === 'closed' ? 'check' : 'close'" [size]="20" /></span>
            <span class="grow">
              <strong>{{ i18n.t({ th: 'บ้าน ', en: 'House ' }) }}{{ h.house_no }} · {{ day(h.created_at) }}</strong>
              <span class="muted small block [display:block]">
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
    .current {
      display: flex;
      align-items: center;
      gap: 10px;
      border: 2px solid var(--sos);
      text-decoration: none;
      color: inherit;
    }
    /* เรื่องที่คุณรับแล้วไม่เร่งเท่าเรื่องที่ยังไม่มีคนรับ — ขอบบาง สีปกติ */
    .current.mine {
      border: 1px solid var(--line);
    }
    .go {
      flex: none;
      color: var(--text-muted);
    }
    .big {
      font-size: var(--fs-md);
    }
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .danger-text {
      color: var(--sos);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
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
  imports: [RouterLink, Icon, MapPin, SosHouseDetails],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (card(); as c) {
      @switch (phase()) {
        @case ('waiting') {
          <div class="pad incoming">
            <span class="sr-only" role="alert">{{ i18n.t({ th: 'SOS บ้านเลขที่ ', en: 'SOS at house ' }) }}{{ c.house_no }}{{ i18n.t({ th: ' ยังไม่มีคนรับ', en: ' — nobody has accepted yet' }) }}</span>
            <header class="case-head">
              <div class="toprow">
                <span class="pill">{{ i18n.t(label()) }}</span>
                <span class="small">{{ i18n.t(elapsed()) }}</span>
              </div>
              <h1>{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c.house_no }}</h1>
              <p class="sub">
                {{ i18n.t({ th: 'ยังไม่มีเจ้าหน้าที่รับเรื่อง · แจ้งเมื่อ ', en: 'No one has accepted yet · reported at ' }) }}{{ time(c.created_at) }}
              </p>
            </header>

            @if (returned(); as note) {
              <p class="card on-red" role="status">{{ i18n.t(note) }}</p>
            }

            <section class="card on-red">
              <dl class="kv">
                <dt>{{ i18n.t({ th: 'เจ้าของบ้าน', en: 'Owner' }) }}</dt><dd>{{ c.owner?.name }}</dd>
                <dt>{{ i18n.t({ th: 'เบอร์', en: 'Phone' }) }}</dt>
                <dd>
                  @if (c.owner?.phone; as p) {
                    <a [href]="'tel:' + p">{{ p }}</a>
                  }
                </dd>
                @if (c.house?.address || c.house?.area) {
                  <dt>{{ i18n.t({ th: 'ที่อยู่', en: 'Address' }) }}</dt><dd>{{ c.house?.address }} {{ c.house?.area }}</dd>
                }
                <dt class="easy-hide">{{ i18n.t({ th: 'ขั้น', en: 'Stage' }) }}</dt>
                <dd class="easy-hide">{{ i18n.t(stageLabel(c)) }}</dd>
              </dl>
              <app-sos-house-details [house]="c.house" />
            </section>

            @if (c.house?.location; as loc) {
              <section class="card"><app-map-pin [value]="loc" [height]="180" /></section>
            }

            <div class="actions push-end">
              @if (failed()) {
                <p class="card on-red danger-text" role="alert">{{ i18n.t({ th: 'รับเรื่องไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t accept — try again' }) }}</p>
              }
              @if (actions().accept) {
                <button type="button" class="btn on-color big" [disabled]="busy()" (click)="accept()">{{ i18n.t(busy() ? { th: 'กำลังรับเรื่อง…', en: 'Accepting…' } : { th: 'รับเรื่อง', en: 'Accept' }) }}</button>
              }
              <a class="btn outline-light" [routerLink]="url('O01')">{{ i18n.t({ th: 'ไว้ก่อน กลับหน้าหลัก', en: 'Not now — back to home' }) }}</a>
            </div>
          </div>
        }
        @case ('taken') {
          <div class="pad">
            <div class="result">
              <span class="big-icon info"><app-icon name="info" [size]="30" /></span>
              <h1>{{ i18n.t({ th: 'มีคนรับเรื่องแล้ว · บ้านเลขที่ ', en: 'Already accepted · House ' }) }}{{ c.house_no }}</h1>
              <p class="muted small">{{ i18n.t({ th: 'เจ้าหน้าที่คนอื่นรับเรื่องนี้แล้ว · คุณไม่ต้องเข้าไป', en: 'Another officer accepted this case · you don’t need to go' }) }}</p>
            </div>
            <section class="card">
              <dl class="kv">
                <dt>{{ i18n.t({ th: 'รับโดย', en: 'Accepted by' }) }}</dt>
                <dd>
                  {{ c.accepted_by?.display_name ?? takenBy() ?? '—' }}
                  @if (c.accepted_by?.agency_name) {
                    · {{ c.accepted_by?.agency_name }}
                  }
                </dd>
                <dt>{{ i18n.t({ th: 'แจ้งเมื่อ', en: 'Reported at' }) }}</dt><dd>{{ time(c.created_at) }}</dd>
              </dl>
            </section>
            <a class="btn push-end" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
          </div>
        }
        @case ('closed') {
          <div class="pad">
            <div class="result">
              <span class="big-icon ok"><app-icon name="check" [size]="30" /></span>
              <h1>{{ i18n.t({ th: 'SOS นี้ปิดเรื่องแล้ว', en: 'This SOS is closed' }) }}</h1>
              <p class="muted small">{{ i18n.t({ th: 'ไม่ต้องทำอะไรเพิ่ม', en: 'No action needed' }) }}</p>
            </div>
            <section class="card">
              <dl class="kv">
                <dt>{{ i18n.t({ th: 'บ้าน', en: 'House' }) }}</dt><dd>{{ i18n.t({ th: 'เลขที่ ', en: 'No. ' }) }}{{ c.house_no }}</dd>
                @if (c.accepted_by; as a) {
                  <dt>{{ i18n.t({ th: 'ดูแลโดย', en: 'Handled by' }) }}</dt><dd>{{ a.display_name }} · {{ a.agency_name }}</dd>
                }
              </dl>
            </section>
            <a class="btn push-end" [routerLink]="url('O12')">{{ i18n.t({ th: 'ดูรายการ SOS', en: 'SOS list' }) }}</a>
          </div>
        }
        @case ('cancelled') {
          <div class="pad">
            <div class="result">
              <span class="big-icon"><app-icon name="close" [size]="30" /></span>
              <h1>{{ i18n.t({ th: 'เจ้าของบ้านยกเลิก SOS แล้ว', en: 'The owner cancelled the SOS' }) }}</h1>
              <p class="muted small">{{ i18n.t({ th: 'ไม่ต้องไปที่บ้านนี้แล้ว', en: 'You no longer need to go' }) }}</p>
            </div>
            <section class="card">
              <dl class="kv">
                <dt>{{ i18n.t({ th: 'บ้าน', en: 'House' }) }}</dt><dd>{{ i18n.t({ th: 'เลขที่ ', en: 'No. ' }) }}{{ c.house_no }}</dd>
              </dl>
            </section>
            <a class="btn push-end" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
          </div>
        }
        @case ('mine') {
          <div class="pad">
            <div class="result">
              <span class="big-icon ok"><app-icon name="check" [size]="30" /></span>
              <h1>{{ i18n.t({ th: 'คุณรับเรื่องนี้แล้ว', en: 'You accepted this case' }) }}</h1>
              <p class="muted small">{{ i18n.t({ th: 'เปิดหน้าดูแลเหตุเพื่อดูเส้นทางและปิดเรื่อง', en: 'Open the handling screen for directions and closing' }) }}</p>
            </div>
            <a class="btn push-end" [routerLink]="url('O10')" [queryParams]="{ id: c.id }">{{ i18n.t({ th: 'เปิดหน้าดูแลเหตุ', en: 'Open handling' }) }}</a>
          </div>
        }
        @default {
          <p class="pad muted">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
        }
      }
    } @else if (phase() === 'taken') {
      <div class="pad">
        <div class="result">
          <span class="big-icon info"><app-icon name="info" [size]="30" /></span>
          <h1>{{ i18n.t({ th: 'มีเจ้าหน้าที่รับเรื่องแล้ว', en: 'Another officer accepted' }) }}</h1>
          <p class="muted small">{{ i18n.t({ th: 'คุณไม่ต้องเข้าไป ทำงานต่อได้ตามปกติ', en: 'You don’t need to go — carry on' }) }}</p>
        </div>
        <a class="btn push-end" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      </div>
    } @else {
      <p class="pad muted">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
    }
  `,
  styles: `
    .incoming {
      background: var(--sos-bg);
      color: var(--sos-fg);
    }
    /* จอกว้าง: พื้นแดงเต็มความกว้างจอ (ขยายซ้าย-ขวาเท่านั้น) · ปุ่มไม่ยืดเกิน 560px */
    @media (min-width: 768px) {
      .incoming {
        box-shadow: 0 0 0 100vmax var(--sos-bg);
        clip-path: inset(0 -100vmax);
      }
      .incoming .actions {
        inline-size: min(100%, 560px);
        margin-inline: auto;
      }
    }
    .case-head {
      display: flex;
      flex-direction: column;
      gap: 6px;
      h1 {
        font-size: var(--fs-2xl);
        line-height: 1.35;
        overflow-wrap: break-word;
      }
    }
    .toprow {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .pill {
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
      padding: 2px 10px;
      border-radius: var(--radius-lg);
      /* พื้นเข้มกว่าแถบแดง (ไม่ใช่ขาวโปร่ง) — ตัวอักษรขาวผ่าน 4.5:1 ทั้งสองธีม */
      background: rgb(0 0 0 / 24%);
    }
    .sub {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.5;
      overflow-wrap: break-word;
    }
    .on-red {
      color: var(--text);
    }
    .danger-text {
      color: var(--sos);
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .tech {
      margin: 0;
      font-size: var(--fs-xs);
      line-height: 1.6;
      opacity: 0.85;
      overflow-wrap: break-word;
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
    <header class="head">
      <a [routerLink]="url('O01')" class="back"><app-icon name="chevronLeft" [size]="16" />{{ i18n.t({ th: 'หน้าหลัก', en: 'Home' }) }}</a>
      <div class="toprow">
        <span class="pill">{{ i18n.t(label()) }}</span>
        @if (c) {
          <span class="small">{{ i18n.t({ th: 'แจ้งเมื่อ ', en: 'Reported ' }) }}{{ time(c.created_at) }}</span>
        }
      </div>
      <h1>{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ c?.house_no }}</h1>
    </header>
    <div class="pad">
      @if (c?.status === 'cancelled') {
        <p class="card" role="alert">{{ i18n.t({ th: 'เจ้าของบ้านยกเลิก SOS แล้ว — ไม่ต้องเข้าไป', en: 'The owner cancelled the SOS — no need to go' }) }}</p>
        <a class="btn push-end" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</a>
      } @else if (phase() === 'mine') {
        <section class="card">
          <dl class="kv">
            <dt>{{ i18n.t({ th: 'ผู้รับเรื่อง', en: 'Accepted by' }) }}</dt>
            <dd>
              {{ session.me()?.display_name ?? c?.accepted_by?.display_name ?? '—' }}
            </dd>
            <dt>{{ i18n.t({ th: 'เจ้าของบ้าน', en: 'Owner' }) }}</dt><dd>{{ c?.owner?.name }}</dd>
            @if (c?.house?.address || c?.house?.area) {
              <dt>{{ i18n.t({ th: 'ที่อยู่', en: 'Address' }) }}</dt><dd>{{ c?.house?.address }} {{ c?.house?.area }}</dd>
            } @else if (c && !c.house?.location) {
              <dt>{{ i18n.t({ th: 'ที่อยู่', en: 'Address' }) }}</dt><dd class="muted">{{ i18n.t({ th: 'เจ้าของบ้านยังไม่ได้กรอก — โทรถามทาง', en: 'Not provided — call for directions' }) }}</dd>
            }
            <dt class="easy-hide">{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</dt><dd class="easy-hide ok">{{ i18n.t({ th: 'เจ้าของบ้านเห็นว่าคุณรับแล้ว', en: 'The owner sees you accepted' }) }}</dd>
          </dl>
          <app-sos-house-details [house]="c?.house ?? null" />
        </section>
        @if (c?.house?.location; as loc) {
          <section class="card"><app-map-pin [value]="loc" [height]="200" /></section>
        }
        @if (c?.owner?.phone; as p) {
          <a class="btn secondary big" [href]="'tel:' + p">{{ i18n.t({ th: 'โทรหาเจ้าของบ้าน ', en: 'Call the owner ' }) }}{{ p }}</a>
        }
        @if (failed()) {
          <p class="danger-text small" role="alert">{{ i18n.t({ th: 'คืนเรื่องไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t return the case. Try again.' }) }}</p>
        }

        <section class="actions">
          @if (actions().close) {
            <a class="btn green big" [routerLink]="url('O11')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ถึงแล้ว ปิดเรื่อง', en: 'Arrived — close the case' }) }}</a>
            <p class="hint">{{ i18n.t({ th: 'ปิดเรื่อง = จบเหตุ เจ้าของบ้านจะเห็นหมายเหตุของคุณ', en: 'Closing ends the case; the owner will see your note.' }) }}</p>
          }
        </section>

        @if (actions().giveBack) {
          <section class="return-zone">
            <p class="hint">{{ i18n.t(returnHint) }}</p>
            <button type="button" class="btn secondary" [disabled]="busy() || !c" (click)="giveBack()">{{ i18n.t(busy() ? { th: 'กำลังคืนเรื่อง…', en: 'Returning…' } : { th: 'ไปไม่ได้ คืนเรื่อง', en: 'Can’t go, return the case' }) }}</button>
          </section>
        }
      }
    </div>
  `,
  styles: `
    .head :focus-visible {
      outline-color: var(--sos-fg);
    }
    .head {
      background: var(--sos-bg);
      color: var(--sos-fg);
      padding: 14px 16px 20px;
      border-radius: 0 0 var(--radius-lg) var(--radius-lg);
      h1 {
        font-size: var(--fs-xl);
        overflow-wrap: break-word;
      }
    }
    .toprow {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-block-start: 6px;
    }
    .pill {
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
      padding: 2px 10px;
      border-radius: var(--radius-lg);
      /* พื้นเข้มกว่าแถบแดง (ไม่ใช่ขาวโปร่ง) — ตัวอักษรขาวผ่าน 4.5:1 ทั้งสองธีม */
      background: rgb(0 0 0 / 24%);
    }
    .sub {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-block-size: 44px;
      /* กฎลิงก์ของธีมมืดทาสีชมพู (2.83:1 บนแถบแดง) — ต้องชนะด้วย !important */
      color: var(--sos-fg) !important;
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
      text-decoration: none;
    }
    .actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .hint {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.5;
      color: var(--text-muted);
    }
    /* คืนเรื่องอยู่คนละโซนกับปิดเหตุ — กันกดผิด */
    .return-zone {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-block-start: calc(var(--gap) * 1.5);
      padding-block-start: var(--gap);
      border-block-start: 1px solid var(--line);
    }
    .tech {
      margin: 0;
      font-size: var(--fs-xs);
      opacity: 0.85;
      overflow-wrap: break-word;
    }
    .danger-text {
      color: var(--sos);
    }
    .tech-muted {
      margin: 0;
      font-size: var(--fs-xs);
      color: var(--text-muted);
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
    <form class="pad" (submit)="close($event)">
      <a class="back" [routerLink]="url('O10')" [queryParams]="{ id: id() }"><app-icon name="chevronLeft" [size]="16" />{{ i18n.t({ th: 'กลับ', en: 'Back' }) }}</a>
      <h1>{{ i18n.t({ th: 'ปิดเรื่อง SOS', en: 'Close the SOS' }) }}</h1>
      @if (house()) {
        <p class="ctx">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ house() }}</p>
      }
      <p class="muted small">{{ i18n.t({ th: 'ปิดแล้วเรื่องจะจบ', en: 'Closing ends the case' }) }}</p>
      <fieldset class="options">
        <legend>{{ i18n.t({ th: 'เกิดอะไรขึ้น', en: 'What happened' }) }}</legend>
        @for (o of outcomes; track o.v) {
          <label><input type="radio" name="outcome" [value]="o.v" [checked]="outcome() === o.v" (change)="outcome.set(o.v)" />{{ i18n.t(o.label) }}</label>
        }
      </fieldset>
      <label class="note">
        <strong>{{ i18n.t({ th: 'หมายเหตุ (เจ้าของบ้านจะเห็น)', en: 'Note (the owner will see it)' }) }}</strong>
        <textarea rows="4" maxlength="480" [value]="note()" (input)="note.set($any($event.target).value)" [placeholder]="i18n.t({ th: 'เช่น ตรวจรอบบ้านแล้ว ไม่พบสิ่งผิดปกติ', en: 'e.g. Checked around the house, nothing unusual' })"></textarea>
      </label>
      @if (failed()) {
        <p class="danger-text small" role="alert">{{ i18n.t({ th: 'ปิดเรื่องไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t close — try again' }) }}</p>
      }
      <button type="submit" class="btn green big push-end" [disabled]="busy()">{{ i18n.t(busy() ? { th: 'กำลังปิดเรื่อง…', en: 'Closing…' } : { th: 'ยืนยันปิดเรื่อง', en: 'Confirm and close' }) }}</button>
    </form>
  `,
  styles: `
    h1 {
      font-size: var(--fs-xl);
    }
    .ctx {
      margin: 0;
      font-size: var(--fs-md);
      font-weight: var(--fw-strong);
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-block-size: 44px;
      color: var(--brand-text);
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
      text-decoration: none;
    }
    .note {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    textarea {
      font: inherit;
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--line);
      background: var(--surface);
      color: var(--text);
      resize: vertical;
    }
    textarea:focus {
      border-color: var(--brand-text);
      box-shadow: var(--focus);
    }
    .tech {
      margin: 0;
      font-size: var(--fs-xs);
      color: var(--text-muted);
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

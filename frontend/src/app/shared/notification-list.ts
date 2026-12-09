
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { I18n } from '../core/i18n';
import { bkkDay, fmtDay, fmtTime } from '../core/time';
import { UnreadCount } from '../core/unread';
import { Icon, type IconName } from './icon';
import { liveRefresh } from '../core/live-refresh';
import { EmptyState, LoadError, LoadingRows } from './state-view';

/** api.md §3 `GET /me/notifications` — หัวข้อ/เนื้อความแปลที่ server ตาม prefs.lang แล้ว */
export interface Notification {
  id: string;
  type: string;
  created_at: string;
  read_at: string | null;
  title: string;
  body: string;
  link: string;
}

const ICON: Record<string, { icon: IconName; tone: '' | 'warn' | 'danger' | 'ok' }> = {
  inspected: { icon: 'shield', tone: 'ok' },
  delivered: { icon: 'box', tone: 'warn' },
  sos_new: { icon: 'alert', tone: 'danger' },
  sos_taken: { icon: 'info', tone: '' },
  sos_accepted: { icon: 'check', tone: 'ok' },
  sos_closed: { icon: 'check', tone: 'ok' },
  sos_cancelled: { icon: 'info', tone: '' },
  sos_returned: { icon: 'alert', tone: 'danger' },
  box_problem: { icon: 'alert', tone: 'warn' },
  box_offline: { icon: 'alert', tone: 'warn' },
  box_silent_26h: { icon: 'alert', tone: 'warn' },
  box_service_closed: { icon: 'alert', tone: 'warn' },
  box_service_opened: { icon: 'check', tone: 'ok' },
  box_unbound: { icon: 'info', tone: 'warn' },
  box_released: { icon: 'info', tone: 'warn' },
  low_battery: { icon: 'alert', tone: 'warn' },
  qr_fake: { icon: 'scan', tone: 'danger' },
  sos_no_coverage: { icon: 'alert', tone: 'danger' },
  member_pending: { icon: 'user', tone: '' },
  member_approved: { icon: 'check', tone: 'ok' },
  member_rejected: { icon: 'info', tone: '' },
  agency_pending: { icon: 'user', tone: '' },
  swap_backup_qr: { icon: 'scan', tone: 'danger' },
  qr_health: { icon: 'scan', tone: 'warn' },
  qr_swap_overdue: { icon: 'scan', tone: 'warn' },
  test: { icon: 'bell', tone: '' },
  agency_approved: { icon: 'check', tone: 'ok' },
  agency_rejected: { icon: 'info', tone: '' },
  agency_suspended: { icon: 'info', tone: 'warn' },
  zone_join_request: { icon: 'user', tone: 'warn' },
  zone_join_accepted: { icon: 'check', tone: 'ok' },
  zone_join_rejected: { icon: 'info', tone: '' },
  zone_left: { icon: 'info', tone: 'warn' },
  officer_new_device: { icon: 'alert', tone: 'warn' },
};

/** แถวบนจอ: `n` = รายการล่าสุดของกลุ่ม · `unread` = id ที่ยังไม่อ่านทั้งกลุ่ม */
export interface NotificationRow {
  n: Notification;
  count: number;
  unread: string[];
}

/**
 * รวมเรื่องที่ข้อความและปลายทางเหมือนกันเป็นแถวเดียว (เรียกกับรายการของวันเดียวกัน เรียงใหม่→เก่า)
 * SOS ไม่รวม — แต่ละครั้งคือเหตุคนละเหตุ ต้องเห็นครบ
 */
export function mergeRepeats(list: Notification[]): NotificationRow[] {
  const rows = new Map<string, NotificationRow>();
  for (const n of list) {
    const key = n.type.startsWith('sos_') ? n.id : JSON.stringify([n.type, n.title, n.body, n.link]);
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { n, count: 0, unread: [] }));
    row.count++;
    if (!n.read_at) row.unread.push(n.id);
  }
  return [...rows.values()];
}

/** รายการแจ้งเตือนจริงของบัญชีนี้ — แตะแล้วไปหน้าที่เกี่ยวข้อง + ทำเครื่องหมายอ่านแล้ว · "อ่านทั้งหมด" ในแถบบน */
@Component({
  selector: 'app-notification-list',
  imports: [Icon, LoadingRows, EmptyState, LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2.5' },
  template: `
    <!-- แถบกรองแบบเส้นใต้: ไม่มีรางเทา/แคปซูล/วงแดง — ตัวที่เลือกบอกด้วยเส้นใต้กับน้ำหนักตัวอักษร · ห้ามตัดคำในแท็บ ให้แท็บกว้างตามข้อความแล้วค่อยตัดบรรทัดที่แถบแทน -->
    <div class="flex items-end justify-between flex-wrap gap-x-3 border-b border-line">
      <div class="segmented easy-hide flex-none! gap-5! p-0! rounded-none! bg-transparent!" role="group" [attr.aria-label]="i18n.t({ th: 'กรองการแจ้งเตือน', en: 'Filter notifications' })">
        <button type="button" class="flex-none! min-h-11! mb-[-1px]! py-0! px-0.5! border-b-2! border-transparent! rounded-none! bg-transparent! [box-shadow:none]! text-text-muted! whitespace-nowrap aria-pressed:border-brand-text! aria-pressed:text-text!" [attr.aria-pressed]="!onlyUnread()" (click)="onlyUnread.set(false)">{{ i18n.t({ th: 'ทั้งหมด', en: 'All' }) }}</button>
        <button type="button" class="flex-none! min-h-11! mb-[-1px]! py-0! px-0.5! border-b-2! border-transparent! rounded-none! bg-transparent! [box-shadow:none]! text-text-muted! whitespace-nowrap aria-pressed:border-brand-text! aria-pressed:text-text!" [attr.aria-pressed]="onlyUnread()" (click)="onlyUnread.set(true)">
          {{ i18n.t({ th: 'ยังไม่อ่าน', en: 'Unread' }) }}
          @if (unreadCount()) {
            <span class="ms-1 text-brand-text font-strong tabular-nums">{{ unreadCount() }}</span>
          }
        </button>
      </div>
      <button type="button" class="inline-flex min-h-11 items-center gap-1.5 ms-auto py-0 px-0.5 border-0 bg-transparent text-brand-text [font:inherit] text-sm! font-strong! cursor-pointer disabled:text-text-muted disabled:opacity-60 disabled:cursor-default" [disabled]="!unreadCount() || marking()" (click)="readAll()">
        <app-icon name="check" [size]="16" />
        {{ i18n.t({ th: 'อ่านทั้งหมด', en: 'Mark all read' }) }}
      </button>
    </div>

    @for (g of groups(); track g.key) {
      <h2 class="m-[8px_4px_0]! text-sm font-strong text-text-muted">{{ g.label }}</h2>
      <div class="flex flex-col rounded-card bg-surface [box-shadow:var(--shadow)] overflow-hidden">
        @for (r of g.rows; track r.n.id) {
          @let n = r.n;
          @let l = look(n.type);
          <button type="button" class="relative flex items-start gap-3 w-full px-4 py-3.5 border-0 bg-transparent [font:inherit] text-inherit text-start cursor-pointer not-first:border-t not-first:border-line hover:bg-icon-bg" (click)="open(r)">
            <span class="grid place-items-center flex-none size-10 rounded-control {{ toneClass(l.tone) }}">
              <app-icon [name]="l.icon" [size]="20" />
            </span>
            <span class="flex-1 min-w-0 flex flex-col gap-[3px]">
              <span class="flex items-baseline gap-2 {{ r.unread.length ? 'pe-2.5' : '' }}">
                <strong class="flex-1 min-w-0 {{ r.unread.length ? 'font-strong' : 'font-semibold' }}">{{ plain(n.title) }}</strong>
                @if (r.count > 1) {
                  <span class="flex-none px-2 rounded-[999px] bg-icon-bg text-text-muted whitespace-nowrap text-xs font-strong">{{ r.count }} {{ i18n.t({ th: 'ครั้ง', en: 'times' }) }}</span>
                }
                <time class="easy-hide flex-none text-xs text-text-muted" [attr.datetime]="n.created_at">{{ when(n.created_at) }}</time>
              </span>
              <span class="easy-hide [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] overflow-hidden text-sm text-text-muted leading-[1.45] wrap-anywhere">{{ n.body || '—' }}</span>
            </span>
            @if (r.unread.length) {
              <span class="absolute top-[18px] end-2.5 size-2 rounded-full bg-brand" [attr.aria-label]="i18n.t({ th: 'ยังไม่อ่าน', en: 'Unread' })"></span>
            }
          </button>
        }
      </div>
    } @empty {
      @if (loading()) {
        <app-loading-rows [rows]="4" [label]="i18n.t({ th: 'กำลังโหลดการแจ้งเตือน', en: 'Loading notifications' })" />
      } @else if (loadFailed()) {
        <app-load-error (retry)="ngOnInit()" />
      } @else {
        @if (onlyUnread() && items().length) {
          <!-- cleared: เคยมีแจ้งเตือน แต่อ่านครบแล้ว -->
          <app-empty-state kind="cleared" icon="bell" [title]="i18n.t({ th: 'อ่านครบทุกรายการแล้ว', en: 'You are all caught up' })" />
        } @else {
          <app-empty-state icon="bell" [title]="i18n.t({ th: 'ยังไม่มีการแจ้งเตือน', en: 'No notifications yet' })" [hint]="i18n.t({ th: 'การตรวจ ของมาส่ง และ SOS จะแสดงที่นี่', en: 'Patrol checks, deliveries and SOS will show up here' })" />
        }
      }
    }
  `,
})
export class NotificationList implements OnInit {
  /** สีวงไอคอนตามระดับความสำคัญ */
  protected toneClass(tone: '' | 'warn' | 'danger' | 'ok'): string {
    return { '': 'bg-icon-bg text-text-muted', ok: 'bg-ok-bg text-ok', warn: 'bg-warn-bg text-warn', danger: 'bg-danger-bg text-sos' }[tone];
  }

  /** ตัดอีโมจิหน้าข้อความ (ข้อความจากเซิร์ฟเวอร์มีไว้ให้ push) — ระดับความสำคัญแสดงด้วยไอคอนด้านซ้ายอยู่แล้ว */
  protected plain(title: string | null | undefined): string {
    return (title ?? '').replace(/^[\p{Extended_Pictographic}️‍\s]+/u, '').trim() || '—';
  }

  protected readonly i18n = inject(I18n);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly unread = inject(UnreadCount);
  protected readonly items = signal<Notification[]>([]);
  protected readonly loading = signal(true);
  /** โหลดครั้งแรกไม่สำเร็จ — ห้ามแสดง "ไม่มีการแจ้งเตือน" (อาจมี SOS) */
  protected readonly loadFailed = signal(false);
  protected readonly onlyUnread = signal(false);
  protected readonly marking = signal(false);
  protected readonly unreadCount = computed(() => this.items().filter((n) => !n.read_at).length);

  /** แบ่งตามวัน (เวลาไทย): วันนี้ · เมื่อวาน · วันที่ */
  protected readonly groups = computed(() => {
    const list = this.onlyUnread() ? this.items().filter((n) => !n.read_at) : this.items();
    const key = (d: Date) => (Number.isNaN(d.getTime()) ? 'unknown' : bkkDay(d));
    const today = key(new Date());
    const yesterday = key(new Date(Date.now() - 86_400_000));
    const out: { key: string; label: string; items: Notification[] }[] = [];
    for (const n of list) {
      const k = key(new Date(n.created_at));
      let g = out.find((x) => x.key === k);
      if (!g) {
        const label =
          k === 'unknown'
            ? '—'
            : k === today
              ? this.i18n.t({ th: 'วันนี้', en: 'Today' })
              : k === yesterday
                ? this.i18n.t({ th: 'เมื่อวาน', en: 'Yesterday' })
                : fmtDay(n.created_at, this.i18n.lang());
        g = { key: k, label, items: [] };
        out.push(g);
      }
      g.items.push(n);
    }
    return out.map((g) => ({ key: g.key, label: g.label, rows: mergeRepeats(g.items) }));
  });

  /** แจ้งเตือนใหม่ขึ้นเองโดยไม่ต้องรีเฟรช */
  private readonly _live = liveRefresh(() => this.ngOnInit(), 15_000);

  async ngOnInit(): Promise<void> {
    try {
      const r = await firstValueFrom(this.http.get<{ data: Notification[] }>('/api/v1/me/notifications?per_page=50'));
      this.items.set(r.data);
      this.loadFailed.set(false);
    } catch {
      // มีข้อมูลเดิมอยู่แล้ว → คงไว้ (รอบ live refresh ล้มไม่ควรลบรายการ) · ไม่มีเลย → แสดง error+retry
      if (!this.items().length) this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected look(type: string | null | undefined) {
    return ICON[type ?? ''] ?? { icon: 'bell' as IconName, tone: '' as const };
  }

  /** ภายในชั่วโมง = "x นาทีที่แล้ว" · วันนี้/เมื่อวาน = เวลา · เก่ากว่านั้น = วันที่ + เวลา (หัวกลุ่มบอกวันอยู่แล้ว ใช้แค่เวลา) */
  protected when(iso: string | null | undefined): string {
    const d = new Date(iso ?? '');
    if (Number.isNaN(d.getTime())) return '—';
    const mins = Math.floor((Date.now() - d.getTime()) / 60_000);
    if (mins < 1) return this.i18n.t({ th: 'เมื่อสักครู่', en: 'Just now' });
    if (mins < 60) return this.i18n.t({ th: `${mins} นาทีที่แล้ว`, en: `${mins} min ago` });
    return fmtTime(d);
  }

  /** POST /me/notifications/read ไม่ส่ง ids = อ่านทั้งหมด (api.md §3) */
  protected async readAll(): Promise<void> {
    if (!this.unreadCount() || this.marking()) return;
    this.marking.set(true);
    const before = this.items();
    const at = new Date().toISOString();
    this.items.update((list) => list.map((x) => (x.read_at ? x : { ...x, read_at: at })));
    try {
      await firstValueFrom(this.http.post('/api/v1/me/notifications/read', {}));
      await this.unread.refresh();
    } catch {
      this.items.set(before);
    } finally {
      this.marking.set(false);
    }
  }

  protected open({ n, unread }: NotificationRow): void {
    if (unread.length) {
      // อ่านแล้วทันทีบนจอ ไม่ต้องรอโหลดใหม่
      const at = new Date().toISOString();
      this.items.update((list) => list.map((x) => (unread.includes(x.id) ? { ...x, read_at: at } : x)));
      void firstValueFrom(this.http.post('/api/v1/me/notifications/read', { ids: unread }))
        .then(() => this.unread.refresh())
        .catch(() => undefined);
    }
    if (n.link?.startsWith('/') && !n.link.startsWith('//')) void this.router.navigateByUrl(n.link);
  }
}

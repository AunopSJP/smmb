import { logDetail, logRaw } from '../../core/admin-log-text';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, type OnInit } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminApi, type AdminLog, type AdminLogType, type BoxConfig } from '../../core/admin-api';
import { createSortedRowModel, injectTable, rowSortingFeature, sortFns, tableFeatures } from '@tanstack/angular-table';
import type { ColumnDef } from '@tanstack/angular-table';
import { I18n, type Tr } from '../../core/i18n';
import { bkkDay, fmtDay, fmtWhen } from '../../core/time';

type BoxConfigDefaults = Omit<BoxConfig, 'windows'>;
import { downloadText, toCsv } from '../../core/csv';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { type IconName } from '../../shared/icon';
import { NotificationList } from '../../shared/notification-list';

// ── D10 · ตั้งค่าตู้ ──────────────────────────────────────

/** ช่วงที่ยอมให้ตั้ง (✅ 2026-10-27 — server ตรวจซ้ำด้วยช่วงเดียวกัน) */
const LIMITS = {
  scan_timeout_s: [10, 60],
  max_attempts: [1, 5],
  longpoll_wait_s: [20, 55],
} as const;
/** อายุงานตรวจ 1 งาน (CLAUDE.md: job อายุ 60 วิ) */
const JOB_LIFETIME_S = 60;

type NumKey = keyof typeof LIMITS;

@Component({
  selector: 'app-admin-config',
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="mw-page mw-form-page" data-testid="admin-d10" (submit)="$event.preventDefault(); save()">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'ค่าตั้งค่าตู้', en: 'Mailbox config' }) }}</h1>
          <p>{{ i18n.t({ th: 'ค่ากลางทุกตู้ · ตั้งต่อตู้ได้ที่หน้ารายละเอียดตู้', en: 'Shared defaults · per-box overrides live on the box detail page' }) }}</p>
        </div>
        <div class="act">
          <button type="submit" class="mw-btn primary" data-testid="admin-d10-save" [disabled]="!allValid() || !changed() || busy()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
        </div>
      </div>
      <div class="mw-card mw-form-card"><div class="cb mw-form">
        <div class="mw-f">
          <label>{{ i18n.t({ th: 'หลับลึกนอกเวลาตรวจ', en: 'Deep sleep outside patrol hours' }) }}</label>
          <div class="mw-seg" role="group" [attr.aria-label]="i18n.t({ th: 'หลับลึกนอกเวลาตรวจ', en: 'Deep sleep outside patrol hours' })">
            <button type="button" data-testid="admin-d10-sleep-on" [class.on]="form().sleep_outside_window" [attr.aria-pressed]="form().sleep_outside_window" (click)="set('sleep_outside_window', true)">{{ i18n.t({ th: 'เปิด', en: 'On' }) }}</button>
            <button type="button" data-testid="admin-d10-sleep-off" [class.on]="!form().sleep_outside_window" [attr.aria-pressed]="!form().sleep_outside_window" (click)="set('sleep_outside_window', false)">{{ i18n.t({ th: 'ปิด', en: 'Off' }) }}</button>
          </div>
          <small>{{ i18n.t({ th: 'ประหยัดไฟ ตู้ตื่นก่อนต้นช่วง 2 นาที', en: 'Saves power · the box wakes 2 minutes before the window' }) }}</small>
        </div>
        <div class="mw-f">
          <label>{{ i18n.t({ th: 'ช่องทางติดต่อผู้ดูแลระบบ', en: 'Admin contact' }) }}</label>
          <input class="mw-in" data-testid="admin-d10-contact" maxlength="500" [value]="contact()" (input)="contact.set($any($event.target).value)" [attr.aria-label]="i18n.t({ th: 'ช่องทางติดต่อผู้ดูแลระบบ', en: 'Admin contact' })" />
          <small>{{ i18n.t({ th: 'แสดงในหน้า error และหน้ารออนุมัติ', en: 'Shown on error and pending pages' }) }}</small>
        </div>
      <section class="mw-sub">
        <h2>{{ i18n.t({ th: 'การรายงานของตู้', en: 'Box reporting' }) }}</h2>
        <label class="field">
          <span>{{ i18n.t({ th: 'เวลารายงานสถานะรายวัน', en: 'Daily report time' }) }}</span>
          <!-- A8: บังคับ 24 ชม. แบบพิมพ์ HH:mm (input type=time แสดง AM/PM ตามเครื่อง) -->
          <input type="text" required inputmode="numeric" autocomplete="off" maxlength="5" pattern="[0-2][0-9]:[0-5][0-9]" placeholder="HH:mm" [value]="form().report_at" (input)="set('report_at', $any($event.target).value)" />
          <small class="easy-hide">{{ i18n.t({ th: 'รูปแบบ 24 ชั่วโมง เช่น 03:00', en: '24-hour format, e.g. 03:00' }) }}</small>
          <small>{{ i18n.t({ th: 'ตู้ส่งสถานะวันละครั้ง และดึงค่าใหม่ตอนนี้', en: 'The box reports status once a day and picks up new settings then' }) }}</small>
        </label>
      </section>

      <section class="mw-sub">
        <h2>{{ i18n.t({ th: 'การสแกน QR ประจำตัวเจ้าหน้าที่', en: 'Officer badge scanning' }) }}</h2>
      @for (f of numbers; track f.key) {
        <label class="field" [class.invalid]="!valid(f.key)">
          <span>{{ i18n.t(f.label) }}</span>
          <span class="with-unit">
            <input type="number" inputmode="numeric" [min]="limits[f.key][0]" [max]="limits[f.key][1]" [value]="form()[f.key]" (input)="setNum(f.key, $any($event.target).value)" />
            <span>{{ i18n.t(f.unit) }}</span>
          </span>
          <small [class.danger-text]="!valid(f.key)">{{ i18n.t(f.hint) }} · {{ limits[f.key][0] }}–{{ limits[f.key][1] }}</small>
        </label>
      }
      @if (tooLong()) {
        <p class="warn-text small" role="alert">
          {{ i18n.t({ th: 'รอสแกน × จำนวนครั้ง เกิน ' + jobLife + ' วิ (อายุงานตรวจ) — ครั้งท้าย ๆ อาจไม่ทันได้ใช้', en: 'Wait × tries is over ' + jobLife + ' s (inspection job lifetime) — the last tries may never run' }) }}
        </p>
      }

      <label class="switch-row flex! items-center! gap-[12px]! cursor-pointer">
        <span class="flex-1">
          <strong>{{ i18n.t({ th: 'เปิดไฟส่องกล้องเมื่อมืด', en: 'Camera light when dark' }) }}</strong>
          <span class="muted small block">{{ i18n.t({ th: 'ช่วยกล้องอ่าน QR ประจำตัวตอนกลางคืน', en: 'Helps the camera read the badge QR at night' }) }}</span>
        </span>
        <input type="checkbox" class="switch" [checked]="form().flash_when_dark" (change)="set('flash_when_dark', $any($event.target).checked)" />
      </label>
      </section>

      <p class="mw-note">{{ i18n.t({ th: 'เวลาตรวจตั้งที่โซนของแต่ละหน่วยงาน', en: 'Patrol hours are set in each agency’s zones' }) }}</p>
      </div></div>

      <div class="savebar">
        <!-- D2: ข้อความสถานะอยู่บน ปุ่มอยู่ล่างเต็มความกว้างบนมือถือ -->
        <span class="muted small save-state">
          @if (changed()) {
            <strong class="warn-text">{{ i18n.t({ th: 'มีการแก้ที่ยังไม่บันทึก — พร้อมบันทึก', en: 'Unsaved changes — ready to save' }) }}</strong>
          } @else {
            <strong>{{ i18n.t({ th: 'ยังไม่มีการเปลี่ยนแปลง', en: 'No changes yet' }) }}</strong>
          }
          <span class="easy-hide block">{{ i18n.t({ th: 'รุ่นปัจจุบัน v', en: 'Current version v' }) }}{{ ver() }} · {{ i18n.t({ th: 'ตู้ดึงค่าใหม่ภายใน 1 วัน', en: 'boxes pick it up within 1 day' }) }}</span>
        </span>
        <button type="submit" class="btn" [disabled]="!allValid() || !changed() || busy()">{{ i18n.t({ th: 'บันทึกค่า', en: 'Save changes' }) }}</button>
      </div>
    </form>
  `,
})
export class AdminConfig implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly http = inject(HttpClient);
  private readonly toast = inject(Toast);
  protected readonly url = screenUrl;
  protected readonly limits = LIMITS;
  protected readonly contact = signal('');
  private readonly supportSaved = signal('');
  protected readonly jobLife = JOB_LIFETIME_S;
  protected readonly numbers: { key: NumKey; label: Tr; unit: Tr; hint: Tr }[] = [
    { key: 'max_attempts', label: { th: 'ลองสแกน QR ประจำตัวได้', en: 'Badge QR tries' }, unit: { th: 'ครั้ง', en: 'times' }, hint: { th: 'ไม่ผ่านครบ = แจ้งปัญหาตู้', en: 'All failed = box problem reported' } },
    { key: 'scan_timeout_s', label: { th: 'รอสแกนแต่ละครั้ง', en: 'Wait per try' }, unit: { th: 'วินาที', en: 'sec' }, hint: { th: 'ตู้เปิดกล้องรอ QR ประจำตัว', en: 'How long the camera waits for the badge QR' } },
    { key: 'longpoll_wait_s', label: { th: 'ตู้ถามงานใหม่ทุก', en: 'Box asks for jobs every' }, unit: { th: 'วินาที', en: 'sec' }, hint: { th: 'ในเวลาตรวจ · สั้นลงถ้าเราเตอร์บ้านตัดสายเงียบเร็ว', en: 'During patrol hours · shorter if home routers drop idle links' } },
  ];

  /** ค่าที่ server มีอยู่ (GET /admin/box-config) — ฟอร์มเริ่มจากค่านี้ */
  private readonly saved = signal<BoxConfigDefaults>({ report_at: '03:00', scan_timeout_s: 15, max_attempts: 3, flash_when_dark: true, longpoll_wait_s: 50, sleep_outside_window: true });
  protected readonly form = signal<BoxConfigDefaults>(this.saved());
  protected readonly ver = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly changed = computed(
    () => JSON.stringify(this.form()) !== JSON.stringify(this.saved()) || this.contact().trim() !== this.supportSaved(),
  );

  async ngOnInit(): Promise<void> {
    const [r, support] = await Promise.all([
      this.api.config().catch(() => null),
      firstValueFrom(this.http.get<{ contact: string | null }>('/api/v1/support')).catch(() => null),
    ]);
    this.contact.set(support?.contact ?? '');
    this.supportSaved.set(support?.contact ?? '');
    if (!r) return;
    const v = {
      report_at: r.config.report_at,
      scan_timeout_s: r.config.scan_timeout_s,
      max_attempts: r.config.max_attempts,
      flash_when_dark: r.config.flash_when_dark,
      longpoll_wait_s: r.config.longpoll_wait_s,
      sleep_outside_window: r.config.sleep_outside_window ?? true,
    };
    this.saved.set(v);
    this.form.set({ ...v });
    this.ver.set(r.config_ver);
  }
  protected readonly allValid = computed(
    () =>
      this.numbers.every((f) => this.valid(f.key)) &&
      /^\d{2}:\d{2}$/.test(this.form().report_at) &&
      (this.contact().trim() === this.supportSaved() || this.contact().trim().length > 0),
  );
  protected readonly tooLong = computed(() => this.form().max_attempts * this.form().scan_timeout_s > JOB_LIFETIME_S);

  protected valid(key: NumKey): boolean {
    const v = this.form()[key];
    const [min, max] = LIMITS[key];
    return Number.isInteger(v) && v >= min && v <= max;
  }

  protected set<K extends keyof BoxConfigDefaults>(key: K, value: BoxConfigDefaults[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected setNum(key: NumKey, raw: string): void {
    this.set(key, raw === '' ? Number.NaN : Number(raw));
  }

  /** PUT /admin/box-config → config_ver ใหม่ (ตู้ดึงไปตอน boot / รายงานรายวัน) */
  protected async save(): Promise<void> {
    if (!this.allValid() || !this.changed()) return;
    this.busy.set(true);
    try {
      if (JSON.stringify(this.form()) !== JSON.stringify(this.saved())) {
        await this.api.setConfig(this.form());
      }
      const nextContact = this.contact().trim();
      if (nextContact !== this.supportSaved()) {
        await firstValueFrom(this.http.put('/api/v1/admin/settings/support-contact', { contact: nextContact }));
      }
      await this.ngOnInit();
      this.toast.show({ th: 'บันทึกแล้ว ตู้ดึงค่าใหม่ภายใน 1 วัน', en: 'Saved — boxes update within 1 day' });
    } catch {
      this.toast.show({ th: 'บันทึกไม่สำเร็จ โปรดตรวจสอบค่าอีกครั้ง', en: 'Couldn’t save — check the values' });
    } finally {
      this.busy.set(false);
    }
  }
}

// ── D11 · ประวัติทั้งหมด ─────────────────────────────────────

const LOG_TYPE: Record<AdminLogType, { label: Tr; icon: IconName; tone: '' | 'warn' | 'danger' }> = {
  inspection: { label: { th: 'ตรวจ', en: 'Inspections' }, icon: 'shield', tone: '' },
  delivery: { label: { th: 'ส่งของ', en: 'Deliveries' }, icon: 'box', tone: 'warn' },
  sos: { label: { th: 'SOS', en: 'SOS' }, icon: 'alert', tone: 'danger' },
  sos_return: { label: { th: 'คืนเรื่อง SOS', en: 'SOS returns' }, icon: 'alert', tone: 'warn' },
  box_problem: { label: { th: 'ตู้มีปัญหา', en: 'Box problems' }, icon: 'info', tone: '' },
  scan: { label: { th: 'สแกน', en: 'Scans' }, icon: 'scan', tone: '' },
  data_access: { label: { th: 'เปิดดูข้อมูล', en: 'Data views' }, icon: 'user', tone: '' },
  terms: { label: { th: 'ยอมรับข้อตกลง', en: 'Terms accepted' }, icon: 'check', tone: '' },
  client_error: { label: { th: 'ข้อผิดพลาด', en: 'Errors' }, icon: 'alert', tone: 'danger' },
};

/** TanStack Table (Tech-Stack) — เรียงประวัติตามเวลา/ประเภท/ผล */
const LOG_FEATURES = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns });
const LOG_COLUMNS: ColumnDef<typeof LOG_FEATURES, AdminLog>[] = [
  { id: 'type', accessorFn: (l) => l.type, header: 'type' },
  { id: 'time', accessorFn: (l) => new Date(l.created_at).getTime(), header: 'time' },
  { id: 'result', accessorFn: (l) => (l.fail ? 1 : 0), header: 'result' },
];

@Component({
  selector: 'app-admin-logs',
  imports: [],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page" data-testid="admin-d11">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'Log ทั้งหมด', en: 'All logs' }) }}</h1>
          <p>{{ i18n.t({ th: 'เพิ่มอย่างเดียว ลบหรือแก้ไม่ได้', en: 'Append-only — cannot be edited or deleted' }) }}</p>
        </div>
      </div>
      <div class="toolbar">
        <div class="mw-seg" role="group" [attr.aria-label]="i18n.t({ th: 'ประเภท', en: 'Type' })">
          @for (t of types; track t) {
            <button type="button" [attr.data-testid]="'admin-logs-type-' + t" [attr.aria-pressed]="picked().has(t)" (click)="toggle(t)">{{ i18n.t(meta[t].label) }}</button>
          }
        </div>
        <button type="button" class="btn secondary csv w-full! lg:w-auto!" [disabled]="!rows().length" (click)="exportCsv()">{{ i18n.t({ th: 'ส่งออก CSV (ตามตัวกรอง)', en: 'Export CSV (filtered)' }) }}</button>
      </div>
      <ul class="list" data-testid="admin-logs-list">
        <li class="list-head lcols desktop-only grid gap-x-3 gap-y-1.5 items-center grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[130px_minmax(0,1fr)_80px]">
          @for (h of logHeaders(); track h.id) {
            <button
              type="button"
              class="th"
              [attr.aria-label]="i18n.t(logHeadLabel(h.column.id)) + (h.column.getIsSorted() ? ' — ' + i18n.t(h.column.getIsSorted() === 'asc' ? { th: 'น้อยไปมาก', en: 'ascending' } : { th: 'มากไปน้อย', en: 'descending' }) : '')"
              (click)="h.column.getToggleSortingHandler()?.($event)"
            >
              {{ i18n.t(logHeadLabel(h.column.id)) }}<span class="arrow" aria-hidden="true">{{ sortMark(h.column.getIsSorted()) }}</span>
            </button>
          }
        </li>
        <!-- D5: จัดกลุ่มตามวัน (วันนี้/เมื่อวาน/วันที่) -->
        @for (g of dayGroups(); track g.key) {
          @if (g.label) {
            <li class="group-head px-4 py-2.5 [border-block-start:1px_solid_var(--line)] bg-icon-bg text-text-muted text-sm font-strong">{{ g.label }}</li>
          }
        @for (l of g.items; track l.id) {
          @let m = meta[l.type];
          <li class="row lcols grid! gap-x-3! gap-y-1.5! items-center grid-cols-[auto_minmax(0,1fr)_auto] lg:grid-cols-[130px_minmax(0,1fr)_80px]">
            <span><span class="chip" [class.warn]="m.tone === 'warn'" [class.danger]="m.tone === 'danger' || l.fail">{{ i18n.t(m.label) }}</span></span>
            <span class="flex-1 min-w-0 lg:flex lg:items-baseline lg:gap-6">
              <strong class="lg:[flex:0_1_auto] lg:min-w-0 lg:overflow-hidden lg:text-ellipsis lg:whitespace-nowrap" [attr.title]="i18n.t(title(l))">{{ i18n.t(title(l)) }}</strong>
              <span class="muted small block lg:inline easy-hide">{{ i18n.t(sub(l)) }}</span>
            </span>
            <span class="res">
              @if (l.fail) {
                <span class="chip danger">{{ i18n.t({ th: 'ไม่ผ่าน', en: 'Failed' }) }}</span>
              }
            </span>
          </li>
        } @empty {
          <li class="row muted">{{ loading() ? i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) : i18n.t({ th: 'ไม่มีรายการ', en: 'Nothing here' }) }}</li>
        }
        }
      </ul>
      @if (error()) {
        <p class="danger-text small" role="alert">{{ i18n.t({ th: 'โหลดประวัติไม่สำเร็จ · ลองอีกครั้ง', en: 'Could not load logs · try again' }) }}</p>
        <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
      }
      @if (more()) {
        <div class="mw-more">
          <button type="button" class="mw-btn" [disabled]="loadingMore()" (click)="loadMore()">
            {{ loadingMore() ? i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) : i18n.t({ th: 'โหลดเพิ่ม', en: 'Load more' }) }}
          </button>
        </div>
      }
    </div>
  `,
})
export class AdminLogs {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  protected readonly url = screenUrl;
  protected readonly meta = LOG_TYPE;
  protected readonly types = Object.keys(LOG_TYPE) as AdminLogType[];

  /** เลือกได้หลายประเภท · ไม่เลือกเลย = ทั้งหมด */
  protected readonly picked = signal(new Set<AdminLogType>());
  protected readonly allRows = signal<AdminLog[]>([]);
  /** ตารางประวัติ — TanStack Table v9 */
  protected readonly logTable = injectTable(() => ({
    key: 'admin-logs',
    features: LOG_FEATURES,
    columns: LOG_COLUMNS,
    data: this.allRows(),
    initialState: { sorting: [{ id: 'time', desc: true }] },
  }));
  protected readonly logHeaders = computed(() => this.logTable.getHeaderGroups()[0]?.headers ?? []);
  private readonly logHeadLabels: Record<string, Tr> = {
    type: { th: 'ประเภท', en: 'Type' },
    time: { th: 'รายละเอียด · เวลา', en: 'Details · time' },
    result: { th: 'ผล', en: 'Result' },
  };

  protected logHeadLabel(id: string): Tr {
    return this.logHeadLabels[id] ?? { th: id, en: id };
  }

  protected sortMark(dir: false | 'asc' | 'desc'): string {
    return dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : '';
  }
  /** cache ข้อความแถว (วันที่/ผู้กระทำ) — template เรียก title()/sub() ทุก change detection */
  private readonly titleCache = new Map<string, Tr>();
  private readonly subCache = new Map<string, Tr>();
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly rows = computed(() => {
    const p = this.picked();
    return this.logTable
      .getRowModel()
      .rows.map((r) => r.original)
      .filter((l) => !p.size || p.has(l.type));
  });

  /** D5: จัดกลุ่ม log ตามวัน */
  protected readonly dayGroups = computed(() => {
    const map = new Map<string, AdminLog[]>();
    for (const l of this.rows()) {
      const key = bkkDay(l.created_at);
      const arr = map.get(key) ?? [];
      arr.push(l);
      map.set(key, arr);
    }
    const out = [...map.entries()].map(([key, items]) => ({ key, label: fmtDay(items[0].created_at, this.i18n.lang()), items }));
    return out.length ? out : [{ key: 'none', label: '', items: [] as AdminLog[] }];
  });

  /** ?type=data_access ฯลฯ — เลือกประเภทไว้ให้ตั้งแต่เปิดหน้า (ใช้จากหน้า "ระบบ") */
  readonly type = input<string>();

  constructor() {
    effect(() => {
      const t = this.type();
      if (t && t in LOG_TYPE) this.picked.set(new Set([t as AdminLogType]));
    });
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const r = await this.api.logs(1);
      this.allRows.set(r.data);
      this.page = 1;
      this.more.set(r.data.length === r.per_page);
      this.titleCache.clear();
      this.subCache.clear();
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  private page = 1;
  protected readonly more = signal(false);
  protected readonly loadingMore = signal(false);

  protected async loadMore(): Promise<void> {
    if (this.loadingMore() || !this.more()) return;
    this.loadingMore.set(true);
    try {
      const r = await this.api.logs(this.page + 1);
      this.allRows.update((rows) => [...rows, ...r.data]);
      this.page += 1;
      this.more.set(r.data.length === r.per_page);
    } catch {
      this.error.set(true);
    } finally {
      this.loadingMore.set(false);
    }
  }

  protected title(log: AdminLog): Tr {
    const cacheKey = log.id + '|' + this.i18n.lang();
    const cached = this.titleCache.get(cacheKey);
    if (cached) return cached;
    // แถวที่ไม่ผูกกับตู้ (เปิดดูข้อมูล / ยอมรับข้อตกลง) ไม่มีชื่อสถานที่ — ไม่เอาค่าดิบมาแทน
    const place = log.house_no ?? log.box_id;
    /* รูปแบบวันเวลากลาง (A8): วันนี้/เมื่อวาน/วันที่ + 24 ชม. */
    const date = fmtWhen(log.created_at, this.i18n.lang());
    const join = (type: string) => [type, place, date].filter(Boolean).join(' · ');
    const out = { th: join(LOG_TYPE[log.type].label.th), en: join(LOG_TYPE[log.type].label.en) };
    this.titleCache.set(cacheKey, out);
    return out;
  }

  protected sub(log: AdminLog): Tr {
    const cacheKey = log.id + '|' + this.i18n.lang();
    const cached = this.subCache.get(cacheKey);
    if (cached) return cached;
    const out = { th: logDetail(log, 'th'), en: logDetail(log, 'en') };
    this.subCache.set(cacheKey, out);
    return out;
  }

  /** ส่งออกแถวที่โหลดจาก GET /admin/logs และผ่านตัวกรองบนหน้าจอ */
  protected exportCsv(): void {
    const t = (x: Tr) => this.i18n.t(x);
    const head = [t({ th: 'ประเภท', en: 'Type' }), t({ th: 'รายการ', en: 'Event' }), t({ th: 'รายละเอียด', en: 'Details' }), t({ th: 'ผล', en: 'Result' }), t({ th: 'ข้อมูลดิบ', en: 'Raw data' })];
    const body = this.rows().map((l) => [t(this.meta[l.type].label), t(this.title(l)), t(this.sub(l)), l.fail ? t({ th: 'ไม่ผ่าน', en: 'Failed' }) : '', logRaw(l)]);
    const day = bkkDay();
    downloadText(`smmb-logs-${day}.csv`, toCsv([head, ...body]));
  }

  protected toggle(t: AdminLogType): void {
    this.picked.update((s) => {
      const next = new Set(s);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  }
}

// ── D12 · แจ้งเตือน (GET /me/notifications ของแอดมิน) ─────────────────

@Component({
  selector: 'app-admin-notifications',
  imports: [NotificationList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page" data-testid="admin-d12">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' }) }}</h1>
        </div>
      </div>
      <div class="mw-card"><app-notification-list /></div>
    </div>
  `,
})
export class AdminNotifications {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
}

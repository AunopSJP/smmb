import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApi, type AdminOverview } from '../core/admin-api';
import { I18n, type Tr } from '../core/i18n';
import { fmtMonthDay, fmtTime, fmtWhen } from '../core/time';
import { screenUrl } from '../screens/registry';
import { Icon } from '../shared/icon';
import { EmptyState, LoadingRows } from '../shared/state-view';

interface Kpi {
  key: string;
  label: Tr;
  value: string;
  small: Tr;
  alert?: boolean;
  path: string;
  query?: Record<string, string> | null;
}

interface PendingRow {
  key: string;
  tone: 'danger' | 'warn' | '';
  icon: 'building' | 'target' | 'wrench' | 'pin' | 'box' | 'alert';
  title: Tr;
  sub: Tr;
  path: string;
  action: Tr;
}

/** D01 ภาพรวมแอดมิน — KPI 7 ใบ + ตู้ที่ต้องดู + รอดำเนินการ (ตามต้นแบบ ui-direction-v1) */
@Component({
  selector: 'app-admin-home',
  imports: [RouterLink, LoadingRows, EmptyState, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page" data-testid="admin-d01" [class.is-loading]="!loaded()">
      @if (!loaded()) {
        <div class="page-loading" role="status">
          <app-loading-rows [rows]="5" [label]="i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' })" />
        </div>
      }
      @if (loaded() && failed()) {
        <p class="mw-card err" role="alert">
          {{ i18n.t({ th: 'โหลดภาพรวมไม่สำเร็จ', en: 'Could not load the overview' }) }}
          <button type="button" class="mw-btn sm" (click)="refresh()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
        </p>
      }
      @if (loaded() && !failed()) {
        <div class="mw-ph">
          <div>
            <h1>{{ i18n.t({ th: 'ภาพรวม', en: 'Overview' }) }}</h1>
            <p>{{ dateText() }} · {{ i18n.t({ th: 'อัปเดต ', en: 'Updated ' }) }}{{ asOf() }}</p>
          </div>
          <div class="act">
            <button type="button" class="mw-btn" [disabled]="refreshing()" (click)="refresh()">
              {{ refreshing() ? i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) : i18n.t({ th: 'รีเฟรช', en: 'Refresh' }) }}
            </button>
          </div>
        </div>

        <section class="mw-kpis" [attr.aria-label]="i18n.t({ th: 'ตัวเลขสรุป', en: 'Key numbers' })">
          @for (k of kpis(); track k.key) {
            <a class="mw-kpi kpi" [attr.data-testid]="'admin-kpi-' + k.key" [class.alert]="k.alert" [routerLink]="k.path" [queryParams]="k.query ?? null">
              <span>{{ i18n.t(k.label) }}</span>
              <b>{{ k.value }}</b>
              <small>{{ i18n.t(k.small) }}</small>
            </a>
          }
        </section>

        <div class="mw-2">
          <section class="mw-card" data-testid="admin-attention">
            <div class="ch">
              <b>{{ i18n.t({ th: 'ตู้ที่ต้องดู', en: 'Boxes to check' }) }}</b>
              <span>{{ i18n.t({ th: 'เรียงตามความเร่งด่วน', en: 'Most urgent first' }) }}</span>
            </div>
            @if (attention().length) {
              <table class="tbl mw-tbl">
                <thead>
                  <tr>
                    <th>{{ i18n.t({ th: 'ตู้', en: 'Box' }) }}</th>
                    <th>{{ i18n.t({ th: 'บ้าน', en: 'House' }) }}</th>
                    <th>{{ i18n.t({ th: 'ปัญหา', en: 'Issue' }) }}</th>
                    <th class="r">{{ i18n.t({ th: 'ตั้งแต่', en: 'Since' }) }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (b of attention(); track b.box_id + b.issue) {
                    <tr data-testid="admin-attention-row">
                      <td><a class="mono" [routerLink]="url('D04')" [queryParams]="{ id: b.box_id }">{{ b.box_id }}</a></td>
                      <td>{{ b.house_no ?? '—' }}</td>
                      <td><span class="chip" [class.bad]="b.issue === 'offline'" [class.warn]="b.issue !== 'offline'">{{ i18n.t(issueLabel(b.issue)) }}</span></td>
                      <td class="r">{{ when(b.since) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            } @else {
              <div class="mw-empty">
                <app-empty-state compact [title]="i18n.t({ th: 'ไม่มีตู้ที่ต้องดู', en: 'No boxes need attention' })" />
              </div>
            }
          </section>

          <section class="mw-card" data-testid="admin-pending">
            <div class="ch">
              <b>{{ i18n.t({ th: 'รอดำเนินการ', en: 'Waiting for action' }) }}</b>
            </div>
            @if (pendingRows().length) {
              @for (p of pendingRows(); track p.key) {
                <div class="mw-li" [attr.data-testid]="'admin-pending-' + p.key">
                  <span class="ti"><app-icon [name]="p.icon" [size]="16" /></span>
                  <span class="grow">
                    <b>{{ i18n.t(p.title) }}</b>
                    <small>{{ i18n.t(p.sub) }}</small>
                  </span>
                  <a class="mw-btn sm" [class.primary]="p.tone === 'warn'" [routerLink]="p.path">{{ i18n.t(p.action) }}</a>
                </div>
              }
            } @else {
              <p class="mw-empty">{{ i18n.t({ th: 'ไม่มีงานค้าง', en: 'Nothing waiting' }) }}</p>
            }
          </section>
        </div>
      }
    </div>
  `,
})
export class AdminHome implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  protected readonly url = screenUrl;

  protected readonly overview = signal<AdminOverview | null>(null);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly refreshing = signal(false);
  protected readonly asOf = signal('');
  protected readonly dateText = computed(() => fmtMonthDay(new Date(), this.i18n.lang()));

  protected readonly kpis = computed<Kpi[]>(() => {
    const o = this.overview();
    if (!o) return [];
    const b = o.boxes;
    const today = o.inspections_today ?? { passed: 0, failed: 0 };
    const slips = o.plan_slips_pending ?? { count: 0, oldest_at: null };
    const tour = o.tour_requests_pending ?? 0;
    const install = o.install_requests_pending ?? 0;
    const requests = o.agencies_pending + o.technician_requests_open + tour + install;
    const qr = o.qr_issues.by_health;
    const parts: string[] = [];
    if (o.agencies_pending) parts.push(this.i18n.lang() === 'th' ? `หน่วยงาน ${o.agencies_pending}` : `agencies ${o.agencies_pending}`);
    if (o.technician_requests_open) parts.push(this.i18n.lang() === 'th' ? `ช่าง ${o.technician_requests_open}` : `tech ${o.technician_requests_open}`);
    if (tour) parts.push(this.i18n.lang() === 'th' ? `จุดตรวจ ${tour}` : `tour ${tour}`);
    if (install) parts.push(this.i18n.lang() === 'th' ? `ติดตั้ง ${install}` : `install ${install}`);
    const requestSub: Tr = parts.length
      ? { th: parts.join(' · '), en: parts.join(' · ') }
      : { th: 'ไม่มีคำขอค้าง', en: 'Nothing waiting' };
    const out: Kpi[] = [
      {
        key: 'boxes',
        label: { th: 'ตู้ทั้งหมด', en: 'All mailboxes' },
        value: String(b.total),
        small: { th: `ติดตั้งแล้ว ${Math.max(0, b.total - b.unbound)}`, en: `Installed ${Math.max(0, b.total - b.unbound)}` },
        path: screenUrl('D03'),
      },
      {
        key: 'offline',
        label: { th: 'ตู้ไม่ออนไลน์', en: 'Offline mailboxes' },
        value: String(b.offline),
        small: { th: `ตู้พัก ${b.sleeping}`, en: `Resting ${b.sleeping}` },
        alert: b.offline > 0,
        path: screenUrl('D03'),
        query: { filter: 'offline' },
      },
      {
        key: 'inspections',
        label: { th: 'ตรวจวันนี้', en: 'Inspections today' },
        value: String(today.passed + today.failed),
        small: { th: `ไม่ผ่าน ${today.failed}`, en: `Failed ${today.failed}` },
        path: screenUrl('D11'),
        query: { type: 'inspection' },
      },
      {
        key: 'sos',
        label: { th: 'SOS เปิดอยู่', en: 'Open SOS' },
        value: String(o.sos_open),
        small: { th: `ยังไม่มีคนรับ ${o.sos_unclaimed}`, en: `Not accepted ${o.sos_unclaimed}` },
        alert: o.sos_open > 0,
        path: screenUrl('D11'),
        query: { type: 'sos' },
      },
      {
        key: 'qr',
        label: { th: 'เคส QR', en: 'QR cases' },
        value: String(o.qr_issues.total),
        small: { th: `เสีย ${qr.damaged} · น่าสงสัย ${qr.suspicious}`, en: `Damaged ${qr.damaged} · suspicious ${qr.suspicious}` },
        path: screenUrl('D05'),
      },
      {
        key: 'requests',
        label: { th: 'คำขอรอ', en: 'Requests waiting' },
        value: String(requests),
        small: requestSub,
        path: screenUrl('D16'),
      },
      {
        key: 'slips',
        label: { th: 'สลิปรอตรวจ', en: 'Slips to review' },
        value: String(slips.count),
        small: slips.oldest_at
          ? { th: `เก่าสุด ${this.when(slips.oldest_at)}`, en: `Oldest ${this.when(slips.oldest_at)}` }
          : { th: 'ไม่มีสลิปค้าง', en: 'No slips waiting' },
        path: screenUrl('D14'),
      },
    ];
    return out;
  });

  protected readonly attention = computed(() => this.overview()?.boxes_need_attention ?? []);

  protected readonly pendingRows = computed<PendingRow[]>(() => {
    const o = this.overview();
    if (!o) return [];
    const rows: PendingRow[] = [];
    if (o.sos_open > 0) {
      rows.push({
        key: 'sos',
        tone: 'danger',
        icon: 'alert',
        title: { th: `SOS เปิดอยู่ ${o.sos_open} เรื่อง`, en: `${o.sos_open} open SOS` },
        sub: { th: `ยังไม่มีคนรับ ${o.sos_unclaimed}`, en: `Not accepted ${o.sos_unclaimed}` },
        path: screenUrl('D11'),
        action: { th: 'ดู', en: 'View' },
      });
    }
    if (o.agencies_pending > 0) {
      rows.push({
        key: 'agencies',
        tone: 'warn',
        icon: 'building',
        title: { th: 'คำขอหน่วยงาน', en: 'Agency requests' },
        sub: { th: `${o.agencies_pending} รายการรออนุมัติ`, en: `${o.agencies_pending} waiting for approval` },
        path: screenUrl('D02'),
        action: { th: 'ตรวจ', en: 'Review' },
      });
    }
    const slips = o.plan_slips_pending;
    if (slips && slips.count > 0) {
      rows.push({
        key: 'slips',
        tone: 'warn',
        icon: 'target',
        title: { th: 'สลิปรอตรวจ', en: 'Slips to review' },
        sub: { th: `${slips.count} ใบรออนุมัติ`, en: `${slips.count} waiting for approval` },
        path: screenUrl('D14'),
        action: { th: 'ตรวจ', en: 'Review' },
      });
    }
    if (o.technician_requests_open > 0) {
      rows.push({
        key: 'tech',
        tone: 'warn',
        icon: 'wrench',
        title: { th: 'คำขอช่าง', en: 'Technician requests' },
        sub: { th: `${o.technician_requests_open} รายการรอโทรนัด`, en: `${o.technician_requests_open} to schedule` },
        path: screenUrl('D15'),
        action: { th: 'โทรนัด', en: 'Call' },
      });
    }
    if ((o.install_requests_pending ?? 0) > 0) {
      rows.push({
        key: 'install',
        tone: 'warn',
        icon: 'box',
        title: { th: 'คำขอติดตั้งตู้', en: 'Install requests' },
        sub: { th: `${o.install_requests_pending} รายการ`, en: `${o.install_requests_pending} waiting` },
        path: screenUrl('D15'),
        action: { th: 'ตรวจ', en: 'Review' },
      });
    }
    if ((o.tour_requests_pending ?? 0) > 0) {
      rows.push({
        key: 'tour',
        tone: 'warn',
        icon: 'pin',
        title: { th: 'จุดตรวจ', en: 'Guard tour' },
        sub: { th: `${o.tour_requests_pending} คำขอรออนุมัติ`, en: `${o.tour_requests_pending} waiting for approval` },
        path: screenUrl('D18'),
        action: { th: 'ตรวจ', en: 'Review' },
      });
    }
    return rows;
  });

  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  protected issueLabel(issue: 'offline' | 'silent' | 'scan_failed'): Tr {
    if (issue === 'offline') return { th: 'ไม่ออนไลน์ในช่วงตรวจ', en: 'Offline during patrol' };
    if (issue === 'silent') return { th: 'เงียบ 26 ชม.', en: 'Silent 26 h' };
    return { th: 'อ่าน QR ไม่ผ่าน 3 ครั้ง', en: 'QR failed 3 times' };
  }

  protected async refresh(): Promise<void> {
    this.refreshing.set(true);
    try {
      await this.load(true);
    } finally {
      this.refreshing.set(false);
    }
  }

  async ngOnInit(): Promise<void> {
    await this.load(false);
  }

  private async load(force: boolean): Promise<void> {
    const overview = await this.api.overview(force).catch(() => null);
    this.overview.set(overview);
    this.failed.set(!overview && !this.overview());
    this.asOf.set(fmtTime(new Date()));
    this.loaded.set(true);
  }
}

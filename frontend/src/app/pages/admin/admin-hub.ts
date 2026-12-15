import { ChangeDetectionStrategy, Component, computed, inject, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApi, type AdminOverview } from '../../core/admin-api';
import { I18n, type Tr } from '../../core/i18n';
import { screenUrl } from '../../screens/registry';
import { Icon, type IconName } from '../../shared/icon';
import { LoadError } from '../../shared/state-view';

interface HubTile {
  code: string;
  icon: IconName;
  title: Tr;
  hint: Tr;
  /** ตัวเลขที่ต้องดู (จากภาพรวม) — ไม่มี = ไม่โชว์ */
  count?: (o: AdminOverview) => number;
  query?: Record<string, string>;
}

/** D16 ระบบ — ศูนย์รวมเมนูผู้ดูแล (กระเบื้อง 3 คอลัมน์ตามต้นแบบ) */
const TILES: HubTile[] = [
  { code: 'D05', icon: 'scan', title: { th: 'สุขภาพ QR', en: 'QR health' }, hint: { th: 'เคส QR เสีย/ปลอม', en: 'Damaged / fake QR cases' }, count: (o) => o.qr_issues.total },
  { code: 'D15', icon: 'wrench', title: { th: 'คำขอช่าง', en: 'Technician requests' }, hint: { th: 'นัดและมอบหมาย', en: 'Schedule and assign' }, count: (o) => o.technician_requests_open + (o.install_requests_pending ?? 0) },
  { code: 'D13', icon: 'shield', title: { th: 'หน่วยงาน', en: 'Agencies' }, hint: { th: 'อนุมัติ · ระงับ', en: 'Approve · suspend' }, count: (o) => o.agencies_pending },
  { code: 'D17', icon: 'box', title: { th: 'เฟิร์มแวร์', en: 'Firmware' }, hint: { th: 'OTA', en: 'OTA' } },
  { code: 'D10', icon: 'sliders', title: { th: 'ค่าตั้งค่าตู้', en: 'Mailbox config' }, hint: { th: 'ค่ากลางทุกตู้', en: 'Shared defaults' } },
  { code: 'D14', icon: 'target', title: { th: 'แพ็กเกจ', en: 'Plans' }, hint: { th: 'แพ็ก · สลิป · บัญชีรับโอน', en: 'Plans · slips · bank' }, count: (o) => o.plan_slips_pending?.count ?? 0 },
  { code: 'D11', icon: 'list', title: { th: 'Log ทั้งหมด', en: 'All logs' }, hint: { th: 'สแกน · การเข้าถึงข้อมูล', en: 'Scans · data access' } },
  { code: 'D12', icon: 'bell', title: { th: 'แจ้งเตือน', en: 'Notifications' }, hint: { th: 'ของแอดมิน', en: 'Admin inbox' } },
  { code: 'D18', icon: 'pin', title: { th: 'จุดตรวจ', en: 'Guard tour' }, hint: { th: 'คำขอเจ้าของสถานที่', en: 'Site owner requests' }, count: (o) => o.tour_requests_pending ?? 0 },
];

@Component({
  selector: 'app-admin-hub',
  imports: [RouterLink, Icon, LoadError],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failed()) {
      <app-load-error (retry)="load()" />
    }
    <div class="mw-page" data-testid="admin-d16">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'ระบบ', en: 'System' }) }}</h1>
          <p>{{ i18n.t({ th: 'ศูนย์รวมเมนู (บนมือถือเป็นแท็บ "ระบบ")', en: 'All admin tools in one place' }) }}</p>
        </div>
      </div>
      <div class="mw-tiles">
        @for (it of tiles; track it.code) {
          <a class="mw-tile" [attr.data-testid]="'admin-hub-' + it.code" [routerLink]="url(it.code)" [queryParams]="it.query ?? null">
            <span class="ti"><app-icon [name]="it.icon" [size]="18" /></span>
            <span class="grow">
              <b>{{ i18n.t(it.title) }}</b>
              <span>{{ i18n.t(it.hint) }}</span>
            </span>
            @if (it.count && o(); as ov) {
              @if (it.count(ov); as n) {
                @if (n > 0) {
                  <span class="n">{{ n > 99 ? '99+' : n }}</span>
                }
              }
            }
          </a>
        }
      </div>
    </div>
  `,
})
export class AdminHub implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  protected readonly url = screenUrl;
  protected readonly tiles = TILES;
  protected readonly o = signal<AdminOverview | null>(null);
  protected readonly failed = signal(false);
  protected readonly alertCount = computed(() => {
    const o = this.o();
    if (!o) return 0;
    return o.qr_issues.total + o.agencies_pending + o.technician_requests_open + (o.tour_requests_pending ?? 0) + (o.plan_slips_pending?.count ?? 0);
  });

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.o.set(await this.api.overview(true));
    } catch {
      this.failed.set(true);
    }
  }
}

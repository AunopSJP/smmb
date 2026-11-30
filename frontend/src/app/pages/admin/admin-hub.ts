import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Session } from '../../core/session';
import { AdminApi, type AdminOverview, type FirmwareInfo } from '../../core/admin-api';
import { I18n, type Tr } from '../../core/i18n';
import { screenUrl } from '../../screens/registry';
import { Icon, type IconName } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { MyDataLink } from '../../shared/my-data-link';
import { LoadError } from '../../shared/state-view';

interface HubItem {
  code: string;
  icon: IconName;
  title: Tr;
  hint: Tr;
  /** ตัวเลขที่ต้องดู (จากภาพรวม) — ไม่มี = ไม่โชว์ */
  count?: (o: AdminOverview) => number;
  /** query string ของหน้าปลายทาง */
  query?: Record<string, string>;
}

/** D16 ระบบและตั้งค่า — ศูนย์รวมเมนูผู้ดูแล (ตามแคนวาสดีไซน์ UX/UI 2026-11-06): เฝ้าระวัง + ตั้งค่า · ใช้หน้าเดิมทั้งหมด */
const WATCH: HubItem[] = [
  { code: 'D05', icon: 'scan', title: { th: 'สุขภาพ QR', en: 'QR health' }, hint: { th: 'เคสที่ต้องจัดการ', en: 'Cases to handle' }, count: (o) => o.qr_issues.total },
  { code: 'D15', icon: 'wrench', title: { th: 'คำขอช่าง', en: 'Technician requests' }, hint: { th: 'รอรับ / รอนัด', en: 'Open requests' }, count: (o) => o.technician_requests_open },
  { code: 'D13', icon: 'layers', title: { th: 'หน่วยงาน', en: 'Agencies' }, hint: { th: 'อนุมัติและสร้างหน่วยงาน', en: 'Approve and create agencies' }, count: (o) => o.agencies_pending },
];
/* A4: ไอคอน 1 ตัว = 1 ความหมาย — เฟิร์มแวร์=กล่อง · ตั้งค่าตู้=สไลเดอร์ · ช่าง=ประแจ */
const SETTINGS: HubItem[] = [
  { code: 'T01', icon: 'wrench', title: { th: 'ติดตั้งตู้', en: 'Install a mailbox' }, hint: { th: 'เช็กลิสต์ช่าง', en: 'Technician checklist' } },
  { code: 'D17', icon: 'box', title: { th: 'เฟิร์มแวร์', en: 'Firmware' }, hint: { th: 'รุ่นของตู้ และอัปเดตอัตโนมัติ', en: 'Box versions and auto update' } },
  { code: 'D10', icon: 'sliders', title: { th: 'ตั้งค่าตู้', en: 'Mailbox config' }, hint: { th: 'เวลารายงาน การสแกน ค่ากลาง', en: 'Reporting, scanning, defaults' } },
  { code: 'D14', icon: 'target', title: { th: 'แพ็กเกจ', en: 'Plans' }, hint: { th: 'ช่วงทดลองมีแค่แพ็กเกจฟรี', en: 'Trial has only the free plan' } },
  { code: 'D11', icon: 'list', title: { th: 'บันทึกทั้งหมด', en: 'All logs' }, hint: { th: 'ประวัติการสแกน/ส่งของ/SOS', en: 'Scans, deliveries, SOS' } },
  { code: 'D11', icon: 'shield', title: { th: 'บันทึกการเข้าถึงข้อมูล', en: 'Data access log' }, hint: { th: 'ใครเปิดดูเบอร์/รหัสลับ แก้ลบไม่ได้', en: 'Who opened phones/secrets, cannot be edited' }, query: { type: 'data_access' } },
  { code: 'D12', icon: 'bell', title: { th: 'รายการแจ้งเตือน', en: 'Notifications inbox' }, hint: { th: 'ประวัติการแจ้งเตือนของผู้ดูแล', en: 'Admin notification history' } },
];

@Component({
  selector: 'app-admin-hub',
  imports: [RouterLink, PageHeader, Icon, LoadError, MyDataLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'แอดมิน', en: 'Admin' })" [title]="i18n.t({ th: 'ระบบ', en: 'System' })" />
    @if (failed()) {
      <app-load-error (retry)="load()" />
    }
    <div class="stack">
      <!-- โหมดง่าย (SetAdmin_E): ทางเข้าหลักแบบแถวเมนู ไม่ใช่การ์ดซ้อน (A3) -->
      <nav class="menu easy-only">
        @for (it of watch; track it.code; let i = $index) {
          <a class="menu-row" [class.priority]="isPriority(it, i)" [routerLink]="url(it.code)">
            <app-icon class="mi" [name]="it.icon" [size]="20" />
            <span class="grow"><strong>{{ i18n.t(it.title) }}</strong></span>
            @if (it.count && o(); as ov) {
              @if (it.count(ov); as n) {
                <span class="chip warn">{{ n }}</span>
              }
            }
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
        }
        <a class="menu-row" [routerLink]="url('D11')" [queryParams]="{ type: 'data_access' }">
          <app-icon class="mi" name="shield" [size]="20" />
          <span class="grow"><strong>{{ i18n.t({ th: 'บันทึกการเข้าถึงข้อมูล', en: 'Data access log' }) }}</strong></span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="menu-row" routerLink="/settings/notifications">
          <app-icon class="mi" name="bell" [size]="20" />
          <span class="grow"><strong>{{ i18n.t({ th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' }) }}</strong></span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <app-my-data-link />
        <a class="menu-row" routerLink="/settings/display">
          <app-icon class="mi" name="monitor" [size]="20" />
          <span class="grow"><strong>{{ i18n.t({ th: 'โหมดการแสดงผล', en: 'Display mode' }) }}</strong></span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      </nav>

      <div class="section-head easy-hide">
        <h2>{{ i18n.t({ th: 'เฝ้าระวัง', en: 'Watch' }) }}</h2>
        @if (alertCount()) {
          <span class="count">{{ alertCount() }} {{ i18n.t({ th: 'รายการต้องดู', en: 'to check' }) }}</span>
        }
      </div>
      <nav class="menu easy-hide">
        @for (it of watch; track it.code; let i = $index) {
          <a class="menu-row" [class.priority]="isPriority(it, i)" [routerLink]="url(it.code)">
            <app-icon class="mi" [name]="it.icon" [size]="20" />
            <span class="grow">
              <strong>{{ i18n.t(it.title) }}</strong>
              @if (it.count && o() && it.count(o()!) > 0) {
                <span class="sub">{{ i18n.t(it.hint) }}</span>
              }
            </span>
            @if (it.count && o(); as ov) {
              @if (it.count(ov); as n) {
                <span class="chip warn count">{{ n }}</span>
              }
            }
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
        }
      </nav>
      <div class="section-head easy-hide">
        <h2>{{ i18n.t({ th: 'ตั้งค่าและเครื่องมือ', en: 'Settings and tools' }) }}</h2>
      </div>
      <nav class="menu easy-hide">
        @for (it of settings; track it.title.th) {
          <a class="menu-row" [routerLink]="url(it.code)" [queryParams]="it.query ?? null">
            <app-icon class="mi" [name]="it.icon" [size]="20" />
            <span class="grow">
              <strong>{{ i18n.t(it.title) }}</strong>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
        }
        <a class="menu-row" routerLink="/settings/notifications">
          <app-icon class="mi" name="bell" [size]="20" />
          <span class="grow">
            <strong>{{ i18n.t({ th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' }) }}</strong>
          </span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="menu-row" routerLink="/settings/display">
          <app-icon class="mi" name="monitor" [size]="20" />
          <span class="grow">
            <strong>{{ i18n.t({ th: 'การแสดงผล', en: 'Display' }) }}</strong>
          </span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      </nav>
      <nav class="menu">
        <a class="menu-row" [routerLink]="url('A14')" [queryParams]="{ from: 'D01' }">
          <app-icon class="mi" name="key" [size]="20" />
          <span class="grow"><strong>{{ i18n.t({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }) }}</strong></span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      </nav>
      <button type="button" class="btn secondary" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
    </div>
  `,
  styles: `
    .block {
      display: block;
    }
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
    /* D16: บนจอคอมไม่ยืดแถวเมนูเต็ม 1360px — จำกัดความกว้างให้อ่านง่าย */
    @media (min-width: 1024px) {
      .menu {
        max-inline-size: 760px;
      }
    }
  `,
})
export class AdminHub {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  protected readonly url = screenUrl;
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly watch = WATCH;
  protected readonly settings = SETTINGS;
  protected readonly o = signal<AdminOverview | null>(null);
  protected readonly firmware = signal<FirmwareInfo[]>([]);
  protected readonly fwAuto = signal<string | null>(null);
  protected readonly configVer = signal<number | null>(null);
  protected readonly latestFw = computed(() => this.firmware()[0]?.version ?? '');
  protected readonly alertCount = computed(() => {
    const o = this.o();
    if (!o) return 0;
    return this.watch.reduce((sum, it) => sum + (it.count?.(o) ?? 0), 0);
  });
  protected readonly failed = signal(false);

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }

  /** A3: แถวเด่นไม่เกิน 2 แถว — เฉพาะรายการที่มีตัวเลขต้องจัดการจริง */
  protected isPriority(it: HubItem, index: number): boolean {
    const o = this.o();
    return index < 2 && !!o && !!it.count && it.count(o) > 0;
  }

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    const [overview, firmware, auto, config] = await Promise.all([
      this.api.overview().catch(() => null),
      this.api.firmwareList().catch(() => null),
      this.api.firmwareAuto().catch(() => null),
      this.api.config().catch(() => null),
    ]);
    if (overview) this.o.set(overview);
    else this.failed.set(true);
    if (firmware) this.firmware.set(firmware);
    if (auto) this.fwAuto.set(auto.version);
    if (config) this.configVer.set(config.config_ver);
  }

  protected planText(): string {
    const plans = this.o()?.owners_by_plan ?? [];
    const name = (code: string) => code === 'free' ? this.i18n.t({ th: 'ฟรี', en: 'Free' }) : code === 'plus' ? this.i18n.t({ th: 'พลัส', en: 'Plus' }) : code;
    return plans.length ? plans.map((p) => `${name(p.plan_code)} ${p.owners_count}`).join(' · ') : '—';
  }
}

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HeadApi, showGroupCode } from '../../core/head-api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { screenUrl } from '../../screens/registry';
import { Icon, type IconName } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { MyDataLink } from '../../shared/my-data-link';
import { PushStatus } from '../../shared/push-status';

interface Row {
  code: string;
  icon: IconName;
  title: Tr;
  /** หน้านอก registry (เช่น /settings/display) */
  path?: string;
  /** ส่ง state.from ให้หน้าปลายทางรู้ว่าต้องกลับมาหน้านี้ */
  from?: string;
  easy?: boolean;
}

/* A3/A4: เมนูแถวเดียว ไม่มีกล่องไอคอน · 1 ไอคอน = 1 ความหมาย · ไม่มีคำอธิบายรอง (ยกเว้นรหัสกลุ่มของ L10)
   แบ่งตามเจ้าของเรื่อง: หน่วยงาน = ของทีม · ของฉัน = ของบัญชีตัวเอง (ทุกแถวของ "ของฉัน" อยู่ใต้เส้นทางหัวหน้า ไม่เด้งไปแท็บเจ้าหน้าที่) */
const AGENCY: Row[] = [
  { code: 'O02', icon: 'scan', title: { th: 'ตรวจตู้เอง', en: 'Inspect a box myself' } },
  { code: 'L10', icon: 'pin', title: { th: 'ข้อมูลหน่วยงาน', en: 'Agency details' }, easy: true },
  { code: 'L08', icon: 'list', title: { th: 'ประวัติการสแกน', en: 'Scan log' } },
];
const ACCOUNT: Row[] = [
  { code: 'L09', icon: 'bell', title: { th: 'การแจ้งเตือน', en: 'Notifications' } },
  { code: 'display', icon: 'monitor', path: '/settings/display', title: { th: 'แบบการใช้งาน', en: 'Display mode' }, easy: true },
  { code: 'A14', icon: 'key', from: 'L11', title: { th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }, easy: true },
];

/** L11 ตั้งค่า (หัวหน้า) — ตามแคนวาสดีไซน์: รวมทางเข้าข้อมูลหน่วยงาน/ประวัติ/แจ้งเตือน/บัญชีไว้ที่เดียว · ใช้หน้าเดิมทั้งหมด */
@Component({
  selector: 'app-head-settings',
  imports: [RouterLink, PageHeader, Icon, PushStatus, MyDataLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="session.me()?.agency?.name ?? ''" [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })" />
    <div class="stack grow">
      <app-push-status [required]="true" deviceLabel="head" />
      <div class="cols">
        <section class="stack">
          <h2 class="section-title">{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}</h2>
          <nav class="menu">
            @for (r of agency; track r.code) {
              <a class="menu-row" [class.easy-hide]="!r.easy" [routerLink]="r.path ?? url(r.code)">
                <app-icon class="mi" [name]="r.icon" [size]="20" />
                <span class="grow">
                  <strong>{{ i18n.t(r.title) }}</strong>
                  @if (r.code === 'L10') {
                    <span class="sub">{{ i18n.t({ th: 'รหัสกลุ่ม', en: 'Group code' }) }} {{ code() }}</span>
                  }
                </span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            }
          </nav>
        </section>
        <section class="stack">
          <h2 class="section-title">{{ i18n.t({ th: 'ของฉัน', en: 'Mine' }) }}</h2>
          <nav class="menu">
            @for (r of account; track r.code) {
              <a class="menu-row" [class.easy-hide]="!r.easy" [routerLink]="r.path ?? url(r.code)" [state]="r.from ? { from: r.from } : undefined">
                <app-icon class="mi" [name]="r.icon" [size]="20" />
                <span class="grow">
                  <strong>{{ i18n.t(r.title) }}</strong>
                </span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            }
            <app-my-data-link />
          </nav>
        </section>
      </div>
      <button type="button" class="btn secondary push-end" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
    /* จอกว้าง: หน่วยงาน | ของฉัน วางข้างกัน แถวไม่ยืดสุดจอ */
    .cols {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    @media (min-width: 1024px) {
      .cols {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        align-items: start;
      }
    }
  `,
})
export class HeadSettings {
  protected readonly i18n = inject(I18n);
  protected readonly session = inject(Session);
  protected readonly api = inject(HeadApi);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  protected readonly agency = AGENCY;
  protected readonly account = ACCOUNT;
  protected readonly code = computed(() => showGroupCode(this.api.agency()?.group_code ?? null));

  constructor() {
    void this.api.loadAgency().catch(() => undefined);
  }

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
}

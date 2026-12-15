import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { HeadApi, showGroupCode } from '../../core/head-api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { Confirm } from '../../shared/confirm-dialog';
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

/* L11 ตั้งค่า (หัวหน้า) — ตามต้นแบบ ui-direction-v1:
   กลุ่ม "หน่วยงาน" (ข้อมูลหน่วยงาน · รหัสกลุ่ม · Log การตรวจ · แจ้งเตือน) · กลุ่ม "ส่วนตัว" (แบบการใช้งาน · เปลี่ยนรหัสผ่าน · ข้อมูลของฉัน)
   คงทางเข้าเดิมทั้งหมด (L10 · L08 · L09 · O02 · display · A14 · my-data) · รหัสกลุ่มเปิดแผ่นปิดบนหน้า (คัดลอก/สร้างใหม่) */
const AGENCY: Row[] = [
  { code: 'L10', icon: 'shield', title: { th: 'ข้อมูลหน่วยงาน', en: 'Agency details' }, easy: true },
  { code: 'L08', icon: 'list', title: { th: 'Log การตรวจ', en: 'Inspection log' } },
  { code: 'L09', icon: 'bell', title: { th: 'แจ้งเตือน', en: 'Notifications' } },
  { code: 'O02', icon: 'scan', title: { th: 'ตรวจตู้เอง', en: 'Inspect a box myself' } },
];
const ACCOUNT: Row[] = [
  { code: 'display', icon: 'monitor', path: '/settings/display', title: { th: 'แบบการใช้งาน', en: 'Display mode' }, easy: true },
  { code: 'A14', icon: 'key', from: 'L11', title: { th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }, easy: true },
];

@Component({
  selector: 'app-head-settings',
  imports: [RouterLink, PageHeader, Icon, PushStatus, MyDataLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="session.me()?.agency?.name ?? ''" [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })" />
    <div class="stack flex-1 min-w-0">
      <app-push-status [required]="true" deviceLabel="head" />
      <div class="cols flex flex-col gap-4 min-[1024px]:grid min-[1024px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] min-[1024px]:items-start">
        <section>
          <h2 class="m-section">{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}</h2>
          <nav class="ios-group">
            @for (r of agency; track r.code) {
              @if (r.code === 'L08') {
                <button type="button" class="row" data-testid="settings-group-code" (click)="openCode()">
                  <span class="ico"><app-icon name="key" [size]="18" /></span>
                  <span class="grow">
                    <strong>{{ i18n.t({ th: 'รหัสกลุ่ม', en: 'Group code' }) }}</strong>
                    <span class="sub mono">{{ code() || '—' }}</span>
                  </span>
                  <app-icon class="chev" name="chevronRight" [size]="18" />
                </button>
              }
              <a class="row" [class.easy-hide]="!r.easy" [routerLink]="r.path ?? url(r.code)">
                <span class="ico"><app-icon [name]="r.icon" [size]="18" /></span>
                <span class="grow">
                  <strong>{{ i18n.t(r.title) }}</strong>
                </span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            }
          </nav>
        </section>
        <section>
          <h2 class="m-section">{{ i18n.t({ th: 'ส่วนตัว', en: 'Personal' }) }}</h2>
          <nav class="ios-group">
            @for (r of account; track r.code) {
              <a class="row" [class.easy-hide]="!r.easy" [routerLink]="r.path ?? url(r.code)" [state]="r.from ? { from: r.from } : undefined">
                <span class="ico"><app-icon [name]="r.icon" [size]="18" /></span>
                <span class="grow">
                  <strong>{{ i18n.t(r.title) }}</strong>
                </span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            }
            <app-my-data-link />
          </nav>
          <div class="ios-group signout-group">
            <button type="button" class="row danger" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
          </div>
        </section>
      </div>
    </div>

    @if (codeOpen()) {
      <div class="alert-sheet" role="presentation" (click)="codeOpen.set(false)">
        <div class="sheet code-sheet" role="dialog" aria-modal="true" aria-labelledby="group-code-title" (click)="$event.stopPropagation()">
          <div class="a-body">
            <b id="group-code-title">{{ i18n.t({ th: 'รหัสกลุ่ม', en: 'Group code' }) }}</b>
            <p>{{ i18n.t({ th: 'ส่งให้ลูกทีมใช้ตอนสมัคร · สร้างรหัสใหม่แล้วรหัสเก่าใช้ไม่ได้ทันที', en: 'Share it so your team can sign up · a new code stops the old one immediately' }) }}</p>
            <span class="mono code-big" data-testid="group-code">{{ code() || '—' }}</span>
            <div class="two-btn-row">
              <button type="button" class="btn secondary" (click)="copy()"><app-icon name="copy" [size]="18" />{{ i18n.t({ th: 'คัดลอก', en: 'Copy' }) }}</button>
              <button type="button" class="btn" [disabled]="busyCode()" (click)="rotate()"><app-icon name="refresh" [size]="18" />{{ i18n.t({ th: 'สร้างรหัสใหม่', en: 'New code' }) }}</button>
            </div>
          </div>
          <div class="a-btns">
            <button type="button" (click)="codeOpen.set(false)">{{ i18n.t({ th: 'ปิด', en: 'Close' }) }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .signout-group {
      margin-block-start: 16px;
    }
    .code-sheet .a-body {
      gap: 10px;
      padding-block-end: 18px;
    }
    .code-sheet .code-big {
      display: block;
      padding-block: 10px 4px;
      font-size: clamp(26px, 8vw, 32px);
      font-weight: 600;
      letter-spacing: 0.12em;
      color: var(--text);
    }
    .code-sheet .two-btn-row {
      margin-block-start: 4px;
    }
  `,
})
export class HeadSettings {
  protected readonly i18n = inject(I18n);
  protected readonly session = inject(Session);
  protected readonly api = inject(HeadApi);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly url = screenUrl;
  protected readonly agency = AGENCY;
  protected readonly account = ACCOUNT;
  protected readonly code = computed(() => showGroupCode(this.api.agency()?.group_code ?? null));
  protected readonly codeOpen = signal(false);
  protected readonly busyCode = signal(false);

  constructor() {
    void this.api.loadAgency().catch(() => undefined);
  }

  protected openCode(): void {
    this.codeOpen.set(true);
  }

  protected copy(): void {
    void navigator.clipboard?.writeText(this.code()).catch(() => undefined);
    this.toast.show({ th: 'คัดลอกรหัสกลุ่มแล้ว', en: 'Group code copied' });
  }

  /** POST /agency/group-code/rotate — รหัสเก่าใช้ไม่ได้ทันที */
  protected async rotate(): Promise<void> {
    if (this.busyCode()) return;
    if (
      !(await this.confirm.ask({
        title: { th: 'สร้างรหัสกลุ่มใหม่?', en: 'Create a new group code?' },
        body: { th: 'รหัสเดิมจะใช้ไม่ได้ทันที', en: 'The old one stops working immediately.' },
        confirm: { th: 'สร้างรหัสใหม่', en: 'Create a new code' },
        danger: true,
      }))
    )
      return;
    this.busyCode.set(true);
    try {
      await this.api.rotateCode();
      await this.api.loadAgency();
      this.toast.show({ th: 'สร้างรหัสกลุ่มใหม่แล้ว', en: 'New group code created' });
    } catch {
      this.toast.show({ th: 'สร้างรหัสไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Could not create a new code — check your connection and try again' });
    } finally {
      this.busyCode.set(false);
    }
  }

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
}

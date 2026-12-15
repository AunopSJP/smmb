import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n';
import { InspectionApi } from '../../core/inspection-api';
import { Session } from '../../core/session';
import { AccountActions } from '../auth/auth-account';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { MyDataLink } from '../../shared/my-data-link';
import { PageHeader } from '../../shared/page-header';
import { PushStatus } from '../../shared/push-status';
import { Confirm } from '../../shared/confirm-dialog';

/** O13 บัญชีเจ้าหน้าที่ — ใช้ session, ข้อมูลโซน และ Web Push จริง */
@Component({
  selector: 'app-officer-account',
  imports: [RouterLink, PageHeader, Icon, AccountActions, PushStatus, MyDataLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="caption()" [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })" />
    <div class="stack o-page flex-1 min-w-0">
      <app-push-status [required]="true" deviceLabel="officer" />

      <ul class="list ios-group">
        <li class="row">
          <span class="o-avatar" aria-hidden="true">{{ initials() }}</span>
          <span class="grow">
            <strong>{{ me()?.name ?? '—' }}</strong>
            <span class="sub">{{ rank() ? rank() + ' · ' : '' }}{{ me()?.phone ?? '—' }}</span>
          </span>
        </li>
        <li class="row easy-hide">
          <span class="ico" aria-hidden="true"><app-icon name="clock" [size]="16" /></span>
          <span class="grow">
            @if (loading()) {
              <span class="muted">{{ i18n.t({ th: 'กำลังโหลดข้อมูลโซน…', en: 'Loading patrol assignment…' }) }}</span>
            } @else if (error()) {
              <span class="danger-text" role="alert">{{ i18n.t({ th: 'โหลดข้อมูลโซนไม่สำเร็จ', en: 'Could not load patrol assignment' }) }}</span>
            } @else if (summary()?.window; as w) {
              {{ w.zone_name }} · {{ w.start }}–{{ w.end }}
            } @else {
              {{ summary()?.houses_total ? i18n.t({ th: 'ไม่มีรอบตรวจถัดไปวันนี้', en: 'No more patrol windows today' }) : i18n.t({ th: 'ยังไม่ถูกจัดเข้าโซน', en: 'Not assigned to a zone' }) }}
            }
          </span>
        </li>
      </ul>

      <h2 class="m-section">{{ i18n.t({ th: 'การใช้งาน', en: 'Usage' }) }}</h2>
      <!-- A3/A4: แถวเมนูธรรมดา · ไอคอนไม่ซ้ำความหมาย (ประแจ/กุญแจ/จอ) -->
      <nav class="menu">
        <a class="menu-row" [class.priority]="!pushOn()" routerLink="/settings/notifications">
          <app-icon class="mi" name="bell" [size]="20" />
          <span class="grow">
            <strong>{{ i18n.t({ th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' }) }}</strong>
            @if (!pushOn()) {
              <span class="sub">{{ i18n.t({ th: 'แตะเพื่อเปิด', en: 'Tap to turn on' }) }}</span>
            }
          </span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="menu-row" [routerLink]="url('O13-b')">
          <app-icon class="mi" name="monitor" [size]="20" />
          <span class="grow">
            <strong>{{ i18n.t({ th: 'แบบการใช้งาน', en: 'Display mode' }) }}</strong>
          </span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      </nav>
      <div class="easy-hide"><app-account-actions current="officer" from="O13" /></div>
      <nav class="menu easy-only">
        <a class="menu-row" [routerLink]="url('A14')" [state]="{ from: 'O13' }">
          <app-icon class="mi" name="key" [size]="20" />
          <span class="grow">
            <strong>{{ i18n.t({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }) }}</strong>
          </span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      </nav>
      <nav class="menu mydata [&:not(:has(.menu-row))]:hidden"><app-my-data-link /></nav>
      <p class="m-foot">{{ i18n.t({ th: 'ลืมรหัสผ่าน ติดต่อหัวหน้าให้รีเซ็ต', en: 'Forgot your password? Ask your head to reset it' }) }}</p>
      <ul class="list ios-group">
        <li>
          <button type="button" class="row danger signout w-full border-0 bg-transparent [font:inherit] cursor-pointer" data-testid="officer-signout" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
        </li>
      </ul>
    </div>
  `,
})
export class OfficerAccount {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(InspectionApi);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(Confirm);
  protected readonly session = inject(Session);
  protected readonly me = this.session.me;
  protected readonly url = screenUrl;
  protected readonly summary = signal<Awaited<ReturnType<InspectionApi['summary']>> | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  /** A6: บริบทหัวหน้าเพจ = ชื่อหน่วยงาน (โซนอยู่ในเนื้อหา ไม่ใช่บรรทัดหัว) */
  protected readonly caption = computed(() => this.me()?.agency?.name ?? this.i18n.t({ th: 'เจ้าหน้าที่', en: 'Officer' }));
  /** ใช้ตัดสินแถวเด่น "แจ้งเตือนยังไม่เปิด" */
  protected readonly pushOn = computed(() => this.me()?.push.subscribed === true);
  /** ตัวอักษรย่อสำหรับ avatar (คำท้ายของชื่อ เช่น "ธนา" → "ธน") */
  protected readonly initials = computed(() => {
    const parts = (this.me()?.display_name ?? '').trim().split(/\s+/).filter(Boolean);
    return (parts.at(-1) ?? '?').slice(0, 2);
  });
  /** รายละเอียดที่ผู้ใช้กรอกตอนสมัคร (Me.profile) — มีเฉพาะช่องที่กรอก */
  protected readonly rank = computed(() => {
    const v = this.me()?.profile?.['rank'];
    return typeof v === 'string' ? v.trim() : '';
  });
  constructor() {
    void this.api.summary().then((summary) => this.summary.set(summary)).catch(() => this.error.set(true)).finally(() => this.loading.set(false));
  }

  /** เจ้าหน้าที่รีเซ็ตรหัสเองไม่ได้ — ถามก่อนออกจากระบบกันกดพลาด */
  protected async signout(): Promise<void> {
    const ok = await this.confirmDialog.ask({
      title: { th: 'ออกจากระบบใช่ไหม?', en: 'Sign out?' },
      body: { th: 'ถ้าจำรหัสผ่านไม่ได้ ต้องให้หัวหน้ารีเซ็ตให้', en: 'If you forget your password, your head has to reset it.' },
      confirm: { th: 'ออกจากระบบ', en: 'Sign out' },
    });
    if (!ok) return;
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
}

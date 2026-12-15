import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Session } from '../../core/session';
import { DisplaySettings, type TextSize, type Theme, type UiMode } from '../../core/display-settings';
import { I18n, type Lang, type Tr } from '../../core/i18n';
import { screenUrl } from '../../screens/registry';
import { PageHeader } from '../../shared/page-header';
import { settingsContext } from '../../core/settings-context';

/**
 * การแสดงผล (/settings/display · H13-d · O13-b) — ตามต้นแบบ ui-direction-v1 หมวดหน้าร่วม
 * ลำดับ: ธีม → ขนาดตัวอักษร → แบบการใช้งาน → ภาษา · เจ้าหน้าที่/หัวหน้ามีสวิตช์ธีมมืดอัตโนมัติตอนกลางคืนเพิ่ม
 */
@Component({
  selector: 'app-owner-display',
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'settings-page',
    '[class.shared-page]': 'shared',
    // เปิดนอก AreaShell (/settings/display) ต้องมี landmark main เอง — ใน AreaShell มี <main> อยู่แล้ว
    '[attr.role]': 'shared ? "main" : null',
    '[attr.id]': 'shared ? "main-content" : null',
    '[attr.tabindex]': 'shared ? "-1" : null',
  },
  template: `
    <app-page-header
      [title]="i18n.t({ th: 'การแสดงผล', en: 'Display' })"
      [back]="backUrl()"
      [navbar]="true"
      [backLabel]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })"
    />
    <div class="display-page">
      <h2 class="m-section">{{ i18n.t({ th: 'ธีม', en: 'Theme' }) }}</h2>
      <div class="segfull" role="group" [attr.aria-label]="i18n.t({ th: 'ธีม', en: 'Theme' })">
        @for (o of themes; track o.v) {
          <button type="button" [class.on]="display.theme() === o.v" [attr.aria-pressed]="display.theme() === o.v" [attr.data-testid]="'display-theme-' + o.v" (click)="display.theme.set(o.v)">
            {{ i18n.t(o.label) }}
          </button>
        }
      </div>

      <h2 class="m-section">{{ i18n.t({ th: 'ขนาดตัวอักษร', en: 'Text size' }) }}</h2>
      <div class="segfull" role="group" [attr.aria-label]="i18n.t({ th: 'ขนาดตัวอักษร', en: 'Text size' })">
        @for (o of sizes; track o.v) {
          <button type="button" [class.on]="display.textSize() === o.v" [attr.aria-pressed]="display.textSize() === o.v" [attr.data-testid]="'display-size-' + o.v" (click)="display.textSize.set(o.v)">
            {{ i18n.t(o.label) }}
          </button>
        }
      </div>
      <p class="m-foot">{{ i18n.t({ th: 'จำกัดตามขนาดจอ: มือถือใหญ่สุด 1.35 เท่า', en: 'Limited by screen size: phones max out at 1.35×' }) }}</p>

      <h2 class="m-section">{{ i18n.t({ th: 'แบบการใช้งาน', en: 'App mode' }) }}</h2>
      <div class="segfull" role="group" [attr.aria-label]="i18n.t({ th: 'แบบการใช้งาน', en: 'App mode' })">
        @for (m of modeOptions; track m.value) {
          <button type="button" [class.on]="display.mode() === m.value" [attr.aria-pressed]="display.mode() === m.value" [attr.data-testid]="'display-mode-' + m.value" (click)="display.setMode(m.value)">
            {{ i18n.t(m.label) }}
          </button>
        }
      </div>

      <h2 class="m-section">{{ i18n.t({ th: 'ภาษา', en: 'Language' }) }}</h2>
      <div class="segfull" role="group" [attr.aria-label]="i18n.t({ th: 'ภาษา', en: 'Language' })">
        @for (o of langs; track o.v) {
          <button type="button" [class.on]="display.lang() === o.v" [attr.aria-pressed]="display.lang() === o.v" (click)="display.lang.set(o.v)" [attr.lang]="o.v" [attr.data-testid]="'display-lang-' + o.v">{{ o.label }}</button>
        }
      </div>

      @if (officer()) {
        <!-- O13-b: เจ้าหน้าที่/หัวหน้าตรวจตอนกลางคืน -->
        <h2 class="m-section easy-hide">{{ i18n.t({ th: 'ตอนกลางคืน', en: 'At night' }) }}</h2>
        <div class="ios-group easy-hide">
          <label class="row">
            <span class="grow">
              {{ i18n.t({ th: 'ธีมมืดอัตโนมัติตอนตรวจกลางคืน', en: 'Auto dark theme for night patrols' }) }}
              <span class="sub">{{ i18n.t({ th: '18:00–06:00 · ถนอมสายตา ประหยัดแบตเตอรี่', en: '18:00–06:00 · easier on the eyes, saves battery' }) }}</span>
            </span>
            <input type="checkbox" class="switch" role="switch" [checked]="display.nightAutoDark()" (change)="display.nightAutoDark.set($any($event.target).checked)" />
          </label>
        </div>
        @if (display.nightActive()) {
          <p class="m-foot">{{ i18n.t({ th: 'ตอนนี้กลางคืน จึงใช้ธีมมืดอยู่', en: 'It’s night now, so the dark theme is on' }) }}</p>
        }
      }

      @if (isAdmin()) {
        <p class="m-foot">
          {{ i18n.t({ th: 'บัญชีผู้ดูแล: หน้าผู้ดูแลใช้โหมดปกติเสมอ — ตัวเลือกนี้มีผลกับหน้าของเจ้าของบ้าน/เจ้าหน้าที่/หัวหน้า', en: 'Admin accounts: the admin console always uses Default — this setting applies to homeowner, officer and head pages.' }) }}
        </p>
      }
    </div>
  `,
  styles: `
    :host(.shared-page) {
      display: block;
      padding: 8px 16px calc(20px + env(safe-area-inset-bottom));
      max-inline-size: 720px;
      margin-inline: auto;
    }
    .display-page {
      display: flex;
      flex-direction: column;
    }
  `,
})
/** H13-d (เจ้าของบ้าน) และ O13-b (เจ้าหน้าที่) ใช้หน้าร่วมกัน — ต่างกันที่สวิตช์ธีมมืดตอนกลางคืน */
export class OwnerDisplay {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(Session);
  /** เปิดจากเมนูกลาง /settings/display (ทุกบทบาท) — ไม่ใช่ H13-d/O13-b ของเจ้าของ/เจ้าหน้าที่ */
  protected readonly shared = this.route.snapshot.data['shared'] === true;
  protected readonly officer = computed(
    () =>
      this.route.snapshot.data['code'] === 'O13-b' ||
      (this.shared && (this.session.me()?.roles ?? []).some((r) => r === 'officer' || r === 'head')),
  );
  private readonly ctx = settingsContext();
  protected readonly isAdmin = computed(() => (this.session.me()?.roles ?? []).includes('admin'));
  protected readonly backUrl = computed(() => (this.shared ? this.ctx.back() : screenUrl(this.officer() ? 'O13' : 'H13')));
  protected readonly themes: { v: Theme; label: Tr }[] = [
    { v: 'light', label: { th: 'สว่าง', en: 'Light' } },
    { v: 'dark', label: { th: 'มืด', en: 'Dark' } },
    { v: 'system', label: { th: 'ตามเครื่อง', en: 'System' } },
  ];
  protected readonly langs: { v: Lang; label: string }[] = [
    { v: 'th', label: 'ไทย' },
    { v: 'en', label: 'English' },
  ];
  protected readonly sizes: { v: TextSize; label: Tr }[] = [
    { v: 'normal', label: { th: 'ปกติ', en: 'Normal' } },
    { v: 'large', label: { th: 'ใหญ่', en: 'Large' } },
    { v: 'xlarge', label: { th: 'ใหญ่มาก', en: 'Extra large' } },
  ];

  protected readonly modeOptions: { value: UiMode; label: Tr }[] = [
    { value: 'easy', label: { th: 'ใช้งานง่าย', en: 'Easy' } },
    { value: 'default', label: { th: 'ปกติ', en: 'Default' } },
  ];
}

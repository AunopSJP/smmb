import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Session } from '../../core/session';
import { DisplaySettings, type TextSize, type Theme, type UiMode } from '../../core/display-settings';
import { I18n, type Lang, type Tr } from '../../core/i18n';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';

@Component({
  selector: 'app-owner-display',
  imports: [PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.shared-page]': 'shared',
    // เปิดนอก AreaShell (/settings/display) ต้องมี landmark main เอง — ใน AreaShell มี <main> อยู่แล้ว
    '[attr.role]': 'shared ? "main" : null',
    '[attr.id]': 'shared ? "main-content" : null',
    '[attr.tabindex]': 'shared ? "-1" : null',
  },
  template: `
    <app-page-header [title]="i18n.t({ th: 'แบบการใช้งาน', en: 'How you use the app' })" [back]="backUrl()" />
    <div class="stack">
      <p class="muted easy-only">{{ i18n.t({ th: 'ให้แอปเป็นแบบไหน เลือกแบบที่อ่านง่ายที่สุดสำหรับคุณ', en: 'How should the app look? Pick what is easiest to read.' }) }}</p>

      <h2 class="group easy-hide">{{ i18n.t({ th: 'รูปแบบหน้าจอ', en: 'Screen style' }) }}</h2>
      <div class="modes" role="radiogroup" [attr.aria-label]="i18n.t({ th: 'โหมดการแสดงผล', en: 'Display mode' })">
        @for (m of modeOptions; track m.value) {
          <button type="button" role="radio" class="mode" [class.on]="display.mode() === m.value" [attr.aria-checked]="display.mode() === m.value" (click)="display.setMode(m.value)">
            <span class="thumb" [attr.data-m]="m.value" aria-hidden="true"><span class="th-top"><b></b><em></em></span><span class="th-hero"><u></u><s></s><s></s></span><span class="th-rows"><i></i><i></i><i></i><i></i></span><span class="th-btn"></span></span>
            <span class="mtxt">
              <strong>{{ i18n.t(m.label) }}@if (display.mode() === m.value) {<span class="tick" aria-hidden="true"><app-icon name="check" [size]="14" /></span>}</strong>
              <span class="muted small block easy-hide">{{ i18n.t(m.hint) }}</span>
              <span class="muted small block easy-only">{{ i18n.t(m.short) }}</span>
            </span>
          </button>
        }
      </div>

      <!-- ภาษาเห็นทุกโหมด: โหมดง่ายซ่อนเฉพาะตัวเลือกการแสดงผล แต่ผู้ใช้ที่อ่านไทยไม่ได้ต้องเปลี่ยนภาษาได้ -->
      <h2 class="group">{{ i18n.t({ th: 'ภาษา · ตัวอักษร · สี', en: 'Language, text and colour' }) }}</h2>
      <section class="card stack">
        <span class="lbl">{{ i18n.t({ th: 'ภาษา', en: 'Language' }) }}</span>
        <div class="segmented" role="group" [attr.aria-label]="i18n.t({ th: 'ภาษา', en: 'Language' })">
          @for (o of langs; track o.v) {
            <button type="button" [attr.aria-pressed]="display.lang() === o.v" (click)="display.lang.set(o.v)" [attr.lang]="o.v">{{ o.label }}</button>
          }
        </div>
      </section>

      <!-- ไม่ซ่อนในโหมดง่าย — ผู้ใช้โหมดง่ายต้องปรับขนาดตัวอักษร/ธีมเองได้ (U-04) -->
      <section class="card stack">
        <span class="lbl">{{ i18n.t({ th: 'ขนาดตัวอักษร', en: 'Text size' }) }}</span>
        <div class="segmented sizes" role="group" [attr.aria-label]="i18n.t({ th: 'ขนาดตัวอักษร', en: 'Text size' })">
          @for (o of sizes; track o.v) {
            <button type="button" [attr.aria-pressed]="display.textSize() === o.v" (click)="display.textSize.set(o.v)">
              <span class="ko" [style.font-size.px]="o.px" aria-hidden="true">ก</span>
              <span class="small">{{ i18n.t(o.label) }}</span>
            </button>
          }
        </div>
        <p class="preview" aria-live="polite">
          <strong>{{ i18n.t({ th: 'ตัวอย่างข้อความ', en: 'Sample text' }) }}</strong>
          <span class="muted block">{{ i18n.t({ th: 'เจ้าหน้าที่มาตรวจเมื่อ 16:17 น. ตู้ปกติดี', en: 'An officer inspected at 16:17. Mailbox is fine.' }) }}</span>
        </p>
        <span class="lbl">{{ i18n.t({ th: 'ธีม', en: 'Theme' }) }}</span>
        <div class="segmented" role="group" [attr.aria-label]="i18n.t({ th: 'ธีม', en: 'Theme' })">
          @for (o of themes; track o.v) {
            <button type="button" class="with-ic" [attr.aria-pressed]="display.theme() === o.v" (click)="display.theme.set(o.v)">
              <app-icon [name]="o.icon" [size]="18" />{{ i18n.t(o.label) }}
            </button>
          }
        </div>
      </section>

      @if (officer()) {
        <!-- O13-b: เจ้าหน้าที่ตรวจตอนกลางคืน -->
        <label class="card toggle easy-hide">
          <span>
            <strong>{{ i18n.t({ th: 'ธีมมืดอัตโนมัติตอนตรวจกลางคืน', en: 'Auto dark theme for night patrols' }) }}</strong>
            <span class="muted small block">{{ i18n.t({ th: '18:00–06:00 · ถนอมสายตา ประหยัดแบตเตอรี่', en: '18:00–06:00 · easier on the eyes, saves battery' }) }}</span>
          </span>
          <input type="checkbox" class="switch" role="switch" [checked]="display.nightAutoDark()" (change)="display.nightAutoDark.set($any($event.target).checked)" />
        </label>
        @if (display.nightActive()) {
          <p class="muted small">{{ i18n.t({ th: 'ตอนนี้กลางคืน จึงใช้ธีมมืดอยู่', en: 'It’s night now, so the dark theme is on' }) }}</p>
        }
      }


    </div>
  `,
  styles: `
    :host(.shared-page) {
      display: block;
      padding: 16px 16px calc(20px + env(safe-area-inset-bottom));
      max-inline-size: 720px;
      margin-inline: auto;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: var(--fs-base);
    }
    .lbl {
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .group {
      margin: 8px 4px 0;
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
      color: var(--text-muted);
    }
    .modes {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 12px;
    }
    .sizes button {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      gap: 2px;
      min-block-size: 76px;
    }
    .sizes .ko {
      line-height: 1.1;
      font-weight: var(--fw-strong);
    }
    .with-ic {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
    }
    .mode {
      display: flex;
      gap: 14px;
      align-items: flex-start;
      inline-size: 100%;
      padding: 14px;
      border: 2px solid transparent;
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .mode.on {
      border-color: var(--brand-text);
    }
    .mtxt {
      flex: 1;
      min-inline-size: 0;
    }
    .mtxt strong {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: var(--fs-md);
    }
    .tick {
      display: inline-grid;
      place-items: center;
      inline-size: 22px;
      block-size: 22px;
      border-radius: 50%;
      background: var(--action-bg);
      color: var(--action-fg);
    }
    /* รูปตัวอย่างโหมด: หน้าจอจำลองเล็ก ๆ — หัว · การ์ดสถานะ · รายการ · ปุ่ม SOS (ปริมาณรายละเอียดต่างกันตามโหมด) */
    .thumb {
      --tb: color-mix(in srgb, var(--text-muted) 38%, transparent);
      display: flex;
      flex-direction: column;
      gap: 4px;
      flex: none;
      inline-size: 68px;
      block-size: 92px;
      padding: 6px;
      border-radius: var(--radius-sm);
      background: var(--bg);
      border: 1px solid var(--line);
      overflow: hidden;
      i, b, em, u, s {
        display: block;
        border-radius: var(--radius-xs);
        text-decoration: none;
      }
      .th-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        b { inline-size: 18px; block-size: 4px; background: var(--tb); }
        em { inline-size: 6px; block-size: 6px; border-radius: 50%; background: var(--tb); }
      }
      .th-hero {
        display: grid;
        grid-template-columns: auto 1fr;
        align-items: center;
        column-gap: 5px;
        row-gap: 3px;
        padding: 5px;
        border-radius: var(--radius-xs);
        background: color-mix(in srgb, var(--ok) 22%, var(--surface));
        u { grid-row: span 2; inline-size: 14px; block-size: 14px; border-radius: 50%; background: var(--ok); }
        s { block-size: 4px; background: color-mix(in srgb, var(--ok) 60%, var(--text-muted)); }
        s:last-child { inline-size: 70%; }
      }
      .th-rows {
        display: flex;
        flex-direction: column;
        gap: 3px;
        flex: 1;
        min-block-size: 0;
        i {
          position: relative;
          block-size: 7px;
          background: var(--tb);
        }
        i::after {
          content: '';
          position: absolute;
          inset-block: 2px;
          inset-inline-end: 3px;
          inline-size: 9px;
          border-radius: var(--radius-xs);
          background: color-mix(in srgb, var(--bg) 70%, transparent);
        }
      }
      .th-btn {
        block-size: 14px;
        border-radius: var(--radius-xs);
        background: var(--sos);
      }
    }
    /* ง่าย: การ์ดใหญ่ รายการน้อย ปุ่มใหญ่ · ปกติ: กลาง ๆ · ละเอียด: ทุกอย่างเล็กลงแต่เห็นหลายแถว */
    .thumb[data-m='easy'] {
      .th-top { display: none; }
      .th-hero { padding-block: 9px; u { inline-size: 20px; block-size: 20px; } s { block-size: 5px; } }
      .th-rows i { block-size: 12px; }
      .th-rows i:nth-child(n + 2) { display: none; }
      .th-btn { block-size: 26px; border-radius: var(--radius-xs); }
    }
    .thumb[data-m='default'] {
      .th-rows i:nth-child(n + 3) { display: none; }
    }
    .t {
      inline-size: 20px;
      text-align: center;
      font-weight: var(--fw-strong);
    }
    .preview {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0;
      background: var(--bg);
      border-radius: var(--radius-sm);
      padding: 12px 14px;
    }
    .sample {
      font-weight: var(--fw-strong);
      font-size: var(--fs-md);
      color: var(--ok);
    }
    .toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      cursor: pointer;
    }
    .toggle > span {
      flex: 1;
      min-inline-size: 0;
    }
    .block {
      display: block;
    }
  `,
})
/** H13-d (เจ้าของบ้าน) และ O13-b (เจ้าหน้าที่) ใช้หน้านี้ร่วมกัน — ต่างกันที่สวิตช์ล่างสุด */
export class OwnerDisplay {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  protected readonly url = screenUrl;
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(Session);
  /** เปิดจากเมนูกลาง /settings/display (ทุกบทบาท) — ไม่ใช่ H13-d/O13-b ของเจ้าของ/เจ้าหน้าที่ */
  protected readonly shared = this.route.snapshot.data['shared'] === true;
  protected readonly officer = computed(
    () =>
      this.route.snapshot.data['code'] === 'O13-b' ||
      (this.shared && (this.session.me()?.roles ?? []).some((r) => r === 'officer' || r === 'head')),
  );
  protected readonly backUrl = computed(() => {
    if (!this.shared) return screenUrl(this.officer() ? 'O13' : 'H13');
    const roles = this.session.me()?.roles ?? [];
    if (roles.includes('admin')) return screenUrl('D16');
    if (roles.includes('head')) return screenUrl('L11');
    if (roles.includes('officer')) return screenUrl('O13');
    return screenUrl('H13');
  });
  protected readonly themes: { v: Theme; label: Tr; icon: 'sun' | 'moon' | 'monitor' }[] = [
    { v: 'light', label: { th: 'สว่าง', en: 'Light' }, icon: 'sun' },
    { v: 'dark', label: { th: 'มืด', en: 'Dark' }, icon: 'moon' },
    { v: 'system', label: { th: 'ตามเครื่อง', en: 'System' }, icon: 'monitor' },
  ];
  protected readonly langs: { v: Lang; label: string }[] = [
    { v: 'th', label: 'ไทย' },
    { v: 'en', label: 'English' },
  ];
  protected readonly sizes: { v: TextSize; label: Tr; px: number }[] = [
    { v: 'normal', label: { th: 'ปกติ', en: 'Normal' }, px: 16 },
    { v: 'large', label: { th: 'ใหญ่', en: 'Large' }, px: 21 },
    { v: 'xlarge', label: { th: 'ใหญ่มาก', en: 'Extra large' }, px: 27 },
  ];

  /** แจ้งเตือนที่ปิดรับได้ ตามบทบาทของหน้านี้ (type ต้องตรงกับ MUTABLE_NOTIFICATION_TYPES ของ backend) */
  protected readonly modeOptions: { value: UiMode; label: Tr; hint: Tr; short: Tr }[] = [
    { value: 'easy', label: { th: 'โหมดง่าย', en: 'Easy' }, hint: { th: 'ตัวใหญ่ ปุ่มใหญ่ เห็นเฉพาะสิ่งที่จำเป็นจริง ๆ ใช้งานไม่ยาก', en: 'Large text and buttons — only what you really need' }, short: { th: 'ตัวใหญ่ ปุ่มใหญ่', en: 'Large text, large buttons' } },
    { value: 'default', label: { th: 'โหมดปกติ', en: 'Default' }, hint: { th: 'ใช้งานทั่วไป เห็นมากกว่าโหมดง่าย แต่ไม่แสดงรายละเอียดทางเทคนิค', en: 'Everyday use — more than Easy, without technical details' }, short: { th: 'ข้อมูลพอดี', en: 'Just the right amount' } },
  ];
  protected readonly notifyOptions = computed<{ type: string; label: Tr; hint: Tr }[]>(() =>
    this.officer()
      ? [{ type: 'sos_taken', label: { th: 'มีเจ้าหน้าที่รับ SOS แล้ว', en: 'SOS taken by another officer' }, hint: { th: 'แจ้งเมื่อเพื่อนร่วมโซนรับเรื่องไปแล้ว', en: 'When a teammate has taken the case' } }]
      : [
          { type: 'inspected', label: { th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer inspection' }, hint: { th: 'ทุกครั้งที่ตรวจผ่านหน้าตู้', en: 'Each time the mailbox is checked' } },
          { type: 'delivered', label: { th: 'มีของมาส่ง', en: 'Parcel delivered' }, hint: { th: 'เมื่อไรเดอร์แจ้งส่งของที่ตู้', en: 'When a rider reports a drop-off' } },
          { type: 'technician_scheduled', label: { th: 'นัดช่างแล้ว', en: 'Technician scheduled' }, hint: { th: 'วันเวลาที่ช่างจะมา', en: 'When the technician will visit' } },
          { type: 'technician_done', label: { th: 'ช่างทำงานเสร็จ', en: 'Technician finished' }, hint: { th: 'ผลการซ่อมหรือติดตั้ง', en: 'Repair or install result' } },
          { type: 'box_service_opened', label: { th: 'ตู้เปิดให้บริการอีกครั้ง', en: 'Mailbox service resumed' }, hint: { th: 'หลังหยุดให้บริการชั่วคราว', en: 'After a temporary pause' } },
          { type: 'box_service_closed', label: { th: 'ตู้หยุดให้บริการ', en: 'Mailbox service paused' }, hint: { th: 'เมื่อผู้ดูแลระบบปิดตู้ชั่วคราว', en: 'When an admin pauses the box' } },
          { type: 'plan_expiring', label: { th: 'แพ็กเกจใกล้หมดอายุ', en: 'Plan expiring' }, hint: { th: 'เตือนก่อนหมด 7 วัน', en: '7 days before it ends' } },
        ],
  );
}

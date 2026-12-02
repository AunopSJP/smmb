import { ChangeDetectionStrategy, Component, inject, input, model, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DisplaySettings } from '../../core/display-settings';
import { I18n, type Tr } from '../../core/i18n';
import { PASSWORD_MAX, PASSWORD_MIN } from '../../core/mock/auth-demo';
import { TERMS_VERSION } from '../../core/terms';
import { fmtTime } from '../../core/time';
import { screenUrl } from '../../screens/registry';

/** ช่องรหัสผ่าน + ปุ่มแสดง/ซ่อน (ผู้ใช้สูงอายุพิมพ์ผิดบ่อย) */
@Component({
  selector: 'app-password-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="field" [class.invalid]="invalid()">
      <span>{{ i18n.t(label()) }}</span>
      <span class="with-unit">
        <input
          data-testid="password-input"
          [type]="show() ? 'text' : 'password'"
          [attr.autocomplete]="isNew() ? 'new-password' : 'current-password'"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          maxlength="128"
          [value]="value()"
          (input)="value.set($any($event.target).value)"
        />
        <button type="button" class="toggle" [attr.aria-pressed]="show()" (click)="show.set(!show())">
          {{ show() ? i18n.t({ th: 'ซ่อน', en: 'Hide' }) : i18n.t({ th: 'แสดง', en: 'Show' }) }}
        </button>
      </span>
      @if (isNew() && showHint()) {
        @if (display.easyMode()) {
          <!-- B3: โหมดง่ายเหลือบรรทัดเดียว -->
          <small [class.muted]="!(hint() && invalid())" [class.danger-text]="hint() && invalid()">{{ i18n.t({ th: 'อย่างน้อย ' + min + ' ตัว', en: 'At least ' + min + ' characters' }) }}</small>
        } @else {
          <small [class.muted]="!(hint() && invalid())" [class.danger-text]="hint() && invalid()">{{ i18n.t({ th: 'ความยาว ' + min + '–' + max + ' ตัว · ไม่ต้องมีอักขระพิเศษ', en: min + '–' + max + ' characters · no special characters required' }) }}</small>
        }
      }
    </label>
  `,
  styles: `
    .toggle {
      flex: none;
      min-block-size: 52px;
      padding: 0 14px;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--line);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-weight: var(--fw-strong);
      cursor: pointer;
    }
  `,
})
export class PasswordField {
  protected readonly i18n = inject(I18n);
  /** B3: โหมดง่ายย่อคำใบ้รหัสผ่านเหลือ "อย่างน้อย 8 ตัว" */
  protected readonly display = inject(DisplaySettings);
  protected readonly min = PASSWORD_MIN;
  protected readonly max = PASSWORD_MAX;
  readonly value = model('');
  readonly label = input<Tr>({ th: 'รหัสผ่าน', en: 'Password' });
  /** ช่องยืนยัน = ไม่ต้องบอกความยาวซ้ำ */
  readonly hint = input(true);
  /** false = ไม่แสดงบรรทัดใบ้ความยาว (หน้าที่มีรายการเช็กของตัวเองอยู่แล้ว) */
  readonly showHint = input(true);
  /** สมัครใหม่ = บอกความยาวขั้นต่ำ */
  readonly isNew = input(false);
  readonly invalid = input(false);
  protected readonly show = signal(false);
}

/** ช่องติ๊ก "ยอมรับข้อตกลง" + ลิงก์ไปอ่าน (A13) — ไม่ติ๊ก = ไม่สร้างบัญชี */
@Component({
  selector: 'app-terms-check',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="terms">
      <input type="checkbox" [checked]="checked()" (change)="checked.set($any($event.target).checked)" />
      <span>
        {{ i18n.t({ th: 'ยอมรับ', en: 'I accept the ' }) }}<a [routerLink]="terms" [queryParams]="{ from: from(), returnTo: returnTo() }">{{ i18n.t({ th: 'ข้อตกลงการใช้งาน', en: 'terms of use' }) }}</a>
      </span>
    </label>
    @if (showError()) {
      <p class="danger-text small" role="alert">{{ i18n.t({ th: 'ต้องยอมรับข้อตกลงก่อน จึงจะสร้างบัญชีได้', en: 'You must accept the terms before an account can be created' }) }}</p>
    }
  `,
  styles: `
    .terms {
      display: flex;
      align-items: center;
      gap: 10px;
      min-block-size: 44px;
      cursor: pointer;
    }
    input {
      inline-size: 24px;
      block-size: 24px;
      margin: 0;
      accent-color: var(--brand-text);
      flex: none;
    }
    a {
      display: inline-flex;
      align-items: center;
      min-block-size: 44px;
      color: var(--brand-text);
      font-weight: var(--fw-strong);
    }
  `,
})
export class TermsCheck {
  protected readonly i18n = inject(I18n);
  protected readonly terms = screenUrl('A13');
  protected readonly version = TERMS_VERSION;
  readonly checked = model(false);
  /** รหัสหน้าที่จะกลับมาหลังอ่านข้อตกลง */
  readonly from = input.required<string>();
  /** หน้าบัญชีที่เปิดฟอร์มนี้ เพื่อคงปลายทางย้อนกลับของฟอร์มเดิม */
  readonly returnTo = input<string>();
  readonly showError = input(false);
}

/** เวลาตอนนี้ HH:mm (เวลาไทย) */
export const nowHHmm = () => fmtTime(new Date());

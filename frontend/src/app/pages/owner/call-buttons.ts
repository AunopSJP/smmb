import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n';
import { Icon } from '../../shared/icon';

/** ปุ่มโทร 191 / 1669 — แสดงทุกหน้าของ SOS (SOS ไม่ได้แทนการโทร) */
@Component({
  selector: 'app-call-buttons',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="calls" [class.big]="big()">
      <a class="call" href="tel:191">
        <strong>191</strong>
        <span>
          <app-icon name="phone" [size]="16" />
          {{ i18n.t({ th: 'โทรตำรวจ', en: 'Police' }) }}
          @if (big()) {
            <br />{{ i18n.t({ th: 'เหตุร้าย / ขโมย', en: 'Crime / theft' }) }}
          }
        </span>
      </a>
      <a class="call" href="tel:1669">
        <strong>1669</strong>
        <span>
          <app-icon name="phone" [size]="16" />
          {{ i18n.t({ th: 'โทรรถพยาบาล', en: 'Ambulance' }) }}
          @if (big()) {
            <br />{{ i18n.t({ th: 'เจ็บป่วยฉุกเฉิน', en: 'Medical emergency' }) }}
          }
        </span>
      </a>
    </div>
  `,
  styles: `
    :host {
      display: block;
      inline-size: 100%;
    }
    /* แบบปกติ: ตัวเลขใหญ่ ป้ายอยู่ใต้ */
    .calls:not(.big) .call {
      flex-direction: column;
      gap: 0;
      min-block-size: 80px;
    }
    .calls:not(.big) .call strong {
      font-size: var(--fs-xl);
      line-height: 1.2;
    }
    .calls:not(.big) .call span {
      font-size: var(--fs-sm);
      text-align: center;
    }
    .call app-icon {
      vertical-align: -2px;
      margin-inline-end: 4px;
    }
    .call strong {
      font-variant-numeric: tabular-nums;
    }
    .call:active {
      transform: scale(0.98);
    }
    /* โหมดง่าย: เรียงทีละปุ่ม สูงและตัวใหญ่ขึ้น */
    :host-context([data-mode='easy']) .calls {
      grid-template-columns: 1fr;
    }
    :host-context([data-mode='easy']) .calls .call {
      min-block-size: 96px;
      border-radius: var(--radius-lg);
    }
    :host-context([data-mode='easy']) .calls .call strong {
      font-size: var(--fs-2xl);
    }
    :host-context([data-mode='easy']) .calls .call span {
      font-size: var(--fs-base);
    }
    /* จอเตี้ย (มือถือแนวนอน): กลับมาเรียงคู่ ไม่ให้ดันปุ่มอื่นตกจอ */
    @media (orientation: landscape) and (max-height: 500px) and (min-width: 400px) {
      :host-context([data-mode]) .calls:not(.big) {
        grid-template-columns: 1fr 1fr;
      }
      :host-context([data-mode]) .calls:not(.big) .call {
        min-block-size: 76px;
      }
    }
  `,
})
export class CallButtons {
  protected readonly i18n = inject(I18n);
  readonly big = input(false);
}

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n, type Tr } from '../core/i18n';
import { Icon } from './icon';

/**
 * แสดงความคืบหน้าของฟอร์มหลายขั้นเป็นวงกลมเรียงแนวนอน
 * — ขั้นที่ผ่านแล้ว = เครื่องหมายถูก · ขั้นปัจจุบัน = เลขทึบ · ขั้นถัดไป = เลขจาง
 * ใช้คู่กับหัวเรื่องที่บอกชื่อขั้นอยู่แล้ว (ไม่ต้องใส่ชื่อขั้นซ้ำในวงกลม)
 */
@Component({
  selector: 'app-step-progress',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="flex items-center list-none m-0 px-1" [attr.aria-label]="i18n.t(label())">
      @for (n of items(); track n) {
        <li class="flex items-center flex-1 min-w-0 last:flex-none" [attr.aria-current]="n === current() ? 'step' : null">
          <span class="grid place-items-center flex-none size-[30px] rounded-full border-2 text-sm font-strong {{ dotClass(n) }}" aria-hidden="true">
            @if (n < current()) {
              <app-icon name="check" [size]="14" />
            } @else {
              {{ n }}
            }
          </span>
          <span class="sr-only">{{ i18n.t({ th: 'ขั้นที่ ', en: 'Step ' }) }}{{ n }} / {{ count() }}</span>
          @if (n < count()) {
            <span class="flex-1 h-[3px] mx-1.5 rounded-chip {{ n < current() ? 'bg-brand' : 'bg-line' }}" aria-hidden="true"></span>
          }
        </li>
      }
    </ol>
  `,
})
export class StepProgress {
  protected readonly i18n = inject(I18n);
  /** จำนวนขั้นทั้งหมด */
  readonly count = input.required<number>();
  /** ขั้นปัจจุบัน เริ่มที่ 1 */
  readonly current = input.required<number>();
  readonly label = input<Tr>({ th: 'ขั้นตอน', en: 'Progress' });
  /** ขั้นที่ผ่านแล้ว/ขั้นปัจจุบัน = ทึบ (ผสมดำ 12% ให้ตัวเลขขาวบนธีมมืดผ่าน ≥4.5:1) · ขั้นถัดไป = จาง */
  protected dotClass(n: number): string {
    return n <= this.current()
      ? 'border-[color-mix(in_srgb,var(--brand)_88%,black)] bg-[color-mix(in_srgb,var(--brand)_88%,black)] text-on-dark'
      : 'border-line bg-surface text-text-muted';
  }
  protected readonly items = computed(() => Array.from({ length: this.count() }, (_, i) => i + 1));
}

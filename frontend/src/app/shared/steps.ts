import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { I18n, type Tr } from '../core/i18n';
import { Icon } from './icon';

export interface Step {
  title: Tr;
  sub: Tr;
}

/** รายการขั้นตอนแบบมีเลข — ขั้นก่อน `current` = เสร็จ (เครื่องหมายถูก) · ขั้น `current` = กำลังทำ (สีแดง) */
@Component({
  selector: 'app-steps',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol class="card steps [list-style:none] m-[0] flex flex-col gap-[14px]">
      @for (s of steps(); track $index; let i = $index) {
        <li [class]="liClass(i)" [attr.aria-current]="i === current() ? 'step' : null">
          <span [class]="numClass(i)" aria-hidden="true">
            @if (i < current()) {
              <app-icon name="check" [size]="16" />
            } @else {
              {{ i + 1 }}
            }
          </span>
          <span>
            <strong [class]="i === current() ? 'block' : 'block font-[400]'">{{ i18n.t(s.title) }}</strong>
            <small class="easy-hide block text-text-muted">{{ i18n.t(s.sub) }}</small>
          </span>
        </li>
      }
    </ol>
  `,
})
export class Steps {
  protected readonly i18n = inject(I18n);
  readonly steps = input.required<Step[]>();
  readonly current = input.required<number>();

  /** คลาสแถว: เสร็จ/กำลังทำ = ตัวหนังสือเข้ม · ที่เหลือจาง */
  protected liClass(i: number): string {
    const base = i < this.current() ? 'done' : i === this.current() ? 'now' : '';
    return `${base} flex gap-3 items-start ${base ? 'text-text' : 'text-text-muted'}`.trim();
  }

  /** คลาสวงเลข: เสร็จ = เขียว · กำลังทำ = แดงแบรนด์ · ที่เหลือขอบ */
  protected numClass(i: number): string {
    const base = 'num grid place-items-center flex-none w-7 h-7 rounded-full border-[1.5px] border-solid text-sm font-strong';
    if (i < this.current()) return `${base} bg-success-bg border-success-bg text-success-fg`;
    if (i === this.current()) return `${base} bg-action-bg border-brand-text text-action-fg`;
    return `${base} border-current`;
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18n } from '../core/i18n';

/**
 * เลือกเวลา 24 ชม. ด้วยตัวเลือก ชั่วโมง : นาที (เลื่อนเลือกได้ ไม่ต้องพิมพ์) — ใช้ตั้งเวลาตรวจของโซน
 * ชั่วโมง 00–23 · นาทีเดินทีละ 5 (ค่าเดิมที่นาทีไม่ลงตัวยังแสดงได้) · ส่งค่ากลับเป็นข้อความ "HH:mm"
 * หน้าตาใช้โทเคนเดียวกับช่องกรอกอื่น (.field select) — สูง ≥52px แตะง่าย · โหมดง่ายสูง 60px
 */
@Component({
  selector: 'app-time-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // กินความกว้างที่เหลือของแถว เพื่อให้ช่องใหญ่และกดง่าย
  host: { class: 'inline-flex flex-auto min-w-0' },
  template: `
    <span class="flex items-center gap-1.5 w-full">
      <select class="flex-[1_1_0] min-w-[4.25rem] min-h-13 px-2.5 border-[1.5px] border-[color-mix(in_srgb,var(--text-muted)_55%,transparent)] rounded-control bg-surface text-text [font:inherit] font-semibold! tabular-nums text-center cursor-pointer focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-1 focus-visible:border-brand easy:min-h-15" [attr.aria-label]="label() + ' ' + i18n.t({ th: 'ชั่วโมง', en: 'hour' })" (change)="pick($any($event.target).value, minute())">
        @for (h of hours; track h) {
          <option [value]="h" [selected]="h === hour()">{{ h }}</option>
        }
      </select>
      <span class="text-text-muted font-strong" aria-hidden="true">:</span>
      <select class="flex-[1_1_0] min-w-[4.25rem] min-h-13 px-2.5 border-[1.5px] border-[color-mix(in_srgb,var(--text-muted)_55%,transparent)] rounded-control bg-surface text-text [font:inherit] font-semibold! tabular-nums text-center cursor-pointer focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-1 focus-visible:border-brand easy:min-h-15" [attr.aria-label]="label() + ' ' + i18n.t({ th: 'นาที', en: 'minute' })" (change)="pick(hour(), $any($event.target).value)">
        @for (m of minutes(); track m) {
          <option [value]="m" [selected]="m === minute()">{{ m }}</option>
        }
      </select>
    </span>
  `,
})
export class TimeSelect {
  protected readonly i18n = inject(I18n);
  /** ค่าปัจจุบัน "HH:mm" */
  readonly value = input.required<string>();
  /** ชื่อช่องสำหรับโปรแกรมอ่านจอ (เช่น "เริ่ม") */
  readonly label = input('');
  readonly changed = output<string>();

  protected readonly hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  protected readonly hour = computed(() => this.value().slice(0, 2));
  protected readonly minute = computed(() => this.value().slice(3, 5));
  /** นาทีทีละ 5 + ค่าปัจจุบันถ้าไม่ลงตัว (เช่น 07) */
  protected readonly minutes = computed(() => {
    const base = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
    const cur = this.minute();
    return /^\d{2}$/.test(cur) && !base.includes(cur) ? [...base, cur].sort() : base;
  });

  protected pick(h: string, m: string): void {
    this.changed.emit(`${h}:${m}`);
  }
}

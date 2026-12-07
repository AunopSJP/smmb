import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { CODE_ALPHABET } from '../core/rider-rules';
import { I18n } from '../core/i18n';

/** แป้นพิมพ์รหัสใต้ QR บนหน้าจอ (โหมดง่าย · ตามแคนวาสดีไซน์ 2026-11-06) — มีเฉพาะตัวอักษรในชุดรหัส (ไม่มี 0 1 O I L) */
@Component({
  selector: 'app-code-keypad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- B6: 31 ปุ่ม + ปุ่มลบ → 5 คอลัมน์ทำให้แถวสุดท้ายเต็มพอดี (เดิม 6 คอลัมน์เหลือ "9" กับลบ) -->
    <div class="grid grid-cols-[repeat(5,minmax(0,1fr))] w-full gap-1.5" role="group" [attr.aria-label]="i18n.t({ th: 'แป้นพิมพ์รหัส', en: 'Code keypad' })">
      @for (c of keys; track c) {
        <button type="button" class="min-h-12 min-w-0 p-0 border-0 rounded-control bg-surface text-text [font:inherit] text-lg! font-strong! [box-shadow:var(--shadow)] cursor-pointer touch-manipulation active:bg-brand-light" (click)="key.emit(c)">{{ c }}</button>
      }
      <button type="button" class="min-h-12 min-w-0 p-0 border-0 rounded-control bg-surface [font:inherit] text-lg! font-strong! [box-shadow:var(--shadow)] cursor-pointer touch-manipulation active:bg-brand-light col-span-4 text-brand-text" [attr.aria-label]="i18n.t({ th: 'ลบ', en: 'Delete' })" (click)="back.emit()">⌫</button>
    </div>
  `,
})
export class CodeKeypad {
  protected readonly i18n = inject(I18n);
  protected readonly keys = CODE_ALPHABET.split('');
  readonly key = output<string>();
  readonly back = output<void>();
}

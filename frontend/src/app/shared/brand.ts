import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { I18n } from '../core/i18n';

/** โลโก้ + ชื่อ — ใช้ในหน้าที่ไม่ได้ล็อกอิน (ไรเดอร์ / ล็อกอิน / สมัคร) · รูปจาก wireframe "Brand/Logo (source)" (ไอคอนทุกขนาดอยู่ public/icons)
 *  `hero` = แบบกลางจอ โลโก้ใหญ่ (หน้าเข้าสู่ระบบ ตามแคนวาสดีไซน์ 2026-11-06) */
@Component({
  selector: 'app-brand',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClass()' },
  template: `<img [class]="hero() ? 'rounded-sheet' : 'rounded-chip'" src="icons/v2/icon-96x96.png" [attr.width]="hero() ? 72 : 36" [attr.height]="hero() ? 72 : 36" alt="" /><strong>Smart Mailbox</strong>
    @if (hero()) {
      <small class="text-base font-normal text-text-muted text-center">{{ i18n.t({ th: 'ตู้จดหมายอัจฉริยะ ดูแลบ้านคุณ', en: 'The smart mailbox that looks after your home' }) }}</small>
    }`,
})
export class Brand {
  protected readonly i18n = inject(I18n);
  readonly hero = input(false);
  protected readonly hostClass = computed(() => (this.hero() ? 'flex flex-col items-center justify-center gap-2.5 pt-7 pb-3 text-lg' : 'flex items-center gap-2.5 pt-2 pb-1'));
}

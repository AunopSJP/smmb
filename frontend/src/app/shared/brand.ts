import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DisplaySettings } from '../core/display-settings';
import { I18n } from '../core/i18n';

/** โลโก้ + ชื่อ — ใช้ในหน้าที่ไม่ได้ล็อกอิน (ไรเดอร์ / ล็อกอิน / สมัคร) · รูปจาก wireframe "Brand/Logo (source)" (ไอคอนทุกขนาดอยู่ public/icons)
 *  `hero` = แบบกลางจอ โลโก้ใหญ่ (หน้าเข้าสู่ระบบ ตามแคนวาสดีไซน์ 2026-11-06) */
@Component({
  selector: 'app-brand',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'hostClass()' },
  template: `<img [class]="hero() ? 'rounded-sheet' : 'rounded-chip'" src="icons/v2/icon-96x96.png" [attr.width]="hero() ? 72 : 36" [attr.height]="hero() ? 72 : 36" alt="" /><strong>Smart Mailbox</strong>
    <!-- สลับภาษาได้แม้ยังไม่ล็อกอิน (ไรเดอร์เข้าหน้าตั้งค่าไม่ได้) · ป้ายเป็นภาษาปลายทาง -->
    <button type="button" class="ms-auto min-h-11 min-w-11 px-3 border-0 rounded-control bg-transparent text-brand-text font-strong text-sm cursor-pointer" [class]="hero() ? 'absolute top-2 end-0' : ''" [attr.lang]="i18n.lang() === 'th' ? 'en' : 'th'" [attr.aria-label]="i18n.lang() === 'th' ? 'EN · Switch to English' : 'TH · เปลี่ยนเป็นภาษาไทย'" (click)="toggleLang()">{{ i18n.lang() === 'th' ? 'EN' : 'TH' }}</button>
    @if (hero()) {
      <small class="text-base font-normal text-text-muted text-center">{{ i18n.t({ th: 'ตู้จดหมายอัจฉริยะ ดูแลบ้านคุณ', en: 'The smart mailbox that looks after your home' }) }}</small>
    }`,
})
export class Brand {
  protected readonly i18n = inject(I18n);
  private readonly display = inject(DisplaySettings);
  readonly hero = input(false);
  protected toggleLang(): void {
    this.display.lang.set(this.i18n.lang() === 'th' ? 'en' : 'th');
  }
  protected readonly hostClass = computed(() => (this.hero() ? 'relative flex flex-col items-center justify-center gap-2.5 pt-7 pb-3 text-lg' : 'flex items-center gap-2.5 pt-2 pb-1'));
}

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DisplaySettings } from '../core/display-settings';
import { I18n } from '../core/i18n';
import { Session } from '../core/session';
import { UnreadCount } from '../core/unread';
import { Icon } from './icon';

/**
 * หัวหน้าจอ: บรรทัดบริบท (บ้านเลขที่ / ชื่อหน่วยงาน / "แอดมิน") + ชื่อหน้า + ปุ่มกระดิ่ง/ย้อนกลับ
 * กฎเดียวทั้งแอป (A6): บรรทัดบน = บริบทของบทบาท ไม่ใช่คำโปรย — และจองความสูงไว้เสมอ
 * เพื่อให้ตำแหน่ง y ของชื่อหน้าเท่ากันทุกแท็บ แม้บางหน้าไม่มีข้อความบรรทัดบน
 */
@Component({
  selector: 'app-page-header',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="flex items-center gap-2.5 pt-2.5 pb-2 in-[.admin-layout]:lg:gap-3.5 in-[.admin-layout]:lg:pt-5 in-[.admin-layout]:lg:pb-4 in-[.admin-layout]:lg:mb-5 in-[.admin-layout]:lg:border-b in-[.admin-layout]:lg:border-line-strong">
      @if (back()) {
        <a class="circle grid place-items-center flex-none size-11 rounded-full bg-surface [box-shadow:var(--shadow)] text-text in-[.admin-layout]:lg:size-10! in-[.admin-layout]:lg:border in-[.admin-layout]:lg:border-line-strong in-[.admin-layout]:lg:[box-shadow:none] in-[.admin-layout]:lg:hover:bg-icon-bg in-[.admin-layout]:lg:hidden" [routerLink]="back()" [attr.aria-label]="i18n.t({ th: 'ย้อนกลับ', en: 'Back' })">
          <app-icon name="chevronLeft" [size]="22" />
        </a>
      }
      <div class="flex-1 min-w-0">
        <!-- จองหนึ่งบรรทัดเสมอ (A6) — หน้าไหนไม่มีบริบทก็ไม่ทำให้ชื่อหน้าขยับขึ้น -->
        <p class="min-h-[calc(var(--fs-sm)*1.5)] text-sm leading-[1.5] text-text-muted wrap-break-word">{{ context() }}</p>
        <h1 class="text-lg font-strong leading-[1.4] wrap-break-word in-[.admin-layout]:lg:text-xl in-[.admin-layout]:lg:tracking-[-0.01em]">{{ title() }}</h1>
      </div>
      @if (bell()) {
        <!-- ชื่อปุ่มมาจากข้อความข้างใน (ไม่ใช้ aria-label) → ตัวเลขที่ตาเห็นอยู่ในชื่อเสมอ (WCAG 2.5.3) · screen reader อ่าน "แจ้งเตือน 9+" -->
        <a class="circle grid place-items-center flex-none size-11 rounded-full bg-surface [box-shadow:var(--shadow)] text-text in-[.admin-layout]:lg:size-10! in-[.admin-layout]:lg:border in-[.admin-layout]:lg:border-line-strong in-[.admin-layout]:lg:[box-shadow:none] in-[.admin-layout]:lg:hover:bg-icon-bg relative" [routerLink]="bell()">
          <app-icon name="bell" [size]="22" />
          <span class="sr-only">{{ i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' }) }}</span>
          @if (badge()) {
            <span class="absolute top-0.5 end-0.5 min-w-[18px] min-h-[18px] px-[5px] rounded-sheet bg-badge-bg text-badge-fg text-xs font-strong leading-[1.5] text-center">{{ badge() }}</span>
          }
        </a>
      }
    </header>
  `,
})
export class PageHeader {
  protected readonly i18n = inject(I18n);
  protected readonly unread = inject(UnreadCount);
  protected readonly display = inject(DisplaySettings);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly caption = input<string>();

  /** ตัวเลขบนกระดิ่ง ('' = ไม่มี) */
  protected readonly badge = computed(() => {
    const n = this.unread.count();
    return n > 9 ? '9+' : n > 0 ? String(n) : '';
  });

  /**
   * บริบทบรรทัดบนตามบทบาท (A6) — ใช้ caption ที่หน้าส่งมา ถ้าไม่มีจึงเติมค่ากลาง:
   * เจ้าของบ้าน = ชื่อบทบาท (หน้าที่ยังไม่รู้บ้านเลขที่จะส่งเอง) · เจ้าหน้าที่/หัวหน้า = ชื่อหน่วยงาน · แอดมิน = "แอดมิน"
   */
  protected readonly context = computed(() => {
    const explicit = this.caption()?.trim();
    if (explicit) return explicit;
    const url = this.router.url;
    if (url.startsWith('/admin')) return this.i18n.t({ th: 'แอดมิน', en: 'Admin' });
    if (url.startsWith('/agency')) return this.session.me()?.agency?.name ?? this.i18n.t({ th: 'หัวหน้าหน่วยงาน', en: 'Agency head' });
    if (url.startsWith('/officer')) return this.session.me()?.agency?.name ?? this.i18n.t({ th: 'เจ้าหน้าที่', en: 'Officer' });
    if (url.startsWith('/home')) return this.i18n.t({ th: 'เจ้าของบ้าน', en: 'Homeowner' });
    if (url.startsWith('/r/')) return this.i18n.t({ th: 'ไรเดอร์', en: 'Rider' });
    return 'Smart Mailbox';
  });
  readonly title = input.required<string>();
  /** URL ของหน้าแจ้งเตือน — ไม่ใส่ = ไม่มีกระดิ่ง */
  readonly bell = input<string>();
  /** URL ย้อนกลับ — ใส่สำหรับหน้าย่อย */
  readonly back = input<string>();
}

import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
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
  host: { '(window:scroll)': 'onScroll()' },
  template: `
    <header
      class="page-head flex items-center gap-2.5 pt-2.5 pb-2 in-[.admin-layout]:gap-2 in-[.admin-layout]:pt-0 in-[.admin-layout]:pb-0 in-[.admin-layout]:mb-6 in-[.admin-layout]:border-0 in-[.admin-layout]:lg:gap-2 in-[.admin-layout]:lg:pt-0 in-[.admin-layout]:lg:pb-0 in-[.admin-layout]:lg:mb-6 in-[.admin-layout]:lg:border-b-0"
      [class.scrolled]="scrolled()"
      [class.subpage]="!!back()"
      [class.navbar]="navbar()"
    >
      @if (navbar()) {
        @if (back()) {
          <a class="nb-back" [routerLink]="back()">
            <app-icon name="chevronLeft" [size]="22" />
            <span>{{ backLabel() || i18n.t({ th: 'ย้อนกลับ', en: 'Back' }) }}</span>
          </a>
        } @else {
          <span class="nb-side" aria-hidden="true"></span>
        }
        <h1 class="nb-title">{{ title() }}</h1>
        <span class="nb-side nb-end">
          @if (action()) {
            <button type="button" class="page-action" [disabled]="actionDisabled()" (click)="actionClick.emit()">{{ action() }}</button>
          }
        </span>
      } @else {
        @if (back()) {
          <a class="circle grid place-items-center flex-none size-11 rounded-full bg-surface [box-shadow:var(--shadow)] text-text in-[.admin-layout]:size-9! in-[.admin-layout]:rounded-field in-[.admin-layout]:[box-shadow:none] in-[.admin-layout]:border in-[.admin-layout]:border-line-strong in-[.admin-layout]:lg:size-8! in-[.admin-layout]:lg:hover:bg-icon-bg" [routerLink]="back()" [attr.aria-label]="i18n.t({ th: 'ย้อนกลับ', en: 'Back' })">
            <app-icon name="chevronLeft" [size]="22" />
          </a>
        }
        <div class="flex-1 min-w-0">
          <!-- จองหนึ่งบรรทัดเสมอ (A6) — หน้าไหนไม่มีบริบทก็ไม่ทำให้ชื่อหน้าขยับขึ้น -->
          <p class="page-context min-h-[calc(var(--fs-sm)*1.5)] text-sm leading-[1.5] text-text-muted wrap-break-word in-[.admin-layout]:text-meta in-[.admin-layout]:leading-5">{{ context() }}</p>
          <h1 class="page-title text-lg font-strong leading-[1.4] wrap-break-word in-[.admin-layout]:text-md in-[.admin-layout]:font-semibold in-[.admin-layout]:leading-6 in-[.admin-layout]:lg:text-md in-[.admin-layout]:lg:tracking-normal">{{ title() }}</h1>
        </div>
        @if (action()) {
          <button type="button" class="page-action" [disabled]="actionDisabled()" (click)="actionClick.emit()">{{ action() }}</button>
        }
        @if (bell()) {
          <!-- ชื่อปุ่มมาจากข้อความข้างใน (ไม่ใช้ aria-label) → ตัวเลขที่ตาเห็นอยู่ในชื่อเสมอ (WCAG 2.5.3) · screen reader อ่าน "แจ้งเตือน 9+" -->
          <a class="circle grid place-items-center flex-none size-11 rounded-full bg-surface [box-shadow:var(--shadow)] text-text in-[.admin-layout]:hidden relative" [routerLink]="bell()">
            <app-icon name="bell" [size]="22" />
            <span class="sr-only">{{ i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' }) }}</span>
            @if (badge()) {
              <span class="absolute top-0.5 end-0.5 min-w-[18px] min-h-[18px] px-[5px] rounded-sheet bg-badge-bg text-badge-fg text-xs font-strong leading-[1.5] text-center">{{ badge() }}</span>
            }
          </a>
        }
      }
    </header>
  `,
  styles: `
    :host {
      display: block;
    }
    /* หัวเรื่องใหญ่ (B2) — เฉพาะบทบาททั่วไป · แอดมินคงสไตล์ Marlow */
    .page-head {
      position: sticky;
      inset-block-start: 0;
      z-index: 5;
      margin-inline: calc(-1 * var(--page-gutter, 0px));
      padding-inline: var(--page-gutter, 0px);
      transition: background var(--dur-base, 0.18s), box-shadow var(--dur-base, 0.18s);
    }
    .page-title {
      font-size: clamp(26px, 7.2vw, 32px);
      font-weight: 600;
      line-height: 1.22;
      letter-spacing: -0.01em;
      margin-block: 2px 10px;
      text-wrap: balance;
    }
    .page-context {
      font-size: var(--fs-sm);
      font-weight: 500;
    }
    /* หน้าย่อย (มีปุ่มย้อนกลับ) = navbar แบบ iOS — ชื่อเล็กลง ไม่ใช่ large title */
    .page-head.subpage .page-title {
      font-size: var(--fs-md);
      line-height: 1.35;
      letter-spacing: 0;
      margin-block: 0 4px;
    }
    /* navbar ตามต้นแบบหน้าร่วม: ย้อนกลับ + ชื่อหน้ากึ่งกลาง (opt-in ผ่าน [navbar]="true") */
    .page-head.navbar {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      align-items: center;
      gap: 8px;
      min-block-size: 56px;
      padding-block: 6px;
    }
    .nb-back {
      justify-self: start;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      min-block-size: 44px;
      padding-inline: 0 8px;
      border-radius: 999px;
      color: var(--text);
      font-size: var(--fs-base);
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
    }
    .nb-title {
      margin: 0;
      max-inline-size: min(56vw, 220px);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--fs-base);
      font-weight: 600;
      line-height: 1.35;
      text-align: center;
    }
    .nb-side {
      justify-self: end;
      display: inline-flex;
      align-items: center;
      min-inline-size: 44px;
      min-block-size: 44px;
    }
    .nb-end {
      justify-content: flex-end;
    }
    :host-context(.admin-layout) .page-head.navbar {
      display: grid;
      min-block-size: 0;
      padding-block: 0;
    }
    .page-head.scrolled {
      background: var(--ui-glass, rgb(255 255 255 / 72%));
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      backdrop-filter: blur(20px) saturate(180%);
      box-shadow: 0 1px 0 var(--ui-edge, var(--line));
    }
    a.circle {
      min-inline-size: 44px;
      min-block-size: 44px;
    }
    /* ปุ่มกระทำด้านขวาบน (ต้นแบบ navbar action เช่น "บันทึก" / "เสร็จ") */
    .page-action {
      flex: none;
      min-block-size: 44px;
      padding: 0 8px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: var(--fs-base);
      font-weight: 500;
      cursor: pointer;
    }
    .page-action:disabled {
      color: var(--text-muted);
      opacity: 0.55;
      cursor: not-allowed;
    }
    @media (hover: hover) {
      .page-action:not(:disabled):hover {
        background: var(--icon-bg);
      }
    }
    @media (prefers-reduced-transparency: reduce) {
      .page-head.scrolled {
        background: var(--bg);
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
      }
    }
    /* แอดมิน: ไม่ sticky/ไม่ big title — คงหัวหน้าเดิมของ Marlow */
    :host-context(.admin-layout) .page-head {
      position: static;
      margin: 0;
      padding: 0;
      background: none;
      box-shadow: none;
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
    }
    :host-context(.admin-layout) .page-title {
      font-size: var(--fs-md);
      line-height: 1.5;
      letter-spacing: 0;
      margin: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      .page-head {
        transition: none;
      }
    }
  `,
})
export class PageHeader {
  protected readonly i18n = inject(I18n);
  protected readonly unread = inject(UnreadCount);
  protected readonly display = inject(DisplaySettings);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly caption = input<string>();
  /** แถบบนเป็นกระจกเมื่อเลื่อน (B2) */
  protected readonly scrolled = signal(false);

  protected onScroll(): void {
    const y = typeof window === 'undefined' ? 0 : window.scrollY;
    this.scrolled.set(y > 8);
  }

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
  /** ใช้แถบบนแบบ navbar ของต้นแบบ (ย้อนกลับซ้าย · ชื่อหน้ากลาง · ไม่มี caption) — ค่าเริ่มต้นปิด */
  readonly navbar = input(false);
  /** ข้อความข้างปุ่มย้อนกลับในแบบ navbar (เช่น "ตั้งค่า") */
  readonly backLabel = input<string>();
  /** ป้ายปุ่มกระทำด้านขวาบน (เช่น "บันทึก" / "เสร็จ") — ไม่ใส่ = ไม่มีปุ่ม */
  readonly action = input<string>();
  readonly actionDisabled = input(false);
  readonly actionClick = output<void>();
}

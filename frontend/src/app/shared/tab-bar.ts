import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, type IsActiveMatchOptions } from '@angular/router';
import { I18n } from '../core/i18n';
import { TabBadges } from '../core/tab-badges';
import { screenUrl, type TabDef } from '../screens/registry';
import { Icon } from './icon';

/**
 * แท็บล่างแบบลอย (B2 · §3.3)
 * - กระจกเฉพาะแท็บ · เนื้อหายังทึบ (fallback ทึบเมื่อ prefers-reduced-transparency)
 * - เลื่อนหน้าแล้วหดเหลือไอคอน (จำสถานะด้วย scrollY) · ป้ายยังอยู่ใน aria-label
 * - ปุ่ม/เป้ากด ≥ 44px · แถบปลอดภัยของ iPhone
 */
@Component({
  selector: 'app-tab-bar',
  imports: [RouterLink, RouterLinkActive, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:scroll)': 'onScroll()' },
  template: `
    <nav
      class="tabbar"
      [class.min]="min()"
      [attr.aria-label]="i18n.t({ th: 'เมนูหลัก', en: 'Main menu' })"
    >
      @for (tab of tabs(); track tab.code) {
        <a
          class="tab"
          [class.on]="isOn(rla.isActive, tab.code)"
          [routerLink]="url(tab.code)"
          routerLinkActive="active"
          [routerLinkActiveOptions]="activeOptions(tab.code)"
          #rla="routerLinkActive"
          [attr.aria-current]="rla.isActive || tab.code === force() ? 'page' : null"
          [attr.aria-label]="aria(tab)"
        >
          <span class="ico" aria-hidden="true"><app-icon [name]="tab.icon" [size]="22" /></span>
          <span class="lbl" aria-hidden="true">{{ i18n.t(tab.label) }}</span>
          @if (badges.counts()[tab.code]; as n) {
            <span class="dot" aria-hidden="true"></span>
          }
        </a>
      }
    </nav>
  `,
  styles: `
    :host {
      display: flex;
      justify-content: center;
      position: sticky;
      inset-block-end: 0;
      z-index: 20;
      padding: 0 12px calc(10px + env(safe-area-inset-bottom));
      pointer-events: none;
    }
    .tabbar {
      pointer-events: auto;
      display: flex;
      gap: 2px;
      inline-size: min(100%, 440px);
      padding: 6px;
      border-radius: var(--ui-radius-chip, 999px);
      background: var(--ui-glass, rgb(255 255 255 / 72%));
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      backdrop-filter: blur(20px) saturate(180%);
      box-shadow: var(--ui-float, 0 0 0 1px rgb(0 0 0 / 12%), 0 2px 6px rgb(0 0 0 / 8%), 0 24px 64px rgb(0 0 0 / 18%));
      transition: inline-size var(--dur-base, 0.18s) var(--ease-out, ease-out), padding var(--dur-base, 0.18s) var(--ease-out, ease-out);
    }
    .tab {
      flex: 1;
      min-inline-size: 0;
      min-block-size: 52px;
      display: grid;
      justify-items: center;
      align-content: center;
      gap: 2px;
      padding: 6px 8px;
      border-radius: var(--ui-radius-chip, 999px);
      color: var(--ui-subtle, var(--text-muted));
      text-decoration: none;
      font-size: var(--fs-xs);
      font-weight: 500;
      line-height: 1.25;
      text-align: center;
      transition: background var(--dur-fast, 0.12s) ease, color var(--dur-fast, 0.12s) ease;
    }
    .tab.on {
      background: color-mix(in srgb, var(--ui-ink, var(--text)) 8%, transparent);
      /* ใช้ brand-text (แดงอ่อนในธีมมืด) — ui-accent เข้มเกินไปบนพื้นแท็บมืด (contrast 4.43) */
      color: var(--brand-text, var(--ui-accent, var(--brand-text)));
      font-weight: var(--fw-strong, 600);
    }
    .lbl {
      max-inline-size: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .dot {
      position: absolute;
      inset-block-start: 4px;
      inset-inline-end: 22px;
      inline-size: 8px;
      block-size: 8px;
      border-radius: 50%;
      background: var(--ui-sos, var(--sos));
      box-shadow: 0 0 0 2px var(--ui-b100, var(--surface));
    }
    .tab {
      position: relative;
    }
    /* เลื่อนแล้วหด: เหลือเฉพาะไอคอน · เป้ากดยัง ≥44px */
    .tabbar.min {
      inline-size: auto;
      gap: 0;
    }
    .tabbar.min .tab {
      flex: none;
      inline-size: 52px;
      min-inline-size: 52px;
      padding: 8px;
    }
    .tabbar.min .lbl {
      display: none;
    }
    .tabbar.min .dot {
      inset-inline-end: 10px;
    }
    @media (prefers-reduced-transparency: reduce) {
      .tabbar {
        background: var(--ui-b100, var(--surface));
        -webkit-backdrop-filter: none;
        backdrop-filter: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .tabbar,
      .tab {
        transition: none;
      }
    }
  `,
})
export class TabBar {
  protected readonly i18n = inject(I18n);
  protected readonly badges = inject(TabBadges);
  readonly tabs = input.required<TabDef[]>();
  /** แท็บที่ถือว่าเปิดอยู่ แม้หน้าปัจจุบันเป็นหน้าย่อยนอกแท็บ (เช่น เปลี่ยนรหัสผ่านใต้ตั้งค่า) */
  readonly force = input<string>();
  protected readonly url = screenUrl;
  /** หดเหลือไอคอนเมื่อเลื่อนหน้าเกินเล็กน้อย (คงที่ ไม่กระพริบ) */
  protected readonly min = signal(false);

  protected onScroll(): void {
    const y = typeof window === 'undefined' ? 0 : window.scrollY;
    this.min.set(y > 24);
  }

  /** ชื่อสำหรับ screen reader — ต้องมีตัวเลขเสมอแม้ซ่อนป้ายตอนหด (WCAG 2.5.3) */
  protected readonly aria = (tab: TabDef): string => {
    const n = this.badges.counts()[tab.code] ?? 0;
    return this.i18n.t(tab.label) + (n > 0 ? ` ${n}` : '');
  };

  protected isOn(active: boolean, code: string): boolean {
    return active || code === this.force();
  }

  protected activeOptions(code: string): IsActiveMatchOptions {
    return {
      paths: screenUrl(code).split('/').length === 2 ? 'exact' : 'subset',
      queryParams: 'ignored',
      matrixParams: 'ignored',
      fragment: 'ignored',
    };
  }
}

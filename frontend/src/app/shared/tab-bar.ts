import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive, type IsActiveMatchOptions } from '@angular/router';
import { I18n } from '../core/i18n';
import { TabBadges } from '../core/tab-badges';
import { screenUrl, type TabDef } from '../screens/registry';
import { Icon } from './icon';

/** แท็บล่าง — แท็บที่เปิดอยู่เป็นสีแดง (ตาม wireframe) */
@Component({
  selector: 'app-tab-bar',
  imports: [RouterLink, RouterLinkActive, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="flex bg-surface border-t border-line pb-[env(safe-area-inset-bottom)] ps-[env(safe-area-inset-left)] pe-[env(safe-area-inset-right)]" [attr.aria-label]="i18n.t({ th: 'เมนูหลัก', en: 'Main menu' })">
      @for (tab of tabs(); track tab.code) {
        <a
          class="flex-1 flex flex-col items-center gap-0.5 min-w-0 min-h-15 pt-2 px-1 pb-2.5 text-sm leading-[1.3] no-underline text-center wrap-break-word"
          [class]="isOn(rla.isActive, tab.code) ? 'text-brand-text font-strong' : 'text-text-muted'"
          [routerLink]="url(tab.code)"
          routerLinkActive="active"
          [routerLinkActiveOptions]="activeOptions(tab.code)"
          #rla="routerLinkActive"
          [attr.aria-current]="rla.isActive || tab.code === force() ? 'page' : null"
        >
          <app-icon [name]="tab.icon" [size]="24" />
          <span>
            {{ i18n.t(tab.label) }}
            @if (badges.counts()[tab.code]; as n) {
              ({{ n }})
            }
          </span>
        </a>
      }
    </nav>
  `,
})
export class TabBar {
  protected readonly i18n = inject(I18n);
  protected readonly badges = inject(TabBadges);
  readonly tabs = input.required<TabDef[]>();
  /** แท็บที่ถือว่าเปิดอยู่ แม้หน้าปัจจุบันเป็นหน้าย่อยนอกแท็บ (เช่น เปลี่ยนรหัสผ่านใต้ตั้งค่า) */
  readonly force = input<string>();
  protected readonly url = screenUrl;
  /** แท็บที่เปิดอยู่ (ตรง path หรือถูกบังคับ) */
  protected isOn(active: boolean, code: string): boolean {
    return active || code === this.force();
  }
  /**
   * แท็บแรก (path ว่าง) ต้องตรง path ทั้งหมด ไม่งั้นติดสถานะเปิดตลอด
   * ไม่สนใจ query (?state=… ของหน้าจำลอง) เวลาเทียบ
   */
  protected activeOptions(code: string): IsActiveMatchOptions {
    return {
      paths: screenUrl(code).split('/').length === 2 ? 'exact' : 'subset',
      queryParams: 'ignored',
      matrixParams: 'ignored',
      fragment: 'ignored',
    };
  }
}

import { A11yModule } from '@angular/cdk/a11y';
import { Dialog } from '@angular/cdk/dialog';
import { OverlayModule } from '@angular/cdk/overlay';
import { Combobox, ComboboxPopup, ComboboxWidget } from '@angular/aria/combobox';
import { Listbox, Option } from '@angular/aria/listbox';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { AdminApi } from '../core/admin-api';
import { initialOf } from '../core/admin-log-text';
import { DisplaySettings, type Theme } from '../core/display-settings';
import { I18n } from '../core/i18n';
import { Session } from '../core/session';
import { UnreadCount } from '../core/unread';
import { screen, screenUrl } from '../screens/registry';
import { Icon, type IconName } from '../shared/icon';
import { NotificationList } from '../shared/notification-list';
import { ADMIN_NAV, NAV_KEY, readNav, type NavItem } from './admin-nav';
import { AdminRegisterDialog } from '../pages/admin/admin-register-dialog';

interface FlatItem {
  code: string;
  icon: IconName;
  label: NavItem['label'];
  path: string;
  query?: Record<string, string>;
  group: string;
}

/**
 * โครงหน้าผู้ดูแลตาม docs/ui-marlow.md — แถบไอคอน 56 + เมนู 248 + แถบบน 56
 * · ≥1024 ครบสามชั้น · 768–1023 เหลือแถบไอคอน + ลิ้นชัก · <768 แถบบน + ลิ้นชัก
 * · โหมดง่ายไม่มีผลกับแอดมิน (คำสั่งเจ้าของ 2026-12-12)
 */
@Component({
  selector: 'app-admin-shell',
  imports: [RouterOutlet, RouterLink, NgTemplateOutlet, Icon, NotificationList, A11yModule, OverlayModule, Combobox, ComboboxPopup, ComboboxWidget, Listbox, Option],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="admin-shell">
      <aside class="admin-rail" [attr.aria-label]="i18n.t({ th: 'เมนูหลักผู้ดูแล', en: 'Admin main menu' })">
        <a class="logo" routerLink="/admin" [attr.aria-label]="i18n.t({ th: 'ภาพรวมผู้ดูแล', en: 'Admin overview' })">
          <img src="icons/v2/icon-96x96.png" width="32" height="32" alt="" />
        </a>
        @for (g of nav(); track g.id) {
          <button
            type="button"
            class="rail-btn"
            [attr.aria-current]="activeGroup() === g.id ? 'page' : null"
            [attr.title]="i18n.t(g.title)"
            [attr.aria-label]="i18n.t(g.title)"
            (click)="goGroup(g.id)"
          >
            <app-icon [name]="g.icon" [size]="18" />
          </button>
        }
        <div class="rail-end">
          @for (t of themes; track t.v) {
            <button
              type="button"
              class="rail-btn"
              [attr.aria-pressed]="display.theme() === t.v"
              [attr.title]="i18n.t(t.label)"
              [attr.aria-label]="i18n.t(t.label)"
              (click)="display.theme.set(t.v)"
            >
              <app-icon [name]="t.icon" [size]="16" />
            </button>
          }
        </div>
      </aside>

      <aside class="admin-side" [attr.aria-label]="i18n.t({ th: 'เมนูผู้ดูแล', en: 'Admin menu' })">
        <ng-container *ngTemplateOutlet="navTpl" />
      </aside>

      <div class="admin-content">
        <header class="admin-top">
          <button
            type="button"
            class="icon-btn menu-toggle"
            [attr.aria-label]="i18n.t({ th: 'เปิดเมนู', en: 'Open menu' })"
            [attr.aria-expanded]="drawer()"
            (click)="drawer.set(true)"
          >
            <app-icon name="list" [size]="18" />
          </button>
          <nav class="crumb" [attr.aria-label]="i18n.t({ th: 'เส้นทาง', en: 'Breadcrumb' })">
            <a routerLink="/admin">{{ i18n.t(areaLabel) }}</a>
            <span aria-hidden="true">/</span>
            <strong>{{ pageTitle() }}</strong>
          </nav>

          <div class="top-search">
            <span #origin class="nav-search">
              <app-icon name="search" [size]="16" />
              <input
                id="admin-search"
                ngCombobox
                #cb="ngCombobox"
                type="search"
                autocomplete="off"
                [(value)]="navQuery"
                [(expanded)]="searchOpen"
                (click)="searchOpen.set(true)"
                [attr.aria-label]="i18n.t({ th: 'ค้นหาเมนู', en: 'Search menus' })"
                [placeholder]="i18n.t({ th: 'ค้นหาเมนู…', en: 'Find a menu…' })"
                (focus)="searchOpen.set(true)"
              />
              <kbd aria-hidden="true">Ctrl K</kbd>
            </span>
            <ng-template
              [cdkConnectedOverlay]="{ origin, usePopover: 'inline', matchWidth: true }"
              [cdkConnectedOverlayOpen]="searchOpen()"
            >
              <ng-template ngComboboxPopup [combobox]="cb" popupType="listbox">
                <ul
                  ngComboboxWidget
                  ngListbox
                  #lb="ngListbox"
                  class="search-pop"
                  [multi]="false"
                  focusMode="activedescendant"
                  selectionMode="explicit"
                  [tabindex]="-1"
                  [(value)]="selected"
                  (click)="commit()"
                  (keydown.enter)="commit()"
                  [activeDescendant]="lb.activeDescendant()"
                  [attr.aria-label]="i18n.t({ th: 'ผลค้นหาเมนู', en: 'Menu results' })"
                >
                  @for (r of results(); track resultKey(r)) {
                    <li ngOption [value]="resultKey(r)" [label]="i18n.t(r.label)">
                      <app-icon [name]="r.icon" [size]="16" />
                      <span>{{ i18n.t(r.label) }}</span>
                      <small>{{ i18n.t(groupTitle(r.group)) }}</small>
                    </li>
                  } @empty {
                    <li class="empty">{{ i18n.t({ th: 'ไม่พบเมนูที่ค้นหา', en: 'No menus match' }) }}</li>
                  }
                </ul>
              </ng-template>
            </ng-template>
          </div>

          <div class="top-actions">
            <button type="button" class="d-btn d-btn-sm d-btn-primary top-primary" (click)="openRegister()">
              <app-icon name="plus" [size]="16" />
              <span class="hide-sm">{{ i18n.t({ th: 'ลงทะเบียนตู้', en: 'Register a mailbox' }) }}</span>
            </button>
            <button
              type="button"
              class="icon-btn"
              [attr.aria-label]="i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' }) + (unread.count() ? ', ' + unread.count() + ' ' + i18n.t({ th: 'ยังไม่อ่าน', en: 'unread' }) : '')"
              (click)="sheet.set('notifications')"
            >
              <app-icon name="bell" [size]="16" />
              @if (unread.count()) {
                <span class="bell-count" aria-hidden="true">{{ unread.count() > 99 ? '99+' : unread.count() }}</span>
              }
            </button>
            <button
              type="button"
              class="avatar-btn"
              [attr.aria-label]="i18n.t({ th: 'โปรไฟล์', en: 'Profile' })"
              (click)="sheet.set('profile')"
            >
              {{ initial() }}
            </button>
          </div>
        </header>

        <main id="main-content" tabindex="-1" class="admin-main" [class.full]="fullscreen()">
          <router-outlet />
        </main>
      </div>
    </div>

    <ng-template #navTpl>
      <div class="side-head">
        <span>Smart Mailbox</span>
        <small>{{ i18n.t({ th: 'ศูนย์ควบคุม', en: 'Console' }) }}</small>
        <button
          type="button"
          class="drawer-close"
          (click)="drawer.set(false)"
          [attr.aria-label]="i18n.t({ th: 'ปิดเมนู', en: 'Close menu' })"
        >
          <app-icon name="close" [size]="16" />
        </button>
      </div>
      <button type="button" class="d-btn d-btn-sm d-btn-outline side-create" (click)="openRegister()">
        <app-icon name="plus" [size]="16" />
        {{ i18n.t({ th: 'ลงทะเบียนตู้', en: 'Register a mailbox' }) }}
      </button>
      <label class="nav-search">
        <app-icon name="search" [size]="16" />
        <input
          type="search"
          [value]="navQuery()"
          (input)="onSearch($any($event.target).value)"
          [placeholder]="i18n.t({ th: 'ค้นหาเมนู…', en: 'Find a menu…' })"
          [attr.aria-label]="i18n.t({ th: 'ค้นหาเมนูแอดมิน', en: 'Search admin menu' })"
        />
      </label>
      <nav class="side-nav" [attr.aria-label]="i18n.t({ th: 'เมนูผู้ดูแล', en: 'Admin menu' })">
        @for (g of nav(); track g.id) {
          <div class="nav-group">{{ i18n.t(g.title) }}</div>
          @for (it of g.items; track it.code + it.label.en) {
            <div class="item" [class.within]="within(it)">
              <a
                [routerLink]="itemUrl(it)"
                [queryParams]="it.query ?? null"
                [attr.aria-current]="itemActive(it) ? 'page' : null"
                (click)="closePanels()"
              >
                <app-icon [name]="it.icon" [size]="16" />
                <span class="lbl">{{ i18n.t(it.label) }}</span>
                @if (badges()[it.code]; as n) {
                  <b class="count">{{ n > 99 ? '99+' : n }}</b>
                }
              </a>
              @if (it.children) {
                <button
                  type="button"
                  class="twisty"
                  (click)="toggleItem(it)"
                  [attr.aria-expanded]="expanded(it)"
                  [attr.aria-label]="i18n.t({ th: 'เมนูย่อย ', en: 'Submenu ' }) + i18n.t(it.label)"
                >
                  <app-icon [name]="expanded(it) ? 'chevronDown' : 'chevronRight'" [size]="14" />
                </button>
              }
            </div>
            @if (it.children && expanded(it)) {
              <div class="sub">
                @for (c of it.children; track c.label.en + (c.query?.['role'] ?? c.query?.['filter'] ?? '')) {
                  <a
                    [routerLink]="itemUrl(c)"
                    [queryParams]="c.query ?? null"
                    [attr.aria-current]="childActive(c) ? 'page' : null"
                    (click)="closePanels()"
                  >
                    <span class="lbl">{{ i18n.t(c.label) }}</span>
                  </a>
                }
              </div>
            }
          }
        }
        @if (!nav().length) {
          <p class="muted small" style="padding: 12px 10px">{{ i18n.t({ th: 'ไม่พบเมนูที่ค้นหา', en: 'No menus match' }) }}</p>
        }
      </nav>
      <div class="me">
        <span
          class="avatar"
          aria-hidden="true"
          style="display:grid;place-items:center;inline-size:32px;block-size:32px;border-radius:50%;box-shadow:inset 0 0 0 1px var(--line);background:var(--icon-bg);color:var(--brand-dark);font-weight:600"
          >{{ initial() }}</span
        >
        <span class="who">
          <strong>{{ session.me()?.display_name ?? '' }}</strong>
          <small>{{ i18n.t({ th: 'แอดมิน', en: 'Admin' }) }}</small>
        </span>
        <button type="button" class="icon-btn" (click)="signout()" [attr.aria-label]="i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' })">
          <app-icon name="signout" [size]="18" />
        </button>
      </div>
    </ng-template>

    @if (drawer()) {
      <div
        class="admin-overlay"
        cdkTrapFocus
        [cdkTrapFocusAutoCapture]="true"
        (keydown.escape)="drawer.set(false)"
      >
        <button type="button" class="scrim" (click)="drawer.set(false)" [attr.aria-label]="i18n.t({ th: 'ปิดเมนู', en: 'Close menu' })"></button>
        <aside class="admin-drawer" role="dialog" aria-modal="true" [attr.aria-label]="i18n.t({ th: 'เมนูผู้ดูแล', en: 'Admin menu' })">
          <ng-container *ngTemplateOutlet="navTpl" />
        </aside>
      </div>
    }

    @if (sheet(); as s) {
      <div class="admin-overlay" cdkTrapFocus [cdkTrapFocusAutoCapture]="true" (keydown.escape)="sheet.set(null)">
        <button type="button" class="scrim" (click)="sheet.set(null)" [attr.aria-label]="i18n.t({ th: 'ปิด', en: 'Close' })"></button>
        <section class="admin-sheet" role="dialog" aria-modal="true" [attr.aria-label]="sheetTitle(s)">
          <header class="sheet-head">
            <div>
              <h2>{{ sheetTitle(s) }}</h2>
              @if (s === 'notifications') {
                <p>{{ unread.count() }} {{ i18n.t({ th: 'ยังไม่อ่าน', en: 'unread' }) }}</p>
              } @else {
                <p>{{ session.me()?.display_name ?? '' }}</p>
              }
            </div>
            <button type="button" class="icon-btn" (click)="sheet.set(null)" [attr.aria-label]="i18n.t({ th: 'ปิด', en: 'Close' })">
              <app-icon name="close" [size]="16" />
            </button>
          </header>
          <div class="sheet-body">
            @if (s === 'notifications') {
              <app-notification-list />
            } @else {
              <p class="muted small" style="margin:0 0 8px">{{ i18n.t({ th: 'รูปแบบ', en: 'Appearance' }) }}</p>
              <div class="theme-pick" role="group" [attr.aria-label]="i18n.t({ th: 'ธีม', en: 'Theme' })">
                @for (t of themes; track t.v) {
                  <button type="button" [attr.aria-pressed]="display.theme() === t.v" (click)="display.theme.set(t.v)">
                    <app-icon [name]="t.icon" [size]="16" />
                    <span>{{ i18n.t(t.label) }}</span>
                  </button>
                }
              </div>
              <div style="margin-top:12px">
                <a class="sheet-row" routerLink="/settings/display" (click)="sheet.set(null)">
                  <app-icon name="monitor" [size]="16" />{{ i18n.t({ th: 'การแสดงผล', en: 'Display' }) }}
                </a>
                <a class="sheet-row" routerLink="/settings/notifications" (click)="sheet.set(null)">
                  <app-icon name="bell" [size]="16" />{{ i18n.t({ th: 'การแจ้งเตือน', en: 'Notifications' }) }}
                </a>
                <a class="sheet-row" routerLink="/settings/my-data" (click)="sheet.set(null)">
                  <app-icon name="shield" [size]="16" />{{ i18n.t({ th: 'บัญชีและความเป็นส่วนตัว', en: 'Account and privacy' }) }}
                </a>
                <a class="sheet-row" [routerLink]="url('A14')" [state]="{ from: 'D01' }" (click)="sheet.set(null)">
                  <app-icon name="key" [size]="16" />{{ i18n.t({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }) }}
                </a>
                <button type="button" class="sheet-row" style="width:100%;border:0;background:transparent;cursor:pointer" (click)="signout()">
                  <app-icon name="signout" [size]="16" />{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}
                </button>
              </div>
            }
          </div>
        </section>
      </div>
    }
  `,
})
export class AdminShell {
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly display = inject(DisplaySettings);
  protected readonly unread = inject(UnreadCount);
  private readonly api = inject(AdminApi);
  private readonly dialog = inject(Dialog);
  private readonly doc = inject(DOCUMENT);

  protected readonly nav = computed(() => {
    const q = this.navQuery().trim().toLowerCase();
    if (!q) return ADMIN_NAV;
    const hit = (x: NavItem) =>
      `${x.label.th} ${x.label.en}`.toLowerCase().includes(q) ||
      (x.children ?? []).some((c) => `${c.label.th} ${c.label.en}`.toLowerCase().includes(q));
    return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter(hit) })).filter((g) => g.items.length);
  });

  protected readonly navQuery = signal('');
  protected readonly drawer = signal(false);
  protected readonly sheet = signal<'notifications' | 'profile' | null>(null);
  protected readonly searchOpen = signal(false);
  /** ค่าที่เลือกใน listbox ของ @angular/aria (array เสมอ — multi=false) */
  protected readonly selected = signal<string[]>([]);
  protected readonly areaLabel = { th: 'แอดมิน', en: 'Admin' };
  protected readonly themes: { v: Theme; icon: IconName; label: { th: string; en: string } }[] = [
    { v: 'light', icon: 'sun', label: { th: 'สว่าง', en: 'Light' } },
    { v: 'system', icon: 'monitor', label: { th: 'ตามเครื่อง', en: 'System' } },
    { v: 'dark', icon: 'moon', label: { th: 'มืด', en: 'Dark' } },
  ];
  protected readonly badges = signal<Record<string, number>>({});
  protected readonly initial = computed(() => initialOf(this.session.me()?.display_name, 'A'));

  private readonly saved = readNav();
  private readonly closedGroups = signal(new Set(this.saved.closed));
  private readonly openItems = signal(new Set(this.saved.open));

  /** ตำแหน่งปัจจุบัน (path + query) จาก router */
  private readonly loc = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.router.parseUrl(this.router.url)),
      startWith(this.router.parseUrl(this.router.url)),
    ),
  );
  private readonly code = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(() => this.currentCode()),
      startWith(this.currentCode()),
    ),
  );

  protected readonly currentPath = computed(() => {
    const t = this.loc();
    return t ? '/' + (t.root.children['primary']?.segments.map((x) => x.path).join('/') ?? '') : '';
  });
  protected readonly pageTitle = computed(() => {
    const c = this.code();
    if (!c) return this.i18n.t(this.areaLabel);
    try {
      return this.i18n.t(screen(c).title);
    } catch {
      return this.i18n.t(this.areaLabel);
    }
  });
  protected readonly activeGroup = computed(() => {
    const c = this.code();
    if (!c) return 'overview';
    if (c === 'D04') return 'boxes';
    const g = ADMIN_NAV.find((x) => x.items.some((it) => it.code === c || it.children?.some((ch) => ch.code === c)));
    return g?.id ?? 'overview';
  });
  protected readonly fullscreen = computed(() => {
    const c = this.code();
    if (!c) return false;
    try {
      return screen(c).fullscreen === true;
    } catch {
      return false;
    }
  });

  protected readonly results = computed<FlatItem[]>(() => {
    const q = this.navQuery().trim().toLowerCase();
    if (!q) return [];
    const out: FlatItem[] = [];
    for (const g of ADMIN_NAV) {
      for (const it of g.items) {
        const push = (x: NavItem) => {
          out.push({
            code: x.code,
            icon: x.icon,
            label: x.label,
            path: this.itemUrl(x),
            query: x.query,
            group: g.id,
          });
        };
        if (`${it.label.th} ${it.label.en}`.toLowerCase().includes(q)) push(it);
        for (const c of it.children ?? []) {
          if (`${c.label.th} ${c.label.en}`.toLowerCase().includes(q)) push(c);
        }
      }
    }
    return out.slice(0, 8);
  });

  constructor() {
    // ตัดโหมดง่ายเฉพาะพื้นที่แอดมิน (คำสั่งเจ้าของ) — คืนค่าเดิมเมื่อออก
    const prevMode = this.doc.documentElement.getAttribute('data-mode');
    effect(() => {
      this.display.mode();
      this.doc.documentElement.setAttribute('data-mode', 'default');
    });
    inject(DestroyRef).onDestroy(() => {
      if (prevMode) this.doc.documentElement.setAttribute('data-mode', prevMode);
      else this.doc.documentElement.removeAttribute('data-mode');
    });

    // เก็บการพับเมนู
    effect(() => {
      try {
        localStorage.setItem(
          NAV_KEY,
          JSON.stringify({ mini: false, closed: [...this.closedGroups()], open: [...this.openItems()] }),
        );
      } catch {
        // เก็บไม่ได้ — ใช้ค่าเริ่มต้นครั้งหน้า
      }
    });

    // เปิดกลุ่มของหน้าปัจจุบัน · รีเฟรชตัวเลขค้าง · ปิดแผงเมื่อเปลี่ยนหน้า
    effect(() => {
      const c = this.code();
      if (!c) return;
      const lookup = c === 'D04' ? 'D03' : c;
      const g = ADMIN_NAV.find((x) => x.items.some((it) => it.code === lookup || it.children?.some((ch) => ch.code === lookup)));
      if (g) this.closedGroups.set(new Set(ADMIN_NAV.filter((x) => x.id !== g.id).map((x) => x.id)));
      this.drawer.set(false);
      this.sheet.set(null);
      this.searchOpen.set(false);
      this.api
        .overview()
        .then((o) =>
          this.badges.set({
            D03: o.boxes.offline,
            D05: o.qr_issues.total,
            D13: o.agencies_pending,
            D15: o.technician_requests_open,
          }),
        )
        .catch(() => undefined);
    });
  }

  @HostListener('document:keydown', ['$event'])
  protected onGlobalKey(e: KeyboardEvent): void {
    if (e.code === 'KeyK' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const el = this.doc.getElementById('admin-search') as HTMLInputElement | null;
      el?.focus();
      el?.select();
      this.searchOpen.set(true);
    }
  }

  protected readonly url = screenUrl;

  protected itemUrl(it: NavItem): string {
    if (it.path) return it.path;
    try {
      return screenUrl(it.code);
    } catch {
      return '/admin';
    }
  }

  protected itemActive(it: NavItem): boolean {
    if (it.path) return this.currentPath() === it.path;
    if (it.code === 'D01') return this.currentPath() === '/admin';
    return this.childActive(it) || (this.currentPath() === this.itemUrl(it) && !it.query && !it.children);
  }

  protected childActive(c: NavItem): boolean {
    const t = this.loc();
    if (!t || this.currentPath() !== this.itemUrl(c)) return false;
    return ['filter', 'role'].every((k) => (c.query?.[k] ?? null) === (t.queryParams[k] ?? null));
  }

  protected within(it: NavItem): boolean {
    if (it.path) return false;
    const p = this.currentPath();
    return p !== this.itemUrl(it) && !!it.children?.some((c) => p === this.itemUrl(c));
  }

  protected expanded(it: NavItem): boolean {
    const k = it.code + it.label.en;
    if (this.openItems().has(k)) return true;
    if (this.openItems().has('-' + k)) return false;
    const p = this.currentPath();
    return !!it.children?.some((c) => p === this.itemUrl(c));
  }

  protected toggleItem(it: NavItem): void {
    const k = it.code + it.label.en;
    const open = this.expanded(it);
    this.openItems.update((cur) => {
      const n = new Set(cur);
      n.delete(k);
      n.delete('-' + k);
      n.add(open ? '-' + k : k);
      return n;
    });
  }

  protected goGroup(id: string): void {
    const g = ADMIN_NAV.find((x) => x.id === id);
    const first = g?.items[0];
    if (!first) return;
    void this.router.navigateByUrl(this.itemUrl(first) + (first.query ? `?${new URLSearchParams(first.query)}` : ''));
    this.closedGroups.set(new Set(ADMIN_NAV.filter((x) => x.id !== id).map((x) => x.id)));
  }

  protected groupTitle(id: string): { th: string; en: string } {
    return ADMIN_NAV.find((g) => g.id === id)?.title ?? { th: '', en: '' };
  }

  protected onSearch(v: string): void {
    this.navQuery.set(v);
    this.selected.set([]);
    this.searchOpen.set(true);
  }

  /** คีย์ประจำผลลัพธ์ (path + query) ใช้เป็น value ของ ngOption */
  protected resultKey(r: FlatItem): string {
    const q = r.query ? new URLSearchParams(r.query).toString() : '';
    return `${r.path}${q ? '?' + q : ''}|${r.label.en}`;
  }

  /** เลือกผลลัพธ์จาก listbox (@angular/aria) แล้วพาไปหน้าเป้าหมาย */
  protected commit(): void {
    const r = this.results().find((x) => this.resultKey(x) === this.selected()[0]);
    this.searchOpen.set(false);
    if (r) this.go(r);
  }

  protected go(r: FlatItem): void {
    void this.router.navigate([r.path], { queryParams: r.query ?? null });
    this.navQuery.set('');
    this.selected.set([]);
    this.searchOpen.set(false);
  }

  protected closePanels(): void {
    this.drawer.set(false);
    this.sheet.set(null);
  }

  protected sheetTitle(s: 'notifications' | 'profile'): string {
    return s === 'notifications'
      ? this.i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' })
      : this.i18n.t({ th: 'โปรไฟล์', en: 'Profile' });
  }

  protected openRegister(): void {
    this.drawer.set(false);
    this.sheet.set(null);
    this.dialog.open(AdminRegisterDialog, {
      width: '480px',
      maxWidth: 'calc(100vw - 32px)',
      panelClass: 'admin-dialog-pane',
      backdropClass: 'admin-dialog-backdrop',
      autoFocus: '.reg-count',
    });
  }

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }

  private currentCode(): string | undefined {
    let r = this.router.routerState.snapshot.root;
    while (r.firstChild) r = r.firstChild;
    return r.data['code'] as string | undefined;
  }
}

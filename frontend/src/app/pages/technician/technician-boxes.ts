import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiConfig, apiError } from '../../core/api';
import { BOX_TOOLS } from '../../core/box-tools';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { TechnicianApi, type TechnicianBoxDetail, type TechnicianBoxRow } from '../../core/technician-api';
import { expiryDays, techBoxState, techExpiryText } from '../../core/technician-status';
import type { BoxStatus } from '../../core/owner-api';
import { screenUrl } from '../../screens/registry';
import { BoxSetupQr } from '../../shared/box-setup-qr';
import { BoxTest } from '../../shared/box-test';
import { Icon } from '../../shared/icon';
import { MyDataLink } from '../../shared/my-data-link';
import { PageHeader } from '../../shared/page-header';
import { QrImage } from '../../shared/qr-image';
import { seenText } from '../admin/admin-boxes';

// ช่างติดตั้ง (บทบาท technician · smmb-design.md §21) — เห็นเฉพาะตู้ที่ได้รับมอบหมาย: รหัสตู้ + บ้านเลขที่

/** ตู้ติดต่อเซิร์ฟเวอร์ในช่วงนี้ = ต่อเน็ตได้ (เกณฑ์เดียวกับเช็กลิสต์ T01) */
const ONLINE_WITHIN_MS = 20 * 60_000;

const STATUS_NOT_ONLINE: Record<Exclude<BoxStatus, 'online'>, Tr> = {
  sleeping: { th: 'พัก', en: 'Resting' },
  service_closed: { th: 'ปิดบริการ', en: 'Closed' },
  offline: { th: 'ไม่ออนไลน์', en: 'Offline' },
  unbound: { th: 'ยังไม่ผูก', en: 'Unbound' },
};

// ── T03 · ตู้ของฉัน (ตู้ที่ได้รับมอบหมาย) ───────────────────────

@Component({
  selector: 'app-technician-boxes',
  imports: [RouterLink, PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tech-ui with-tabs">
      <app-page-header [title]="i18n.t({ th: 'ตู้ของฉัน', en: 'My mailboxes' })" />

      @if (noticeDays(); as days) {
        <p class="notice" data-testid="tech-expiry" role="status">
          <app-icon name="clock" [size]="18" />
          <span>{{ i18n.t(expiryText(days)) }}</span>
        </p>
      }

      @if (boxes(); as list) {
        <nav class="list ios-group" [attr.aria-label]="i18n.t({ th: 'ตู้ที่ได้รับมอบหมาย', en: 'Assigned mailboxes' })">
          @for (b of list; track b.id) {
            <a class="row" [routerLink]="url('T04')" [queryParams]="{ id: b.id }" [attr.data-testid]="'tech-box-' + b.id">
              <span class="house-badge mono">{{ b.id }}</span>
              <span class="grow">
                <span class="tech-house">{{ b.house_no || '—' }}</span>
                <span class="sub">{{ i18n.t(state(b).sub) }}</span>
              </span>
              @if (state(b).done) {
                <span class="chip ok">{{ i18n.t({ th: 'เสร็จ', en: 'Done' }) }}</span>
              } @else {
                <app-icon class="chev" name="chevronRight" [size]="18" />
              }
            </a>
          } @empty {
            <p class="row muted">{{ i18n.t({ th: 'ยังไม่มีตู้ที่ได้รับมอบหมาย — ติดต่อแอดมิน', en: 'No mailbox assigned to you yet — ask the admin' }) }}</p>
          }
        </nav>
      } @else {
        <p class="muted" role="status">{{ failed() ? i18n.t({ th: 'โหลดรายการไม่สำเร็จ', en: 'Couldn’t load the list' }) : i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
      }
      @if (failed()) {
        <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
      }

      <p class="m-foot">{{ i18n.t({ th: 'เห็นแค่รหัสตู้และบ้านเลขที่', en: 'You only see the box ID and house number' }) }}</p>
    </div>
  `,
})
export class TechnicianBoxes {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TechnicianApi);
  protected readonly url = screenUrl;
  protected readonly state = techBoxState;
  protected readonly expiryText = techExpiryText;
  protected readonly boxes = signal<TechnicianBoxRow[] | null>(null);
  protected readonly failed = signal(false);
  protected readonly noticeDays = computed(() => {
    const list = this.boxes();
    return list ? expiryDays(list) : null;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    try {
      this.boxes.set((await this.api.boxes()).data);
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
  }
}

// ── T05 · ตั้งค่าของช่าง ───────────────────────────────────────

@Component({
  selector: 'app-technician-settings',
  imports: [RouterLink, PageHeader, Icon, MyDataLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tech-ui with-tabs">
      <app-page-header [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })" />
      <h2 class="m-section">{{ i18n.t({ th: 'การใช้งาน', en: 'Usage' }) }}</h2>
      <nav class="menu">
        <a class="menu-row" routerLink="/settings/display">
          <app-icon class="mi" name="monitor" [size]="20" />
          <span class="grow"><strong>{{ i18n.t({ th: 'การแสดงผล', en: 'Display' }) }}</strong></span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="menu-row" [routerLink]="url('A14')" [state]="{ from: 'T05' }">
          <app-icon class="mi" name="key" [size]="20" />
          <span class="grow"><strong>{{ i18n.t({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }) }}</strong></span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <app-my-data-link />
      </nav>
      <button type="button" class="link-btn" data-testid="tech-settings-signout" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
    </div>
  `,
})
export class TechnicianSettings {
  protected readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
}

// ── T04 · ตั้งค่าตู้หน้างาน ───────────────────────────────────

@Component({
  selector: 'app-technician-box',
  imports: [PageHeader, BoxSetupQr, BoxTest, QrImage, Icon],
  // ปุ่ม QR ตั้งค่าตู้และปุ่มทดสอบใช้ route ของช่าง (ตรวจสิทธิ์ตู้ที่ได้รับมอบหมายที่เซิร์ฟเวอร์)
  providers: [{ provide: BOX_TOOLS, useExisting: TechnicianApi }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tech-ui">
      <app-page-header
        [navbar]="true"
        [back]="url('T03')"
        [backLabel]="i18n.t({ th: 'ตู้ของฉัน', en: 'My mailboxes' })"
        [title]="id() ?? i18n.t({ th: 'ตั้งค่าตู้หน้างาน', en: 'On-site setup' })"
      />
      @if (box(); as b) {
        <h2 class="push-title">{{ b.id }}{{ b.house_no ? ' · ' + b.house_no : '' }}</h2>

        <ul class="list ios-group">
          <li class="row">
            <span class="grow">{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</span>
            <span class="chip" [class.ok]="online()" data-testid="tech-box-status"><span class="dot" aria-hidden="true"></span>{{ i18n.t(statusLabel()) }}</span>
          </li>
          <li class="row">
            <span class="grow">{{ i18n.t({ th: 'ติดต่อล่าสุด', en: 'Last contact' }) }}</span>
            <span class="val">{{ i18n.t(seen(b.last_seen_at)) }}</span>
          </li>
          <li class="row">
            <span class="grow">{{ i18n.t({ th: 'เฟิร์มแวร์', en: 'Firmware' }) }}</span>
            <span class="val mono" data-testid="tech-box-fw">{{ b.fw || '—' }}</span>
          </li>
        </ul>

        <div class="tech-actions">
          <button
            type="button"
            class="btn ghost big-btn"
            data-testid="tech-wifi-toggle"
            aria-controls="tech-wifi-panel"
            [attr.aria-expanded]="wifiOpen()"
            (click)="wifiOpen.set(!wifiOpen())"
          >
            <app-icon name="wifi" [size]="22" />
            {{ i18n.t({ th: 'ตั้ง Wi-Fi', en: 'Set up Wi-Fi' }) }}
          </button>
          @if (wifiOpen()) {
            <section id="tech-wifi-panel" class="card tech-panel">
              <app-box-setup-qr [boxId]="b.id" [serverUrl]="apiUrl" [singlePhone]="true" [secondary]="online()" />
            </section>
          }
          <app-box-test [boxId]="b.id" icon="camera" [secondary]="!online()" (finished)="load()" />
        </div>

        <!-- ส่วนส่งต่อเจ้าของบ้าน (ต้นแบบ T04 ย่อไว้ด้านล่าง — คง flow QR เปิดใช้ตู้เดิม) -->
        <details class="card tech-secondary" data-testid="tech-handover">
          <summary>
            <span class="grow">{{ i18n.t({ th: 'ส่งต่อเจ้าของบ้าน', en: 'Hand over to the owner' }) }}</span>
            <span class="chip" [class.ok]="b.bound"><span class="dot" aria-hidden="true"></span>{{ i18n.t(b.bound ? { th: 'ผูกแล้ว', en: 'Bound' } : { th: 'รอผูกตู้', en: 'Waiting' }) }}</span>
          </summary>
          <div class="tech-secondary-body">
            @if (b.activation; as a) {
              <figure class="activation flex flex-col items-center gap-2.5 m-0 text-center">
                <app-qr-image class="w-[min(100%,240px)] p-2.5 rounded-control bg-[var(--qr-bg)]" [text]="a.url" level="H" [label]="i18n.t({ th: 'QR เปิดใช้ตู้', en: 'Activation QR' })" />
                <figcaption>
                  <strong>{{ i18n.t({ th: 'QR เปิดใช้ตู้', en: 'Activation QR' }) }}</strong><br />
                  <span class="mono">{{ a.print_code }}</span><br />
                  <span class="muted small">{{ i18n.t({ th: 'ให้เจ้าของบ้านสมัครในแอป แล้วสแกนจากจอนี้', en: 'The owner signs up in the app, then scans this screen' }) }}</span>
                </figcaption>
              </figure>
            } @else if (b.bound) {
              <p class="notice" role="status">
                <app-icon name="check" [size]="18" />
                <span>{{ i18n.t({ th: 'ผูกกับเจ้าของบ้านแล้ว', en: 'Already bound to an owner' }) }}</span>
              </p>
            } @else {
              <p class="muted">{{ i18n.t({ th: 'ตู้นี้ไม่มี QR เปิดใช้ตู้ที่ใช้ได้ — ติดต่อแอดมิน', en: 'No usable activation QR — ask the admin' }) }}</p>
            }
          </div>
        </details>
      } @else {
        <p class="muted" role="status">{{ i18n.t(error() ?? { th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
      }
    </div>
  `,
})
export class TechnicianBox {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TechnicianApi);
  protected readonly url = screenUrl;
  protected readonly seen = seenText;
  readonly id = input<string>();
  protected readonly box = signal<TechnicianBoxDetail | null>(null);
  protected readonly error = signal<Tr | null>(null);
  protected readonly online = signal(false);
  protected readonly wifiOpen = signal(false);
  /** URL เซิร์ฟเวอร์ที่ตู้ใช้ = origin + apiBase ของเว็บนี้ (ไม่ฮาร์ดโค้ดโดเมน) */
  protected readonly apiUrl = location.origin + inject(ApiConfig).apiBase();
  protected readonly statusLabel = computed<Tr>(() => {
    const b = this.box();
    if (!b) return { th: '—', en: '—' };
    if (this.online()) return { th: 'ออนไลน์', en: 'Online' };
    if (b.status === 'sleeping') return STATUS_NOT_ONLINE.sleeping;
    if (b.status === 'service_closed') return STATUS_NOT_ONLINE.service_closed;
    return STATUS_NOT_ONLINE.offline;
  });

  constructor() {
    const timer = setInterval(() => void this.load(), 5000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      this.id();
      untracked(() => {
        this.box.set(null);
        this.error.set(null);
        this.wifiOpen.set(false);
        void this.load();
      });
    });
  }

  protected async load(): Promise<void> {
    const id = this.id();
    if (!id) {
      this.error.set({ th: 'ไม่พบตู้นี้', en: 'Box not found' });
      return;
    }
    try {
      const box = await this.api.box(id);
      if (this.id() !== id) return;
      this.box.set(box);
      this.error.set(null);
      this.online.set(box.last_seen_at !== null && Date.now() - Date.parse(box.last_seen_at) <= ONLINE_WITHIN_MS);
    } catch (err) {
      if (apiError(err).status === 404) {
        // ถูกถอน / ครบ 7 วัน — ซ่อนข้อมูลตู้และ QR ที่ค้างบนจอ
        this.box.set(null);
        this.error.set({ th: 'ไม่พบตู้นี้ หรือหมดสิทธิ์ดูแล้ว — ติดต่อแอดมิน', en: 'Box not found, or your access ended — ask the admin' });
      } else if (!this.box()) {
        // เน็ตหลุด (เช่น ต่อ Wi-Fi ของตู้อยู่) — คงข้อมูลเดิมไว้
        this.error.set({ th: 'โหลดข้อมูลตู้ไม่สำเร็จ กำลังลองใหม่…', en: 'Couldn’t load the box — retrying…' });
      }
    }
  }
}

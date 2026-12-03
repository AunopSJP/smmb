import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiConfig, apiError } from '../../core/api';
import { BOX_TOOLS } from '../../core/box-tools';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { TechnicianApi, type TechnicianBoxDetail, type TechnicianBoxRow } from '../../core/technician-api';
import { fmtWhen } from '../../core/time';
import { screenUrl } from '../../screens/registry';
import { BoxSetupQr } from '../../shared/box-setup-qr';
import { BoxTest } from '../../shared/box-test';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { QrImage } from '../../shared/qr-image';
import { seenText } from '../admin/admin-boxes';

// ช่างติดตั้ง (บทบาท technician · smmb-design.md §21) — เห็นเฉพาะตู้ที่ได้รับมอบหมาย: รหัสตู้ + บ้านเลขที่

/** ตู้ติดต่อเซิร์ฟเวอร์ในช่วงนี้ = ต่อเน็ตได้ (เกณฑ์เดียวกับเช็กลิสต์ T01) */
const ONLINE_WITHIN_MS = 20 * 60_000;

const houseText = (houseNo: string | null): Tr =>
  houseNo ? { th: `บ้านเลขที่ ${houseNo}`, en: `House ${houseNo}` } : { th: 'ยังไม่ผูกบ้าน', en: 'Not bound to a house' };

// ── T03 · ตู้ที่ได้รับมอบหมาย ─────────────────────────────────

@Component({
  selector: 'app-technician-boxes',
  imports: [RouterLink, PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'ช่างติดตั้ง', en: 'Installer' })" [title]="i18n.t({ th: 'ตู้ของฉัน', en: 'My mailboxes' })" />
    <div class="stack">
      @if (boxes(); as list) {
        <nav class="list">
          @for (b of list; track b.id) {
            <a class="row" [routerLink]="url('T04')" [queryParams]="{ id: b.id }">
              <span class="icon-bubble"><app-icon name="box" [size]="20" /></span>
              <span class="grow">
                <strong>{{ b.id }}</strong>
                <span class="small block">{{ i18n.t(house(b.house_no)) }}</span>
                <span class="muted small block">{{ i18n.t({ th: 'ดูได้ถึง ', en: 'Access until ' }) }}{{ when(b.assigned_until) }}</span>
              </span>
              <app-icon name="chevronRight" [size]="18" />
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

      <nav class="list">
        <a class="menu-row" routerLink="/settings/display"><app-icon name="sun" [size]="20" /><span class="grow">{{ i18n.t({ th: 'การแสดงผล', en: 'Display' }) }}</span></a>
        <a class="menu-row" [routerLink]="url('A14')"><app-icon name="user" [size]="20" /><span class="grow">{{ i18n.t({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }) }}</span></a>
        <a class="menu-row" routerLink="/settings/my-data"><app-icon name="list" [size]="20" /><span class="grow">{{ i18n.t({ th: 'บัญชีและความเป็นส่วนตัว', en: 'Account and privacy' }) }}</span></a>
        <button type="button" class="menu-row" (click)="signout()"><app-icon name="signout" [size]="20" /><span class="grow">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</span></button>
      </nav>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
      min-inline-size: 0;
      text-align: start;
    }
    .block {
      display: block;
    }
  `,
})
export class TechnicianBoxes {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TechnicianApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  protected readonly house = houseText;
  protected readonly boxes = signal<TechnicianBoxRow[] | null>(null);
  protected readonly failed = signal(false);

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

  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
}

// ── T04 · ตั้งค่าตู้หน้างาน ───────────────────────────────────

@Component({
  selector: 'app-technician-box',
  imports: [PageHeader, BoxSetupQr, BoxTest, QrImage],
  // ปุ่ม QR ตั้งค่าตู้และปุ่มทดสอบใช้ route ของช่าง (ตรวจสิทธิ์ตู้ที่ได้รับมอบหมายที่เซิร์ฟเวอร์)
  providers: [{ provide: BOX_TOOLS, useExisting: TechnicianApi }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'ช่างติดตั้ง', en: 'Installer' })" [title]="id() ?? ''" [back]="url('T03')" />
    @if (box(); as b) {
      <div class="stack">
        <p class="status" [class.ok]="online()" role="status">
          <strong>{{ i18n.t(house(b.house_no)) }}</strong><br />
          {{ online() ? i18n.t({ th: 'ตู้เชื่อมต่ออินเทอร์เน็ตแล้ว', en: 'Box is online' }) : i18n.t({ th: 'ตู้ยังไม่เชื่อมต่ออินเทอร์เน็ต', en: 'The box is not online yet' }) }}
          · {{ i18n.t(seen(b.last_seen_at)) }}
        </p>

        <h2 class="section-title">{{ i18n.t({ th: '1 · ตั้ง Wi-Fi ให้ตู้', en: '1 · Set up the box Wi-Fi' }) }}</h2>
        <section class="card">
          <app-box-setup-qr [boxId]="b.id" [serverUrl]="apiUrl" [singlePhone]="true" />
        </section>

        <h2 class="section-title">{{ i18n.t({ th: '2 · ทดสอบปลุกตู้และกล้อง', en: '2 · Test wake and camera' }) }}</h2>
        <app-box-test [boxId]="b.id" (finished)="load()" />

        <h2 class="section-title">{{ i18n.t({ th: '3 · เจ้าของบ้านผูกตู้', en: '3 · The owner binds the box' }) }}</h2>
        @if (b.activation; as a) {
          <figure class="card activation">
            <app-qr-image [text]="a.url" level="H" [label]="i18n.t({ th: 'QR เปิดใช้ตู้', en: 'Activation QR' })" />
            <figcaption>
              <strong>{{ i18n.t({ th: 'QR เปิดใช้ตู้', en: 'Activation QR' }) }}</strong><br />
              {{ a.print_code }}<br />
              <span class="muted small">{{ i18n.t({ th: 'ให้เจ้าของบ้านสมัครในแอป แล้วสแกนจากจอนี้', en: 'The owner signs up in the app, then scans this screen' }) }}</span>
            </figcaption>
          </figure>
        } @else if (b.bound) {
          <p class="status ok" role="status">{{ i18n.t({ th: 'ผูกกับเจ้าของบ้านแล้ว', en: 'Already bound to an owner' }) }}</p>
        } @else {
          <p class="muted">{{ i18n.t({ th: 'ตู้นี้ไม่มี QR เปิดใช้ตู้ที่ใช้ได้ — ติดต่อแอดมิน', en: 'No usable activation QR — ask the admin' }) }}</p>
        }
      </div>
    } @else {
      <p class="muted" role="status">{{ i18n.t(error() ?? { th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
    }
  `,
  styles: `
    .status {
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      background: var(--icon-bg);
      color: var(--text-muted);
    }
    .status.ok {
      background: var(--ok-bg);
      color: var(--ok);
    }
    .activation {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      margin: 0;
      text-align: center;
    }
    .activation app-qr-image {
      inline-size: min(100%, 260px);
      padding: 10px;
      border-radius: var(--radius-sm);
      background: var(--qr-bg);
    }
  `,
})
export class TechnicianBox {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TechnicianApi);
  protected readonly url = screenUrl;
  protected readonly house = houseText;
  protected readonly seen = seenText;
  readonly id = input<string>();
  protected readonly box = signal<TechnicianBoxDetail | null>(null);
  protected readonly error = signal<Tr | null>(null);
  protected readonly online = signal(false);
  /** URL เซิร์ฟเวอร์ที่ตู้ใช้ = origin + apiBase ของเว็บนี้ (ไม่ฮาร์ดโค้ดโดเมน) */
  protected readonly apiUrl = location.origin + inject(ApiConfig).apiBase();

  constructor() {
    const timer = setInterval(() => void this.load(), 5000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      this.id();
      untracked(() => {
        this.box.set(null);
        this.error.set(null);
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

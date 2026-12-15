import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AdminApi, type AdminBoxDetail, type AdminBoxRow } from '../../core/admin-api';
import { ApiConfig } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { minutesAgo } from '../../core/owner-api';
import { fmtMonthDay } from '../../core/time';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { BoxSetupQr } from '../../shared/box-setup-qr';
import { BoxTest } from '../../shared/box-test';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { QrScanner } from '../../shared/qr-scanner';
import { seenText } from './admin-boxes';

// งานช่างหน้างาน — ใช้บัญชีแอดมิน (api.md §10) · หน้าจอแบบมือถือตามต้นแบบ ui-direction-v1 หมวด tech
// T01–T02-c เป็น route ของแอดมินแต่ใช้ phoneLayout (ไม่มีกรอบ Marlow) · ข้อมูลจริงของตู้ (GET /admin/boxes/:id)

/** ตู้ติดต่อเซิร์ฟเวอร์ในช่วงนี้ = ต่อเน็ตได้ (boot / report / long-poll) */
const ONLINE_WITHIN_MIN = 20;

/** ชื่อ Wi-Fi ที่ตู้ปล่อยตอนตั้งค่า — 6 ตัวท้ายของรหัสตู้ (เฟิร์มแวร์ใช้รูปแบบเดียวกัน · โปรโตคอล §8) */
export const apName = (boxId: string) => `MAILBOX-${boxId.replace(/\D/g, '').slice(-6).padStart(6, '0')}`;

interface TechCheck {
  key: string;
  title: Tr;
  sub: Tr | null;
  done: boolean;
  action?: 'test' | 'scan';
}

// ── T01 · เช็กลิสต์ติดตั้ง ───────────────────────────────────

@Component({
  selector: 'app-tech-checklist',
  imports: [RouterLink, PageHeader, BoxTest, BoxSetupQr, QrScanner, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tech-ui">
      <app-page-header
        [navbar]="true"
        [back]="backUrl()"
        [backLabel]="i18n.t(backLabel())"
        [title]="id() ?? i18n.t({ th: 'เช็กลิสต์ติดตั้ง', en: 'Install checklist' })"
      />

      @if (!id()) {
        <h2 class="push-title">{{ i18n.t({ th: 'เลือกตู้ที่จะติดตั้ง', en: 'Pick a box to install' }) }}</h2>
        <p class="push-desc">{{ i18n.t({ th: 'ตู้ที่ยังไม่ผูกเจ้าของ', en: 'Boxes not yet bound to an owner' }) }}</p>
        <nav class="list ios-group" [attr.aria-label]="i18n.t({ th: 'ตู้ที่ยังไม่ผูกเจ้าของ', en: 'Unbound boxes' })">
          @for (b of freeBoxes(); track b.id) {
            <a class="row" [routerLink]="url('T01')" [queryParams]="{ id: b.id, from: from() }">
              <span class="house-badge mono">{{ b.id }}</span>
              <span class="grow">
                <span class="sub">{{ i18n.t(seen(b.last_seen_at)) }}</span>
              </span>
              <app-icon class="chev" name="chevronRight" [size]="18" />
            </a>
          } @empty {
            <p class="row muted">{{ i18n.t({ th: 'ไม่มีตู้ว่าง — ลงทะเบียนตู้ใหม่ที่หน้า "ตู้"', en: 'No free boxes — register one on the Boxes page' }) }}</p>
          }
        </nav>
        <a class="btn ghost big-btn" [routerLink]="url('D03')">{{ i18n.t({ th: 'ไปหน้าตู้ทั้งหมด', en: 'All boxes' }) }}</a>
      } @else if (box(); as b) {
        <h2 class="push-title">{{ i18n.t({ th: 'ติดตั้งตู้ ', en: 'Install ' }) }}{{ b.id }}</h2>
        <p class="push-desc">{{ i18n.t({ th: 'เช็กลิสต์เดินเองจากสถานะตู้จริง', en: 'The checklist follows the real box state' }) }}</p>

        @if (online() && rssi() !== null && rssi()! < -80) {
          <p class="notice warn">
            <app-icon name="info" [size]="18" />
            <span>{{ i18n.t({ th: 'สัญญาณ Wi-Fi อ่อน — ย้ายจุดติดตั้ง หรือเพิ่มตัวขยายสัญญาณ', en: 'Weak Wi-Fi — move the box or add an extender' }) }}</span>
          </p>
        }

        <ul class="list ios-group" data-testid="tech-checklist">
          @for (c of checks(); track c.key) {
            <li class="row">
              <span class="status-ico" [class.done]="c.done" [class.todo]="!c.done" aria-hidden="true">
                @if (c.done) {
                  <app-icon name="check" [size]="13" />
                }
              </span>
              <span class="grow">
                <span class="tech-check-title">{{ i18n.t(c.title) }}</span>
                @if (c.sub; as s) {
                  <span class="sub">{{ i18n.t(s) }}</span>
                }
              </span>
              @if (c.action === 'test') {
                <button
                  type="button"
                  class="btn inline"
                  data-testid="tech-test-toggle"
                  aria-controls="tech-test-panel"
                  [attr.aria-expanded]="testOpen()"
                  (click)="testOpen.set(!testOpen())"
                >
                  {{ i18n.t({ th: 'ทดสอบ', en: 'Test' }) }}
                </button>
              } @else if (c.action === 'scan') {
                <button
                  type="button"
                  class="btn inline"
                  data-testid="tech-scan-toggle"
                  aria-controls="tech-scan-panel"
                  [attr.aria-expanded]="scanOpen()"
                  (click)="scanOpen.set(!scanOpen())"
                >
                  {{ i18n.t({ th: 'สแกน', en: 'Scan' }) }}
                </button>
              }
            </li>
          }
        </ul>

        @if (testOpen()) {
          <section id="tech-test-panel" class="card tech-panel" data-testid="tech-test-panel">
            <app-box-test [boxId]="b.id" icon="camera" (finished)="wakeDone($event.status === 'passed')" />
            <p class="muted small">{{ i18n.t({ th: 'ไม่ผ่าน: ตรวจสอบเลนส์ / ระยะ 15–30 ซม. / แสง', en: 'Failing: check the lens / 15–30 cm / light' }) }}</p>
          </section>
        }

        @if (scanOpen()) {
          <section id="tech-scan-panel" class="card tech-panel" data-testid="tech-scan-panel">
            @if (scanning(); as which) {
              <app-qr-scanner class="scanner tech-scanner" (scanned)="onScan(which, $event.text)" (failed)="scanning.set(null)" />
              <button type="button" class="btn secondary" (click)="scanning.set(null)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
            } @else {
              <div class="two">
                <button type="button" class="btn" [class.ok-btn]="scanned().front" data-testid="tech-scan-front" (click)="scanning.set('front')">
                  {{ scanned().front ? '✓ ' : '' }}{{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan front QR' }) }}
                </button>
                <button type="button" class="btn secondary" [class.ok-btn]="scanned().backup" data-testid="tech-scan-backup" (click)="scanning.set('backup')">
                  {{ scanned().backup ? '✓ ' : '' }}{{ i18n.t({ th: 'สแกน QR สำรอง', en: 'Scan backup QR' }) }}
                </button>
              </div>
              @if (scanError(); as e) {
                <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
              }
            }
          </section>
        }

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
            {{ i18n.t({ th: 'ตั้ง Wi-Fi ของตู้', en: 'Set up box Wi-Fi' }) }}
          </button>
          @if (wifiOpen()) {
            <section id="tech-wifi-panel" class="card tech-panel" data-testid="tech-wifi-panel">
              <app-box-setup-qr [boxId]="b.id" [serverUrl]="apiUrl" [singlePhone]="true" [secondary]="online()" />
              <div class="tech-panel-links">
                <a class="link-btn" [routerLink]="url('T02')" [queryParams]="{ id: b.id, from: from() }">{{ i18n.t({ th: 'ดูหน้าตาหน้าตั้งค่าในตู้ (ตัวอย่าง)', en: 'Preview the setup page served by the box' }) }}</a>
                <a class="link-btn" [routerLink]="url('T02-c')" [queryParams]="{ id: b.id, from: from() }">{{ i18n.t({ th: 'ตู้เชื่อมต่อไม่ได้?', en: 'The box won’t connect?' }) }}</a>
              </div>
            </section>
          }
          <a class="btn ghost big-btn" data-testid="tech-sound-link" [routerLink]="url('T02-b')" [queryParams]="{ id: b.id, from: from() }">
            <app-icon name="volume" [size]="22" />
            {{ i18n.t({ th: 'ฟังเสียงปี๊บที่ตู้', en: 'Listen to the box beeps' }) }}
          </a>
        </div>

        @if (b.bound) {
          <p class="notice" role="status">
            <app-icon name="check" [size]="18" />
            <span>{{ i18n.t({ th: 'ติดตั้งเสร็จ · ผูกกับบ้าน ', en: 'Installed · bound to house ' }) }}{{ b.house_no }}</span>
          </p>
          <a class="link-btn" [routerLink]="url('D04')" [queryParams]="{ id: b.id }">{{ i18n.t({ th: 'ดูรายละเอียดตู้', en: 'Box details' }) }}</a>
          <p class="m-foot">{{ i18n.t({ th: 'ต่อไป: หัวหน้าหน่วยงานเพิ่มบ้านนี้เข้าโซน ตู้จึงจะมีเวลาตรวจ', en: 'Next: an agency head adds this house to a zone so the box gets patrol hours' }) }}</p>
        }
      } @else {
        <p class="muted" role="status">{{ notFound() ? i18n.t({ th: 'ไม่พบตู้นี้', en: 'Box not found' }) : i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
      }
    </div>
  `,
})
export class TechChecklist {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  protected readonly url = screenUrl;
  protected readonly seen = seenText;
  readonly id = input<string>();
  readonly from = input<string>();
  protected readonly backLabel = computed<Tr>(() =>
    this.from() === 'D04' && this.id()
      ? { th: 'ตู้', en: 'Box' }
      : { th: 'ภาพรวม', en: 'Overview' },
  );
  protected readonly backUrl = computed(() => {
    if (this.from() !== 'D04' || !this.id()) return screenUrl('D01');
    return `${screenUrl('D04')}?id=${encodeURIComponent(this.id()!)}`;
  });

  protected readonly box = signal<AdminBoxDetail | null>(null);
  protected readonly notFound = signal(false);
  protected readonly freeBoxes = signal<AdminBoxRow[]>([]);
  protected readonly scanning = signal<'front' | 'backup' | null>(null);
  protected readonly scanned = signal({ front: false, backup: false });
  protected readonly scanError = signal<Tr | null>(null);
  protected readonly wakeOk = signal(false);
  protected readonly testOpen = signal(false);
  protected readonly scanOpen = signal(false);
  protected readonly wifiOpen = signal(false);

  /** URL เซิร์ฟเวอร์ที่ตู้ใช้ = origin + apiBase ของเว็บนี้ (ไม่ฮาร์ดโค้ดโดเมน) */
  protected readonly apiUrl = location.origin + inject(ApiConfig).apiBase();
  protected readonly online = computed(() => {
    const m = minutesAgo(this.box()?.last_seen_at ?? null);
    return m !== null && m <= ONLINE_WITHIN_MIN;
  });
  /** สัญญาณ Wi-Fi จากรายงานล่าสุดที่มี rssi */
  protected readonly rssi = computed(() => {
    const r = this.box()?.reports.find((x) => typeof x.body['rssi'] === 'number');
    return r ? (r.body['rssi'] as number) : null;
  });
  protected readonly activateCode = computed(() => this.box()?.qr.find((q) => q.slot === 'activate')?.print_code ?? '-');

  /** เช็กลิสต์ 6 ข้อ — คิดจากสถานะตู้จริงเท่าที่มี (รหัสลับ/QR/ทดสอบบางส่วนเป็นสถานะ session ของหน้านี้) */
  protected readonly checks = computed<TechCheck[]>(() => {
    const b = this.box();
    if (!b) return [];
    const lang = this.i18n.lang();
    const connected = b.last_seen_at !== null;
    const seen = seenText(b.last_seen_at);
    const s = this.scanned();
    const scannedCount = Number(s.front) + Number(s.backup);
    const date = fmtMonthDay(b.registered_at, lang);
    return [
      {
        key: 'registered',
        title: { th: 'ลงทะเบียนตู้', en: 'Box registered' },
        sub: { th: date, en: date },
        done: true,
      },
      {
        key: 'secret',
        title: { th: 'เขียนรหัสลับลงบอร์ด', en: 'Write the device secret to the board' },
        sub: null,
        done: connected,
      },
      {
        key: 'wifi',
        title: { th: 'ตู้ต่อ Wi-Fi ได้', en: 'Box joined Wi-Fi' },
        sub: connected
          ? { th: `ติดต่อล่าสุด ${seen.th}`, en: `Last contact ${seen.en}` }
          : seen,
        done: connected,
      },
      {
        key: 'test',
        title: { th: 'ทดสอบปลุกตู้ + กล้อง', en: 'Test wake + camera' },
        sub: null,
        done: this.wakeOk(),
        action: this.wakeOk() ? undefined : 'test',
      },
      {
        key: 'qr',
        title: { th: 'ติด QR หน้าตู้ + เก็บ QR สำรองไว้ในตู้', en: 'Attach the front QR + keep the backup QR inside' },
        sub: scannedCount > 0 && scannedCount < 2
          ? { th: `สแกนแล้ว ${scannedCount}/2`, en: `Scanned ${scannedCount}/2` }
          : null,
        done: s.front && s.backup,
        action: s.front && s.backup ? undefined : 'scan',
      },
      {
        key: 'bound',
        title: { th: 'เจ้าของบ้านผูกตู้', en: 'The owner binds the box' },
        sub: b.bound
          ? { th: `ผูกกับบ้าน ${b.house_no ?? '—'}`, en: `Bound to house ${b.house_no ?? '—'}` }
          : { th: `รหัสใต้ QR: ${this.activateCode()}`, en: `Code under the QR: ${this.activateCode()}` },
        done: b.bound,
      },
    ];
  });

  constructor() {
    const timer = setInterval(() => void this.load(), 3000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
    effect(() => {
      const id = this.id();
      untracked(() => {
        this.box.set(null);
        this.notFound.set(false);
        this.scanned.set({ front: false, backup: false });
        this.wakeOk.set(false);
        this.scanning.set(null);
        this.testOpen.set(false);
        this.scanOpen.set(false);
        this.wifiOpen.set(false);
        void this.load();
      });
      if (!id) void this.api.boxes().then((r) => this.freeBoxes.set(r.data.filter((b) => !b.bound)));
    });
  }

  private async load(): Promise<void> {
    const id = this.id();
    if (!id) return;
    try {
      this.box.set(await this.api.box(id));
    } catch {
      if (!this.box()) this.notFound.set(true);
    }
  }

  /** QR ที่สแกนต้องเป็นลิงก์ของช่องนั้นของตู้นี้ (เทียบกับ url ที่เซิร์ฟเวอร์ออกให้) */
  protected onScan(which: 'front' | 'backup', text: string): void {
    this.scanning.set(null);
    const b = this.box();
    const slot = which === 'front' ? 1 : 2;
    const mine = b?.qr.find((q) => q.slot === slot && q.status === 'active');
    if (mine && text.trim() === mine.url) {
      this.scanError.set(null);
      this.scanned.update((s) => ({ ...s, [which]: true }));
      this.toast.show(which === 'front' ? { th: 'QR หน้าตู้ถูกต้อง', en: 'Front QR OK' } : { th: 'QR สำรองถูกต้อง', en: 'Backup QR OK' });
      return;
    }
    const other = b?.qr.find((q) => q.url === text.trim());
    this.scanError.set(
      other
        ? { th: 'เป็น QR ของตู้นี้แต่คนละช่อง — ตรวจสอบว่าติดใบถูกตำแหน่ง', en: 'This box’s QR but the wrong slot — check which sticker went where' }
        : { th: 'ไม่ใช่ QR ของตู้นี้ — ตรวจสอบว่าหยิบชุดสติกเกอร์ถูกตู้', en: 'Not this box’s QR — check you used the right sticker set' },
    );
  }

  protected wakeDone(ok: boolean): void {
    if (ok) {
      this.wakeOk.set(true);
      this.toast.show({ th: 'ตู้ตื่นและอ่าน QR ได้', en: 'The box woke and read the QR' });
    }
  }
}

// ── T02 · หน้าตั้ง Wi-Fi ของตู้ (หน้านี้มาจากตู้ — เฟิร์มแวร์ทำ) ───────

@Component({
  selector: 'app-tech-wifi',
  imports: [PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tech-ui">
      <app-page-header
        [navbar]="true"
        [back]="back()"
        [backLabel]="i18n.t({ th: 'เช็กลิสต์', en: 'Checklist' })"
        [title]="i18n.t({ th: 'ตั้ง Wi-Fi', en: 'Wi-Fi setup' })"
      />
      <p class="notice">
        <app-icon name="info" [size]="18" />
        <span>{{ i18n.t({ th: 'ต่อมือถือกับ ', en: 'Connect your phone to ' }) }}<b class="mono">{{ ap() }}</b>{{ i18n.t({ th: ' ก่อน หน้านี้คือหน้าที่ตู้เปิดให้', en: ' first — this is the page the box serves' }) }}</span>
      </p>
      <p class="m-foot">{{ i18n.t({ th: 'ตัวอย่างหน้าที่ตู้แสดงเอง (192.168.4.1) — ทีมฮาร์ดแวร์ทำในเฟิร์มแวร์ ไม่ใช่หน้าเชื่อมต่อจริงในแอปนี้', en: 'Preview of the page served by the box (192.168.4.1) — built in firmware, not a live connection in this app' }) }}</p>
      <form class="tech-form" (submit)="$event.preventDefault(); connect()">
        <h2 class="m-section" id="tech-wifi-pick">{{ i18n.t({ th: 'เลือก Wi-Fi', en: 'Pick Wi-Fi' }) }}</h2>
        <fieldset class="tech-nets" aria-labelledby="tech-wifi-pick">
          <legend class="sr-only">{{ i18n.t({ th: 'เลือก Wi-Fi', en: 'Pick Wi-Fi' }) }}</legend>
          <div class="list ios-group">
            @for (n of networks; track n.ssid) {
              <label class="row wifi-row" [class.off]="!n.ok">
                <input type="radio" name="ssid" [value]="n.ssid" [disabled]="!n.ok" [checked]="ssid() === n.ssid" (change)="ssid.set(n.ssid)" />
                <span class="grow">
                  <strong>{{ n.ssid }}</strong>
                  @if (ssid() === n.ssid) {
                    <span class="sub">{{ i18n.t({ th: 'แนะนำ · ตู้ใช้ได้เฉพาะ 2.4 GHz', en: 'Recommended · the box supports 2.4 GHz only' }) }}</span>
                  }
                  @if (!n.ok) {
                    <span class="sub">{{ i18n.t({ th: '5 GHz · ตู้ใช้ไม่ได้', en: '5 GHz · not supported by the box' }) }}</span>
                  }
                </span>
                @if (ssid() === n.ssid) {
                  <app-icon class="wifi-mark" name="check" [size]="18" />
                } @else {
                  <app-icon class="wifi-mark" name="lock" [size]="16" />
                }
                <span class="bars" aria-hidden="true">
                  <i [class.off]="!n.bars[0]"></i>
                  <i [class.off]="!n.bars[1]"></i>
                  <i [class.off]="!n.bars[2]"></i>
                </span>
              </label>
            }
          </div>
        </fieldset>
        <label class="fld" for="tech-wifi-password">
          <span class="fl">{{ i18n.t({ th: 'รหัส Wi-Fi', en: 'Wi-Fi password' }) }}</span>
          <span class="inp">
            <input
              id="tech-wifi-password"
              data-testid="tech-wifi-password"
              autocomplete="off"
              [type]="showPassword() ? 'text' : 'password'"
              [value]="password()"
              (input)="password.set($any($event.target).value)"
            />
            <button
              type="button"
              class="eye"
              data-testid="tech-wifi-eye"
              [attr.aria-label]="i18n.t(showPassword() ? { th: 'ซ่อนรหัสผ่าน', en: 'Hide password' } : { th: 'แสดงรหัสผ่าน', en: 'Show password' })"
              (click)="showPassword.set(!showPassword())"
            >
              <app-icon [name]="showPassword() ? 'eyeOff' : 'eye'" [size]="20" />
            </button>
          </span>
        </label>
        <p class="muted small">{{ i18n.t({ th: 'ตู้ลองต่อ → ได้: ปี๊บ 1 ครั้ง ปิดสัญญาณ ' + ap() + ' แล้วติดต่อเซิร์ฟเวอร์ · ไม่ได้: ติ๊ด 1 · เว้น · ติ๊ด 2 แล้วกลับมาหน้านี้', en: 'The box tries → success: 1 beep, ' + ap() + ' disappears, it calls the server · failure: 1 tick · pause · 2 ticks, back to this page' }) }}</p>
        <div class="tech-bottom">
          <button type="submit" class="btn big-btn" data-testid="tech-wifi-connect" [disabled]="!ssid() || !password()">{{ i18n.t({ th: 'เชื่อมต่อ', en: 'Connect' }) }}</button>
        </div>
      </form>
    </div>
  `,
})
export class TechWifi {
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  readonly id = input<string>();
  readonly from = input<string>();
  protected readonly ap = computed(() => apName(this.id() ?? 'BX-000000'));
  protected readonly networks = [
    { ssid: 'HOME_5G', ok: false, bars: [true, true, true] },
    { ssid: 'HOME_2.4G', ok: true, bars: [true, true, false] },
  ];
  protected readonly ssid = signal<string | null>('HOME_2.4G');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly back = computed(() => {
    const params = new URLSearchParams();
    if (this.id()) params.set('id', this.id()!);
    if (this.from()) params.set('from', this.from()!);
    const query = params.toString();
    return `${screenUrl('T01')}${query ? `?${query}` : ''}`;
  });

  protected connect(): void {
    if (!this.ssid() || !this.password()) return;
    void this.router.navigateByUrl(this.back());
  }
}

// ── T02-b · เสียงจากตู้ (แทนไฟสถานะ — ตู้ใช้ Buzzer) ─────────────────

const TONES: { count: Tr; meaning: Tr; pass?: boolean }[] = [
  { count: { th: 'ติ๊ด 1', en: '1 tick' }, meaning: { th: 'ได้งาน กล้องพร้อม', en: 'Got the job, camera ready' } },
  { count: { th: 'ติ๊ด 2', en: '2 ticks' }, meaning: { th: 'ผ่าน (หลังปิดกล้อง)', en: 'Passed (after the camera closes)' }, pass: true },
  { count: { th: 'ติ๊ด 3', en: '3 ticks' }, meaning: { th: 'เข้าโหมดตั้ง Wi-Fi', en: 'Entered Wi-Fi setup mode' } },
  { count: { th: 'ติ๊ด 4', en: '4 ticks' }, meaning: { th: 'สแกนไม่ผ่าน / หมดเวลา', en: 'Scan failed / timed out' } },
  { count: { th: 'ติ๊ด 1 · เว้น · ติ๊ด 2', en: '1 tick · pause · 2 ticks' }, meaning: { th: 'ต่อเซิร์ฟเวอร์ไม่ได้', en: 'Could not reach the server' } },
];

@Component({
  selector: 'app-tech-lights',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, PageHeader],
  template: `
    <div class="tech-ui">
      <app-page-header
        [navbar]="true"
        [back]="back()"
        [backLabel]="i18n.t({ th: 'เช็กลิสต์', en: 'Checklist' })"
        [title]="i18n.t({ th: 'เสียงจากตู้', en: 'Box sounds' })"
      />
      <h2 class="m-section">{{ i18n.t({ th: 'ฟังเสียงจากตู้', en: 'Listen to the box' }) }}</h2>
      <ul class="list ios-group" data-testid="tech-tones">
        @for (t of tones; track $index) {
          <li class="row">
            <span class="ico" aria-hidden="true"><app-icon name="volume" [size]="16" /></span>
            <span class="grow">
              <strong>{{ i18n.t(t.count) }}</strong>
              <span class="sub">{{ i18n.t(t.meaning) }}</span>
            </span>
            @if (t.pass) {
              <app-icon class="chev" name="check" [size]="18" />
            }
          </li>
        }
      </ul>
      <p class="m-foot">{{ i18n.t({ th: 'รูปแบบเสียงตามโปรโตคอล §2.5 (ข้อเสนอ)', en: 'Sound patterns follow protocol §2.5 (proposal)' }) }}</p>
      <a class="link-btn" [routerLink]="url('T02-c')" [queryParams]="{ id: id(), from: from() }">{{ i18n.t({ th: 'ตู้เชื่อมต่อไม่ได้?', en: 'The box won’t connect?' }) }}</a>
    </div>
  `,
})
export class TechLights {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly tones = TONES;
  readonly id = input<string>();
  readonly from = input<string>();
  protected readonly back = computed(() => {
    const params = new URLSearchParams();
    if (this.id()) params.set('id', this.id()!);
    if (this.from()) params.set('from', this.from()!);
    const query = params.toString();
    return `${screenUrl('T01')}${query ? `?${query}` : ''}`;
  });
}

// ── T02-c · ตู้ต่อ Wi-Fi ไม่ได้ ──────────────────────────────

@Component({
  selector: 'app-tech-wifi-failed',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tech-ui tech-full">
      <span class="big-ico" aria-hidden="true"><app-icon name="wifi-off" [size]="44" /></span>
      <h1 class="tech-full-title">{{ i18n.t({ th: 'ตู้ต่อ Wi-Fi ไม่ได้', en: 'The box could not join Wi-Fi' }) }}</h1>
      <ul class="list ios-group tech-checks">
        @for (c of checks; track c.th) {
          <li class="row"><span class="grow">{{ i18n.t(c) }}</span></li>
        }
      </ul>
      <details class="tech-more">
        <summary>{{ i18n.t({ th: 'ตรวจสอบเพิ่มเติม', en: 'More checks' }) }}</summary>
        <p class="m-foot">{{ i18n.t({ th: 'ต่อ Wi-Fi ได้แต่ไม่ขึ้น "ออนไลน์": ตรวจว่ารหัสตู้/รหัสลับในบอร์ดตรงกับหลังบ้านไหม (ดู "คำขอที่ลายเซ็นไม่ผ่าน" ในหน้ารายละเอียดตู้)', en: 'Wi-Fi works but it never shows “online”: check that the box ID/secret on the board matches admin (see “Rejected box requests” on the box page)' }) }}</p>
        <p class="m-foot">{{ i18n.t({ th: 'ยังไม่ได้: แจ้งทีมฮาร์ดแวร์', en: 'Still failing: tell the hardware team' }) }}</p>
        <p class="m-foot">{{ i18n.t({ th: 'ต่อไม่ได้ ตู้จะกลับเข้าโหมดตั้งค่าเอง — ต่อ Wi-Fi ของตู้ใหม่อีกครั้ง', en: 'After a failure the box returns to setup mode — join its Wi-Fi again' }) }}</p>
        @if (id()) {
          <a class="link-btn" [routerLink]="url('D04')" [queryParams]="{ id: id() }">{{ i18n.t({ th: 'ดูรายละเอียดตู้', en: 'Box details' }) }}</a>
        }
      </details>
      <div class="grow"></div>
      <div class="tech-full-actions">
        <a class="btn big-btn" data-testid="tech-wifi-retry" [routerLink]="url('T02')" [queryParams]="{ id: id(), from: from() }">{{ i18n.t({ th: 'ลองใหม่', en: 'Try again' }) }}</a>
        <a class="link-btn" [routerLink]="url('T01')" [queryParams]="{ id: id(), from: from() }">{{ i18n.t({ th: 'กลับเช็กลิสต์', en: 'Back to checklist' }) }}</a>
      </div>
    </div>
  `,
})
export class TechWifiFailed {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  readonly id = input<string>();
  readonly from = input<string>();
  protected readonly checks: Tr[] = [
    { th: 'รหัส Wi-Fi ถูกไหม', en: 'Is the Wi-Fi password right?' },
    { th: 'ใช้คลื่น 2.4 GHz หรือเปล่า', en: 'Is it on the 2.4 GHz band?' },
    { th: 'ตู้อยู่ไกลเราเตอร์เกินไปไหม', en: 'Is the box too far from the router?' },
  ];
}

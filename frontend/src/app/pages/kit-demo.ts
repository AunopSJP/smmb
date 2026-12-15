import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DisplaySettings, type Theme } from '../core/display-settings';
import { I18n, type Tr } from '../core/i18n';
import { Confirm, ConfirmDialog } from '../shared/confirm-dialog';
import { EmptyState } from '../shared/state-view';
import { Icon, type IconName } from '../shared/icon';
import { ResultView } from '../shared/result-view';

/** ตัวอย่างชิ้นส่วนกลาง (B3) — เปิดได้เฉพาะ devTools · ใช้ตรวจทั้ง 2 ธีมก่อนรี UI */
@Component({
  selector: 'app-kit-demo',
  imports: [Icon, EmptyState, ResultView, ConfirmDialog],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="mx-auto flex w-full max-w-[760px] flex-col gap-5 p-5 pb-16">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="page-context">{{ i18n.t({ th: 'ชิ้นส่วนกลาง · B3', en: 'Shared kit · B3' }) }}</p>
          <h1 class="page-title">{{ i18n.t({ th: 'UI kit', en: 'UI kit' }) }}</h1>
        </div>
        <div class="segmented" role="group" [attr.aria-label]="i18n.t({ th: 'ธีม', en: 'Theme' })">
          @for (t of themes; track t.v) {
            <button type="button" [attr.aria-pressed]="display.theme() === t.v" (click)="display.theme.set(t.v)">{{ i18n.t(t.label) }}</button>
          }
        </div>
      </header>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'การ์ด', en: 'Cards' }) }}</h2>
        <div class="card stack">
          <span class="eyebrow">{{ i18n.t({ th: 'ภาพรวมวันนี้', en: 'Today' }) }}</span>
          <strong class="text-2xl!">{{ i18n.t({ th: '92% ตรวจครบ', en: '92% complete' }) }}</strong>
          <p class="muted m-0!">{{ i18n.t({ th: 'การ์ดพื้นขาว · ขอบ ring 1px · มุม 20px', en: 'White card · 1px ring · 20px radius' }) }}</p>
          <div class="tiles2">
            <div><span>{{ i18n.t({ th: 'รอบที่แล้ว', en: 'Last round' }) }}</span><b>12/13</b></div>
            <div><span>{{ i18n.t({ th: 'จุดพลาด', en: 'Missed' }) }}</span><b>1</b></div>
          </div>
        </div>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'กลุ่มรายการ iOS', en: 'iOS list group' }) }}</h2>
        <ul class="list">
          <li class="row">
            <span class="icon-bubble"><app-icon name="shield" [size]="20" /></span>
            <span class="flex-1 min-w-0"><strong>{{ i18n.t({ th: 'ยามตรวจรอบดึก', en: 'Night round' }) }}</strong><span class="muted small block">{{ i18n.t({ th: 'ครบ 12 จุด · 23:40', en: '12 points · 23:40' }) }}</span></span>
            <app-icon name="chevronRight" [size]="18" />
          </li>
          <li class="row">
            <span class="icon-bubble"><app-icon name="pin" [size]="20" /></span>
            <span class="flex-1 min-w-0"><strong>{{ i18n.t({ th: 'โกดังบางนา', en: 'Bangna warehouse' }) }}</strong><span class="muted small block">{{ i18n.t({ th: '30 จุด · 4 รอบ/คืน', en: '30 points · 4 rounds/night' }) }}</span></span>
            <span class="chip ok">{{ i18n.t({ th: 'ปกติ', en: 'OK' }) }}</span>
          </li>
          <li class="row danger">
            <span class="flex-1 text-center font-strong text-sos">{{ i18n.t({ th: 'ลบสถานที่', en: 'Delete site' }) }}</span>
          </li>
        </ul>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'ชิ้นส่วนเจ้าของบ้าน (P0)', en: 'Homeowner kit (P0)' }) }}</h2>
        <div class="card hero-m">
          <div class="top">
            <span class="chip ok"><span class="dot"></span>{{ i18n.t({ th: 'ตู้ออนไลน์', en: 'Online' }) }}</span>
            <span class="chip">{{ i18n.t({ th: 'ดูแลโดย 2 หน่วยงาน', en: '2 agencies' }) }}</span>
          </div>
          <h2>{{ i18n.t({ th: 'วันนี้ตรวจแล้ว', en: 'Checked today' }) }} <span class="num">2</span>/3 {{ i18n.t({ th: 'ช่วง', en: 'windows' }) }}</h2>
          <div class="segbar"><i class="done"></i><i class="done"></i><i class="now"></i></div>
          <div class="meta"><span>{{ i18n.t({ th: 'ล่าสุด 21:14 · สภ.ลำลูกกา', en: 'Last 21:14 · Lam Luk Ka' }) }}</span><span>{{ i18n.t({ th: 'ช่วงถัดไป 23:00', en: 'Next 23:00' }) }}</span></div>
        </div>
        <div class="segfull" role="group" [attr.aria-label]="i18n.t({ th: 'ตัวกรองแบบเต็ม', en: 'Segmented' })">
          <button type="button" class="on">{{ i18n.t({ th: 'ทั้งหมด', en: 'All' }) }}</button>
          <button type="button">{{ i18n.t({ th: 'การตรวจ', en: 'Checks' }) }}</button>
          <button type="button">{{ i18n.t({ th: 'ส่งของ', en: 'Deliveries' }) }}</button>
          <button type="button">{{ i18n.t({ th: 'ตู้', en: 'Mailbox' }) }}</button>
        </div>
        <div class="m-section">{{ i18n.t({ th: 'วันนี้', en: 'Today' }) }}</div>
        <ul class="ios-group list-none m-0 p-0">
          <li class="row">
            <span class="status-ico done" aria-hidden="true"><app-icon name="check" [size]="13" /></span>
            <span class="grow">{{ i18n.t({ th: 'เจ้าหน้าที่มาตรวจ', en: 'Officer checked in' }) }}<span class="sub">{{ i18n.t({ th: 'สภ.ลำลูกกา · 21:14', en: 'Lam Luk Ka · 21:14' }) }}</span></span>
            <app-icon class="chev" name="chevronRight" [size]="16" />
          </li>
          <li class="row">
            <span class="ico" aria-hidden="true"><app-icon name="box" [size]="18" /></span>
            <span class="grow">{{ i18n.t({ th: 'ไรเดอร์แจ้งส่งของ', en: 'Delivery notice' }) }}<span class="sub">16:02</span></span>
            <span class="val">16:02</span>
          </li>
        </ul>
        <p class="m-foot">{{ i18n.t({ th: 'แถวแบบ iOS: ไอคอนซ้าย · คำอธิบายรอง · ค่าขวา · chevron', en: 'iOS row: icon · subtitle · right value · chevron' }) }}</p>
        <div class="card">
          <div class="cal">
            @for (h of calHeads; track h) { <span class="h">{{ h }}</span> }
            @for (d of calDays; track d.n) {
              <button type="button" [class]="d.cls">{{ d.n }}</button>
            }
          </div>
        </div>
        <div class="card" style="background: var(--sos-bg); color: #ffffff; border-radius: 20px; padding: 20px; display: grid; gap: 14px">
          <div class="rings" aria-hidden="true"><div class="core">SOS</div></div>
          <div class="w-group">
            <div class="row"><span class="grow">{{ i18n.t({ th: 'สภ.ลำลูกกา', en: 'Lam Luk Ka Police' }) }}<span class="sub">{{ i18n.t({ th: 'แจ้ง 4 คนในโซน', en: '4 officers in the zone' }) }}</span></span><app-icon name="check" [size]="16" /></div>
          </div>
        </div>
        <div class="alert-sheet" style="position: static; border-radius: 20px">
          <div class="sheet">
            <div class="a-body"><b>{{ i18n.t({ th: 'ยกเลิก SOS?', en: 'Cancel SOS?' }) }}</b><p>{{ i18n.t({ th: 'เจ้าหน้าที่ทุกคนจะเห็นว่ายกเลิกแล้ว', en: 'Everyone alerted will see it was cancelled' }) }}</p></div>
            <div class="a-btns"><button type="button" tabindex="-1" aria-hidden="true">{{ i18n.t({ th: 'กลับ', en: 'Back' }) }}</button><button type="button" class="bad" tabindex="-1" aria-hidden="true">{{ i18n.t({ th: 'ยกเลิก SOS', en: 'Cancel SOS' }) }}</button></div>
          </div>
        </div>
        <div class="card" style="display: grid; gap: 10px">
          <button type="button" class="sos-hold"><span class="fill" style="inline-size: 55%"></span><span class="lbl"><app-icon name="alert" [size]="20" /><span>{{ i18n.t({ th: 'กดค้างไว้ 3 วินาที เพื่อส่ง SOS', en: 'Hold 3 seconds for SOS' }) }}</span></span></button>
        </div>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'ชิปและตัวกรอง', en: 'Chips and filters' }) }}</h2>
        <div class="flex flex-wrap gap-2">
          <span class="chip">{{ i18n.t({ th: 'ทั้งหมด', en: 'All' }) }}</span>
          <span class="chip ok">{{ i18n.t({ th: 'ผ่าน', en: 'Passed' }) }}</span>
          <span class="chip warn">{{ i18n.t({ th: 'ต้องดู', en: 'Check' }) }}</span>
          <span class="chip bad">{{ i18n.t({ th: 'พลาด', en: 'Missed' }) }}</span>
        </div>
        <div class="segmented chips" role="group" [attr.aria-label]="i18n.t({ th: 'ตัวกรอง', en: 'Filter' })">
          @for (f of filters; track f) {
            <button type="button" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">{{ f }}</button>
          }
        </div>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'ปุ่ม', en: 'Buttons' }) }}</h2>
        <button type="button" class="btn">{{ i18n.t({ th: 'ปุ่มหลัก (หมึก)', en: 'Primary (ink)' }) }}</button>
        <button type="button" class="btn secondary">{{ i18n.t({ th: 'ปุ่มขอบ', en: 'Outlined' }) }}</button>
        <button type="button" class="btn outline-danger">{{ i18n.t({ th: 'ลบสถานที่', en: 'Delete site' }) }}</button>
        <button type="button" class="btn" disabled>{{ i18n.t({ th: 'ปิดการใช้งาน', en: 'Disabled' }) }}</button>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'สวิตช์และแบบฟอร์ม', en: 'Toggle and form' }) }}</h2>
        <ul class="list">
          <li class="row">
            <span class="flex-1"><strong>{{ i18n.t({ th: 'แจ้งเตือนด่วน', en: 'Urgent alerts' }) }}</strong><span class="muted small block">{{ i18n.t({ th: 'ส่งถึงผู้ดูแลสถานที่', en: 'Send to site managers' }) }}</span></span>
            <input class="switch" type="checkbox" checked [attr.aria-label]="i18n.t({ th: 'แจ้งเตือนด่วน', en: 'Urgent alerts' })" />
          </li>
        </ul>
        <form class="card form" (submit)="$event.preventDefault()">
          <label class="field">
            <span>{{ i18n.t({ th: 'ชื่อจุดตรวจ', en: 'Checkpoint name' }) }}</span>
            <input value="ประตูหน้า" />
          </label>
          <label class="field invalid">
            <span>{{ i18n.t({ th: 'รัศมี (เมตร)', en: 'Radius (m)' }) }}</span>
            <input value="0" aria-invalid="true" />
            <small class="error">{{ i18n.t({ th: 'ต้องมากกว่า 0', en: 'Must be greater than 0' }) }}</small>
          </label>
          <label class="field">
            <span>{{ i18n.t({ th: 'หมายเหตุ', en: 'Note' }) }}</span>
            <textarea rows="2" [placeholder]="i18n.t({ th: 'ไม่บังคับ', en: 'Optional' })"></textarea>
          </label>
        </form>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'Notice', en: 'Notice' }) }}</h2>
        <div class="notice info"><app-icon name="info" [size]="20" /><span>{{ i18n.t({ th: 'ข้อมูลทั่วไป', en: 'General information' }) }}</span></div>
        <div class="notice warn"><app-icon name="alert" [size]="20" /><span><b>{{ i18n.t({ th: 'ต้องตรวจ', en: 'Needs a check' }) }}</b> — {{ i18n.t({ th: 'จุดนี้ไม่มีสัญญาณ GPS', en: 'This point has no GPS signal' }) }}</span></div>
        <div class="notice bad"><app-icon name="alert" [size]="20" /><span>{{ i18n.t({ th: 'โหลดข้อมูลไม่สำเร็จ — ลองใหม่', en: 'Could not load — retry' }) }}</span></div>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'Timeline', en: 'Timeline' }) }}</h2>
        <div class="card timeline">
          @for (e of events; track e.title) {
            <div class="tl">
              <span class="dot" [class.ok]="e.ok" aria-hidden="true"><app-icon [name]="e.ok ? 'check' : 'scan'" [size]="13" /></span>
              <span><span class="tt">{{ i18n.t(e.title) }}</span><span class="ts">{{ i18n.t(e.at) }}</span></span>
            </div>
          }
        </div>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'สถานะว่าง', en: 'Empty state' }) }}</h2>
        <app-empty-state kind="search" />
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'หน้าแจ้งผล', en: 'Result view' }) }}</h2>
        <div class="card">
          <app-result-view
            icon="check"
            tone="ok"
            [title]="i18n.t({ th: 'ตรวจครบทุกจุด', en: 'All points checked' })"
            [body]="i18n.t({ th: 'ยามเดินครบ 12 จุดในรอบนี้', en: 'The guard completed all 12 points this round' })"
            [footnote]="i18n.t({ th: 'บันทึกเวลา 23:40', en: 'Recorded at 23:40' })"
            [primaryLabel]="i18n.t({ th: 'ดูรายละเอียด', en: 'View details' })"
          />
        </div>
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'แผ่นยืนยัน', en: 'Confirm sheet' }) }}</h2>
        <button type="button" class="btn secondary" (click)="askDelete()">{{ i18n.t({ th: 'เปิดแผ่นยืนยัน', en: 'Open the confirm sheet' }) }}</button>
        @if (answer() !== null) {
          <p class="notice info" role="status">{{ answer() ? i18n.t({ th: 'กดยืนยัน', en: 'Confirmed' }) : i18n.t({ th: 'กดยกเลิก', en: 'Cancelled' }) }}</p>
        }
      </section>

      <section class="stack">
        <h2 class="section-title">{{ i18n.t({ th: 'ไอคอน', en: 'Icons' }) }}</h2>
        <div class="icons">
          @for (name of icons; track name) {
            <span class="ico"><app-icon [name]="name" [size]="20" /><small>{{ name }}</small></span>
          }
        </div>
      </section>
    </main>
    <app-confirm-dialog />
  `,
  styles: `
    .page-title {
      font-size: clamp(26px, 7.2vw, 32px);
      font-weight: 600;
      line-height: 1.22;
      margin: 2px 0 0;
    }
    .page-context {
      font-size: var(--fs-sm);
      font-weight: 500;
      color: var(--text-muted);
      margin: 0;
    }
    .eyebrow {
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .icons {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
      gap: 8px;
    }
    .ico {
      display: grid;
      justify-items: center;
      gap: 4px;
      padding: 10px 6px;
      border-radius: var(--ui-radius-field, 14px);
      background: var(--surface);
      box-shadow: var(--ui-ring, var(--shadow));
      text-align: center;
      overflow-wrap: anywhere;
    }
    .ico small {
      font-size: 10px;
      color: var(--text-muted);
    }
  `,
})
export class KitDemo {
  protected readonly i18n = inject(I18n);
  protected readonly display = inject(DisplaySettings);
  private readonly confirm = inject(Confirm);
  protected readonly filter = signal('ทั้งหมด');
  protected readonly answer = signal<boolean | null>(null);
  protected readonly filters = ['ทั้งหมด', 'ผ่าน', 'พลาด'];
  protected readonly calHeads = ['จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส', 'อา'];
  /** ตัวอย่างปฏิทินเดือน (ไม่ผูกข้อมูลจริง) — 10–16 คือช่วงที่เลือก */
  protected readonly calDays = Array.from({ length: 27 }, (_, i) => {
    const n = i + 1;
    const cls = n === 10 || n === 16 ? 'edge' : n >= 11 && n <= 15 ? 'in' : '';
    return { n, cls };
  });
  protected readonly themes: { v: Theme; label: Tr }[] = [
    { v: 'light', label: { th: 'สว่าง', en: 'Light' } },
    { v: 'system', label: { th: 'ตามเครื่อง', en: 'System' } },
    { v: 'dark', label: { th: 'มืด', en: 'Dark' } },
  ];
  protected readonly events: { title: Tr; at: Tr; ok: boolean }[] = [
    { title: { th: 'เริ่มรอบตรวจ', en: 'Round started' }, at: { th: '23:10 · ประตูหน้า', en: '23:10 · Front gate' }, ok: true },
    { title: { th: 'สแกนจุดที่ 2', en: 'Point 2 scanned' }, at: { th: '23:18 · ลานจอด', en: '23:18 · Parking' }, ok: true },
    { title: { th: 'ยังไม่สแกนจุดที่ 3', en: 'Point 3 not scanned' }, at: { th: 'รอ 2 นาที', en: 'Waiting 2 minutes' }, ok: false },
  ];
  protected readonly icons: IconName[] = [
    'home',
    'shield',
    'pin',
    'scan',
    'bell',
    'box',
    'check',
    'alert',
    'info',
    'user',
    'settings',
    'list',
    'search',
    'plus',
    'target',
    'wifi',
    'wifi-off',
    'sun',
    'moon',
    'monitor',
  ];

  protected async askDelete(): Promise<void> {
    this.answer.set(
      await this.confirm.ask({
        title: { th: 'ลบสถานที่นี้?', en: 'Delete this site?' },
        body: { th: 'จุดตรวจและประวัติจะยังอยู่แต่ใช้งานไม่ได้', en: 'Checkpoints and history stay, but cannot be used' },
        confirm: { th: 'ลบ', en: 'Delete' },
        danger: true,
      }),
    );
  }
}

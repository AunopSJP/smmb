import { ChangeDetectionStrategy, Component, computed, inject, input, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HouseNav } from '../../core/house-nav';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { InspectionApi, type OfficerBoxDetail } from '../../core/inspection-api';
import { Session } from '../../core/session';
import { fmtWhen } from '../../core/time';
import { screenUrl } from '../../screens/registry';
import { Icon, type IconName } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, LoadingRows, LoadError } from '../../shared/state-view';

const STATUS: Record<OfficerBoxDetail['box']['status'], { label: Tr; icon: IconName; tone: '' | 'warn' | 'danger' }> = {
  online: { label: { th: 'ตู้ออนไลน์ พร้อมตรวจ', en: 'Online — ready to inspect' }, icon: 'check', tone: '' },
  sleeping: { label: { th: 'ตู้พัก', en: 'Box resting' }, icon: 'info', tone: 'warn' },
  offline: { label: { th: 'ตู้ไม่ออนไลน์', en: 'Mailbox offline' }, icon: 'alert', tone: 'danger' },
  service_closed: { label: { th: 'ตู้ปิดให้บริการ', en: 'Mailbox service closed' }, icon: 'alert', tone: 'danger' },
  unbound: { label: { th: 'ตู้ยังไม่ผูกบ้าน', en: 'Mailbox not linked to a house' }, icon: 'alert', tone: 'danger' },
};

/** OffBoxDetail — รายละเอียดตู้ก่อนเริ่มตรวจ (เฉพาะตู้ในโซนของเจ้าหน้าที่) */
@Component({
  selector: 'app-officer-box-detail',
  imports: [RouterLink, PageHeader, Icon, LoadingRows, LoadError, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="caption()" [title]="detail()?.box?.name || (detail()?.box?.house_no ?? i18n.t({ th: 'รายละเอียดตู้', en: 'Mailbox details' }))" [back]="url('O01')" />
    <div class="stack o-page flex-1 min-w-0">
      @if (loading()) {
        <app-loading-rows [rows]="3" [label]="i18n.t({ th: 'กำลังโหลดรายละเอียดตู้', en: 'Loading mailbox details' })" />
      } @else if (gone()) {
        <app-empty-state kind="first" icon="info" [title]="i18n.t({ th: 'บ้านนี้ไม่อยู่ในโซนของคุณแล้ว', en: 'This house is no longer in your zone' })" [hint]="i18n.t({ th: 'ประวัติเดิมยังอยู่ แต่เปิดรายละเอียดตู้ไม่ได้', en: 'Your history is kept, but the mailbox details can’t be opened' })">
          <a class="btn secondary" [routerLink]="url('O15')">{{ i18n.t({ th: 'กลับไปประวัติ', en: 'Back to history' }) }}</a>
        </app-empty-state>
      } @else if (error()) {
        <app-load-error (retry)="load()" />
      } @else if (detail(); as d) {
        <h2 class="o-push-title">{{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ d.box.house_no }}</h2>
        @if (d.box.name || d.box.area) {
          <p class="o-push-desc">{{ d.box.name }}{{ d.box.name && d.box.area ? ' · ' : '' }}{{ d.box.area }}</p>
        }
        <ul class="list ios-group">
          <li class="row">
            <span class="grow">{{ i18n.t({ th: 'สถานะตู้', en: 'Mailbox status' }) }}</span>
            <span class="chip" [class.ok]="s().tone === ''" [class.warn]="s().tone === 'warn'" [class.danger]="s().tone === 'danger'">
              <span class="dot" aria-hidden="true"></span>{{ i18n.t(s().label) }}
            </span>
          </li>
          <li class="row">
            <span class="grow">{{ i18n.t({ th: 'ตรวจล่าสุด', en: 'Last inspection' }) }}</span>
            <span class="val">{{ d.recent[0] ? when(d.recent[0].checked_at) : '—' }}</span>
          </li>
          <li class="row easy-hide">
            <span class="grow">{{ i18n.t({ th: 'โซน', en: 'Zones' }) }}</span>
            <span class="val">{{ d.zones.map((z) => z.name).join(' · ') || '—' }}</span>
          </li>
          <li class="row easy-hide">
            <span class="grow">{{ i18n.t({ th: 'ติดต่อล่าสุด', en: 'Last seen' }) }}</span>
            <span class="val">{{ d.box.last_seen_at ? when(d.box.last_seen_at) : '—' }}</span>
          </li>
        </ul>
        <!-- เหตุผลที่ตรวจไม่ได้ อยู่กับสถานะตู้ (ไม่ปนกับประวัติการตรวจด้านล่าง) -->
        @if (!ready()) {
          <div class="notice warn" role="status">
            <app-icon name="info" [size]="18" />
            <span>{{ i18n.t(notReadyHint()) }}</span>
          </div>
        }

        <h2 class="m-section">{{ i18n.t({ th: 'การตรวจ 3 ครั้งล่าสุด', en: 'Last 3 inspections' }) }}</h2>
        @if (d.recent.length) {
          <ul class="list ios-group">
            @for (r of d.recent; track r.id) {
              <li class="row">
                <span class="status-ico done" aria-hidden="true"><app-icon name="check" [size]="13" /></span>
                <span class="grow">
                  <strong>{{ r.officer_name }}</strong>
                  <span class="sub">{{ r.agency_name }}</span>
                </span>
                <span class="val">{{ when(r.checked_at) }}</span>
              </li>
            }
          </ul>
        } @else {
          <app-empty-state compact icon="list" [title]="i18n.t({ th: 'ยังไม่มีการตรวจ', en: 'No inspections yet' })" />
        }

        <div class="grow"></div>
        <!-- นำทาง: เฉพาะบ้านที่เจ้าของปักหมุดไว้ · server ให้พิกัดเฉพาะในเวลาตรวจ (นอกเวลา = แจ้งเป็นข้อความ) -->
        <div class="stack">
          @if (d.box.has_pin) {
            <button type="button" class="btn secondary big" data-testid="officer-box-nav" [disabled]="nav.busy() === d.box.id" (click)="nav.open(d.box.id)">
              <app-icon name="nav" [size]="20" />
              {{ i18n.t({ th: 'นำทางไปบ้านนี้', en: 'Directions to this house' }) }}
            </button>
          }
          @if (ready()) {
            <a class="btn big" data-testid="officer-box-scan" [routerLink]="url('O02')">
              <app-icon name="scan" [size]="22" />
              {{ i18n.t({ th: 'สแกน QR หน้าตู้', en: 'Scan mailbox QR' }) }}
            </a>
          } @else {
            <!-- ตู้ยังตรวจไม่ได้: ไม่ชวนสแกน (สแกนแล้วก็ไม่ผ่าน) · ปุ่มหลัก = ไปหลังอื่น · ยังลองสแกนได้เผื่อตู้เพิ่งกลับมา -->
            <a class="btn big" [routerLink]="url('O01')">{{ i18n.t({ th: 'กลับหน้าหลัก ไปหลังอื่น', en: 'Back to home — go to another house' }) }}</a>
            <a class="btn secondary" [routerLink]="url('O02')">
              <app-icon name="scan" [size]="20" />
              {{ i18n.t({ th: 'ลองสแกนอีกครั้ง', en: 'Try scanning anyway' }) }}
            </a>
          }
        </div>
        <p class="m-foot">{{ i18n.t({ th: 'เห็นหมุดบ้านได้เฉพาะในเวลาตรวจ · ชื่อและเบอร์เจ้าของเห็นเฉพาะตอน SOS', en: 'House pins are only available during patrol hours · owner names and phone numbers only during an SOS' }) }}</p>
      }
    </div>
  `,
})
export class OfficerBoxDetailPage implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(InspectionApi);
  private readonly session = inject(Session);
  protected readonly nav = inject(HouseNav);
  protected readonly url = screenUrl;
  readonly id = input<string>();
  protected readonly detail = signal<OfficerBoxDetail | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  /** 404 = ตู้อยู่นอกโซนของเจ้าหน้าที่ (ลองใหม่ไม่ช่วย) */
  protected readonly gone = signal(false);
  protected readonly s = computed(() => STATUS[this.detail()?.box.status ?? 'offline']);
  /** บริบทหัวหน้าเพจ (A6): เจ้าหน้าที่ใช้ชื่อหน่วยงาน — บ้านเลขที่อยู่ในชื่อหน้า/เนื้อหา */
  protected readonly caption = computed(() => this.session.me()?.agency?.name ?? this.i18n.t({ th: 'เจ้าหน้าที่', en: 'Officer' }));

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    const id = this.id();
    if (!id) {
      this.loading.set(false);
      this.error.set(true);
      return;
    }
    try {
      this.detail.set(await this.api.boxDetail(id));
    } catch (err) {
      if (apiError(err).status === 404) this.gone.set(true);
      else this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  /** ตรวจได้เฉพาะตู้ที่ออนไลน์ — สถานะอื่นสแกนแล้วเซิร์ฟเวอร์จะปฏิเสธ */
  protected readonly ready = computed(() => this.detail()?.box.status === 'online');

  /** คำอธิบายสั้น ๆ ว่าทำไมยังตรวจตู้นี้ไม่ได้ */
  protected readonly notReadyHint = computed<Tr>(() => {
    switch (this.detail()?.box.status) {
      case 'sleeping':
        return { th: 'ตู้พักเพื่อประหยัดพลังงาน จะตื่นเองในช่วงตรวจถัดไป', en: 'Resting to save power · it wakes by itself for the next patrol' };
      case 'offline':
        return { th: 'ตรวจไม่ได้จนกว่าตู้จะกลับมาออนไลน์ · บ้านนี้ยังไม่นับว่าตรวจแล้ว', en: 'It can’t be inspected until it is back online · this house is not counted as checked' };
      default:
        return { th: 'ตู้นี้ยังตรวจไม่ได้ · บ้านนี้ยังไม่นับว่าตรวจแล้ว', en: 'This mailbox can’t be inspected yet · this house is not counted as checked' };
    }
  });

  /** เวลา: โหมดปกติถึงนาที (เหมือนฝั่งเจ้าของบ้าน) · วินาทีเฉพาะโหมดละเอียด */
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
}

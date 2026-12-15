import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { DisplaySettings } from '../../core/display-settings';
import { HeadApi, type Member } from '../../core/head-api';
import { I18n, type Tr } from '../../core/i18n';
import { initialsOf } from '../../core/initials';
import { Session } from '../../core/session';
import { fmtWhen } from '../../core/time';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { Confirm } from '../../shared/confirm-dialog';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { LoadError, LoadingRows } from '../../shared/state-view';
import { liveRefresh } from '../../core/live-refresh';

// หัวหน้า: L05 สมาชิก (คำขอรอยืนยันอยู่บนสุด) · L05-b รายละเอียดสมาชิก — ใช้ API จริง (api.md §8.2)

const MEMBER_ERROR: Record<string, Tr> = {
  CANNOT_CHANGE_SELF: { th: 'ทำกับบัญชีตัวเองไม่ได้ — ให้หัวหน้าอีกคนหรือผู้ดูแลระบบทำให้', en: 'You can’t do this to your own account — ask another head or the admin' },
  LAST_HEAD: { th: 'ถอดไม่ได้ เพราะต้องมีหัวหน้าอย่างน้อย 1 คน — ตั้งหัวหน้าคนใหม่ก่อน แล้วค่อยถอด', en: 'Can’t remove: at least one head is required — appoint another head first' },
  RESET_NEEDS_ADMIN: { th: 'รีเซ็ตเองไม่ได้ เพราะคนนี้เป็นเจ้าของบ้าน/หัวหน้าด้วย — ติดต่อผู้ดูแลระบบให้รีเซ็ต', en: 'You can’t reset this: the person is also an owner/head — contact the admin' },
  MEMBER_STATE_INVALID: { th: 'ทำไม่ได้ เพราะสถานะสมาชิกเปลี่ยนไปแล้ว — โหลดหน้าใหม่แล้วดูสถานะล่าสุด', en: 'Not possible: the member’s status changed — reload to see the latest' },
  RATE_LIMITED: { th: 'ทำบ่อยเกินไป — รอ 1 นาทีแล้วลองอีกครั้ง', en: 'Too many requests — wait a minute and try again' },
  MEMBER_NOT_PENDING: { th: 'คำขอนี้ถูกจัดการไปแล้ว (อาจเป็นหัวหน้าอีกคน) — โหลดหน้าใหม่เพื่อดูผล', en: 'This request was already handled (maybe by another head) — reload to see the result' },
};

const ago = (iso: string | null, lang: 'th' | 'en'): string => {
  if (!iso) return lang === 'th' ? 'ยังไม่เคยตรวจ' : 'no inspections yet';
  return fmtWhen(iso, lang);
};

// ── L05 · สมาชิก ─────────────────────────────────────────────

@Component({
  selector: 'app-head-members',
  imports: [RouterLink, PageHeader, LoadError, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'สมาชิก', en: 'Members' })" [bell]="url('L09')" />
    <div class="stack">
      @if (failed()) {
        <app-load-error (retry)="reload()" />
      }

      <div class="segfull easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'สถานะสมาชิก', en: 'Member status' })">
        <button type="button" data-testid="members-tab-active" [attr.aria-pressed]="view() === 'active'" (click)="view.set('active')">{{ i18n.t({ th: 'ใช้งาน ', en: 'Active ' }) }}{{ activeSorted().length }}</button>
        <button type="button" data-testid="members-tab-pending" [attr.aria-pressed]="view() === 'pending'" (click)="view.set('pending')">{{ i18n.t({ th: 'รออนุมัติ ', en: 'Waiting ' }) }}{{ pending().length }}</button>
        <button type="button" data-testid="members-tab-disabled" [attr.aria-pressed]="view() === 'disabled'" (click)="view.set('disabled')">{{ i18n.t({ th: 'ปิดสิทธิ์ ', en: 'Disabled ' }) }}{{ disabled().length }}</button>
      </div>

      <!-- รออนุมัติ (โหมดปกติ: แท็บรออนุมัติ · โหมดง่าย: แสดงเสมอเมื่อมีคำขอ) -->
      @if ((view() === 'pending' || display.easyMode()) && pending().length) {
        <h2 class="m-section">{{ i18n.t({ th: 'รออนุมัติ', en: 'Waiting for approval' }) }}</h2>
        <div class="ios-group">
          @for (m of pending(); track m.id) {
            <div class="pending-card">
              <div class="row">
                <span class="avatar" aria-hidden="true">{{ initial(m.display_name) }}</span>
                <span class="grow">
                  <strong>{{ m.display_name }}</strong>
                  <span class="sub">
                    @if (who(m); as w) { {{ w }} · }
                    {{ i18n.t({ th: 'สมัคร ', en: 'Asked ' }) }}{{ when(m.joined_at) }}
                  </span>
                </span>
                <button type="button" class="btn sm" data-testid="member-approve" [disabled]="busy()" (click)="decide(m, true)">{{ i18n.t({ th: 'อนุมัติ', en: 'Approve' }) }}</button>
              </div>
              <div class="pending-actions">
                <!-- โทรยืนยันตัวตนก่อนอนุมัติ -->
                <a class="btn sm secondary call" [href]="'tel:' + m.phone">{{ i18n.t({ th: 'โทร ', en: 'Call ' }) }}{{ m.phone }}</a>
                <button type="button" class="btn sm secondary" data-testid="member-reject" [disabled]="busy()" (click)="decide(m, false)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}</button>
              </div>
            </div>
          }
        </div>
      } @else if (!display.easyMode() && view() === 'pending') {
        <p class="empty-note">{{ i18n.t({ th: 'ไม่มีคนรออนุมัติ', en: 'Nobody is waiting' }) }}</p>
      }

      <!-- โหมดง่าย: ทีมแบบสั้น + ปุ่มโทร -->
      @if (display.easyMode() && team().length) {
        <h2 class="m-section">{{ i18n.t({ th: 'ทีมตอนนี้', en: 'Your team' }) }} ({{ team().length }})</h2>
        <div class="ios-group">
          @for (m of showAllTeam() ? easyTeam() : easyTeam().slice(0, 3); track m.id) {
            <div class="row">
              <span class="avatar" aria-hidden="true">{{ initial(m.display_name) }}</span>
              <span class="grow">
                <strong>{{ m.display_name }}</strong>
                <span class="sub">{{ m.position || zones(m) }}</span>
                @if (m.status === 'disabled') { <span class="chip">{{ i18n.t({ th: 'ปิดสิทธิ์', en: 'Disabled' }) }}</span> }
              </span>
              <a class="btn sm secondary call" [href]="'tel:' + m.phone" [attr.aria-label]="i18n.t({ th: 'โทรหา ', en: 'Call ' }) + m.display_name">{{ i18n.t({ th: 'โทร', en: 'Call' }) }}</a>
            </div>
          }
        </div>
        @if (team().length > 3 && !showAllTeam()) {
          <button type="button" class="btn secondary" (click)="showAllTeam.set(true)">{{ i18n.t({ th: 'ดูทั้งหมด ', en: 'Show all ' }) }}{{ team().length }}{{ i18n.t({ th: ' คน', en: '' }) }}</button>
        }
      }

      @if (!display.easyMode() && view() === 'active') {
        <h2 class="m-section">{{ i18n.t({ th: 'ใช้งาน', en: 'Active' }) }} ({{ activeSorted().length }})</h2>
        <div class="ios-group">
          @for (m of activeSorted(); track m.id) {
            @if (m.id === meId()) {
              <div class="row">
                <span class="avatar" aria-hidden="true">{{ initial(m.display_name) }}</span>
                <span class="grow">
                  <strong>{{ m.display_name }} <span class="muted small">({{ i18n.t({ th: 'คุณ', en: 'you' }) }})</span></strong>
                  <span class="sub">{{ rowSub(m) }}</span>
                </span>
              </div>
            } @else {
              <a class="row" data-testid="member-row" [routerLink]="url('L05-b')" [queryParams]="{ id: m.id }">
                <span class="avatar" aria-hidden="true">{{ initial(m.display_name) }}</span>
                <span class="grow">
                  <strong>{{ m.display_name }}</strong>
                  <span class="sub">{{ rowSub(m) }}</span>
                </span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            }
          } @empty {
            <div class="row muted">{{ i18n.t({ th: 'ยังไม่มีสมาชิกที่ใช้งาน', en: 'No active members yet' }) }}</div>
          }
        </div>
      }

      @if (!display.easyMode() && view() === 'disabled') {
        <h2 class="m-section">{{ i18n.t({ th: 'ปิดสิทธิ์', en: 'Disabled' }) }} ({{ disabled().length }})</h2>
        @if (disabled().length) {
          <div class="ios-group">
            @for (m of disabled(); track m.id) {
              <a class="row" [routerLink]="url('L05-b')" [queryParams]="{ id: m.id }">
                <span class="avatar" aria-hidden="true">{{ initial(m.display_name) }}</span>
                <span class="grow">
                  <strong>{{ m.display_name }}</strong>
                  <span class="sub">{{ rowSub(m) }}</span>
                </span>
                <span class="chip">{{ i18n.t({ th: 'ปิดสิทธิ์', en: 'Disabled' }) }}</span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </a>
            }
          </div>
        } @else {
          <p class="empty-note">{{ i18n.t({ th: 'ไม่มีสมาชิกที่ถูกปิดสิทธิ์', en: 'No disabled members' }) }}</p>
        }
      }
    </div>
  `,
  styles: `
    .pending-card {
      display: grid;
    }
    .pending-card + .pending-card {
      border-block-start: 1px solid var(--ui-edge-soft);
    }
    .pending-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 0 14px 14px 62px;
    }
    .pending-actions .btn {
      inline-size: auto;
    }
    .row .chip {
      flex: none;
    }
  `,
})
export class HeadMembers implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly api = inject(HeadApi);
  protected readonly display = inject(DisplaySettings);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly url = screenUrl;
  protected readonly initial = initialsOf;
  private readonly session = inject(Session);
  protected readonly meId = computed(() => this.session.me()?.id ?? null);
  protected readonly all = signal<Member[]>([]);
  protected readonly failed = signal(false);
  protected readonly pending = computed(() => this.all().filter((m) => m.status === 'pending'));
  /** ใช้งาน / รออนุมัติ / ปิดสิทธิ์ (ตามต้นแบบ) */
  protected readonly view = signal<'active' | 'pending' | 'disabled'>('active');
  /** โหมดง่ายแสดงทีม 3 คนแรก — กดดูทั้งหมดได้ (ไม่ให้ทีมใหญ่เป็นทางตัน) */
  protected readonly showAllTeam = signal(false);
  private initialViewSet = false;
  protected readonly team = computed(() => this.all().filter((m) => m.status !== 'pending'));
  protected readonly activeSorted = computed(() => {
    const list = this.team().filter((m) => m.status === 'active');
    return [...list].sort((a, b) => Number(b.is_head) - Number(a.is_head));
  });
  protected readonly disabled = computed(() => this.team().filter((m) => m.status === 'disabled'));
  /** โหมดง่าย: คนที่ปิดสิทธิ์ไว้ท้ายสุด ไม่ให้โทรหาผิดคน */
  protected readonly easyTeam = computed(() => [...this.team()].sort((a, b) => Number(a.status === 'disabled') - Number(b.status === 'disabled')));
  protected readonly busy = signal(false);

  /** คำขอเข้าทีมใหม่ขึ้นเองโดยไม่ต้องรีเฟรช */
  private readonly _live = liveRefresh(() => this.load(), 15_000);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected reload(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.all.set(await this.api.members());
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    }
    if (!this.initialViewSet) {
      this.initialViewSet = true;
      this.view.set(this.pending().length ? 'pending' : 'active');
    }
  }

  protected when(iso: string): string {
    return ago(iso, this.i18n.lang());
  }

  protected zones(m: Member): string {
    return m.zones.map((z) => z.name).join(', ') || this.i18n.t({ th: 'ยังไม่อยู่โซนไหน', en: 'not in any zone' });
  }

  /** ตำแหน่ง · รหัสเจ้าหน้าที่ (เฉพาะที่กรอกไว้) */
  protected who(m: Member): string {
    return [m.position, m.staff_no].filter(Boolean).join(' · ');
  }

  /** บรรทัดรองของแถวสมาชิก: หัวหน้า · โซน · ตรวจล่าสุด (ข้อมูลจริงเท่านั้น) */
  protected rowSub(m: Member): string {
    const parts: string[] = [];
    if (m.is_head) parts.push(this.i18n.t({ th: 'หัวหน้า', en: 'Head' }));
    if (m.zones.length) parts.push(m.zones.map((z) => z.name).join(', '));
    if (m.last_inspection_at) parts.push(this.i18n.t({ th: 'ตรวจล่าสุด ', en: 'Last check ' }) + this.when(m.last_inspection_at));
    return parts.join(' · ') || m.position || this.i18n.t({ th: 'ยังไม่มีข้อมูล', en: 'No details yet' });
  }

  /** POST /agency/members/:id/approve|reject → ได้บทบาท officer + แจ้งเตือน */
  protected async decide(m: Member, ok: boolean): Promise<void> {
    if (!ok) {
      const yes = await this.confirm.ask({
        title: { th: `ปฏิเสธ ${m.display_name}?`, en: `Decline ${m.display_name}?` },
        body: { th: 'ย้อนกลับในแอปไม่ได้ — ถ้าต้องการเข้าทีม คนนี้ต้องส่งคำขอใหม่', en: 'This can’t be undone in the app — they would have to ask to join again' },
        confirm: { th: 'ปฏิเสธ', en: 'Decline' },
        danger: true,
      });
      if (!yes) return;
    }
    this.busy.set(true);
    try {
      await (ok ? this.api.approve(m.id) : this.api.reject(m.id));
      this.toast.show(ok ? { th: 'อนุมัติ ' + m.display_name + ' แล้ว — ใส่เข้าโซนต่อได้', en: 'Approved ' + m.display_name + ' — add them to a zone' } : { th: 'ปฏิเสธแล้ว', en: 'Declined' });
      await this.load();
    } catch (err) {
      this.toast.show(MEMBER_ERROR[apiError(err).code ?? ''] ?? { th: 'ทำรายการไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t do it — check your connection and try again' });
    } finally {
      this.busy.set(false);
    }
  }
}

// ── L05-b · รายละเอียดสมาชิก ─────────────────────────────────

@Component({
  selector: 'app-head-member',
  imports: [PageHeader, LoadingRows, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (member(); as m) {
      <app-page-header [caption]="i18n.t({ th: 'สมาชิก', en: 'Member' })" [title]="m.display_name" [back]="url('L05')" />
      <div class="stack flex-1 min-w-0">
        <div class="member-head">
          <span class="avatar lg" aria-hidden="true">{{ initial(m.display_name) }}</span>
          <strong>{{ m.display_name }}</strong>
          @if (who(m); as w) {
            <span class="member-sub">{{ w }}</span>
          }
        </div>

        <div class="ios-group">
          <div class="row">
            <span class="grow">{{ i18n.t({ th: 'เบอร์', en: 'Phone' }) }}</span>
            <a class="tel" [href]="'tel:' + m.phone" [attr.aria-label]="i18n.t({ th: 'โทร ', en: 'Call ' }) + m.phone">{{ m.phone }}</a>
          </div>
          <div class="row">
            <span class="grow">{{ i18n.t({ th: 'โซน', en: 'Zones' }) }}</span>
            <span class="val zones-val">
              @for (z of m.zones; track z.id) {
                <a class="zone-link" [routerLink]="url('L07')" [queryParams]="{ zone: z.id }">{{ z.name }}</a>
              } @empty {
                —
              }
            </span>
          </div>
          <div class="row">
            <span class="grow">{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</span>
            <span class="val">
              {{ m.status === 'active' ? i18n.t({ th: 'ใช้งาน', en: 'Active' }) : m.status === 'pending' ? i18n.t({ th: 'รออนุมัติ', en: 'Waiting' }) : i18n.t({ th: 'ปิดสิทธิ์', en: 'Disabled' }) }}
            </span>
          </div>
          <div class="row">
            <span class="grow">{{ i18n.t({ th: 'ตรวจล่าสุด', en: 'Last inspection' }) }}</span>
            <span class="val">{{ when(m.last_inspection_at) }}</span>
          </div>
          <div class="row">
            <span class="grow">{{ i18n.t({ th: 'เป็นหัวหน้า', en: 'Head' }) }}</span>
            <button
              type="button"
              class="toggle"
              data-testid="member-head-toggle"
              role="switch"
              [attr.aria-checked]="m.is_head"
              [attr.aria-label]="i18n.t({ th: 'เป็นหัวหน้า', en: 'Head' })"
              [disabled]="busy() || self() || m.status !== 'active'"
              (click)="run(m.is_head ? 'unhead' : 'head')"
            ></button>
          </div>
        </div>

        @if (m.status === 'active' && !m.zones.length) {
          <p class="info-box small" role="status">
            {{ i18n.t({ th: 'ยังไม่ได้ใส่เข้าโซน', en: 'Not in any zone yet' }) }}
            <a class="inline-flex items-center min-h-11 text-brand-text font-strong" [routerLink]="url('L06')">{{ i18n.t({ th: 'ไปที่โซน', en: 'Go to zones' }) }}</a>
          </p>
        }

        @if (self()) {
          <p class="m-foot">{{ i18n.t({ th: 'นี่คือบัญชีของคุณ — เปลี่ยนรหัสที่ "บัญชีของฉัน"', en: 'This is you — change your password in “My account”' }) }}</p>
        } @else {
          @if (m.status === 'pending') {
            <div class="ios-group">
              <button type="button" class="row danger" [disabled]="busy()" (click)="run('reject')">
                <span class="grow text-center">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}</span>
              </button>
              <button type="button" class="row" [disabled]="busy()" (click)="run('approve')">
                <span class="ico"><app-icon name="check" [size]="18" /></span>
                <span class="grow">{{ i18n.t({ th: 'อนุมัติ', en: 'Approve' }) }}</span>
              </button>
            </div>
          } @else if (m.status === 'active') {
            <div class="ios-group">
              <button type="button" class="row" data-testid="member-reset" [disabled]="busy()" (click)="run('reset')">
                <span class="ico"><app-icon name="key" [size]="18" /></span>
                <span class="grow">{{ i18n.t({ th: 'รีเซ็ตรหัสผ่าน', en: 'Reset password' }) }}</span>
                <app-icon class="chev" name="chevronRight" [size]="18" />
              </button>
              <button type="button" class="row danger-text" data-testid="member-disable" [disabled]="busy()" (click)="run('disable')">
                <span class="ico danger"><app-icon name="lock" [size]="18" /></span>
                <span class="grow">{{ i18n.t({ th: 'ปิดสิทธิ์ในหน่วยงาน', en: 'Disable in this agency' }) }}</span>
              </button>
            </div>
          } @else {
            <button type="button" class="btn" [disabled]="busy()" (click)="run('enable')">{{ i18n.t({ th: 'เปิดสิทธิ์อีกครั้ง', en: 'Re-enable' }) }}</button>
          }
        }

        @if (temp(); as t) {
          <div class="info-box">
            <span class="small">{{ i18n.t({ th: 'รหัสชั่วคราว (แสดงครั้งเดียว — ให้ลูกทีมเปลี่ยนตอนเข้าสู่ระบบ)', en: 'Temporary password (shown once — they change it at sign-in)' }) }}</span>
            <p class="text-xl font-strong tracking-[0.06em]">{{ t }}</p>
            <button type="button" class="btn secondary" (click)="copyTemp(t)">{{ i18n.t({ th: 'คัดลอกรหัส', en: 'Copy password' }) }}</button>
          </div>
        }
      </div>
    } @else {
      <app-page-header [title]="i18n.t({ th: 'สมาชิก', en: 'Member' })" [back]="url('L05')" />
      <app-loading-rows [rows]="3" [label]="i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' })" />
    }
  `,
  styles: `
    .member-head {
      display: grid;
      justify-items: center;
      gap: 6px;
      margin: 4px 0 4px;
      text-align: center;
    }
    .member-head strong {
      font-size: var(--fs-lg);
      font-weight: 600;
      line-height: 1.3;
    }
    .member-sub {
      color: var(--text-muted);
      font-size: var(--fs-sm);
    }
    .tel {
      color: var(--text);
      text-decoration: none;
      min-block-size: 44px;
      display: inline-flex;
      align-items: center;
      font-variant-numeric: tabular-nums;
    }
    .zones-val {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 4px 10px;
    }
    .zone-link {
      display: inline-flex;
      align-items: center;
      min-block-size: 44px;
      color: var(--brand-text);
      font-weight: 600;
    }
    .row.danger-text .grow {
      color: var(--ui-bad);
    }
  `,
})
export class HeadMember {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(HeadApi);
  private readonly toast = inject(Toast);
  private readonly router = inject(Router);
  private readonly session = inject(Session);
  private readonly confirm = inject(Confirm);
  protected readonly url = screenUrl;
  protected readonly initial = initialsOf;
  readonly id = input<string>();
  protected readonly member = signal<Member | null>(null);
  protected readonly temp = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly self = computed(() => this.member()?.id === this.session.me()?.id);

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  private async load(id: string | undefined): Promise<void> {
    const all = await this.api.members().catch(() => []);
    const m = all.find((x) => x.id === id);
    if (!m) {
      void this.router.navigateByUrl(screenUrl('L05'));
      return;
    }
    this.member.set(m);
  }

  protected when(iso: string | null): string {
    return ago(iso, this.i18n.lang());
  }

  protected zones(m: Member): string {
    return m.zones.map((z) => z.name).join(', ') || '—';
  }

  protected who(m: Member): string {
    return [m.position, m.staff_no].filter(Boolean).join(' · ');
  }

  /** รหัสชั่วคราวแสดงครั้งเดียว — คัดลอกได้ ไม่ต้องพิมพ์ตาม */
  protected async copyTemp(t: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(t);
      this.toast.show({ th: 'คัดลอกแล้ว', en: 'Copied' });
    } catch {
      this.toast.show({ th: 'คัดลอกไม่ได้ — จดรหัสบนจอแทน', en: 'Couldn’t copy — write the password down from the screen' }, 'error');
    }
  }

  private async undoUnhead(id: string): Promise<void> {
    try {
      await this.api.makeHead(id);
      this.toast.show({ th: 'เลิกทำแล้ว · กลับเป็นหัวหน้า', en: 'Undone · head again' });
      await this.load(id);
    } catch {
      this.toast.show({ th: 'เลิกทำไม่สำเร็จ ลองตั้งหัวหน้าอีกครั้ง', en: 'Couldn’t undo — make them head again' }, 'error');
    }
  }

  protected async run(action: 'head' | 'unhead' | 'reset' | 'disable' | 'enable' | 'approve' | 'reject'): Promise<void> {
    const m = this.member();
    if (!m) return;
    if (action === 'disable') {
      const ok = await this.confirm.ask({
        title:
          action === 'disable'
            ? { th: `ปิดสิทธิ์ ${m.display_name}?`, en: `Disable ${m.display_name}?` }
            : { th: `ถอด ${m.display_name} จากหัวหน้า?`, en: `Remove ${m.display_name} as head?` },
        body:
          action === 'disable'
            ? { th: 'เจ้าหน้าที่คนนี้จะถูกถอดออกจากทุกโซนและใช้แอปไม่ได้ (ประวัติยังอยู่)', en: 'This officer is removed from every zone and can no longer use the app (history is kept).' }
            : { th: 'ยังเป็นเจ้าหน้าที่อยู่ แต่จะอนุมัติ/จัดการทีมไม่ได้อีก', en: 'They stay an officer but can no longer approve or manage the team.' },
        confirm: action === 'disable' ? { th: 'ปิดสิทธิ์', en: 'Disable' } : { th: 'ถอดจากหัวหน้า', en: 'Remove as head' },
        danger: true,
      });
      if (!ok) return;
    }
    if (action === 'reset') {
      const ok = await this.confirm.ask({
        title: { th: `รีเซ็ตรหัสผ่านของ ${m.display_name}?`, en: `Reset ${m.display_name}'s password?` },
        body: { th: 'รหัสเดิมจะใช้ไม่ได้ทันที — ระบบจะให้รหัสชั่วคราวแสดงครั้งเดียว', en: 'The old password stops working right away — a temporary one is shown once' },
        confirm: { th: 'รีเซ็ต', en: 'Reset' },
      });
      if (!ok) return;
    }
    if (action === 'reject') {
      const ok = await this.confirm.ask({
        title: { th: `ปฏิเสธ ${m.display_name}?`, en: `Decline ${m.display_name}?` },
        body: { th: 'ย้อนกลับในแอปไม่ได้ — ถ้าต้องการเข้าทีม คนนี้ต้องส่งคำขอใหม่', en: 'This can’t be undone in the app — they would need to send a new request' },
        confirm: { th: 'ปฏิเสธ', en: 'Decline' },
        danger: true,
      });
      if (!ok) return;
    }
    this.busy.set(true);
    try {
      if (action === 'approve') await this.api.approve(m.id);
      if (action === 'reject') {
        await this.api.reject(m.id);
        this.toast.show({ th: 'ปฏิเสธแล้ว', en: 'Declined' });
        void this.router.navigateByUrl(screenUrl('L05'));
        return;
      }
      if (action === 'approve') this.toast.show({ th: 'อนุมัติ ' + m.display_name + ' แล้ว — ใส่เข้าโซนต่อได้', en: 'Approved ' + m.display_name + ' — add them to a zone' });
      if (action === 'head') await this.api.makeHead(m.id);
      if (action === 'unhead') await this.api.removeHead(m.id);
      if (action === 'disable') await this.api.setActive(m.id, false);
      if (action === 'enable') await this.api.setActive(m.id, true);
      if (action === 'reset') this.temp.set((await this.api.resetPassword(m.id)).temp_password);
      else if (action === 'unhead') {
        // ย้อนได้จริง: ตั้งกลับเป็นหัวหน้า — ไม่ต้องถามก่อน
        this.toast.showUndo({ th: `ถอด ${m.display_name} จากหัวหน้าแล้ว`, en: `${m.display_name} is no longer a head` }, () => this.undoUnhead(m.id));
      } else if (action !== 'approve') this.toast.show({ th: 'บันทึกแล้ว', en: 'Saved' });
      await this.load(m.id);
    } catch (err) {
      this.toast.show(MEMBER_ERROR[apiError(err).code ?? ''] ?? { th: 'ทำรายการไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t do it — check your connection and try again' });
    } finally {
      this.busy.set(false);
    }
  }
}

import { initialOf } from '../../core/admin-log-text';
import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { createSortedRowModel, injectTable, rowSortingFeature, sortFns, tableFeatures } from '@tanstack/angular-table';
import type { ColumnDef } from '@tanstack/angular-table';
import { type AdminAgencyDetail, AdminApi, type AdminAgency, type AdminUser } from '../../core/admin-api';
import { apiError } from '../../core/api';
import { AGENCY_TYPE_LABEL, showGroupCode } from '../../core/head-api';
import { I18n, type Tr } from '../../core/i18n';
import { fmtDate, fmtWhen } from '../../core/time';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { UserPlan } from './admin-plans';
import { AdminTechnicianCreate } from './admin-technician-create';
import { Icon } from '../../shared/icon';
import { Confirm } from '../../shared/confirm-dialog';
import { PageHeader } from '../../shared/page-header';
import { EmptyState } from '../../shared/state-view';

// แอดมิน: D02 หน่วยงานรออนุมัติ · D13 หน่วยงานทั้งหมด · D09 ผู้ใช้ — ใช้ API จริง (api.md §9.2–9.3)

const STATUS_LABEL: Record<AdminAgency['status'], Tr> = {
  pending: { th: 'รออนุมัติ', en: 'Pending' },
  approved: { th: 'อนุมัติแล้ว', en: 'Approved' },
  rejected: { th: 'ไม่อนุมัติ', en: 'Rejected' },
  suspended: { th: 'ระงับอยู่', en: 'Suspended' },
};

// ── D02 · หน่วยงานรออนุมัติ ───────────────────────────────────

@Component({
  selector: 'app-admin-agency-requests',
  imports: [PageHeader, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'แอดมิน', en: 'Admin' })" [title]="i18n.t({ th: 'คำขอหน่วยงาน', en: 'Agency requests' })" [back]="url('D13')" />
    <div class="mw-page" data-testid="admin-d02">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'คำขอหน่วยงาน', en: 'Agency requests' }) }}</h1>
          <p>{{ rows().length }} {{ i18n.t({ th: 'รายการรออนุมัติ · โทรยืนยันกับผู้สมัครก่อนอนุมัติ', en: 'waiting · verify the applicant by phone before approving' }) }}</p>
        </div>
        <div class="act">
          <a class="mw-btn" [routerLink]="url('D13')">{{ i18n.t({ th: 'กลับหน่วยงาน', en: 'Back to agencies' }) }}</a>
        </div>
      </div>
      @if (approved(); as a) {
        <section class="card ok-card">
          <strong>{{ i18n.t({ th: 'อนุมัติ ', en: 'Approved ' }) }}{{ a.name }}</strong>
          <p class="small">{{ i18n.t({ th: 'รหัสกลุ่ม (หัวหน้าเห็นในแอปแล้ว)', en: 'Group code (the head sees it in the app)' }) }}</p>
          <p class="code">{{ a.code }}</p>
        </section>
      }
      @if (rows().length) {
        <div class="mw-2">
          @if (selected(); as a) {
            <section class="mw-card" data-testid="admin-d02-detail">
              <div class="ch">
                <b>{{ a.name }}</b>
                <span class="chip warn">{{ i18n.t(type(a.type)) }}</span>
              </div>
              <div class="cb">
                <dl class="mw-dl">
                  <dt>{{ i18n.t({ th: 'ประเภท', en: 'Type' }) }}</dt>
                  <dd>{{ i18n.t(type(a.type)) }}</dd>
                  <dt>{{ i18n.t({ th: 'หัวหน้า', en: 'Head' }) }}</dt>
                  <dd>{{ heads(a) }}</dd>
                  <dt>{{ i18n.t({ th: 'ที่อยู่', en: 'Address' }) }}</dt>
                  <dd>{{ a.address || '—' }}</dd>
                  <dt>{{ i18n.t({ th: 'เลขทะเบียน', en: 'Registration no.' }) }}</dt>
                  <dd class="mono">{{ a.registration_no || '—' }}</dd>
                  <dt>{{ i18n.t({ th: 'ช่องทางติดต่อ', en: 'Contact' }) }}</dt>
                  <dd>{{ details()[a.id]?.contact || '—' }}</dd>
                  <dt>{{ i18n.t({ th: 'ส่งเมื่อ', en: 'Sent' }) }}</dt>
                  <dd>{{ date(a.created_at) }}</dd>
                </dl>
                @if (details()[a.id]; as d) {
                  <dl class="verify">
                    @for (h of d.heads_contact; track h.id) {
                      <dt>{{ i18n.t({ th: 'หัวหน้า', en: 'Head' }) }}</dt>
                      <dd>{{ h.display_name }} · <a [href]="'tel:' + h.phone">{{ h.phone }}</a></dd>
                    }
                    <dt>{{ i18n.t({ th: 'ติดต่อหน่วยงาน', en: 'Agency contact' }) }}</dt>
                    <dd>{{ d.contact || '—' }}</dd>
                    @if (d.phone) {
                      <dt>{{ i18n.t({ th: 'โทรศัพท์หน่วยงาน', en: 'Agency phone' }) }}</dt>
                      <dd><a [href]="'tel:' + d.phone">{{ d.phone }}</a></dd>
                    }
                    @if (d.email) {
                      <dt>{{ i18n.t({ th: 'อีเมล', en: 'Email' }) }}</dt>
                      <dd>{{ d.email }}</dd>
                    }
                    @if (d.contact_person) {
                      <dt>{{ i18n.t({ th: 'ผู้ประสานงาน', en: 'Coordinator' }) }}</dt>
                      <dd>{{ d.contact_person }}</dd>
                    }
                  </dl>
                } @else {
                  <button type="button" class="mw-btn" data-testid="admin-d02-show-contact" [disabled]="loadingDetail() === a.id" (click)="showContact(a)">{{ i18n.t({ th: 'ดูข้อมูลติดต่อเพื่อตรวจสอบ', en: 'Show contacts to verify' }) }}</button>
                }
                @if (rejecting() === a.id) {
                  <label class="field">
                    <span>{{ i18n.t({ th: 'เหตุผล (หัวหน้าเห็น)', en: 'Reason (shown to the head)' }) }}</span>
                    <input maxlength="500" [value]="reason()" (input)="reason.set($any($event.target).value)" />
                  </label>
                  <div class="two">
                    <button type="button" class="btn secondary" (click)="rejecting.set(null)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                    <button type="button" class="btn" data-testid="admin-d02-confirm-reject" [disabled]="busy()" (click)="reject(a)">{{ i18n.t({ th: 'ยืนยันไม่อนุมัติ', en: 'Confirm reject' }) }}</button>
                  </div>
                } @else {
                  <div class="two">
                    <button type="button" class="btn secondary" data-testid="admin-d02-reject" (click)="startReject(a.id)">{{ i18n.t({ th: 'ไม่อนุมัติ', en: 'Reject' }) }}</button>
                    <button type="button" class="btn" data-testid="admin-d02-approve" [disabled]="busy()" (click)="approve(a)">{{ i18n.t({ th: 'อนุมัติ', en: 'Approve' }) }}</button>
                  </div>
                }
              </div>
            </section>
          }
          <section class="mw-card" data-testid="admin-d02-list">
            <div class="ch"><b>{{ i18n.t({ th: 'รายการ', en: 'Requests' }) }}</b><span>{{ rows().length }}</span></div>
            @for (a of rows(); track a.id) {
              <button type="button" class="mw-li list-item" [class.on]="selected()?.id === a.id" [attr.data-testid]="'admin-d02-row-' + a.id" (click)="selectedId.set(a.id)">
                <span class="grow">
                  <b>{{ a.name }}</b>
                  <small>{{ i18n.t(type(a.type)) }} · {{ date(a.created_at) }}</small>
                </span>
                <span class="chip warn">{{ i18n.t({ th: 'รออนุมัติ', en: 'Pending' }) }}</span>
              </button>
            }
          </section>
        </div>
      } @else {
        <section class="card empty">
          <app-icon [name]="loadFailed() ? 'alert' : 'check'" [size]="28" />
          @if (loadFailed()) {
            <p class="muted">{{ i18n.t({ th: 'โหลดคิวอนุมัติไม่สำเร็จ', en: 'Couldn’t load the approval queue' }) }}</p>
            <button type="button" class="btn secondary" (click)="load()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
          } @else {
            <p class="muted">{{ loading() ? i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) : i18n.t({ th: 'ไม่มีหน่วยงานรออนุมัติ — จัดการครบแล้ว', en: 'No agencies waiting — all done' }) }}</p>
          }
        </section>
      }
    </div>
  `,
  styles: `
    .two {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .chip {
      margin-inline-start: 0;
    }
    .list-item {
      inline-size: 100%;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .list-item.on {
      background: var(--icon-bg);
    }
    .verify {
      display: grid;
      align-items: baseline;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 4px 12px;
      margin: 0;
      font-size: var(--fs-sm);
      dt {
        color: var(--text-muted);
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      a {
        display: inline-block;
        padding-block: 6px;
        color: var(--brand-text);
        font-weight: var(--fw-strong);
      }
    }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 40px 24px;
      color: var(--text-muted);
    }
    @media (min-width: 1024px) {
      .stack {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(420px, 1fr));
        align-items: start;
      }
      .stack > .empty,
      .stack > .ok-card {
        grid-column: 1 / -1;
      }
    }
    .ok-card {
      background: var(--ok-bg);
      color: var(--ok);
      text-align: center;
    }
    .code {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-strong);
      letter-spacing: 0.06em;
    }
  `,
})
export class AdminAgencyRequests implements OnInit {
  private readonly confirm = inject(Confirm);
  /** ข้อมูลติดต่อที่เปิดดูแล้ว (การเปิดดูถูกบันทึกที่ server) */
  protected readonly details = signal<Record<string, AdminAgencyDetail>>({});
  protected readonly loadingDetail = signal<string | null>(null);
  protected async showContact(a: AdminAgency): Promise<void> {
    this.loadingDetail.set(a.id);
    try {
      const d = await this.api.agency(a.id);
      this.details.update((all) => ({ ...all, [a.id]: d }));
    } catch {
      this.toast.show({ th: 'โหลดข้อมูลติดต่อไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t load the contacts — try again' });
    } finally {
      this.loadingDetail.set(null);
    }
  }
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  protected readonly url = screenUrl;
  protected readonly type = (t: AdminAgency['type']) => AGENCY_TYPE_LABEL[t];
  protected readonly rows = signal<AdminAgency[]>([]);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(() => this.rows().find((a) => a.id === this.selectedId()) ?? this.rows()[0] ?? null);
  protected readonly loading = signal(true);
  /** โหลดคิวอนุมัติไม่สำเร็จ (ห้ามขึ้น "จัดการครบแล้ว") */
  protected readonly loadFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly rejecting = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly approved = signal<{ name: string; code: string } | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  private async load(): Promise<void> {
    try {
      this.rows.set(await this.api.agencies('pending'));
      this.loadFailed.set(false);
    } catch {
      if (!this.rows().length) this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected heads(a: AdminAgency): string {
    return a.heads.map((h) => h.display_name).join(', ') || '-';
  }

  protected headIds(a: AdminAgency): string {
    return a.heads.map((h) => h.id).join(', ') || '—';
  }

  /** วัน + เวลา 24 ชม. ตามรูปแบบกลาง (A8) */
  protected date(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  /** POST /admin/agencies/:id/approve → หัวหน้าได้บทบาท officer + head · ได้รหัสกลุ่ม */
  protected async approve(a: AdminAgency): Promise<void> {
    const ok = await this.confirm.ask({
      title: { th: `อนุมัติ ${a.name}?`, en: `Approve ${a.name}?` },
      body: {
        th: 'ตรวจสอบตัวตนหน่วยงานแล้วหรือยัง? เมื่ออนุมัติ หน่วยงานนี้จะส่งคำขอดูแลบ้านได้ และเจ้าหน้าที่จะเห็นข้อมูลบ้านตามเงื่อนไขของระบบ',
        en: 'Have you verified who this agency is? Once approved it can ask to cover houses, and its officers can see house data under the system rules.',
      },
      confirm: { th: 'อนุมัติ', en: 'Approve' },
    });
    if (!ok) return;
    this.busy.set(true);
    try {
      await this.api.approveAgency(a.id);
      const d = await this.api.agency(a.id);
      this.approved.set({ name: d.name, code: showGroupCode(d.group_code) });
      await this.load();
    } catch {
      this.toast.show({ th: 'อนุมัติไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t approve — check your connection and try again' });
    } finally {
      this.busy.set(false);
    }
  }

  protected startReject(id: string): void {
    this.reason.set('');
    this.rejecting.set(id);
  }

  protected async reject(a: AdminAgency): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.rejectAgency(a.id, this.reason().trim() || undefined);
      this.rejecting.set(null);
      this.toast.show({ th: 'ไม่อนุมัติแล้ว', en: 'Rejected' });
      await this.load();
    } catch {
      this.toast.show({ th: 'ทำรายการไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t do it — check your connection and try again' });
    } finally {
      this.busy.set(false);
    }
  }
}

// ── D13 · หน่วยงานทั้งหมด ───────────────────────────────────

@Component({
  selector: 'app-admin-agencies',
  imports: [RouterLink, EmptyState],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page" data-testid="admin-d13">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'หน่วยงาน', en: 'Agencies' }) }}</h1>
          <p>{{ all().length }} {{ i18n.t({ th: 'หน่วยงาน', en: 'agencies' }) }}</p>
        </div>
        <div class="act">
          <a class="mw-btn" [routerLink]="url('D02')">{{ i18n.t({ th: 'คำขอ', en: 'Requests' }) }} @if (pendingCount() > 0) { <span class="mw-count">{{ pendingCount() }}</span> }</a>
        </div>
      </div>
      <div class="toolbar">
        <div class="mw-seg" role="group" [attr.aria-label]="i18n.t({ th: 'กรองสถานะ', en: 'Filter by status' })">
          @for (f of statusFilters; track f.v) {
            <button type="button" [attr.data-testid]="'admin-agencies-filter-' + f.v" [attr.aria-pressed]="statusFilter() === f.v" (click)="statusFilter.set(f.v)">{{ i18n.t(f.label) }} <span class="n">{{ countOf(f.v) }}</span></button>
          }
        </div>
      </div>
      <div class="list">
        <div class="list-head acols desktop-only" aria-hidden="true">
          <span>{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}</span>
          <span>{{ i18n.t({ th: 'หัวหน้า', en: 'Head' }) }}</span>
          <span>{{ i18n.t({ th: 'รหัสกลุ่ม', en: 'Group code' }) }}</span>
          <span>{{ i18n.t({ th: 'สถานะ', en: 'Status' }) }}</span>
        </div>
        @for (a of rows(); track a.id) {
          <div class="row acols" [attr.data-testid]="'admin-agency-row-' + a.id">
            <span class="grow">
              <strong>{{ a.name }}</strong>
              <span class="muted small block">{{ i18n.t(type(a.type)) }}</span>
            </span>
            <span class="small easy-hide">{{ heads(a) }}</span>
            <span class="small code easy-hide">{{ a.group_code ? code(a.group_code) : '—' }}</span>
            <span><span class="chip" [class.ok]="a.status === 'approved'" [class.warn]="a.status === 'pending'" [class.danger]="a.status === 'suspended'">{{ i18n.t(status[a.status]) }}</span></span>
            @if (a.status === 'approved' || a.status === 'suspended') {
              <div class="act">
                @if (a.status === 'suspended') {
                  <button type="button" class="btn secondary" [disabled]="busy()" (click)="restore(a)">{{ i18n.t({ th: 'เปิดคืน', en: 'Restore' }) }}</button>
                } @else if (suspending() === a.id) {
                  <label class="field">
                    <span>{{ i18n.t({ th: 'เหตุผลที่ระงับ (อย่างน้อย 3 ตัวอักษร · หัวหน้าเห็น)', en: 'Reason (at least 3 characters · shown to the head)' }) }}</span>
                    <input maxlength="300" [value]="reason()" (input)="reason.set($any($event.target).value)" />
                  </label>
                  <button type="button" class="btn secondary" (click)="suspending.set(null)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                  <button type="button" class="btn" [disabled]="busy() || reason().trim().length < 3" (click)="suspend(a)">{{ i18n.t({ th: 'ยืนยันระงับ', en: 'Confirm suspension' }) }}</button>
                } @else {
                  <button type="button" class="btn secondary outline-danger" (click)="startSuspend(a.id)">{{ i18n.t({ th: 'ระงับ', en: 'Suspend' }) }}</button>
                }
              </div>
            }
          </div>
        } @empty {
          <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มีหน่วยงาน', en: 'No agencies yet' })" />
        }
      </div>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .block {
      display: block;
    }
    .acols {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 4px 12px;
      align-items: center;
    }
    .acols > :nth-child(2),
    .acols > :nth-child(3) {
      grid-column: 1;
    }
    .acols > :nth-child(4) {
      grid-column: 2;
      grid-row: 1;
    }
    .acols > .act {
      grid-column: 1 / -1;
      grid-row: auto;
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      align-items: end;
      gap: 8px;
    }
    .act .field {
      flex: 1 1 240px;
    }
    .act .btn {
      inline-size: auto;
    }
    .code {
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.03em;
    }
    @media (min-width: 1024px) {
      .acols {
        grid-template-columns: minmax(0, 2fr) minmax(0, 1.5fr) 160px 130px;
        gap: 16px;
      }
      .acols > :nth-child(n) {
        grid-column: auto;
        grid-row: auto;
      }
      .acols > .act {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class AdminAgencies implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  protected readonly url = screenUrl;
  protected readonly status = STATUS_LABEL;
  protected readonly code = showGroupCode;
  protected readonly type = (t: AdminAgency['type']) => AGENCY_TYPE_LABEL[t];
  protected readonly all = signal<AdminAgency[]>([]);
  protected readonly statusFilter = signal<'pending' | 'approved' | 'suspended' | 'rejected'>('approved');
  protected readonly statusFilters: { v: 'pending' | 'approved' | 'suspended' | 'rejected'; label: Tr }[] = [
    { v: 'pending', label: { th: 'รออนุมัติ', en: 'Pending' } },
    { v: 'approved', label: { th: 'ใช้งาน', en: 'Active' } },
    { v: 'suspended', label: { th: 'ระงับ', en: 'Suspended' } },
    { v: 'rejected', label: { th: 'ปฏิเสธ', en: 'Rejected' } },
  ];
  protected readonly pendingCount = computed(() => this.all().filter((a) => a.status === 'pending').length);
  protected countOf(status: AdminAgency['status']): number {
    return this.all().filter((a) => a.status === status).length;
  }
  protected readonly rows = computed(() => {
    const order = { pending: 0, suspended: 1, approved: 2, rejected: 3 };
    const f = this.statusFilter();
    return this.all()
      .filter((a) => a.status === f)
      .sort((a, b) => order[a.status] - order[b.status]);
  });

  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly busy = signal(false);
  protected readonly suspending = signal<string | null>(null);
  protected readonly reason = signal('');

  async ngOnInit(): Promise<void> {
    this.all.set(await this.api.agencies().catch(() => []));
  }

  protected startSuspend(id: string): void {
    this.reason.set('');
    this.suspending.set(id);
  }

  protected async suspend(a: AdminAgency): Promise<void> {
    await this.run(() => this.api.suspendAgency(a.id, this.reason().trim()), { th: 'ระงับหน่วยงานแล้ว', en: 'Agency suspended' });
  }

  protected async restore(a: AdminAgency): Promise<void> {
    const ok = await this.confirm.ask({
      title: { th: `เปิดคืน ${a.name}?`, en: `Restore ${a.name}?` },
      body: { th: 'โซนและสมาชิกกลับมาใช้ได้ทันที ยกเว้นบ้านที่เลิกรับการดูแลแล้ว', en: 'Zones and members work again right away, except houses that have ended coverage.' },
    });
    if (ok) await this.run(() => this.api.restoreAgency(a.id), { th: 'เปิดคืนแล้ว', en: 'Agency restored' });
  }

  /** สำเร็จหรือไม่ก็โหลดรายการใหม่ (409 = สถานะเปลี่ยนไปแล้ว) */
  private async run(action: () => Promise<unknown>, done: Tr): Promise<void> {
    this.busy.set(true);
    try {
      await action();
      this.suspending.set(null);
      this.toast.show(done);
    } catch {
      this.toast.show({ th: 'ทำรายการไม่สำเร็จ — ตรวจสถานะแล้วลองอีกครั้ง', en: 'Couldn’t do it — check the status and try again' });
    }
    this.all.set(await this.api.agencies().catch(() => this.all()));
    this.busy.set(false);
  }

  protected heads(a: AdminAgency): string {
    return a.heads.map((h) => h.display_name).join(', ') || '-';
  }

  protected headIds(a: AdminAgency): string {
    return a.heads.map((h) => h.id).join(', ') || '—';
  }
}

// ── D09 · ผู้ใช้ ──────────────────────────────────────────

/** ช่วงพักก่อนซ่อนตัวตนถาวร (วัน) — ตรงกับ DELETE_RECOVERY_DAYS ของ backend · ใช้แสดงวันสุดท้ายที่กู้ได้เท่านั้น */
const DELETE_RECOVERY_DAYS = 7;

const ROLE_LABEL: Record<string, Tr> = {
  admin: { th: 'แอดมิน', en: 'Admin' },
  owner: { th: 'เจ้าของบ้าน', en: 'Owner' },
  officer: { th: 'เจ้าหน้าที่', en: 'Officer' },
  head: { th: 'หัวหน้า', en: 'Head' },
  technician: { th: 'ช่างติดตั้ง', en: 'Installer' },
  site_owner: { th: 'เจ้าของสถานที่', en: 'Site owner' },
  guard: { th: 'ยาม', en: 'Guard' },
};

/** TanStack Table (Tech-Stack) — เรียงรายชื่อผู้ใช้ */
const USER_FEATURES = tableFeatures({ rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns });
const USER_COLUMNS: ColumnDef<typeof USER_FEATURES, AdminUser>[] = [
  { id: 'name', accessorFn: (u) => u.name, header: 'name' },
  { id: 'phone', accessorFn: (u) => u.phone, header: 'phone' },
  { id: 'status', accessorFn: (u) => (u.deleted_at ? 2 : u.status === 'active' ? 0 : 1), header: 'status' },
];

@Component({
  selector: 'app-admin-users',
  imports: [UserPlan, Icon, AdminTechnicianCreate],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page" data-testid="admin-d09">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'ผู้ใช้', en: 'Users' }) }}</h1>
          <p>{{ total() }} {{ i18n.t({ th: 'บัญชี · การเปิดดูข้อมูลส่วนบุคคลถูกบันทึก', en: 'accounts · viewing personal data is logged' }) }}</p>
        </div>
      </div>
      <div class="toolbar">
        <form class="lookup" (submit)="$event.preventDefault(); search()">
          <label class="search-box">
            <app-icon name="search" [size]="18" />
            <input type="search" data-testid="admin-users-search" [attr.aria-label]="i18n.t({ th: 'ค้นเบอร์โทรหรือชื่อ', en: 'Search phone or name' })" [placeholder]="i18n.t({ th: 'ค้นเบอร์โทรหรือชื่อ', en: 'Search phone or name' })" [value]="q()" (input)="q.set($any($event.target).value)" />
          </label>
          <button type="submit" class="btn secondary">{{ i18n.t({ th: 'ค้น', en: 'Search' }) }}</button>
        </form>
        <div class="mw-seg easy-hide" role="group" [attr.aria-label]="i18n.t({ th: 'กรองตามบทบาท', en: 'Filter by role' })">
          @for (f of roleFilters; track f.v) {
            <button type="button" [attr.data-testid]="'admin-users-filter-' + f.v" [attr.aria-pressed]="roleFilter() === f.v && !pendingDelete()" (click)="roleFilter.set(f.v); setPending(false)">{{ i18n.t(f.label) }} @if (!pendingDelete()) { <span class="n">{{ roleCounts()[f.v] }}</span> }</button>
          }
          <button type="button" [attr.aria-pressed]="pendingDelete()" (click)="setPending(true)">{{ i18n.t({ th: 'รอลบ', en: 'Pending deletion' }) }} @if (pendingDelete()) { <span class="n">{{ total() }}</span> }</button>
        </div>
        <!-- D5: จัดกลุ่มรายชื่อตามสถานะ -->
        <label class="groupby">
          <span class="muted small">{{ i18n.t({ th: 'จัดกลุ่ม', en: 'Group' }) }}</span>
          <select [value]="groupBy()" (change)="groupBy.set($any($event.target).value)">
            <option value="status">{{ i18n.t({ th: 'ตามสถานะ', en: 'By status' }) }}</option>
            <option value="none">{{ i18n.t({ th: 'ไม่จัดกลุ่ม', en: 'No grouping' }) }}</option>
          </select>
        </label>
      </div>

      <app-admin-technician-create (created)="search()" />

      <div class="split">
      <aside class="detail">
      @if (selected(); as u) {
        <section class="card stack">
          <div class="who-head">
            <span class="avatar" aria-hidden="true">{{ initialOf(u.name) }}</span>
            <div>
              <strong>{{ u.name }}</strong>
              <span class="muted small block">{{ u.phone }}</span>
            </div>
          </div>
          <p class="small">
            @for (b of badges(u); track b) {
              <span class="chip">{{ i18n.t(roleLabel[b]) }}</span>
            }
            @if (u.agency) {
              <span class="muted"> · {{ u.agency.name }} ({{ u.agency.status }})</span>
            }
          </p>
          <p class="small">
            {{ i18n.t({ th: 'สถานะบัญชี: ', en: 'Account: ' }) }}<strong [class.danger-text]="u.status === 'disabled'">{{ u.status === 'active' ? i18n.t({ th: 'ใช้งาน', en: 'active' }) : i18n.t({ th: 'ปิด', en: 'disabled' }) }}</strong>
          </p>
          <a class="btn big easy-only" [href]="'tel:' + u.phone">{{ i18n.t({ th: 'โทร ', en: 'Call ' }) }}{{ u.phone }}</a>
          @if (temp(); as t) {
            <div class="info-box">
              <span class="small">{{ i18n.t({ th: 'รหัสชั่วคราว (แสดงครั้งเดียว — ให้ผู้ใช้เปลี่ยนตอนเข้าสู่ระบบ)', en: 'Temporary password (shown once — they must change it at sign-in)' }) }}</span>
              <p class="temp">{{ t }}</p>
            </div>
          }
          @if (error(); as e) {
            <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
          }
          @if (u.deleted_at) {
            <div class="info-box">
              <strong>{{ i18n.t({ th: 'ผู้ใช้ขอลบบัญชีนี้', en: 'The user asked to delete this account' }) }}</strong>
              <span class="small block">{{ i18n.t({ th: 'ขอเมื่อ ', en: 'Requested ' }) }}{{ dayText(u.deleted_at) }} · {{ i18n.t({ th: 'กู้ได้ถึง ', en: 'restorable until ' }) }}{{ restoreUntil(u.deleted_at) }}</span>
              <span class="muted small block">{{ i18n.t({ th: 'หลังจากนั้นระบบจะซ่อนตัวตนถาวร (ชื่อ เบอร์ ข้อมูลส่วนตัว) และกู้ไม่ได้อีก · บันทึกการสแกนและการเข้าถึงข้อมูลยังคงอยู่', en: 'After that the identity is permanently scrubbed (name, phone, personal data) and cannot be restored · scan and access logs are kept' }) }}</span>
            </div>
            <button type="button" class="btn" [disabled]="busy()" (click)="restore(u)">{{ i18n.t({ th: 'กู้บัญชีนี้', en: 'Restore this account' }) }}</button>
          } @else {
          <div class="two">
            <button type="button" class="btn secondary" [disabled]="busy()" (click)="reset(u)">{{ i18n.t({ th: 'รีเซ็ตรหัส', en: 'Reset password' }) }}</button>
            @if (u.status === 'active') {
              <button type="button" class="btn secondary outline-danger easy-hide" [disabled]="busy()" (click)="setStatus(u, 'disabled')">{{ i18n.t({ th: 'ปิดบัญชี', en: 'Disable' }) }}</button>
            } @else {
              <button type="button" class="btn easy-hide" [disabled]="busy()" (click)="setStatus(u, 'active')">{{ i18n.t({ th: 'เปิดบัญชี', en: 'Enable' }) }}</button>
            }
          </div>
          }
        </section>
        @if (badges(u).includes('owner') && !u.deleted_at) {
          <app-user-plan [userId]="u.id" />
        }
      } @else {
        <section class="card empty desktop-only">
          <p class="muted">{{ i18n.t({ th: 'เลือกผู้ใช้จากรายการ เพื่อรีเซ็ตรหัส ปิด/เปิดบัญชี หรือดูแพ็กเกจ', en: 'Pick a user from the list to reset the password, enable/disable the account or see the plan' }) }}</p>
        </section>
      }
      </aside>

      <nav class="list">
        <div class="list-head ucols desktop-only">
          @for (h of userHeaders(); track h.id) {
            <button
              type="button"
              class="th"
              [attr.aria-label]="i18n.t(userHeadLabel(h.column.id)) + (h.column.getIsSorted() ? ' — ' + i18n.t(h.column.getIsSorted() === 'asc' ? { th: 'น้อยไปมาก', en: 'ascending' } : { th: 'มากไปน้อย', en: 'descending' }) : '')"
              (click)="h.column.getToggleSortingHandler()?.($event)"
            >
              {{ i18n.t(userHeadLabel(h.column.id)) }}<span class="arrow" aria-hidden="true">{{ sortMark(h.column.getIsSorted()) }}</span>
            </button>
          }
        </div>
        @for (g of userGroups(); track g.key) {
          @if (g.label) {
            <p class="group-head">{{ g.label }} <span class="n">{{ g.items.length }}</span></p>
          }
        @for (u of g.items; track u.id) {
          <button type="button" class="row ucols" [attr.data-testid]="'admin-user-row-' + u.id" [class.on]="u.id === selectedId()" (click)="select(u.id)">
            <strong class="name">{{ u.name }}</strong>
            <span class="info small"><span class="muted">{{ u.phone }}</span> · {{ roles(u) }}</span>
            <span class="st">
              @if (u.deleted_at) {
                <span class="chip warn">{{ i18n.t({ th: 'รอลบ', en: 'Pending deletion' }) }}</span>
              } @else {
                <span class="chip" [class.ok]="u.status === 'active'" [class.danger]="u.status === 'disabled'">{{ u.status === 'active' ? i18n.t({ th: 'ใช้งาน', en: 'Active' }) : i18n.t({ th: 'ปิด', en: 'Off' }) }}</span>
              }
            </span>
          </button>
        } @empty {
          @if (usersFailed()) {
            <p class="row muted"><span class="grow danger-text">{{ i18n.t({ th: 'โหลดรายชื่อผู้ใช้ไม่สำเร็จ', en: 'Couldn’t load users' }) }}</span><button type="button" class="see-all" (click)="search()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button></p>
          } @else {
            <p class="row muted">{{ i18n.t({ th: 'ไม่พบผู้ใช้', en: 'No users found' }) }}</p>
          }
        }
        }
      </nav>
      @if (users().length < total()) {
        <button type="button" class="btn secondary" [disabled]="loadingMore()" (click)="loadMore()">
          {{ loadingMore() ? i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) : i18n.t({ th: 'โหลดเพิ่ม ', en: 'Load more ' }) + users().length + '/' + total() }}
        </button>
      }
      </div>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
      min-inline-size: 0;
      text-align: start;
    }
    /* D5: หัวกลุ่มรายชื่อตามสถานะ */
    .block {
      display: block;
    }
    .lookup {
      flex: 1 1 320px;
      display: flex;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
    }
    .lookup .search-box {
      flex: 1;
      min-inline-size: 0;
    }
    .lookup .btn {
      flex: none;
      /* global .btn บนมือถือ = เต็มความกว้าง ทำให้ปุ่ม "ค้น" ทับช่องค้นหาในแถบเดียวกัน */
      inline-size: auto;
    }
    .two {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    /* แถวที่เลือก: พื้นอ่อน + วงขอบ 2px ครบทุกด้าน (เดิมแถบสีหนาด้านซ้าย) */
    .row.on {
      box-shadow: inset 0 0 0 2px var(--brand);
      background: var(--brand-lighter);
    }
    /* มือถือ: รายละเอียดอยู่เหนือรายการ · จอคอม: รายการซ้าย รายละเอียดขวา (ติดบนเมื่อเลื่อน) */
    .split {
      display: flex;
      flex-direction: column;
      gap: var(--gap);
    }
    .detail {
      display: flex;
      flex-direction: column;
      gap: var(--gap);
      min-inline-size: 0;
    }
    @media (min-width: 1360px) {
      .split {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 400px;
        align-items: start;
      }
      .detail {
        order: 0;
        grid-column: 2;
        grid-row: 1;
        position: sticky;
        inset-block-start: 16px;
      }
      .split > .list {
        grid-column: 1;
        grid-row: 1;
      }
    }
    .ucols {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas: 'name st' 'info st';
      gap: 2px 12px;
      align-items: center;
      text-align: start;
    }
    .ucols .name {
      grid-area: name;
      overflow-wrap: break-word;
    }
    .ucols .info {
      grid-area: info;
    }
    .ucols .st {
      grid-area: st;
    }
    .list-head.ucols > :nth-child(1) {
      grid-area: name;
    }
    .list-head.ucols > :nth-child(2) {
      grid-area: info;
    }
    .list-head.ucols > :nth-child(3) {
      grid-area: st;
    }
    @media (min-width: 1024px) {
      .ucols {
        grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.6fr) 84px;
        grid-template-areas: 'name info st';
        gap: 12px;
      }
    }
    .n {
      margin-inline-start: 4px;
      font-variant-numeric: tabular-nums;
      opacity: 0.75;
    }
    .who-head {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .avatar {
      display: grid;
      place-items: center;
      inline-size: 44px;
      block-size: 44px;
      border-radius: 50%;
      background: var(--brand-light);
      color: var(--brand-dark);
      font-weight: var(--fw-strong);
    }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 40px 24px;
      text-align: center;
      color: var(--text-muted);
    }
    button.row {
      inline-size: 100%;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    .temp {
      font-size: var(--fs-xl);
      font-weight: var(--fw-strong);
      letter-spacing: 0.06em;
    }
    .chip {
      margin-inline-end: 4px;
    }
  `,
})
export class AdminUsers implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly url = screenUrl;
  protected readonly roleLabel = ROLE_LABEL;
  /** ?id= จากหน้าอื่น */
  readonly id = input<string>();
  protected readonly selectedId = linkedSignal<string | null>(() => this.id() ?? null);
  protected readonly q = signal('');
  protected readonly users = signal<AdminUser[]>([]);
  /** ค้นหาไม่สำเร็จ (ห้ามขึ้น "ไม่พบผู้ใช้") */
  protected readonly usersFailed = signal(false);
  protected readonly total = signal(0);
  protected readonly loadingMore = signal(false);
  private page = 1;
  /** ?role= จากเมนูย่อยข้างซ้าย */
  readonly roleParam = input<string | undefined>(undefined, { alias: 'role' });
  protected readonly roleFilter = linkedSignal<'all' | 'owner' | 'officer' | 'head' | 'admin' | 'technician' | 'site_owner' | 'guard' | 'off'>(() => {
    const r = this.roleParam();
    return r === 'owner' || r === 'officer' || r === 'head' || r === 'admin' || r === 'technician' || r === 'site_owner' || r === 'guard' || r === 'off' ? r : 'all';
  });
  protected readonly roleFilters: { v: 'all' | 'owner' | 'officer' | 'head' | 'admin' | 'technician' | 'site_owner' | 'guard' | 'off'; label: Tr }[] = [
    { v: 'all', label: { th: 'ทั้งหมด', en: 'All' } },
    { v: 'owner', label: { th: 'เจ้าของบ้าน', en: 'Owners' } },
    { v: 'officer', label: { th: 'เจ้าหน้าที่', en: 'Officers' } },
    { v: 'head', label: { th: 'หัวหน้า', en: 'Heads' } },
    { v: 'admin', label: { th: 'แอดมิน', en: 'Admins' } },
    { v: 'technician', label: { th: 'ช่างติดตั้ง', en: 'Installers' } },
    { v: 'site_owner', label: { th: 'เจ้าของสถานที่', en: 'Site owners' } },
    { v: 'guard', label: { th: 'ยาม', en: 'Guards' } },
    { v: 'off', label: { th: 'ปิดบัญชี', en: 'Disabled' } },
  ];
  private readonly inFilter = (f: string, u: AdminUser): boolean => (f === 'all' ? true : f === 'off' ? u.status === 'disabled' : this.badges(u).includes(f));
  protected readonly roleCounts = computed(() => {
    const out: Record<string, number> = {};
    for (const f of this.roleFilters) out[f.v] = this.users().filter((u) => this.inFilter(f.v, u)).length;
    return out;
  });
  protected readonly shown = computed(() => this.users().filter((u) => this.inFilter(this.roleFilter(), u)));
  /** ตารางผู้ใช้ — TanStack Table v9 */
  protected readonly userTable = injectTable(() => ({
    key: 'admin-users',
    features: USER_FEATURES,
    columns: USER_COLUMNS,
    data: this.shown(),
    initialState: { sorting: [{ id: 'name', desc: false }] },
  }));
  protected readonly userHeaders = computed(() => this.userTable.getHeaderGroups()[0]?.headers ?? []);
  private readonly userHeadLabels: Record<string, Tr> = {
    name: { th: 'ชื่อ', en: 'Name' },
    phone: { th: 'เบอร์โทร · บทบาท', en: 'Phone · roles' },
    status: { th: 'สถานะ', en: 'Status' },
  };

  protected userHeadLabel(id: string): Tr {
    return this.userHeadLabels[id] ?? { th: id, en: id };
  }

  protected sortMark(dir: false | 'asc' | 'desc'): string {
    return dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : '';
  }
  /** D5: จัดกลุ่มรายชื่อตามสถานะ */
  protected readonly groupBy = signal<'status' | 'none'>('status');
  protected readonly userGroups = computed(() => {
    const list = this.userTable.getRowModel().rows.map((r) => r.original);
    if (this.groupBy() === 'none') return [{ key: 'all', label: '', items: list }];
    const groups = [
      { key: 'active', label: this.i18n.t({ th: 'ใช้งาน', en: 'Active' }), items: list.filter((u) => !u.deleted_at && u.status === 'active') },
      { key: 'disabled', label: this.i18n.t({ th: 'ปิดบัญชี', en: 'Disabled' }), items: list.filter((u) => !u.deleted_at && u.status !== 'active') },
      { key: 'deleted', label: this.i18n.t({ th: 'รอลบ', en: 'Pending deletion' }), items: list.filter((u) => !!u.deleted_at) },
    ];
    const out = groups.filter((g) => g.items.length);
    return out.length ? out : [{ key: 'all', label: '', items: [] as AdminUser[] }];
  });
  protected readonly selected = computed(() => this.users().find((u) => u.id === this.selectedId()) ?? null);
  protected readonly temp = signal<string | null>(null);
  protected readonly initialOf = initialOf;
  protected readonly error = signal<Tr | null>(null);
  protected readonly busy = signal(false);
  /** แสดงเฉพาะบัญชีที่ผู้ใช้ขอลบและยังอยู่ในช่วงพัก (กู้ได้) */
  protected readonly pendingDelete = signal(false);

  async ngOnInit(): Promise<void> {
    await this.search();
  }

  protected setPending(on: boolean): void {
    if (this.pendingDelete() === on) return;
    this.pendingDelete.set(on);
    this.selectedId.set(null);
    this.temp.set(null);
    this.error.set(null);
    void this.search();
  }

  protected async search(): Promise<void> {
    const r = await this.api.users(this.q().trim(), undefined, 1, this.pendingDelete() ? 'pending' : undefined).catch(() => null);
    if (r) {
      this.users.set(r.data);
      this.total.set(r.total);
      this.page = 1;
      this.usersFailed.set(false);
    } else {
      // เก็บผลเดิมไว้ — ไม่ล้างเป็น "ไม่พบผู้ใช้" เพราะอาจแค่โหลดไม่ได้
      this.usersFailed.set(true);
    }
  }

  protected async loadMore(): Promise<void> {
    if (this.loadingMore() || this.users().length >= this.total()) return;
    this.loadingMore.set(true);
    try {
      const r = await this.api.users(this.q().trim(), undefined, this.page + 1, this.pendingDelete() ? 'pending' : undefined);
      this.users.update((list) => [...list, ...r.data]);
      this.total.set(r.total);
      this.page += 1;
    } catch {
      this.usersFailed.set(true);
    } finally {
      this.loadingMore.set(false);
    }
  }

  protected select(id: string): void {
    this.selectedId.set(id);
    this.temp.set(null);
    this.error.set(null);
  }

  protected badges(u: AdminUser): string[] {
    const out: string[] = u.roles.filter((r) => r.status === 'active').map((r) => r.role);
    if (u.agency?.is_head) out.push('head');
    return out;
  }

  protected roles(u: AdminUser): string {
    return this.badges(u).map((b) => this.i18n.t(ROLE_LABEL[b])).join(', ') || this.i18n.t({ th: 'ยังไม่มีบทบาท', en: 'no role yet' });
  }


  /** POST /admin/users/:id/reset-password → รหัสชั่วคราว ครั้งเดียว + เตะทุก session */
  protected async reset(u: AdminUser): Promise<void> {
    const ok = await this.confirm.ask({
      title: { th: `รีเซ็ตรหัสของ ${u.display_name || u.phone}?`, en: `Reset the password for ${u.display_name || u.phone}?` },
      body: {
        th: 'โทรกลับเบอร์ในบัญชีและถามยืนยันตัวแล้วหรือยัง? รหัสเดิมจะใช้ไม่ได้ทันที ผู้ใช้ถูกออกจากระบบทุกเครื่อง และต้องบอกรหัสชั่วคราวให้ผู้ใช้',
        en: 'Have you called the number on the account back and confirmed who it is? The old password stops working immediately, they are signed out everywhere, and you must give them the temporary password.',
      },
      confirm: { th: 'รีเซ็ตรหัส', en: 'Reset password' },
      danger: true,
    });
    if (!ok) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      this.temp.set((await this.api.resetPassword(u.id)).temp_password);
    } catch (err) {
      const e = apiError(err);
      this.error.set(e.code === 'CANNOT_CHANGE_SELF' ? { th: 'รีเซ็ตรหัสตัวเองไม่ได้ — ใช้เปลี่ยนรหัสผ่าน', en: 'Can’t reset yourself — use change password' } : { th: 'รีเซ็ตไม่สำเร็จ', en: 'Couldn’t reset' });
    } finally {
      this.busy.set(false);
    }
  }

  /** วันที่ (เวลาไทย) ของเวลาที่ API ส่งมา */
  /** วันที่เต็ม (มีปี) ตามรูปแบบกลาง (A8) */
  protected dayText(iso: string): string {
    return fmtDate(iso, this.i18n.lang());
  }

  /** วันสุดท้ายที่กู้ได้ = วันที่ขอลบ + ช่วงพัก (ค่าเดียวกับ DELETE_RECOVERY_DAYS ฝั่ง backend · ฝั่ง server ตัดสินจริง) */
  protected restoreUntil(deletedIso: string): string {
    return this.dayText(new Date(new Date(deletedIso).getTime() + DELETE_RECOVERY_DAYS * 86_400_000).toISOString());
  }

  /** POST /admin/users/:id/restore — กู้บัญชีที่ผู้ใช้ขอลบ (ยังไม่ครบ 7 วัน) */
  protected async restore(u: AdminUser): Promise<void> {
    const ok = await this.confirm.ask({
      title: { th: `กู้บัญชี ${u.display_name || u.phone}?`, en: `Restore ${u.display_name || u.phone}?` },
      body: {
        th: 'ผู้ใช้จะล็อกอินได้อีกครั้งด้วยรหัสผ่านเดิม · เครื่องที่เคยล็อกอินไว้ยังถูกออกจากระบบอยู่ ต้องล็อกอินใหม่ · ควรยืนยันกับเจ้าของบัญชีก่อนว่าต้องการกู้จริง',
        en: 'The user can sign in again with their old password · devices that were signed out stay signed out · confirm with the account owner first',
      },
      confirm: { th: 'กู้บัญชี', en: 'Restore' },
    });
    if (!ok) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.restoreUser(u.id);
      this.toast.show({ th: 'กู้บัญชีแล้ว', en: 'Account restored' });
      this.selectedId.set(null);
      await this.search();
    } catch (err) {
      const code = apiError(err).code;
      this.error.set(
        code === 'NOT_RESTORABLE'
          ? { th: 'เลยช่วงกู้คืนแล้ว — ข้อมูลส่วนตัวถูกซ่อนถาวรแล้ว กู้ไม่ได้', en: 'The recovery period has ended — personal data is permanently scrubbed' }
          : { th: 'กู้บัญชีไม่สำเร็จ ลองรีเฟรชรายการแล้วลองอีกครั้ง', en: 'Could not restore. Refresh the list and try again.' },
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async setStatus(u: AdminUser, status: 'active' | 'disabled'): Promise<void> {
    if (status === 'disabled') {
      const ok = await this.confirm.ask({
        title: { th: `ปิดบัญชี ${u.display_name || u.phone}?`, en: `Disable ${u.display_name || u.phone}?` },
        body: {
          th: 'ผู้ใช้จะถูกออกจากระบบทุกเครื่องทันที และเข้าสู่ระบบไม่ได้จนกว่าจะเปิดบัญชีใหม่',
          en: 'They will be signed out on every device and cannot sign in until you enable the account again.',
        },
        confirm: { th: 'ปิดบัญชี', en: 'Disable' },
        danger: true,
      });
      if (!ok) return;
    }
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.setUserStatus(u.id, status);
      this.toast.show(status === 'active' ? { th: 'เปิดบัญชีแล้ว', en: 'Enabled' } : { th: 'ปิดบัญชีแล้ว', en: 'Disabled' });
      await this.search();
    } catch (err) {
      const e = apiError(err);
      this.error.set(e.code === 'CANNOT_CHANGE_SELF' ? { th: 'ปิดบัญชีตัวเองไม่ได้', en: 'Can’t disable yourself' } : { th: 'ทำรายการไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t do it' });
    } finally {
      this.busy.set(false);
    }
  }
}

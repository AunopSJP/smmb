import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { fmtWhen } from '../../core/time';
import { TourApi, type TourOwnerRequest, type TourResetRequest } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { EmptyState } from '../../shared/state-view';
import { Icon } from '../../shared/icon';

/** D18 · คำขอแพ็กเกจจุดตรวจ (สมัคร/เพิ่มบทบาท + ขอลืมรหัส) */
@Component({
  selector: 'app-admin-tour',
  imports: [PageHeader, RouterLink, EmptyState, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'คำขอแพ็กเกจจุดตรวจ', en: 'Guard-tour requests' })" back="/admin/system" />
    <div class="stack admin-tour">
      <div class="tour-stats">
        <div class="card"><span>{{ i18n.t({ th: 'คำขอเปิดใช้', en: 'Package requests' }) }}</span><strong>{{ owners().length }}</strong></div>
        <div class="card"><span>{{ i18n.t({ th: 'ขอลืมรหัส', en: 'Password resets' }) }}</span><strong>{{ resets().length }}</strong></div>
      </div>
      <div class="segmented" role="tablist">
        <button type="button" role="tab" [attr.aria-selected]="tab() === 'owners'" [class.on]="tab() === 'owners'" (click)="setTab('owners')">{{ i18n.t({ th: 'คำขอเปิดใช้', en: 'Package requests' }) }} {{ owners().length }}</button>
        <button type="button" role="tab" [attr.aria-selected]="tab() === 'reset'" [class.on]="tab() === 'reset'" (click)="setTab('reset')">{{ i18n.t({ th: 'ขอลืมรหัส', en: 'Password resets' }) }} {{ resets().length }}</button>
      </div>
      @if (tab() === 'owners') {
        @if (!owners().length) {
          <div class="card">
            <app-empty-state icon="pin" [title]="i18n.t({ th: 'ไม่มีคำขอเปิดใช้ค้างอยู่', en: 'No package requests waiting' })" [hint]="i18n.t({ th: 'เมื่อเจ้าของสถานที่สมัครแพ็กเกจจุดตรวจ คำขอจะขึ้นที่นี่', en: 'When a site owner applies for the guard-tour package, the request appears here.' })" />
          </div>
        }
        @for (r of owners(); track r.id) {
          <div class="card request-card">
            <span class="icon-bubble" aria-hidden="true"><app-icon name="pin" [size]="20" /></span>
            <div class="min-w-0 flex-1">
              <strong>{{ r.name }}</strong>
              <p class="muted small">{{ r.phone }}@if (r.site_name) { · {{ r.site_name }} } · {{ when(r.created_at) }}</p>
              <div class="flex gap-2 mt-2">
                <button class="btn small" (click)="decide(r, true)">{{ i18n.t({ th: 'อนุมัติ', en: 'Approve' }) }}</button>
                <button class="btn secondary small danger-text" (click)="decide(r, false)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Reject' }) }}</button>
              </div>
            </div>
          </div>
        }
      } @else {
        @if (!resets().length) {
          <div class="card">
            <app-empty-state icon="key" [title]="i18n.t({ th: 'ไม่มีคำขอลืมรหัส', en: 'No password reset requests' })" [hint]="i18n.t({ th: 'ยามที่ลืมรหัสจะส่งคำขอมาที่นี่ — โทรยืนยันก่อนออก รหัสชั่วคราว', en: 'Guards who forget their password send a request here — verify by phone before issuing a temporary password.' })" />
          </div>
        }
        @for (r of resets(); track r.id) {
          <div class="card request-card">
            <span class="icon-bubble" aria-hidden="true"><app-icon name="key" [size]="20" /></span>
            <div class="min-w-0 flex-1">
              <strong>{{ r.kind === 'login_help' ? i18n.t({ th: 'แจ้งว่าเข้าระบบไม่ได้', en: 'Cannot sign in' }) : i18n.t({ th: 'ขอลืมรหัส', en: 'Forgot password' }) }} · {{ r.name }}</strong>
              <p class="muted small">{{ r.phone }}@if (r.site) { · {{ r.site.name }} } · {{ r.owners.join(', ') || i18n.t({ th: 'ไม่พบเจ้าของ', en: 'no active owner' }) }}</p>
              <p class="muted small">{{ when(r.created_at) }}</p>
              @if (r.kind === 'reset') {
                <button class="btn small mt-2" (click)="reset(r)">{{ i18n.t({ th: 'รีเซ็ตรหัส', en: 'Reset password' }) }}</button>
              }
            </div>
          </div>
        }
        @if (temp(); as t) {
          <div class="info-box" role="status">
            <p class="small">{{ i18n.t({ th: 'รหัสชั่วคราว (แสดงครั้งเดียว) — โทรบอกยามแล้วให้เปลี่ยนตอนเข้าสู่ระบบ', en: 'Temporary password (shown once) — call the guard and ask them to change it' }) }}</p>
            <p class="mono text-lg">{{ t }}</p>
          </div>
        }
      }
      @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
      <p class="muted small easy-hide">{{ i18n.t({ th: 'เพิ่มเจ้าของสถานที่ตรง ๆ ได้ที่หน้าผู้ใช้', en: 'You can also create a site owner from the Users page' }) }} — <a routerLink="/admin/users" [queryParams]="{ role: 'site_owner' }">{{ i18n.t({ th: 'ไปหน้าผู้ใช้', en: 'Users' }) }}</a></p>
    </div>
  `,
})
export class AdminTour implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  protected readonly tab = signal<'owners' | 'reset'>('owners');
  protected readonly owners = signal<TourOwnerRequest[]>([]);
  protected readonly resets = signal<TourResetRequest[]>([]);
  protected readonly error = signal<Tr | null>(null);
  protected readonly temp = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async setTab(t: 'owners' | 'reset'): Promise<void> {
    this.tab.set(t);
    await this.load();
  }
  protected async load(): Promise<void> {
    try {
      this.owners.set(await this.api.adminOwnerRequests());
      this.resets.set(await this.api.adminResetRequests());
    } catch {
      this.error.set({ th: 'โหลดคำขอไม่สำเร็จ', en: 'Could not load requests' });
    }
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
  protected async decide(r: TourOwnerRequest, approve: boolean): Promise<void> {
    const reason = approve ? undefined : (prompt(this.i18n.t({ th: 'เหตุผลที่ปฏิเสธ', en: 'Reason for rejection' })) ?? '');
    if (!approve && reason === null) return;
    try {
      await this.api.decideOwnerRequest(r.id, approve, reason);
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.error.set(e.code === 'REQUEST_NOT_PENDING' ? { th: 'คำขอนี้ถูกจัดการแล้ว', en: 'This request was already handled' } : { th: 'ดำเนินการไม่สำเร็จ', en: 'Action failed' });
    }
  }
  protected async reset(r: TourResetRequest): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ยืนยันว่าโทรยืนยันตัวตนแล้ว?', en: 'Confirm you verified the guard by phone?' }))) return;
    try {
      const out = await this.api.resolveReset(r.id);
      this.temp.set(out.temp_password);
      await this.load();
    } catch {
      this.error.set({ th: 'รีเซ็ตไม่สำเร็จ', en: 'Reset failed' });
    }
  }
}

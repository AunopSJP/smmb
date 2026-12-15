import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { fmtWhen } from '../../core/time';
import { TourApi, type TourDispute, type TourOwnerRequest, type TourPilotReport, type TourResetRequest } from '../../core/tour-api';
import { EmptyState } from '../../shared/state-view';
import { Icon } from '../../shared/icon';

/** D18 · คำขอแพ็กเกจจุดตรวจ (สมัคร/เพิ่มบทบาท + ขอลืมรหัส) */
@Component({
  selector: 'app-admin-tour',
  imports: [RouterLink, EmptyState, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page admin-tour" data-testid="admin-d18">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'คำขอแพ็กเกจจุดตรวจ', en: 'Guard-tour requests' }) }}</h1>
          <p>{{ i18n.t({ th: 'เจ้าของสถานที่สมัครเอง · โทรยืนยันก่อนอนุมัติ', en: 'Site owners apply themselves · verify by phone before approving' }) }}</p>
        </div>
        <div class="act">
          <a class="mw-btn" routerLink="/admin/system">{{ i18n.t({ th: 'กลับระบบ', en: 'Back to system' }) }}</a>
        </div>
      </div>
      <div class="tour-stats">
        <div class="card"><span>{{ i18n.t({ th: 'คำขอเปิดใช้', en: 'Package requests' }) }}</span><strong>{{ owners().length }}</strong></div>
        <div class="card"><span>{{ i18n.t({ th: 'ขอลืมรหัส', en: 'Password resets' }) }}</span><strong>{{ resets().length }}</strong></div>
        <div class="card"><span>{{ i18n.t({ th: 'โต้แย้งรอตัดสิน', en: 'Open disputes' }) }}</span><strong>{{ openDisputes() }}</strong></div>
      </div>
      <div class="mw-seg" role="tablist">
        <button type="button" role="tab" data-testid="admin-d18-tab-owners" [attr.aria-selected]="tab() === 'owners'" [class.on]="tab() === 'owners'" (click)="setTab('owners')">{{ i18n.t({ th: 'คำขอเปิดใช้', en: 'Package requests' }) }} {{ owners().length }}</button>
        <button type="button" role="tab" data-testid="admin-d18-tab-reset" [attr.aria-selected]="tab() === 'reset'" [class.on]="tab() === 'reset'" (click)="setTab('reset')">{{ i18n.t({ th: 'ขอลืมรหัส', en: 'Password resets' }) }} {{ resets().length }}</button>
        <button type="button" role="tab" data-testid="admin-d18-tab-disputes" [attr.aria-selected]="tab() === 'disputes'" [class.on]="tab() === 'disputes'" (click)="setTab('disputes')">{{ i18n.t({ th: 'โต้แย้งจุดพลาด', en: 'Disputes' }) }} {{ disputes().length }}</button>
        <button type="button" role="tab" data-testid="admin-d18-tab-pilot" [attr.aria-selected]="tab() === 'pilot'" [class.on]="tab() === 'pilot'" (click)="setTab('pilot')">{{ i18n.t({ th: 'รายงานนำร่อง', en: 'Pilot report' }) }}</button>
      </div>
      @if (tab() === 'owners') {
        <div class="mw-2">
          <div class="stack">
            @if (!owners().length) {
              <div class="card">
                <app-empty-state icon="pin" [title]="i18n.t({ th: 'ไม่มีคำขอเปิดใช้ค้างอยู่', en: 'No package requests waiting' })" [hint]="i18n.t({ th: 'เมื่อเจ้าของสถานที่สมัครแพ็กเกจจุดตรวจ คำขอจะขึ้นที่นี่', en: 'When a site owner applies for the guard-tour package, the request appears here.' })" />
              </div>
            }
            @for (r of owners(); track r.id) {
              <div class="card request-card" data-testid="admin-d18-request">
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
          </div>
          <section class="mw-card" data-testid="admin-d18-sites">
            <div class="ch"><b>{{ i18n.t({ th: 'สถานที่ที่ใช้งาน', en: 'Active sites' }) }}</b><span>{{ pilotSites().length }}</span></div>
            @for (s of pilotSites(); track s.site_id) {
              <div class="mw-li">
                <span class="grow">
                  <b>{{ s.site_name }}</b>
                  <small>{{ s.owner_name }} · {{ s.rounds }} {{ i18n.t({ th: 'รอบ', en: 'rounds' }) }} · {{ s.first_pass_pct ?? '—' }}%</small>
                </span>
              </div>
            } @empty {
              <p class="mw-empty">{{ i18n.t({ th: 'ยังไม่มีสถานที่ในระบบ', en: 'No sites yet' }) }}</p>
            }
          </section>
        </div>
      } @else if (tab() === 'reset') {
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
      } @else if (tab() === 'disputes') {
        @if (!disputes().length) {
          <div class="card">
            <app-empty-state icon="pin" [title]="i18n.t({ th: 'ไม่มีคำโต้แย้ง', en: 'No disputes' })" [hint]="i18n.t({ th: 'เมื่อเจ้าของหรือผู้ดูแลโต้แย้งจุดพลาด รายการจะขึ้นที่นี่', en: 'Disputes raised by owners or site managers appear here.' })" />
          </div>
        }
        @for (d of disputes(); track d.id) {
          <div class="card request-card">
            <span class="icon-bubble" aria-hidden="true"><app-icon name="pin" [size]="20" /></span>
            <div class="min-w-0 flex-1">
              <strong>{{ d.site_name }} · {{ d.disputed_by_name }}</strong>
              <p class="muted small">{{ when(d.created_at) }} · {{ disputeStatus(d.status) }}</p>
              <p class="small mt-1">{{ d.reason }}</p>
              @if (d.resolution_note) { <p class="muted small">{{ i18n.t({ th: 'ผลตัดสิน', en: 'Decision' }) }}: {{ d.resolution_note }}</p> }
            </div>
          </div>
        }
      } @else {
        @if (pilot(); as p) {
          <p class="muted small">{{ p.period.days }} {{ i18n.t({ th: 'วันล่าสุด', en: 'days' }) }}</p>
          <div class="tour-stats">
            <div class="card">
              <span>{{ i18n.t({ th: 'สแกนผ่านครั้งแรก', en: 'First-pass scans' }) }}</span>
              <strong>{{ p.summary.first_pass_pct ?? '—' }}%</strong>
              <small>≥ {{ p.thresholds.first_pass_pct }}% · {{ p.summary.first_attempts }} {{ i18n.t({ th: 'ครั้ง', en: 'attempts' }) }}</small>
            </div>
            <div class="card">
              <span>{{ i18n.t({ th: 'จุดพลาดที่ยืนยันเดินจริง', en: 'Confirmed missed' }) }}</span>
              <strong>{{ p.summary.confirmed_pct ?? '—' }}%</strong>
              <small>≤ {{ p.thresholds.confirmed_pct }}% · {{ p.summary.confirmed_points }}/{{ p.summary.missed_points }}</small>
            </div>
            <div class="card">
              <span>{{ i18n.t({ th: 'ด่วนรอบพลาด → ผู้ดูแล (มัธยฐาน)', en: 'Urgent missed round → manager (median)' }) }}</span>
              <strong>{{ p.summary.urgent.median_seconds ?? '—' }} {{ i18n.t({ th: 'วิ', en: 's' }) }}</strong>
              <small>≤ {{ p.thresholds.urgent_seconds }} {{ i18n.t({ th: 'วิ', en: 's' }) }} · {{ i18n.t({ th: 'เกิน', en: 'over' }) }} {{ p.summary.urgent.over_60 }}</small>
            </div>
            <div class="card">
              <span>{{ i18n.t({ th: 'เปิดสรุป ≥4 วัน/สัปดาห์', en: 'Digest ≥4 days/week' }) }}</span>
              <strong>{{ p.summary.digest_ok_sites }}/{{ p.summary.digest_sites }}</strong>
              <small>{{ i18n.t({ th: 'เป้า 3 จาก 4 สัปดาห์', en: 'Target 3 of 4 weeks' }) }}</small>
            </div>
            <div class="card">
              <span>Uptime</span>
              <strong>—</strong>
              <small>{{ i18n.t({ th: 'อ่านจาก UptimeRobot (ภายนอก)', en: 'From UptimeRobot (external)' }) }}</small>
            </div>
          </div>
          @for (s of p.sites; track s.site_id) {
            <div class="card">
              <div class="flex items-start justify-between gap-2">
                <div><strong>{{ s.site_name }}</strong><p class="muted small">{{ s.owner_name }} · {{ s.rounds }} {{ i18n.t({ th: 'รอบ', en: 'rounds' }) }}</p></div>
                <span class="chip" [class.ok]="s.digest_ok" [class.warn]="!s.digest_ok">{{ s.digest_ok ? '✓' : '!' }}</span>
              </div>
              <p class="small mt-2">{{ i18n.t({ th: 'ผ่านครั้งแรก', en: 'First pass' }) }} {{ s.first_pass_pct ?? '—' }}% · {{ i18n.t({ th: 'จุดพลาด', en: 'Missed' }) }} {{ s.missed_points }} · {{ i18n.t({ th: 'ยืนยันเดินจริง', en: 'Confirmed' }) }} {{ s.confirmed_pct ?? '—' }}%</p>
              <p class="muted small">{{ i18n.t({ th: 'เปิดสรุป 4 สัปดาห์', en: 'Digest opens 4 weeks' }) }}: {{ s.digest_days_by_week.join(' / ') }} {{ i18n.t({ th: 'วัน', en: 'days' }) }} · {{ s.digest_ok_weeks }}/4</p>
            </div>
          }
          @if (!p.sites.length) { <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีสถานที่ในระบบ', en: 'No sites yet' }) }}</p> }
        } @else {
          <p class="muted small">{{ i18n.t({ th: 'กำลังโหลดรายงาน…', en: 'Loading report…' }) }}</p>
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
  protected readonly tab = signal<'owners' | 'reset' | 'disputes' | 'pilot'>('owners');
  protected readonly owners = signal<TourOwnerRequest[]>([]);
  protected readonly resets = signal<TourResetRequest[]>([]);
  protected readonly disputes = signal<TourDispute[]>([]);
  protected readonly pilot = signal<TourPilotReport | null>(null);
  protected readonly pilotSites = computed(() => this.pilot()?.sites ?? []);
  protected readonly error = signal<Tr | null>(null);
  protected readonly temp = signal<string | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async setTab(t: 'owners' | 'reset' | 'disputes' | 'pilot'): Promise<void> {
    this.tab.set(t);
    await this.load();
  }
  protected openDisputes(): number {
    return this.disputes().filter((d) => d.status === 'open').length;
  }
  protected disputeStatus(status: TourDispute['status']): string {
    const map: Record<TourDispute['status'], Tr> = {
      open: { th: 'รอตัดสิน', en: 'Waiting' },
      accepted: { th: 'รับแล้ว (ยืนยันว่าเดินจริง)', en: 'Accepted (walked)' },
      rejected: { th: 'ปฏิเสธ', en: 'Rejected' },
    };
    return this.i18n.t(map[status]);
  }
  protected async load(): Promise<void> {
    try {
      this.owners.set(await this.api.adminOwnerRequests());
      this.resets.set(await this.api.adminResetRequests());
      this.disputes.set((await this.api.adminDisputes()).data);
      this.pilot.set(await this.api.adminPilot().catch(() => this.pilot()));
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

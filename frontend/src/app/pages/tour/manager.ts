import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n';
import { fmtTime, fmtWhen } from '../../core/time';
import { TourApi, type TourDispute, type TourSiteDetail } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';
import { TourMap } from '../../shared/tour-map';

/** M01 · สถานที่ที่ดูแล (ผู้ดูแลสถานที่ · อ่านอย่างเดียว — D-34) */
@Component({
  selector: 'app-manager-home',
  imports: [PageHeader, RouterLink, EmptyState, LoadError, LoadingRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'สถานที่ที่ดูแล', en: 'My site' })" />
    <div class="stack">
      @if (loading()) { <app-loading-rows /> }
      @else if (error()) { <app-load-error (retry)="load()" /> }
      @else if (!sites().length) {
        <app-empty-state
          [title]="i18n.t({ th: 'ยังไม่มีสถานที่ที่ได้รับมอบหมาย', en: 'No site assigned yet' })"
          [hint]="i18n.t({ th: 'ติดต่อเจ้าของสถานที่', en: 'Contact the site owner' })"
        />
      } @else {
        @for (s of sites(); track s.id) {
          <a class="card block text-inherit no-underline" [routerLink]="['/manager/s', s.id]">
            <strong class="text-lg">{{ s.name }}</strong>
            <p class="small mt-1">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ s.progress.done }}/{{ s.progress.total }}</p>
            @if (s.current_round) {
              <p class="muted small">{{ i18n.t({ th: 'รอบนี้ถึง', en: 'Round ends' }) }} {{ time(s.current_round.end_at) }}</p>
            } @else if (s.next_round) {
              <p class="muted small">{{ i18n.t({ th: 'รอบหน้า', en: 'Next' }) }} {{ when(s.next_round.start_at) }}</p>
            }
            <p class="muted small">
              {{ i18n.t({ th: 'พลาด 24 ชม.', en: 'Missed 24h' }) }} {{ s.missed_24h }} ·
              {{ i18n.t({ th: 'ปัญหาที่เปิดอยู่', en: 'Open issues' }) }} {{ s.open_issues }}
            </p>
            @if (s.progress.total) { <div class="progress mt-2"><span [style.width.%]="(s.progress.done / s.progress.total) * 100"></span></div> }
          </a>
        }
      }
    </div>
  `,
})
export class ManagerHome implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  protected readonly sites = signal<Awaited<ReturnType<TourApi['managedSites']>>>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      this.sites.set(await this.api.managedSites());
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  protected time(iso: string): string {
    return fmtTime(iso);
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
}

/** M02 · ภาพรวมสถานที่ของผู้ดูแล — แผนที่/จุด/บันทึก อ่านอย่างเดียว */
@Component({
  selector: 'app-manager-site',
  imports: [PageHeader, LoadingRows, LoadError, TourMap],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="d()?.site?.name ?? i18n.t({ th: 'ภาพรวมสถานที่', en: 'Site overview' })" back="/manager" />
    @if (loading()) { <app-loading-rows /> }
    @else if (error()) { <app-load-error (retry)="load()" /> }
    @else if (d(); as detail) {
      <div class="stack">
        <p class="small m-0!">
          {{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ detail.site.progress.done }}/{{ detail.site.progress.total }}
          · {{ i18n.t({ th: 'พลาด 24 ชม.', en: 'Missed 24h' }) }} {{ detail.site.missed_24h }}
          · {{ i18n.t({ th: 'ปัญหาที่เปิดอยู่', en: 'Open issues' }) }} {{ detail.site.open_issues }}
        </p>
        @if (detail.site.current_round) {
          <p class="muted small m-0!">{{ i18n.t({ th: 'รอบนี้ถึง', en: 'Round ends' }) }} {{ time(detail.site.current_round.end_at) }}</p>
        } @else if (detail.site.next_round) {
          <p class="muted small m-0!">{{ i18n.t({ th: 'รอบหน้า', en: 'Next' }) }} {{ when(detail.site.next_round.start_at) }}</p>
        }
        <app-tour-map [center]="detail.site.center" [radius]="detail.site.radius_m" [checkpoints]="mapPoints()" [height]="280" />
        <section class="stack">
          <strong>{{ i18n.t({ th: 'จุดตรวจ', en: 'Checkpoints' }) }}</strong>
          @for (c of detail.checkpoints; track c.id) {
            <div class="card flex items-center justify-between gap-2">
              <div><strong>{{ c.name }}</strong>@if (c.is_indoor) { <span class="chip">{{ i18n.t({ th: 'ในอาคาร', en: 'Indoor' }) }}</span> }</div>
              <span class="chip" [class.ok]="c.status === 'done'" [class.warn]="c.status === 'issue'">
                {{ c.status === 'done' ? i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) : c.status === 'issue' ? i18n.t({ th: 'มีปัญหา', en: 'Issue' }) : i18n.t({ th: 'ยังไม่ตรวจ', en: 'To do' }) }}
              </span>
            </div>
          }
        </section>
        <section class="stack">
          <div class="flex flex-wrap gap-1">
            @for (t of tabs; track t.id) {
              <button type="button" class="chip" [class.on]="tab() === t.id" [class.easy-hide]="t.id === 'scans'" (click)="switchTab(t.id)">{{ i18n.t(t.label) }}</button>
            }
          </div>
          @if (rows().length) {
            @for (r of rows(); track r.id) {
              <div class="card">
                @if (tab() === 'rounds') {
                  <strong>{{ when(r.start_at) }} – {{ time(r.end_at) }}</strong>
                  <p class="small">{{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ r.done }}/{{ r.total }}@if (r.missed.length) { · {{ i18n.t({ th: 'พลาด', en: 'Missed' }) }} {{ r.missed.length }} }</p>
                  <p class="muted small">{{ r.guards_on_shift?.length ? i18n.t({ th: 'ยาม', en: 'Guards' }) + ': ' + r.guards_on_shift.join(', ') : i18n.t({ th: 'ไม่มียามเข้าเวร', en: 'No guard was on shift' }) }}</p>
                  @if (r.missed.length) {
                    @if (r.disputes?.length) {
                      @for (d of r.disputes; track d.id) {
                        <div class="info-box mt-2">
                          <p class="small m-0!"><strong>{{ disputeStatus(d.status) }}</strong> · {{ d.disputed_by_name }} · {{ when(d.created_at) }}</p>
                          <p class="muted small m-0!">{{ d.reason }}</p>
                          @if (d.resolution_note) { <p class="muted small m-0!">{{ i18n.t({ th: 'ผลตัดสิน', en: 'Decision' }) }}: {{ d.resolution_note }}</p> }
                        </div>
                      }
                    } @else {
                      <button class="btn secondary small mt-2" (click)="dispute(r)">{{ i18n.t({ th: 'โต้แย้งจุดพลาด', en: 'Dispute missed points' }) }}</button>
                    }
                  }
                } @else if (tab() === 'scans') {
                  <strong>{{ r.checkpoint_name ?? '—' }} · {{ r.guard_name ?? '' }}</strong>
                  <p class="small">{{ resultText(r) }} · {{ when(r.at) }} @if (r.anomaly_flag) { <span class="chip danger-text">{{ i18n.t({ th: 'ผิดปกติ', en: 'Unusual' }) }}</span> }</p>
                } @else {
                  <strong>{{ r.checkpoint_name }} · {{ r.guard_name }}</strong>
                  <p class="small mt-1">{{ r.note }}</p>
                  <p class="muted small">{{ r.status === 'open' ? i18n.t({ th: 'ยังไม่ปิด', en: 'Open' }) : i18n.t({ th: 'ปิดแล้ว', en: 'Resolved' }) }} · {{ when(r.created_at) }}</p>
                }
              </div>
            }
          } @else {
            <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีข้อมูล', en: 'Nothing yet' }) }}</p>
          }
        </section>
      </div>
    }
  `,
})
export class ManagerSite implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly d = signal<TourSiteDetail | null>(null);
  protected readonly rows = signal<any[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly tab = signal<'issues' | 'rounds' | 'scans'>('rounds');
  protected readonly tabs = [
    { id: 'rounds' as const, label: { th: 'รอบ', en: 'Rounds' } },
    { id: 'scans' as const, label: { th: 'การสแกน', en: 'Scans' } },
    { id: 'issues' as const, label: { th: 'ปัญหา', en: 'Issues' } },
  ];
  protected readonly mapPoints = computed(() =>
    (this.d()?.checkpoints ?? []).map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng, status: c.status })),
  );

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const id = this.id() ?? '';
      this.d.set(await this.api.managedSite(id));
      await this.loadTab();
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }
  protected async switchTab(tab: 'issues' | 'rounds' | 'scans'): Promise<void> {
    this.tab.set(tab);
    await this.loadTab();
  }
  private async loadTab(): Promise<void> {
    const out = await this.api.managedLogs(this.id() ?? '', this.tab());
    this.rows.set(out.data);
  }
  /** D-41 — ผู้ดูแลยื่นโต้แย้งได้ (เจ้าของเป็นผู้ตัดสิน) */
  protected async dispute(r: any): Promise<void> {
    const reason = prompt(this.i18n.t({ th: 'เหตุผลที่โต้แย้ง (อย่างน้อย 5 ตัวอักษร)', en: 'Reason for the dispute (at least 5 characters)' }));
    if (!reason || reason.trim().length < 5) return;
    try {
      await this.api.disputeRound(String(r.id), reason.trim());
      await this.loadTab();
    } catch {
      // เงียบ — รายการยังแสดงสถานะเดิม
    }
  }
  protected disputeStatus(status: TourDispute['status']): string {
    const map: Record<TourDispute['status'], { th: string; en: string }> = {
      open: { th: 'รอตัดสิน', en: 'Waiting' },
      accepted: { th: 'รับคำโต้แย้ง (ยืนยันว่าเดินจริง)', en: 'Accepted (walked confirmed)' },
      rejected: { th: 'ปฏิเสธคำโต้แย้ง', en: 'Rejected' },
    };
    return this.i18n.t(map[status]);
  }
  protected time(iso: string | null): string {
    return iso ? fmtTime(iso) : '—';
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
  protected resultText(r: { result?: string; reason?: string | null }): string {
    const map: Record<string, { th: string; en: string }> = {
      pass: { th: 'ผ่าน', en: 'Passed' },
      pass_no_gps: { th: 'ผ่าน (ไม่มีพิกัดยืนยัน)', en: 'Passed (no location)' },
      REPEAT: { th: 'ผ่าน (ซ้ำในรอบ)', en: 'Passed (repeat)' },
      GPS_WEAK: { th: 'GPS ยังไม่แม่น', en: 'GPS weak' },
      OUT_OF_SITE: { th: 'นอกพื้นที่', en: 'Outside site' },
      OUT_OF_POINT: { th: 'ไกลจุดตรวจ', en: 'Too far' },
      OUTSIDE_ROUND: { th: 'นอกรอบ', en: 'Outside round' },
      BAD_QR: { th: 'QR ไม่ถูกต้อง', en: 'Bad QR' },
      OLD_QR: { th: 'QR เก่า', en: 'Old QR' },
      NO_LOCATION: { th: 'ไม่มีพิกัด', en: 'No location' },
      NOT_YOUR_SITE: { th: 'ไม่ใช่สถานที่ของคุณ', en: 'Not your site' },
    };
    if (r.reason && map[r.reason]) return this.i18n.t(map[r.reason]);
    if (r.result && map[r.result]) return this.i18n.t(map[r.result]);
    return r.result ?? '';
  }
}

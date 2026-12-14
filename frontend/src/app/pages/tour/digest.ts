import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../core/i18n';
import { TourApi, type TourDigest } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';

/** P10/M03 · สรุปเมื่อคืน (D-39) — เจ้าของ/ผู้ดูแลเห็นเฉพาะสถานที่ของตัวเอง */
@Component({
  selector: 'app-tour-digest',
  imports: [PageHeader, EmptyState, LoadError, LoadingRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'สรุปเมื่อคืน', en: 'Last night' })" [back]="back()" />
    @if (loading()) { <app-loading-rows /> }
    @else if (error()) { <app-load-error (retry)="load()" /> }
    @else if (d(); as d) {
      <div class="stack">
        <p class="muted small m-0!">{{ d.date }}</p>
        <p class="card m-0!">{{ d.line }}</p>
        @if (!d.sites.length) {
          <app-empty-state [title]="i18n.t({ th: 'เมื่อคืนไม่มีรอบตรวจ', en: 'No rounds last night' })" [hint]="i18n.t({ th: 'สรุปจะส่งเฉพาะวันที่มีรอบ', en: 'Summaries are only sent on days with rounds' })" />
        } @else {
          @for (s of d.sites; track s.id) {
            <div class="card">
              <div class="flex items-center justify-between gap-2">
                <strong>{{ s.name }}</strong>
                <strong>{{ s.percent }}%</strong>
              </div>
              <div class="progress mt-2"><span [style.width.%]="s.percent"></span></div>
              @if (s.avg_7d !== null) {
                <p class="muted small mt-2">
                  {{ i18n.t({ th: 'เทียบเฉลี่ย 7 วัน', en: '7-day average' }) }}: {{ s.avg_7d }}%
                  @if (s.percent - s.avg_7d > 0) { <span class="chip ok">+{{ s.percent - s.avg_7d }}</span> }
                  @else if (s.percent - s.avg_7d < 0) { <span class="chip warn">{{ s.percent - s.avg_7d }}</span> }
                </p>
              }
              <p class="small mt-2">
                {{ i18n.t({ th: 'รอบครบ', en: 'Complete rounds' }) }} {{ s.rounds_complete }}/{{ s.rounds }}
                · {{ i18n.t({ th: 'จุดพลาด', en: 'Missed points' }) }} {{ s.missed_points }}
                @if (s.rounds_zero_scan) { · {{ i18n.t({ th: 'รอบไม่มีการสแกน', en: 'Rounds with no scans' }) }} {{ s.rounds_zero_scan }} }
              </p>
              <p class="muted small">
                {{ i18n.t({ th: 'ปัญหาเปิดอยู่', en: 'Open issues' }) }} {{ s.issues_open }}
                · {{ i18n.t({ th: 'สแกนผิดปกติ', en: 'Unusual scans' }) }} {{ s.anomalies }}
                · {{ i18n.t({ th: 'แจ้งเข้าระบบไม่ได้', en: 'Sign-in reports' }) }} {{ s.login_help }}
                @if (s.disputes_open) { · {{ i18n.t({ th: 'โต้แย้งรอตัดสิน', en: 'Disputes waiting' }) }} {{ s.disputes_open }} }
              </p>
              @if (s.guards.length) {
                <p class="muted small easy-hide">{{ i18n.t({ th: 'ยามที่สแกน', en: 'Guards who scanned' }) }}: {{ s.guards.join(', ') }}</p>
              }
            </div>
          }
        }
      </div>
    }
  `,
})
export class TourDigestPage implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  protected readonly d = signal<TourDigest | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  /** ผู้ดูแลกลับ /manager · เจ้าของ/เจ้าของสถานที่กลับ /site */
  protected back(): string {
    return this.router.url.startsWith('/manager') ? '/manager' : '/site';
  }
  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      this.d.set(await this.api.digest());
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }
}

import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { TourApi, type BlankQr, type InstallSummary, type MyInstallSite } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { QrImage } from '../../shared/qr-image';
import { EmptyState, LoadError, LoadingRows } from '../../shared/state-view';

/** โหมดเดินติดตั้ง (D-22 · R1-E10) — QR เปล่า → ติดจุดจริง → เก็บพิกัดเฉลี่ย 10 วิ → ผูกจุด */
@Component({
  selector: 'app-tour-install',
  imports: [PageHeader, QrImage, EmptyState, LoadError, LoadingRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'โหมดเดินติดตั้ง', en: 'Install mode' })" back="/site" />
    <div class="stack">
      @if (loading()) { <app-loading-rows /> }
      @else if (error()) { <app-load-error (retry)="load()" /> }
      @else if (!siteId()) {
        @if (!grants().length) {
          <app-empty-state [title]="i18n.t({ th: 'ยังไม่มีสิทธิ์ติดตั้ง', en: 'No installer access' })" [hint]="i18n.t({ th: 'เจ้าของสถานที่มอบสิทธิ์ผู้ติดตั้งให้ก่อน', en: 'The site owner must grant installer access first' })" />
        } @else {
          <p class="muted small m-0!">{{ i18n.t({ th: 'เลือกสถานที่ที่จะติดตั้ง', en: 'Choose a site to install' }) }}</p>
          @for (g of grants(); track g.site_id) {
            <button type="button" class="card block text-start text-inherit w-full!" (click)="selectSite(g.site_id)">
              <strong>{{ g.name }}</strong>
              @if (g.owner) { <span class="chip">{{ i18n.t({ th: 'เจ้าของ', en: 'Owner' }) }}</span> }
              @if (g.expires_at) { <p class="muted small mt-1">{{ i18n.t({ th: 'สิทธิ์ถึง', en: 'Access until' }) }} {{ when(g.expires_at) }}</p> }
            </button>
          }
        }
      } @else if (summary(); as s) {
        <div class="card">
          <strong class="text-lg">{{ s.site.name }}</strong>
          <p class="small mt-1">
            {{ i18n.t({ th: 'ติดตั้งแล้ว', en: 'Installed' }) }} {{ s.points - s.points_without_qr }}/{{ s.points }}
            · {{ i18n.t({ th: 'จุดยังไม่มี QR', en: 'Points without QR' }) }} {{ s.points_without_qr }}
            @if (s.avg_accuracy_m !== null) { · {{ i18n.t({ th: 'ความแม่นเฉลี่ย', en: 'Avg accuracy' }) }} {{ s.avg_accuracy_m }} m }
          </p>
        </div>

        @if (isOwner()) {
          <div class="card stack">
            <strong>{{ i18n.t({ th: 'QR เปล่า', en: 'Blank QR codes' }) }}</strong>
            <p class="muted small m-0!">{{ i18n.t({ th: 'พิมพ์ล่วงหน้าแล้วติดที่จุดจริง · ยามสแกนก่อนผูกจะขึ้น QR ไม่ถูกต้อง', en: 'Print ahead and stick at the real spot · guard scans before binding show Invalid QR' }) }}</p>
            <div class="flex flex-wrap gap-2">
              <button class="btn secondary" [disabled]="busy()" (click)="createBlanks()">{{ i18n.t({ th: 'สร้าง QR เปล่า 10 ใบ', en: 'Create 10 blank QR' }) }}</button>
              @if (s.blank_qrs.length) { <button class="btn secondary" (click)="print()">{{ i18n.t({ th: 'พิมพ์', en: 'Print' }) }}</button> }
            </div>
            @if (s.blank_qrs.length) {
              <section class="print-grid grid gap-3 grid-cols-2">
                @for (q of s.blank_qrs; track q.id) {
                  <div class="card text-center break-inside-avoid">
                    <app-qr-image [text]="q.url" [label]="q.print_code" />
                    <p class="mono mt-1">{{ q.print_code }}</p>
                  </div>
                }
              </section>
            }
          </div>
        }

        @if (s.blank_qrs.length) {
          <div class="card stack">
            <strong>{{ i18n.t({ th: 'ติดตั้งจุด', en: 'Install a checkpoint' }) }}</strong>
            @if (!installQr()) {
              <p class="muted small m-0!">{{ i18n.t({ th: 'ไปที่จุดจริง แตะ “ติดตั้งจุดนี้” แล้วถือเครื่องนิ่ง ๆ 10 วินาที', en: 'Go to the actual spot, tap “Install here”, and hold still for 10 seconds' }) }}</p>
              @for (q of s.blank_qrs; track q.id) {
                <button type="button" class="row w-full!" [disabled]="collecting()" (click)="startInstall(q)">
                  <span class="mono flex-1 text-start">{{ q.print_code }}</span>
                  @if (collecting() && pendingQr()?.id === q.id) { <span class="small">{{ samples().length }}/10</span> }
                  @else { <span class="chip">{{ i18n.t({ th: 'ติดตั้งจุดนี้', en: 'Install here' }) }}</span> }
                </button>
              }
            } @else {
              <p class="small m-0!">{{ i18n.t({ th: 'QR', en: 'QR' }) }} <span class="mono">{{ installQr()!.print_code }}</span></p>
              @if (collecting()) {
                <p class="small">{{ i18n.t({ th: 'กำลังเก็บพิกัด', en: 'Collecting location' }) }} {{ samples().length }}/10…</p>
              } @else if (samples().length) {
                <p class="small easy-hide">{{ i18n.t({ th: 'เก็บได้', en: 'Collected' }) }} {{ samples().length }} {{ i18n.t({ th: 'ครั้ง', en: 'samples' }) }} · {{ avgAccuracy() ?? '—' }} m</p>
                <label class="field"><span>{{ i18n.t({ th: 'ชื่อจุด', en: 'Checkpoint name' }) }}</span><input maxlength="80" [value]="name()" (input)="name.set($any($event.target).value)" /></label>
                <label class="row items-center gap-2"><input type="checkbox" [checked]="indoor()" (change)="indoor.set($any($event.target).checked)" /> <span>{{ i18n.t({ th: 'จุดในอาคาร (GPS อ่อน)', en: 'Indoor point (weak GPS)' }) }}</span></label>
                <button class="btn" [disabled]="busy() || !name().trim()" (click)="save()">{{ i18n.t({ th: 'ผูกจุดนี้', en: 'Bind this point' }) }}</button>
                <button class="btn secondary" [disabled]="busy()" (click)="cancelInstall()">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
              } @else {
                <p class="danger-text small">{{ i18n.t({ th: 'อ่านพิกัดไม่สำเร็จ — ลองใหม่', en: 'Could not read the location — try again' }) }}</p>
                <button class="btn secondary" (click)="cancelInstall()">{{ i18n.t({ th: 'ลองใหม่', en: 'Try again' }) }}</button>
              }
            }
          </div>
        }
        @if (msg(); as m) { <p class="ok-text small" role="status">{{ i18n.t(m) }}</p> }
      }
    </div>
  `,
})
export class TourInstallPage implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly grants = signal<MyInstallSite[]>([]);
  protected readonly summary = signal<InstallSummary | null>(null);
  protected readonly siteId = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly busy = signal(false);
  protected readonly msg = signal<Tr | null>(null);
  protected readonly collecting = signal(false);
  protected readonly pendingQr = signal<BlankQr | null>(null);
  protected readonly installQr = signal<BlankQr | null>(null);
  protected readonly samples = signal<{ lat: number; lng: number; accuracy: number | null }[]>([]);
  protected readonly name = signal('');
  protected readonly indoor = signal(false);

  async ngOnInit(): Promise<void> {
    const site = this.route.snapshot.queryParamMap.get('site');
    await this.load(site);
  }

  protected isOwner(): boolean {
    return this.grants().some((g) => g.site_id === this.siteId() && g.owner);
  }

  protected async load(site?: string | null): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const g = await this.api.myInstallGrants();
      this.grants.set(g.data);
      const target = site ?? this.siteId();
      if (target && g.data.some((x) => x.site_id === target)) {
        this.siteId.set(target);
        this.summary.set(await this.api.installSummary(target));
      } else if (target) {
        this.siteId.set(null);
      }
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected async selectSite(siteId: string): Promise<void> {
    this.siteId.set(siteId);
    await this.load(siteId);
  }

  protected async createBlanks(): Promise<void> {
    if (this.busy() || !this.siteId()) return;
    this.busy.set(true);
    try {
      await this.api.createBlankQrs(this.siteId()!, 10);
      await this.load(this.siteId());
    } catch (err) {
      const e = apiError(err);
      this.msg.set(e.code === 'BLANK_QR_LIMIT' ? { th: 'QR เปล่าเต็ม 100 ใบแล้ว', en: 'You already have 100 blank QR codes' } : { th: 'สร้าง QR ไม่สำเร็จ', en: 'Could not create QR codes' });
    } finally {
      this.busy.set(false);
    }
  }

  protected print(): void {
    window.print();
  }

  protected startInstall(qr: BlankQr): void {
    this.pendingQr.set(qr);
    this.collecting.set(true);
    this.samples.set([]);
    const collected: { lat: number; lng: number; accuracy: number | null }[] = [];
    let ticks = 0;
    const timer = setInterval(() => {
      navigator.geolocation?.getCurrentPosition(
        (p) => {
          collected.push({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy ?? null });
          this.samples.set([...collected]);
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 3000, maximumAge: 0 },
      );
      ticks += 1;
      if (ticks >= 10) {
        clearInterval(timer);
        this.collecting.set(false);
        if (collected.length) {
          this.installQr.set(qr);
          this.name.set('');
          this.indoor.set(false);
        } else {
          this.pendingQr.set(null);
          this.msg.set({ th: 'อ่านพิกัดไม่สำเร็จ — เปิดตำแหน่งแล้วลองใหม่', en: 'Could not read the location — turn on location and try again' });
        }
      }
    }, 1000);
  }

  protected avgAccuracy(): number | null {
    const acc = this.samples().map((s) => s.accuracy).filter((a): a is number => typeof a === 'number');
    return acc.length ? Math.round(acc.reduce((n, a) => n + a, 0) / acc.length) : null;
  }

  protected cancelInstall(): void {
    this.installQr.set(null);
    this.pendingQr.set(null);
    this.samples.set([]);
    this.collecting.set(false);
  }

  protected async save(): Promise<void> {
    const qr = this.installQr();
    if (!qr || this.busy()) return;
    this.busy.set(true);
    try {
      await this.api.installBind({
        code: qr.print_code,
        name: this.name().trim(),
        is_indoor: this.indoor(),
        samples: this.samples(),
      });
      this.cancelInstall();
      this.msg.set({ th: 'ผูกจุดแล้ว', en: 'Checkpoint installed' });
      await this.load(this.siteId());
    } catch (err) {
      const e = apiError(err);
      this.msg.set(
        e.code === 'CHECKPOINT_OUTSIDE_SITE'
          ? { th: 'จุดอยู่นอกขอบเขตสถานที่', en: 'The point is outside the site boundary' }
          : e.code === 'BAD_QR'
            ? { th: 'QR นี้ถูกใช้ไปแล้วหรือไม่ถูกต้อง', en: 'This QR was already used or is invalid' }
            : { th: 'ผูกจุดไม่สำเร็จ', en: 'Could not install the checkpoint' },
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected when(iso: string): string {
    return new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  }
}

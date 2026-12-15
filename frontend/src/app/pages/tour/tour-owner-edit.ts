import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { fmtTime, fmtWhen } from '../../core/time';
import { TourApi, type InstallGrant, type TourDispute, type TourGuardList, type TourManagerList, type TourNotifySettings, type TourQrSheet, type TourSharedDevices, type TourSiteDetail as TourSiteDetailData } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';
import { screenUrl } from '../../screens/registry';
import { LoadingRows, LoadError } from '../../shared/state-view';
import { NotificationList } from '../../shared/notification-list';
import { Icon } from '../../shared/icon';
import { QrImage } from '../../shared/qr-image';
import { TourMap, type TourMapPoint } from '../../shared/tour-map';
import { TourRouteEditor } from './tour-route-editor';

/** P04 · แก้ไขสถานที่ (ข้อมูล/จุดตรวจ/รอบ/ยาม) */
@Component({
  selector: 'app-tour-site-edit',
  imports: [PageHeader, RouterLink, LoadingRows, LoadError, TourMap, TourRouteEditor],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'แก้ไขสถานที่', en: 'Edit site' })" [back]="'/site/s/' + (id() ?? '')" />
    @if (loading()) { <app-loading-rows /> }
    @else if (error()) { <app-load-error (retry)="load()" /> }
    @else if (detail(); as d) {
      <div class="stack">
        <div class="segfull" role="tablist">
          @for (t of tabs; track t.id) {
            <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" [class.on]="tab() === t.id" (click)="tab.set(t.id)">{{ i18n.t(t.label) }}</button>
          }
        </div>

        @if (tab() === 'data') {
          <section class="stack">
            <div class="ios-group site-form-group">
              <label class="field"><span>{{ i18n.t({ th: 'ชื่อสถานที่', en: 'Site name' }) }}</span><input maxlength="80" [value]="name()" (input)="name.set($any($event.target).value)" /></label>
              <label class="field"><span>{{ i18n.t({ th: 'รัศมีขอบเขต (เมตร)', en: 'Boundary radius (m)' }) }}</span><input type="number" min="20" max="5000" [value]="radius()" (input)="radius.set(+$any($event.target).value)" /></label>
            </div>
            <button class="btn big-btn" (click)="saveSite()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
            <button class="btn secondary danger-text" (click)="removeSite()">{{ i18n.t({ th: 'ลบสถานที่', en: 'Delete site' }) }}</button>
            <div class="m-section">{{ i18n.t({ th: 'ช่วงลองใช้', en: 'Trial period' }) }}</div>
            <div class="ios-group site-form-group">
              @if (detail()?.site?.trial_active) {
                <p class="small m-0!">{{ i18n.t({ th: 'ช่วงลองใช้ถึง', en: 'Trial until' }) }} {{ when(detail()!.site.trial_until!) }}</p>
                <p class="muted small m-0!">{{ i18n.t({ th: 'ระหว่างนี้เจ้าของยังไม่รับเรื่องด่วน/สรุปเช้า — ทีมแอดมินดูผลแทน', en: 'During the trial the owner receives no urgent alerts or morning summary — the team watches instead' }) }}</p>
                <button class="btn secondary" (click)="setTrial(0)">{{ i18n.t({ th: 'เปิดใช้งานจริง', en: 'Go live' }) }}</button>
              } @else {
                <p class="muted small m-0!">{{ i18n.t({ th: 'เริ่มช่วงลองใช้ 3 วันเพื่อให้ยามคล่องก่อนเปิดใช้งานจริง', en: 'Start a 3-day trial so guards can get comfortable before going live' }) }}</p>
                <button class="btn secondary" (click)="setTrial(3)">{{ i18n.t({ th: 'เริ่มช่วงลองใช้ 3 วัน', en: 'Start 3-day trial' }) }}</button>
              }
            </div>
            <div class="m-section">{{ i18n.t({ th: 'โหมดเดินติดตั้ง', en: 'Install mode' }) }}</div>
            <div class="ios-group site-form-group">
              <p class="muted small m-0! easy-hide">{{ i18n.t({ th: 'พิมพ์ QR เปล่าไปติดที่จุดจริง แล้วใช้โหมดเดินติดตั้งเก็บพิกัดและผูกจุด', en: 'Print blank QR codes, stick them at the real spots, then use install mode to capture coordinates and bind them' }) }}</p>
              <div class="flex flex-wrap gap-2">
                <button class="btn secondary sm" (click)="createBlanks()">{{ i18n.t({ th: 'สร้าง QR เปล่า 10 ใบ', en: 'Create 10 blank QR' }) }}</button>
                <a class="btn secondary sm" [routerLink]="['/install']" [queryParams]="{ site: id() }">{{ i18n.t({ th: 'เปิดโหมดเดินติดตั้ง', en: 'Open install mode' }) }}</a>
              </div>
              <label class="field"><span>{{ i18n.t({ th: 'มอบสิทธิ์ผู้ติดตั้ง (เบอร์)', en: 'Grant installer (phone)' }) }}</span><input type="tel" [value]="installPhone()" (input)="installPhone.set($any($event.target).value)" /></label>
              <div class="flex items-end gap-2">
                <label class="field flex-1"><span>{{ i18n.t({ th: 'จำนวนวัน', en: 'Days' }) }}</span><input type="number" min="1" max="14" [value]="installDays()" (input)="installDays.set(+$any($event.target).value)" /></label>
                <button class="btn secondary sm" [disabled]="!installPhone().trim()" (click)="grantInstaller()">{{ i18n.t({ th: 'มอบสิทธิ์', en: 'Grant' }) }}</button>
              </div>
              @for (g of installers(); track g.id) {
                <div class="row" style="padding: 0">
                  <span class="grow small">{{ g.name }} · {{ g.phone }} · {{ when(g.expires_at!) }}</span>
                  <button class="btn secondary sm danger-text" (click)="revokeInstaller(g.id)">{{ i18n.t({ th: 'ยกเลิก', en: 'Revoke' }) }}</button>
                </div>
              }
            </div>
          </section>
        }

        @if (tab() === 'points') {
          <section class="stack">
            <app-tour-map
              [center]="d.site.center"
              [radius]="d.site.radius_m"
              [checkpoints]="mapPoints()"
              [editable]="true"
              [height]="280"
              (pointPicked)="cpLat.set($event.lat); cpLng.set($event.lng)"
            />
            <p class="m-foot">{{ i18n.t({ th: 'แตะแผนที่เพื่อเพิ่มจุด · สูงสุด 200 จุด', en: 'Tap the map to add a point · up to 200 points' }) }}</p>
            <div class="m-section" role="heading" aria-level="2">{{ i18n.t({ th: 'จุดตรวจ', en: 'Checkpoints' }) }} {{ d.checkpoints.length }} {{ i18n.t({ th: 'จุด', en: 'points' }) }}</div>
            @if (d.checkpoints.length) {
              <div class="ios-group">
                @for (c of d.checkpoints; track c.id; let i = $index) {
                  <div class="site-item">
                    <span class="house-badge">{{ i + 1 }}</span>
                    <div class="grow">
                      <strong>{{ c.name }}</strong>
                      @if (c.is_indoor) { <span class="chip">{{ i18n.t({ th: 'ในอาคาร', en: 'Indoor' }) }}</span> }
                      <p class="muted small m-0! mt-1">
                        {{ c.radius_m === null ? i18n.t({ th: 'ไม่เช็กรัศมี', en: 'No radius check' }) : i18n.t({ th: 'รัศมี', en: 'Radius' }) + ' ' + c.radius_m + ' ' + i18n.t({ th: 'ม.', en: 'm' }) }}
                        <span class="easy-hide"> · {{ c.lat.toFixed(5) }}, {{ c.lng.toFixed(5) }}</span>
                      </p>
                      @if (c.qr_print_code) { <p class="small mono m-0! mt-1">{{ c.qr_print_code }}</p> }
                      <div class="site-item-actions">
                        <button class="btn secondary sm" (click)="reissue(c.id)">{{ i18n.t({ th: 'ออก QR ใหม่', en: 'Reissue QR' }) }}</button>
                        <button class="btn secondary sm danger-text" (click)="removePoint(c.id)">{{ i18n.t({ th: 'ลบ', en: 'Delete' }) }}</button>
                      </div>
                    </div>
                  </div>
                }
              </div>
            }
            <details class="ios-group site-form-group" open>
              <summary style="cursor: pointer; font-weight: 600">{{ i18n.t({ th: 'เพิ่มจุดตรวจ', en: 'Add checkpoint' }) }}</summary>
              <div class="stack mt-2">
                <label class="field"><span>{{ i18n.t({ th: 'ชื่อจุด', en: 'Checkpoint name' }) }}</span><input maxlength="80" [value]="cpName()" (input)="cpName.set($any($event.target).value)" /></label>
                <div class="site-inline-fields">
                  <label class="field"><span>{{ i18n.t({ th: 'ละติจูด', en: 'Latitude' }) }}</span><input type="number" step="0.000001" [value]="cpLat()" (input)="cpLat.set(+$any($event.target).value)" /></label>
                  <label class="field"><span>{{ i18n.t({ th: 'ลองจิจูด', en: 'Longitude' }) }}</span><input type="number" step="0.000001" [value]="cpLng()" (input)="cpLng.set(+$any($event.target).value)" /></label>
                </div>
                <button type="button" class="btn secondary" (click)="locate()">{{ i18n.t({ th: 'ใช้ตำแหน่งปัจจุบัน', en: 'Use my location' }) }}</button>
                <label class="field"><span>{{ i18n.t({ th: 'รัศมีจุด (เมตร · 0 = ไม่เช็ค)', en: 'Checkpoint radius (m · 0 = off)' }) }}</span><input type="number" min="0" max="500" [value]="cpRadius()" (input)="cpRadius.set(+$any($event.target).value)" /></label>
                <label class="row items-center gap-2 small" style="padding: 0">
                  <input type="checkbox" [checked]="cpIndoor()" (change)="cpIndoor.set($any($event.target).checked)" />
                  <span>{{ i18n.t({ th: 'จุดในอาคาร (GPS ข้างในไม่แม่น · ยามสแกนได้โดยไม่ต้องมีพิกัด)', en: 'Indoor point (GPS is weak inside; guards can scan without a location)' }) }}</span>
                </label>
                <button class="btn" [disabled]="!cpName().trim()" (click)="addPoint()">{{ i18n.t({ th: 'เพิ่มจุด', en: 'Add checkpoint' }) }}</button>
              </div>
            </details>
            @if (pointError(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
          </section>
        }

        @if (tab() === 'schedule') {
          <section class="stack">
            <app-tour-route-editor
              [siteId]="id() ?? ''"
              [site]="d.site"
              [checkpoints]="d.checkpoints"
              [routesLimit]="routesLimit()"
              (saved)="load()"
            />
          </section>
        }

        @if (tab() === 'guards') {
          <section class="stack">
            @if (!guards()?.guards?.length) {
              <p class="muted small">{{ i18n.t({ th: 'ยังไม่มียาม — เพิ่มที่หน้า “ยาม”', en: 'No guards yet — add them on the Guards page' }) }}</p>
              <a class="btn secondary" routerLink="/site/guards">{{ i18n.t({ th: 'ไปหน้ายาม', en: 'Go to guards' }) }}</a>
            } @else {
              <div class="ios-group">
                @for (g of guards()!.guards; track g.id) {
                  <label class="row" style="cursor: pointer">
                    <input type="checkbox" [checked]="assigned().includes(g.id)" (change)="toggleGuard(g.id)" />
                    <span class="grow">{{ g.name }}</span>
                  </label>
                }
              </div>
              <button class="btn" (click)="saveGuards()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
            }
          </section>
          <section class="ios-group site-form-group">
            <strong>{{ i18n.t({ th: 'ผู้ดูแลสถานที่', en: 'Site manager' }) }}</strong>
            <p class="muted small m-0!">{{ i18n.t({ th: '1 คน/สถานที่ · ดูได้อย่างเดียว · ลิงก์ 7 วันใช้ครั้งเดียว', en: 'One per site · view only · a 7-day single-use link' }) }}</p>
            @for (m of managerList()?.managers ?? []; track m.id) {
              <div class="row" style="padding: 0">
                <span class="grow small">{{ m.name }} · {{ m.phone }}</span>
                <button class="btn secondary sm danger-text" (click)="removeManager(m.id)">{{ i18n.t({ th: 'ยกเลิก', en: 'Remove' }) }}</button>
              </div>
            }
            @for (i of managerList()?.invites ?? []; track i.id) {
              <div class="row" style="padding: 0">
                <span class="grow small">{{ i18n.t({ th: 'รอตอบรับ', en: 'Pending' }) }}: {{ i.name }} · {{ i.phone_masked }}</span>
                <button class="btn secondary sm danger-text" (click)="revokeManagerInvite(i.id)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
              </div>
            }
            @if (!managerList()?.managers?.length && !managerList()?.invites?.length) {
              <label class="field"><span>{{ i18n.t({ th: 'ชื่อผู้ดูแล', en: 'Manager name' }) }}</span><input maxlength="80" [value]="managerName()" (input)="managerName.set($any($event.target).value)" /></label>
              <label class="field"><span>{{ i18n.t({ th: 'เบอร์โทร', en: 'Phone' }) }}</span><input type="tel" inputmode="numeric" [value]="managerPhone()" (input)="managerPhone.set($any($event.target).value)" /></label>
              <button class="btn secondary" [disabled]="!managerName().trim() || !managerPhone().trim()" (click)="inviteManager()">{{ i18n.t({ th: 'สร้างลิงก์คำชวน', en: 'Create invite link' }) }}</button>
            }
            @if (managerLink(); as link) {
              <p class="small mono break-all m-0!">{{ link }}</p>
              <button class="btn secondary sm self-start" (click)="copyManagerLink()">{{ i18n.t({ th: 'คัดลอกลิงก์', en: 'Copy link' }) }}</button>
            }
          </section>
          <p class="m-foot">{{ i18n.t({ th: 'ตั้งค่าการแจ้งเตือนของสถานที่นี้ได้ที่หน้า “ตั้งค่า”', en: 'Notification settings for this site are on the Settings page' }) }}</p>
        }
        @if (msg(); as m) { <p class="ok-text small" role="status">{{ i18n.t(m) }}</p> }
      </div>
    }
  `,
})
export class TourSiteEdit implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  readonly id = input<string>();
  protected readonly tabs = [
    { id: 'data', label: { th: 'ข้อมูล', en: 'Details' } },
    { id: 'points', label: { th: 'จุดตรวจ', en: 'Checkpoints' } },
    { id: 'schedule', label: { th: 'รอบตรวจ', en: 'Rounds' } },
    { id: 'guards', label: { th: 'ยาม', en: 'Guards' } },
  ] as const;
  protected readonly tab = signal<'data' | 'points' | 'schedule' | 'guards'>('data');
  protected readonly detail = signal<TourSiteDetailData | null>(null);
  protected readonly guards = signal<TourGuardList | null>(null);
  protected readonly loading = signal(true);
  protected readonly error = signal(false);
  protected readonly msg = signal<Tr | null>(null);
  protected readonly pointError = signal<Tr | null>(null);
  protected readonly name = signal('');
  protected readonly radius = signal(150);
  /** เพดานเส้นทางของแพ็ก (0 = ไม่จำกัด) — D-14 · R1-F2 */
  protected readonly routesLimit = signal(0);
  protected readonly assigned = signal<string[]>([]);
  protected readonly sharedDevices = signal<TourSharedDevices | null>(null);
  protected readonly managerList = signal<TourManagerList | null>(null);
  protected readonly managerName = signal('');
  protected readonly managerPhone = signal('');
  protected readonly managerLink = signal<string | null>(null);
  protected readonly installers = signal<InstallGrant[]>([]);
  protected readonly installPhone = signal('');
  protected readonly installDays = signal(3);
  protected readonly cpName = signal('');
  protected readonly cpLat = signal(13.7563);
  protected readonly cpLng = signal(100.5018);
  protected readonly cpRadius = signal(30);
  /** จุดในอาคาร: GPS อ่อน — ไม่บังคับพิกัดแม่น (D-18) */
  protected readonly cpIndoor = signal(false);
  protected readonly mapPoints = computed<TourMapPoint[]>(() =>
    (this.detail()?.checkpoints ?? []).map((c) => ({ id: c.id, name: c.name, lat: c.lat, lng: c.lng, status: c.status })),
  );

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const d = await this.api.site(this.id() ?? '');
      this.detail.set(d);
      this.name.set(d.site.name);
      this.radius.set(d.site.radius_m);
      this.cpLat.set(d.site.center.lat);
      this.cpLng.set(d.site.center.lng);
      this.routesLimit.set((await this.api.myPlan().catch(() => null))?.limits.routes ?? 0);
      const g = await this.api.guards();
      this.guards.set(g);
      this.assigned.set(g.guards.filter((x) => x.sites.some((s) => s.id === d.site.id)).map((x) => x.id));
      this.sharedDevices.set(await this.api.sharedDevices(this.id() ?? '').catch(() => null));
      this.managerList.set(await this.api.siteManagers(this.id() ?? '').catch(() => null));
      this.installers.set((await this.api.installers(this.id() ?? '').catch(() => ({ data: [] }))).data);
    } catch {
      this.error.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  protected toggleGuard(id: string): void {
    this.assigned.update((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));
  }

  protected async saveSite(confirm = false): Promise<void> {
    try {
      await this.api.updateSite(this.id() ?? '', { name: this.name().trim(), radius_m: this.radius(), confirm });
      this.msg.set({ th: 'บันทึกแล้ว', en: 'Saved' });
      await this.load();
    } catch (err) {
      const e = apiError(err);
      if (e.code === 'POINTS_OUTSIDE_SITE') {
        this.msg.set({ th: 'มีจุดนอกขอบเขต — กดบันทึกอีกครั้งเพื่อยืนยัน', en: 'Some checkpoints fall outside — tap Save again to confirm' });
      } else this.msg.set({ th: 'บันทึกไม่สำเร็จ', en: 'Could not save' });
    }
  }

  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  protected async saveGuards(): Promise<void> {
    await this.api.assignGuards(this.id() ?? '', this.assigned());
    this.msg.set({ th: 'มอบหมายยามแล้ว', en: 'Guards assigned' });
  }

  protected async toggleShared(enabled: boolean): Promise<void> {
    try {
      await this.api.setSharedDevice(this.id() ?? '', enabled);
      this.msg.set(enabled ? { th: 'เปิดเครื่องกลางแล้ว', en: 'Shared device enabled' } : { th: 'ปิดเครื่องกลางแล้ว', en: 'Shared device disabled' });
      await this.load();
    } catch {
      this.msg.set({ th: 'บันทึกไม่สำเร็จ', en: 'Could not save' });
    }
  }

  protected async bindThisDevice(): Promise<void> {
    try {
      await this.api.bindSharedDevice(this.id() ?? '');
      this.msg.set({ th: 'ตั้งเครื่องนี้เป็นเครื่องกลางแล้ว', en: 'This device is now the shared device' });
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.msg.set(
        e.code === 'SHARED_DEVICE_DISABLED'
          ? { th: 'เปิด “ใช้เครื่องกลาง” ก่อน', en: 'Enable “shared device” first' }
          : { th: 'ผูกเครื่องไม่สำเร็จ', en: 'Could not bind this device' },
      );
    }
  }

  protected async unbindDevice(id: string): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ยกเลิกเครื่องกลางนี้?', en: 'Remove this shared device?' }))) return;
    await this.api.unbindSharedDeviceById(this.id() ?? '', id);
    await this.load();
  }

  protected async inviteManager(): Promise<void> {
    try {
      const out = await this.api.inviteManager(this.id() ?? '', { name: this.managerName().trim(), phone: this.managerPhone().trim() });
      this.managerLink.set(out.url);
      this.managerName.set('');
      this.managerPhone.set('');
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.msg.set(
        e.code === 'MANAGER_LIMIT'
          ? { th: 'สถานที่นี้มีผู้ดูแลแล้ว', en: 'This site already has a manager' }
          : e.code === 'INVALID_PHONE'
            ? { th: 'เบอร์โทรไม่ถูกต้อง', en: 'Phone number is invalid' }
            : { th: 'สร้างลิงก์ไม่สำเร็จ', en: 'Could not create the invite link' },
      );
    }
  }

  protected async copyManagerLink(): Promise<void> {
    const link = this.managerLink();
    if (link) await navigator.clipboard?.writeText(link).catch(() => undefined);
    this.msg.set({ th: 'คัดลอกลิงก์แล้ว', en: 'Link copied' });
  }

  protected async revokeManagerInvite(id: string): Promise<void> {
    await this.api.revokeManagerInvite(this.id() ?? '', id);
    this.managerLink.set(null);
    await this.load();
  }

  protected async removeManager(id: string): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ยกเลิกผู้ดูแลสถานที่คนนี้?', en: 'Remove this site manager?' }))) return;
    await this.api.removeManager(this.id() ?? '', id);
    await this.load();
  }

  protected async setTrial(days: number): Promise<void> {
    try {
      await this.api.setTrial(this.id() ?? '', days);
      this.msg.set(days === 0 ? { th: 'เปิดใช้งานจริงแล้ว', en: 'Site is live' } : { th: 'เริ่มช่วงลองใช้แล้ว', en: 'Trial started' });
      await this.load();
    } catch {
      this.msg.set({ th: 'เปลี่ยนช่วงลองใช้ไม่สำเร็จ', en: 'Could not change the trial' });
    }
  }

  protected async createBlanks(): Promise<void> {
    try {
      await this.api.createBlankQrs(this.id() ?? '', 10);
      this.msg.set({ th: 'สร้าง QR เปล่าแล้ว — เปิดโหมดเดินติดตั้งเพื่อพิมพ์', en: 'Blank QR created — open install mode to print' });
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.msg.set(e.code === 'BLANK_QR_LIMIT' ? { th: 'QR เปล่าเต็ม 100 ใบแล้ว', en: 'Already 100 blank QR codes' } : { th: 'สร้าง QR ไม่สำเร็จ', en: 'Could not create QR codes' });
    }
  }

  protected async grantInstaller(): Promise<void> {
    try {
      const g = await this.api.grantInstaller(this.id() ?? '', this.installPhone().trim(), this.installDays());
      this.installPhone.set('');
      this.msg.set({ th: `มอบสิทธิ์ถึง ${g.name} แล้ว`, en: `Installer access granted to ${g.name}` });
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.msg.set(
        e.code === 'USER_NOT_FOUND'
          ? { th: 'ไม่พบบัญชีที่ใช้เบอร์นี้', en: 'No account with this phone' }
          : e.code === 'ADMIN_CANNOT_INSTALL'
            ? { th: 'บัญชีแอดมินเป็นผู้ติดตั้งไม่ได้', en: 'Admin accounts cannot be installers' }
            : { th: 'มอบสิทธิ์ไม่สำเร็จ', en: 'Could not grant access' },
      );
    }
  }

  protected async revokeInstaller(id: string): Promise<void> {
    await this.api.revokeInstaller(this.id() ?? '', id);
    await this.load();
  }

  protected locate(): void {
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        this.cpLat.set(Number(p.coords.latitude.toFixed(6)));
        this.cpLng.set(Number(p.coords.longitude.toFixed(6)));
      },
      () => this.pointError.set({ th: 'อ่านตำแหน่งไม่สำเร็จ', en: 'Could not read your location' }),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  protected async addPoint(): Promise<void> {
    this.pointError.set(null);
    try {
      await this.api.addCheckpoint(this.id() ?? '', {
        name: this.cpName().trim(),
        lat: this.cpLat(),
        lng: this.cpLng(),
        radius_m: this.cpRadius() > 0 ? this.cpRadius() : null,
        is_indoor: this.cpIndoor(),
      });
      this.cpName.set('');
      this.cpIndoor.set(false);
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.pointError.set(
        e.code === 'CHECKPOINT_OUTSIDE_SITE'
          ? { th: 'จุดอยู่นอกขอบเขตสถานที่ — ขยายขอบเขตหรือเลือกตำแหน่งใหม่', en: 'Checkpoint is outside the site boundary' }
          : e.code === 'CHECKPOINT_LIMIT'
            ? { th: 'จุดตรวจครบ 200 จุดแล้ว', en: 'This site already has 200 checkpoints' }
            : { th: 'เพิ่มจุดไม่สำเร็จ', en: 'Could not add the checkpoint' },
      );
    }
  }

  protected async removePoint(id: string): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ลบจุดตรวจนี้?', en: 'Delete this checkpoint?' }))) return;
    await this.api.deleteCheckpoint(id);
    await this.load();
  }

  protected async reissue(id: string): Promise<void> {
    await this.api.reissueCheckpoint(id);
    await this.load();
  }

  protected async removeSite(): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'ลบสถานที่และจุดทั้งหมด?', en: 'Delete this site and all checkpoints?' }))) return;
    await this.api.deleteSite(this.id() ?? '');
    await this.router.navigate(['/site']);
  }
}

@Component({
  selector: 'app-tour-site-qr',
  imports: [PageHeader, LoadingRows, QrImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header
      [title]="i18n.t({ th: 'พิมพ์ QR', en: 'Print QR' })"
      [back]="'/site/s/' + (id() ?? '')"
      [action]="i18n.t({ th: 'พิมพ์', en: 'Print' })"
      [actionDisabled]="!sheet()?.checkpoints?.length"
      (actionClick)="print()"
    />
    @if (loading()) { <app-loading-rows /> }
    @else if (sheet(); as s) {
      <div class="stack">
        <div class="segfull" role="tablist" [attr.aria-label]="i18n.t({ th: 'แบบแผ่นพิมพ์', en: 'Print layout' })">
          <button type="button" role="tab" [attr.aria-selected]="layout() === 'a4'" [class.on]="layout() === 'a4'" (click)="layout.set('a4')">A4 · 6 {{ i18n.t({ th: 'ใบ', en: 'cards' }) }}</button>
          <button type="button" role="tab" [attr.aria-selected]="layout() === 'sticker'" [class.on]="layout() === 'sticker'" (click)="layout.set('sticker')">{{ i18n.t({ th: 'สติกเกอร์', en: 'Stickers' }) }}</button>
        </div>
        @if (s.checkpoints.length) {
          <section class="site-print-sheet" [class.stickers]="layout() === 'sticker'" data-testid="qr-print-sheet">
            @for (c of s.checkpoints; track c.id; let i = $index) {
              <div class="pq">
                <app-qr-image [text]="c.url" [label]="c.name" level="H" />
                <b>{{ i + 1 }} · {{ c.name }}</b>
                <span class="mono">{{ c.print_code }}</span>
              </div>
            }
          </section>
          <p class="m-foot">{{ i18n.t({ th: 'ติดแต่ละใบให้ตรงหมุดบนแผนที่ · ใต้ QR มีรหัสให้ยามพิมพ์แทนได้', en: 'Attach each card at its pin on the map · the code under the QR can be typed by a guard instead' }) }}</p>
          <p class="muted small m-0!">{{ i18n.t({ th: 'พิมพ์แล้วติดที่จุดตรวจ · มีรหัส 6 ตัวใต้ QR สำหรับพิมพ์เอง', en: 'Print and attach at each checkpoint · a 6-character code is printed under the QR' }) }}</p>
        } @else {
          <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีจุดตรวจ — เพิ่มจุดที่หน้าแก้ไขก่อนพิมพ์ QR', en: 'No checkpoints yet — add them on the edit page before printing QR' }) }}</p>
        }
        <button class="btn secondary" (click)="reissueAll()">{{ i18n.t({ th: 'ยกเลิก QR ทั้งหมดแล้วออกใหม่', en: 'Revoke all QR and reissue' }) }}</button>
      </div>
    }
  `,
})
export class TourSiteQr implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly sheet = signal<TourQrSheet | null>(null);
  protected readonly layout = signal<'a4' | 'sticker'>('a4');
  protected readonly loading = signal(true);

  async ngOnInit(): Promise<void> {
    try {
      this.sheet.set(await this.api.qrSheet(this.id() ?? ''));
    } finally {
      this.loading.set(false);
    }
  }
  protected print(): void {
    window.print();
  }
  protected async reissueAll(): Promise<void> {
    if (!confirm(this.i18n.t({ th: 'QR ใบเก่าจะใช้ไม่ได้ทันที — ยืนยัน?', en: 'Old QR codes stop working immediately — continue?' }))) return;
    await this.api.reissueAll(this.id() ?? '');
    this.sheet.set(await this.api.qrSheet(this.id() ?? ''));
  }
}

/** P06 · บันทึก (ปัญหา/รอบ/การสแกน) */
@Component({
  selector: 'app-tour-site-log',
  imports: [PageHeader, LoadingRows, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'บันทึก', en: 'Logs' })" [back]="'/site/s/' + (id() ?? '')" />
    <div class="stack">
      <div class="segfull" role="tablist">
        @for (t of tabs; track t.id) {
          <button type="button" role="tab" [attr.aria-selected]="tab() === t.id" [class.on]="tab() === t.id" (click)="setTab(t.id)">{{ i18n.t(t.label) }}</button>
        }
      </div>
      @if (loading()) { <app-loading-rows /> }
      @else if (!rows().length) { <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีข้อมูล', en: 'Nothing here yet' }) }}</p> }
      @else {
        <div class="ios-group" data-testid="site-log-list">
          @for (r of rows(); track r.id) {
            @if (tab() === 'issues') {
              <div class="site-log-row">
                <span class="status-ico" [class.miss]="r.status === 'open'" [class.done]="r.status !== 'open'">
                  <app-icon [name]="r.status === 'open' ? 'alert' : 'check'" [size]="13" />
                </span>
                <div class="grow">
                  <strong>{{ r.checkpoint_name }}</strong>
                  <p class="small m-0! mt-1">{{ r.note }}</p>
                  <p class="muted small m-0!">{{ r.guard_name }} · {{ when(r.created_at) }}</p>
                  <div class="site-item-actions">
                    @if (r.status === 'open') {
                      <button class="btn secondary sm" (click)="resolve(r.id)">{{ i18n.t({ th: 'ปิดปัญหา', en: 'Resolve' }) }}</button>
                    } @else {
                      <span class="chip ok">{{ i18n.t({ th: 'ปิดแล้ว', en: 'Resolved' }) }}</span>
                    }
                  </div>
                </div>
              </div>
            } @else if (tab() === 'rounds') {
              <div class="site-log-card">
                <strong>{{ when(r.start_at) }} – {{ time(r.end_at) }}</strong>
                <p class="small m-0!">
                  {{ i18n.t({ th: 'ตรวจแล้ว', en: 'Done' }) }} {{ r.done }}/{{ r.total }}@if (r.missed.length) { · {{ i18n.t({ th: 'พลาด', en: 'Missed' }) }} {{ r.missed.length }} }
                </p>
                @if (r.missed.length) { <p class="muted small m-0!">{{ r.missed[0].name }}@if (r.missed.length > 1) { +{{ r.missed.length - 1 }} }</p> }
                <p class="muted small m-0!">{{ r.guards_on_shift.length ? i18n.t({ th: 'ยาม', en: 'Guards' }) + ': ' + r.guards_on_shift.join(', ') : i18n.t({ th: 'ไม่มียามเข้าเวร', en: 'No guard was on shift' }) }}</p>
                @if (r.missed.length) {
                  @if (r.disputes?.length) {
                    @for (d of r.disputes; track d.id) {
                      <div class="info-box mt-2">
                        <p class="small m-0!">
                          <strong>{{ disputeStatus(d.status) }}</strong> · {{ d.disputed_by_name }} · {{ when(d.created_at) }}
                        </p>
                        <p class="muted small m-0!">{{ d.reason }}</p>
                        @if (d.resolution_note) { <p class="muted small m-0!">{{ i18n.t({ th: 'ผลตัดสิน', en: 'Decision' }) }}: {{ d.resolution_note }}</p> }
                        @if (d.status === 'open') {
                          <div class="flex gap-2 mt-2">
                            <button class="btn small" (click)="resolveDispute(d, 'accepted')">{{ i18n.t({ th: 'รับคำโต้แย้ง', en: 'Accept' }) }}</button>
                            <button class="btn secondary small danger-text" (click)="resolveDispute(d, 'rejected')">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Reject' }) }}</button>
                          </div>
                        }
                      </div>
                    }
                  } @else {
                    <div class="site-item-actions">
                      <button class="btn secondary sm" (click)="dispute(r)">{{ i18n.t({ th: 'โต้แย้งจุดพลาด', en: 'Dispute missed points' }) }}</button>
                    </div>
                  }
                }
              </div>
            } @else {
              <div class="site-log-row">
                <span class="status-ico" [class.done]="isPass(r)" [class.miss]="!isPass(r)">
                  <app-icon [name]="isPass(r) ? 'check' : 'close'" [size]="13" />
                </span>
                <div class="grow">
                  <strong>{{ r.checkpoint_name ?? '—' }} · {{ r.guard_name ?? '' }}</strong>
                  <p class="small m-0! mt-1">
                    {{ resultText(r) }}
                    @if (r.distance_point_m != null) { · {{ i18n.t({ th: 'ห่าง', en: 'Distance' }) }} {{ r.distance_point_m }} {{ i18n.t({ th: 'ม.', en: 'm' }) }} }
                    @if (r.anomaly_flag) { <span class="chip danger-text">{{ i18n.t({ th: 'ผิดปกติ', en: 'Unusual' }) }}</span> }
                  </p>
                </div>
                <span class="val">{{ time(r.at) }}</span>
              </div>
            }
          }
        </div>
        @if (total() > rows().length) { <button class="btn secondary" (click)="more()">{{ i18n.t({ th: 'ดูเพิ่ม', en: 'Load more' }) }}</button> }
      }
    </div>
  `,
})
export class TourSiteLog implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  readonly id = input<string>();
  protected readonly tabs = [
    { id: 'issues', label: { th: 'ปัญหา', en: 'Issues' } },
    { id: 'rounds', label: { th: 'รอบ', en: 'Rounds' } },
    { id: 'scans', label: { th: 'การสแกน', en: 'Scans' } },
  ] as const;
  protected readonly tab = signal<'issues' | 'rounds' | 'scans'>('issues');
  protected readonly rows = signal<any[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  private page = 1;

  async ngOnInit(): Promise<void> {
    await this.load(true);
  }

  protected async setTab(t: 'issues' | 'rounds' | 'scans'): Promise<void> {
    this.tab.set(t);
    this.page = 1;
    await this.load(true);
  }

  protected async load(reset: boolean): Promise<void> {
    this.loading.set(true);
    try {
      const out = await this.api.logs(this.id() ?? '', this.tab(), this.page);
      this.rows.set(reset ? out.data : [...this.rows(), ...out.data]);
      this.total.set(out.total);
    } finally {
      this.loading.set(false);
    }
  }

  protected async more(): Promise<void> {
    this.page++;
    await this.load(false);
  }

  protected async resolve(id: string): Promise<void> {
    await this.api.resolveIssue(id);
    await this.load(true);
  }

  /** D-41 · โต้แย้งจุดพลาด (เจ้าของ/ผู้ดูแล) — เหตุผล 5–1000 ตัวอักษร */
  protected async dispute(r: any): Promise<void> {
    const reason = prompt(this.i18n.t({ th: 'เหตุผลที่โต้แย้ง (อย่างน้อย 5 ตัวอักษร)', en: 'Reason for the dispute (at least 5 characters)' }));
    if (!reason || reason.trim().length < 5) return;
    try {
      await this.api.disputeRound(String(r.id), reason.trim());
      await this.load(true);
    } catch {
      // เงียบ — ปุ่มจะยังอยู่ให้ลองใหม่; error ที่สำคัญ (ปิดรับ/ซ้ำ) แสดงผ่าน API interceptor
    }
  }

  /** เจ้าของตัดสินคำโต้แย้ง — บันทึกเหตุผลผลตัดสิน */
  protected async resolveDispute(d: TourDispute, status: 'accepted' | 'rejected'): Promise<void> {
    const note = prompt(
      status === 'accepted'
        ? this.i18n.t({ th: 'หมายเหตุการรับคำโต้แย้ง (ไม่บังคับ)', en: 'Acceptance note (optional)' })
        : this.i18n.t({ th: 'เหตุผลที่ปฏิเสธ', en: 'Reason for rejection' }),
    );
    if (note === null) return;
    try {
      await this.api.resolveDispute(d.id, status, note.trim() || undefined);
      await this.load(true);
    } catch {
      // เงียบ — รายการจะยังแสดงสถานะเดิม
    }
  }

  protected disputeStatus(status: TourDispute['status']): string {
    const map: Record<TourDispute['status'], Tr> = {
      open: { th: 'รอตัดสิน', en: 'Waiting' },
      accepted: { th: 'รับคำโต้แย้ง (ยืนยันว่าเดินจริง)', en: 'Accepted (walked confirmed)' },
      rejected: { th: 'ปฏิเสธคำโต้แย้ง', en: 'Rejected' },
    };
    return this.i18n.t(map[status]);
  }
  protected time(iso: string): string {
    return fmtTime(iso);
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
  protected isPass(r: any): boolean {
    return r.result === 'pass' || r.result === 'pass_no_gps' || r.reason === 'REPEAT';
  }
  protected resultText(r: any): string {
    const map: Record<string, Tr> = {
      pass: { th: 'ผ่าน', en: 'Pass' },
      REPEAT: { th: 'ผ่าน (ซ้ำในรอบ)', en: 'Pass (repeat)' },
      GPS_WEAK: { th: 'GPS ยังไม่แม่น', en: 'GPS weak' },
      OUT_OF_SITE: { th: 'นอกพื้นที่', en: 'Outside site' },
      OUT_OF_POINT: { th: 'ไกลจุดตรวจ', en: 'Too far from checkpoint' },
      OUTSIDE_ROUND: { th: 'นอกรอบ', en: 'Outside round' },
      BAD_QR: { th: 'QR ไม่ถูกต้อง', en: 'Bad QR' },
      OLD_QR: { th: 'QR เก่า', en: 'Old QR' },
      NO_LOCATION: { th: 'ไม่มีพิกัด', en: 'No location' },
      NOT_YOUR_SITE: { th: 'ไม่ใช่สถานที่ของคุณ', en: 'Not your site' },
    };
    if (r.reason && map[r.reason]) return this.i18n.t(map[r.reason]);
    if (r.result === 'pass') return this.i18n.t(map['pass']);
    if (r.result === 'pass_no_gps') return this.i18n.t({ th: 'ผ่าน (ไม่มีพิกัดยืนยัน)', en: 'Passed (no location confirmed)' });
    return r.result as string;
  }
}

/** P07 · ยาม */
@Component({
  selector: 'app-tour-site-guards',
  imports: [PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'ยาม', en: 'Guards' })" />
    <div class="stack">
      <button type="button" class="btn big-btn" (click)="showInvite.set(!showInvite())" data-testid="guard-invite-toggle">
        <app-icon name="link" [size]="20" /> {{ i18n.t({ th: 'สร้างลิงก์ชวนยาม', en: 'Create guard invite link' }) }}
      </button>
      <p class="m-foot site-foot-center">{{ i18n.t({ th: 'เพิ่มยาม (ส่งลิงก์คำชวน 7 วัน) · ลิงก์ใช้ได้ครั้งเดียว อายุ 7 วัน · คุณไม่เห็นรหัสผ่านของยาม', en: 'Add a guard (7-day invite link) · the link is single-use and valid for 7 days · you never see the guard’s password' }) }}</p>
      @if (showInvite()) {
        <div class="ios-group site-form-group" data-testid="guard-invite-form">
          <label class="field"><span>{{ i18n.t({ th: 'ชื่อ', en: 'Name' }) }}</span><input maxlength="80" [value]="gName()" (input)="gName.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'เบอร์โทร', en: 'Phone' }) }}</span><input type="tel" inputmode="tel" maxlength="20" [value]="gPhone()" (input)="gPhone.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'รหัสกลุ่มหน่วยงาน (ถ้ามี)', en: 'Agency group code (optional)' }) }}</span><input maxlength="32" [value]="gGroup()" (input)="gGroup.set($any($event.target).value.toUpperCase())" [placeholder]="i18n.t({ th: 'เช่น AB12CD', en: 'e.g. AB12CD' })" /></label>
          <button class="btn" [disabled]="!gName().trim() || !gPhone().trim()" (click)="invite()">{{ i18n.t({ th: 'สร้างลิงก์คำชวน', en: 'Create invite link' }) }}</button>
        </div>
      }
      @if (inviteResult(); as r) {
        <div class="info-box">
          <p class="small">{{ i18n.t({ th: 'ส่งลิงก์นี้ให้ยาม', en: 'Send this link to the guard' }) }}</p>
          <p class="mono small break-all">{{ r.url }}</p>
          <p class="muted small">{{ r.kind === 'invited' ? i18n.t({ th: 'เบอร์นี้มีบัญชี — แจ้งเตือนในแอปแล้ว', en: 'Existing account — in-app notification sent' }) : i18n.t({ th: 'เบอร์ใหม่ — ยามจะตั้งรหัสเองเมื่อเปิดลิงก์', en: 'New number — the guard sets a password from the link' }) }}</p>
        </div>
      }
      @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }

      @if (list(); as l) {
        <div class="m-section">{{ i18n.t({ th: 'ยามที่ใช้งาน', en: 'Active guards' }) }} {{ l.guards.length }} {{ i18n.t({ th: 'คน', en: 'people' }) }}</div>
        @if (!l.guards.length) {
          <p class="muted small">{{ i18n.t({ th: 'ยังไม่มียาม', en: 'No guards yet' }) }}</p>
        } @else {
          <div class="ios-group">
            @for (g of l.guards; track g.id) {
              <div class="row">
                <span class="site-avatar" aria-hidden="true">{{ initials(g.name) }}</span>
                <span class="grow">
                  {{ g.name }}
                  <span class="sub">{{ g.phone }} · {{ siteNames(g.sites) }}</span>
                </span>
              </div>
            }
          </div>
        }
        @if (l.invites.length) {
          <div class="m-section">{{ i18n.t({ th: 'ลิงก์ที่ยังไม่ถูกใช้', en: 'Unused invite links' }) }}</div>
          <div class="ios-group">
            @for (i of l.invites; track i.id) {
              <div class="row">
                <app-icon class="ico" name="link" [size]="16" />
                <span class="grow">
                  {{ i.name }}
                  <span class="sub">{{ i.phone_masked }} · {{ i18n.t({ th: 'หมดอายุ', en: 'Expires' }) }} {{ when(i.expires_at) }}</span>
                </span>
                <button class="btn link-danger" (click)="revoke(i.id)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class TourSiteGuards implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  protected readonly list = signal<TourGuardList | null>(null);
  protected readonly showInvite = signal(false);
  protected readonly gName = signal('');
  protected readonly gPhone = signal('');
  protected readonly gGroup = signal('');
  protected readonly inviteResult = signal<{ kind: string; url: string } | null>(null);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }
  protected async load(): Promise<void> {
    this.list.set(await this.api.guards());
  }
  protected async invite(): Promise<void> {
    this.error.set(null);
    try {
      const r = await this.api.inviteGuard(this.gName().trim(), this.gPhone().trim(), this.gGroup().trim() || undefined);
      this.inviteResult.set(r);
      this.gName.set('');
      this.gPhone.set('');
      this.gGroup.set('');
      this.showInvite.set(false);
      await this.load();
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'GUARD_ALREADY_ADDED'
          ? { th: 'เบอร์นี้เป็นยามหรือมีคำชวนค้างแล้ว', en: 'This guard is already added or invited' }
          : e.code === 'ADMIN_ROLE_EXCLUSIVE'
            ? { th: 'เบอร์นี้เป็นแอดมิน', en: 'That number is an admin account' }
            : { th: 'สร้างคำชวนไม่สำเร็จ (ตรวจเบอร์)', en: 'Could not create the invite (check the phone)' },
      );
    }
  }
  protected async revoke(id: string): Promise<void> {
    await this.api.revokeInvite(id);
    await this.load();
  }
  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }
  protected initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => Array.from(p)[0] ?? '').join('') || '?';
  }
  protected siteNames(sites: { id: string; name: string }[]): string {
    if (!sites.length) return this.i18n.t({ th: 'ยังไม่มอบหมาย', en: 'Not assigned' });
    return sites.map((s) => s.name).slice(0, 2).join(' · ') + (sites.length > 2 ? ` +${sites.length - 2}` : '');
  }
}

/** P08 · ตั้งค่าเจ้าของสถานที่ */
@Component({
  selector: 'app-tour-site-settings',
  imports: [PageHeader, RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })" />
    <div class="stack">
      <div class="ios-group">
        <div class="row">
          <span class="site-avatar lg" aria-hidden="true">{{ initials(me()?.name ?? '') }}</span>
          <span class="grow">{{ me()?.name ?? '' }}<span class="sub">{{ me()?.phone ?? '' }}</span></span>
        </div>
      </div>

      <div class="m-section">{{ i18n.t({ th: 'การแจ้งเตือน', en: 'Notifications' }) }}</div>
      @if (sites().length) {
        @if (sites().length > 1) {
          <label class="field" style="padding-inline: 4px">
            <span>{{ i18n.t({ th: 'สถานที่', en: 'Site' }) }}</span>
            <select [value]="siteId()" (change)="pickSite($any($event.target).value)" data-testid="notify-site-select">
              @for (s of sites(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
            </select>
          </label>
        }
        @if (notify(); as n) {
          <div class="ios-group" data-testid="site-notify-settings">
            <div class="row">
              <span class="grow">{{ i18n.t({ th: 'จุดพลาดทั้งรอบ (ด่วน)', en: 'Whole-round miss (urgent)' }) }}<span class="sub">{{ i18n.t({ th: 'ส่งเรื่องด่วนถึงผู้ดูแลสถานที่ · ดังแม้ช่วงเงียบ', en: 'Alert the site manager · bypasses quiet hours' }) }}</span></span>
              <button type="button" class="toggle" role="switch" [attr.aria-checked]="n.urgent_to_manager" [attr.aria-label]="i18n.t({ th: 'จุดพลาดทั้งรอบ (ด่วน)', en: 'Whole-round miss (urgent)' })" (click)="toggleNotify('urgent_to_manager')"></button>
            </div>
            <div class="row">
              <span class="grow">{{ i18n.t({ th: 'ส่งสรุปเช้าถึงเจ้าของ', en: 'Morning summary to owner' }) }}<span class="sub">{{ i18n.t({ th: 'สรุปเหตุการณ์เมื่อคืน', en: 'Summary of last night' }) }}</span></span>
              <button type="button" class="toggle" role="switch" [attr.aria-checked]="n.owner_daily_digest" [attr.aria-label]="i18n.t({ th: 'ส่งสรุปเช้าถึงเจ้าของ', en: 'Morning summary to owner' })" (click)="toggleNotify('owner_daily_digest')"></button>
            </div>
            <div class="row">
              <span class="grow">{{ i18n.t({ th: 'เปิดสรุปเช้า', en: 'Enable morning summary' }) }}<span class="sub">{{ i18n.t({ th: 'ปิด = ไม่สร้างสรุปให้สถานที่นี้', en: 'Off = no summary for this site' }) }}</span></span>
              <button type="button" class="toggle" role="switch" [attr.aria-checked]="n.digest_enabled" [attr.aria-label]="i18n.t({ th: 'เปิดสรุปเช้า', en: 'Enable morning summary' })" (click)="toggleNotify('digest_enabled')"></button>
            </div>
            <div class="row">
              <label class="grow" for="site-digest-time">{{ i18n.t({ th: 'สรุปเช้าเวลา', en: 'Summary time' }) }}</label>
              <input id="site-digest-time" type="time" [value]="n.digest_time" (input)="setNotify('digest_time', $any($event.target).value)" style="max-inline-size: 130px; min-block-size: 40px; border: 0; border-radius: 10px; background: var(--ui-b300); color: var(--ui-ink); padding-inline: 10px; font: inherit" />
            </div>
            <div class="row">
              <label class="grow" for="site-missed-n">{{ i18n.t({ th: 'แจ้งเจ้าของเมื่อพลาดติดกัน', en: 'Urgent after missed rounds' }) }}<span class="sub">{{ i18n.t({ th: 'จำนวนรอบ', en: 'rounds in a row' }) }}</span></label>
              <input id="site-missed-n" type="number" min="1" max="10" [value]="n.owner_urgent_after_consecutive_missed" (input)="setNotify('owner_urgent_after_consecutive_missed', +$any($event.target).value)" style="max-inline-size: 84px; min-block-size: 40px; border: 0; border-radius: 10px; background: var(--ui-b300); color: var(--ui-ink); padding-inline: 10px; font: inherit" />
            </div>
            <div class="row">
              <label class="grow" for="site-quiet-from">{{ i18n.t({ th: 'ช่วงเงียบ เริ่ม', en: 'Quiet from' }) }}</label>
              <input id="site-quiet-from" type="time" [value]="n.quiet_from" (input)="setNotify('quiet_from', $any($event.target).value)" style="max-inline-size: 130px; min-block-size: 40px; border: 0; border-radius: 10px; background: var(--ui-b300); color: var(--ui-ink); padding-inline: 10px; font: inherit" />
            </div>
            <div class="row">
              <label class="grow" for="site-quiet-to">{{ i18n.t({ th: 'ถึง', en: 'to' }) }}</label>
              <input id="site-quiet-to" type="time" [value]="n.quiet_to" (input)="setNotify('quiet_to', $any($event.target).value)" style="max-inline-size: 130px; min-block-size: 40px; border: 0; border-radius: 10px; background: var(--ui-b300); color: var(--ui-ink); padding-inline: 10px; font: inherit" />
            </div>
          </div>
          <p class="m-foot">{{ i18n.t({ th: 'เรื่องด่วน (ทั้งรอบไม่มีการสแกน) ข้ามช่วงเงียบเสมอ', en: 'Urgent alerts (no scans in a whole round) always bypass quiet hours' }) }}</p>
          <button class="btn big-btn" (click)="saveNotify()" data-testid="notify-save">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
        }
      } @else {
        <p class="m-foot">{{ i18n.t({ th: 'ยังไม่มีสถานที่ — สร้างสถานที่ก่อนจึงตั้งค่าการแจ้งเตือนได้', en: 'No sites yet — create a site before configuring notifications' }) }}</p>
      }
      @if (msg(); as m) { <p class="ok-text small" role="status">{{ i18n.t(m) }}</p> }

      <div class="m-section">{{ i18n.t({ th: 'บัญชี', en: 'Account' }) }}</div>
      <div class="ios-group">
        @if (plan(); as p) {
          <div class="row">
            <app-icon class="ico" name="building" [size]="16" />
            <span class="grow">{{ i18n.t({ th: 'แพ็กเกจ', en: 'Plan' }) }}</span>
            <span class="val" style="color: var(--ui-ink); font-weight: 500">{{ p.name }}</span>
          </div>
        }
        <a class="row" routerLink="/settings/display">
          <app-icon class="ico" name="monitor" [size]="16" />
          <span class="grow">{{ i18n.t({ th: 'การแสดงผล', en: 'Display' }) }}</span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="row" routerLink="/settings/notifications">
          <app-icon class="ico" name="bell" [size]="16" />
          <span class="grow">{{ i18n.t({ th: 'การแจ้งเตือนบนอุปกรณ์', en: 'Device notifications' }) }}</span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="row" routerLink="/settings/my-data">
          <app-icon class="ico" name="user" [size]="16" />
          <span class="grow">{{ i18n.t({ th: 'ข้อมูลของฉัน', en: 'My data' }) }}</span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="row" [routerLink]="changePassword">
          <app-icon class="ico" name="key" [size]="16" />
          <span class="grow">{{ i18n.t({ th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' }) }}</span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      </div>
      <div class="ios-group" style="margin-block-start: 24px">
        <button type="button" class="row danger" style="inline-size: 100%; border: 0; background: transparent; cursor: pointer; font: inherit" (click)="signout()">
          {{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}
        </button>
      </div>
    </div>
  `,
})
export class TourSiteSettings implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  protected readonly me = this.session.me;
  protected readonly changePassword = screenUrl('A14');
  protected readonly sites = signal<{ id: string; name: string }[]>([]);
  protected readonly siteId = signal('');
  protected readonly notify = signal<TourNotifySettings | null>(null);
  protected readonly plan = signal<{ name: string } | null>(null);
  protected readonly msg = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    const [sites, plan] = await Promise.all([this.api.sites().catch(() => []), this.api.myPlan().catch(() => null)]);
    this.sites.set(sites.map((s) => ({ id: s.id, name: s.name })));
    this.plan.set(plan ? { name: plan.name } : null);
    if (sites.length) await this.pickSite(sites[0].id);
  }

  protected async pickSite(id: string): Promise<void> {
    this.siteId.set(id);
    this.notify.set(await this.api.notifySettings(id).catch(() => null));
  }

  protected toggleNotify(key: 'urgent_to_manager' | 'owner_daily_digest' | 'digest_enabled'): void {
    this.notify.update((n) => (n ? { ...n, [key]: !n[key] } : n));
  }

  protected setNotify<K extends keyof TourNotifySettings>(key: K, value: TourNotifySettings[K]): void {
    this.notify.update((n) => (n ? { ...n, [key]: value } : n));
  }

  protected async saveNotify(): Promise<void> {
    const n = this.notify();
    if (!n || !this.siteId()) return;
    this.notify.set(await this.api.setNotifySettings(this.siteId(), n));
    this.msg.set({ th: 'บันทึกการแจ้งเตือนแล้ว', en: 'Notification settings saved' });
  }

  protected initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((p) => Array.from(p)[0] ?? '').join('') || '?';
  }

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl('/auth/signin', { replaceUrl: true }));
  }
}

/** P09 · แจ้งเตือน */
@Component({
  selector: 'app-tour-site-notifications',
  imports: [PageHeader, NotificationList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'site-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'แจ้งเตือน', en: 'Notifications' })" back="/site" />
    <div class="site-notif-wrap">
      <app-notification-list />
    </div>
  `,
})
export class TourSiteNotifications {
  protected readonly i18n = inject(I18n);
}
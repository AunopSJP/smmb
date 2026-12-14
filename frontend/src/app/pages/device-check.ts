import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { batteryTipKeys, deviceVendor, gpsVerdict, isInstalled, type DeviceVendor } from '../core/device-readiness';
import { I18n, type Tr } from '../core/i18n';
import { PageHeader } from '../shared/page-header';
import { PushStatus } from '../shared/push-status';

/** /settings/device-check · ตรวจความพร้อมเครื่อง (D-29 · W-11 · R1-E12) */
@Component({
  selector: 'app-device-check',
  imports: [PageHeader, PushStatus, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'ความพร้อมของเครื่องนี้', en: 'This device’s readiness' })" back="/settings/notifications" />
    <div class="stack">
      <p class="muted small m-0!">{{ i18n.t({ th: 'ใช้ตอนรับคำชวน/ก่อนติดตั้ง/อบรมยาม · เปิดกล้อง ตำแหน่ง ตามที่ระบบขอ', en: 'Use this when accepting an invite, before installation, or during training · allow camera and location when asked' }) }}</p>

      <section class="card stack">
        <h2 class="head text-base">{{ i18n.t({ th: '1) การแจ้งเตือน', en: '1) Notifications' }) }}</h2>
        <app-push-status [deviceLabel]="'device-check'" />
      </section>

      <section class="card stack">
        <h2 class="head text-base">{{ i18n.t({ th: '2) กล้อง', en: '2) Camera' }) }}</h2>
        <p class="muted small m-0!">{{ i18n.t({ th: 'ใช้สแกน QR หน้าจุดตรวจ — ต้องเปิดสิทธิ์กล้องให้เว็บนี้', en: 'Used to scan checkpoint QR codes — allow camera access for this site' }) }}</p>
        <button type="button" class="btn secondary" [disabled]="cameraBusy()" (click)="checkCamera()">{{ i18n.t({ th: 'ตรวจกล้อง', en: 'Check camera' }) }}</button>
        @if (camera() === 'ok') { <p class="ok-text small m-0!">{{ i18n.t({ th: 'กล้องใช้งานได้', en: 'Camera works' }) }}</p> }
        @else if (camera() === 'fail') { <p class="danger-text small m-0!">{{ i18n.t({ th: 'เปิดกล้องไม่ได้ — ตรวจสิทธิ์กล้องในเบราว์เซอร์/ตั้งค่าเครื่อง', en: 'Could not open the camera — check the browser/device camera permission' }) }}</p> }
      </section>

      <section class="card stack">
        <h2 class="head text-base">{{ i18n.t({ th: '3) ตำแหน่ง (GPS)', en: '3) Location (GPS)' }) }}</h2>
        <p class="muted small m-0!">{{ i18n.t({ th: 'จุดในอาคาร GPS จะอ่อน — จุดนอกอาคารควรได้ ≤ 25 ม.', en: 'GPS is weak indoors — outdoors you should get ≤ 25 m' }) }}</p>
        <button type="button" class="btn secondary" [disabled]="gpsBusy()" (click)="checkGps()">{{ i18n.t({ th: 'ตรวจตำแหน่ง', en: 'Check location' }) }}</button>
        @if (gps(); as g) {
          <p class="small m-0!" [class.ok-text]="g.verdict === 'good'" [class.warn-text]="g.verdict === 'ok'" [class.danger-text]="g.verdict === 'weak'">
            {{ i18n.t({ th: 'ความแม่น', en: 'Accuracy' }) }} {{ g.accuracy }} m ·
            {{ g.verdict === 'good' ? i18n.t({ th: 'ดี', en: 'Good' }) : g.verdict === 'ok' ? i18n.t({ th: 'พอใช้', en: 'OK' }) : i18n.t({ th: 'อ่อน — ออกที่โล่งแล้วลองใหม่', en: 'Weak — move to open sky and try again' }) }}
          </p>
          <p class="muted small m-0! easy-hide">{{ i18n.t({ th: 'พิกัด', en: 'Coordinates' }) }} {{ g.lat.toFixed(5) }}, {{ g.lng.toFixed(5) }}</p>
        } @else if (gpsError()) {
          <p class="danger-text small m-0!">{{ i18n.t({ th: 'อ่านตำแหน่งไม่ได้ — เปิดตำแหน่ง (Location) ให้เว็บนี้', en: 'Could not read location — turn on location for this site' }) }}</p>
        }
      </section>

      <section class="card stack">
        <h2 class="head text-base">{{ i18n.t({ th: '4) ติดตั้งเป็นแอป', en: '4) Installed as an app' }) }}</h2>
        @if (installed()) {
          <p class="ok-text small m-0!">{{ i18n.t({ th: 'เปิดจากไอคอนแอปแล้ว — แจ้งเตือนทำงานได้เต็มที่', en: 'Opened from the app icon — notifications work fully' }) }}</p>
        } @else if (vendor() === 'iphone') {
          <p class="small m-0!">{{ i18n.t({ th: 'iPhone: กดปุ่มแชร์ → “เพิ่มไปยังหน้าจอโฮม” แล้วเปิดจากไอคอน (ต้อง iOS 16.4 ขึ้นไป)', en: 'iPhone: tap Share → “Add to Home Screen”, then open from the icon (iOS 16.4+)' }) }}</p>
        } @else {
          <p class="small m-0!">{{ i18n.t({ th: 'Android/Chrome: เมนู ⋮ → “ติดตั้งแอป” หรือ “เพิ่มไปยังหน้าจอหลัก”', en: 'Android/Chrome: menu ⋮ → “Install app” or “Add to Home screen”' }) }}</p>
        }
      </section>

      <section class="card stack">
        <h2 class="head text-base">{{ i18n.t({ th: '5) ประหยัดแบตเตอรี่', en: '5) Battery saving' }) }}</h2>
        <p class="muted small m-0!">{{ i18n.t({ th: 'เครื่อง', en: 'Device' }) }}: {{ vendorLabel() }}</p>
        @if (tips().length) {
          <ul class="stack m-0! ps-5">
            @for (t of tips(); track t.th) { <li class="small">{{ i18n.t(t) }}</li> }
          </ul>
        } @else {
          <p class="muted small m-0!">{{ i18n.t({ th: 'ปิดการประหยัดแบตสำหรับเบราว์เซอร์/แอปนี้ และอนุญาตให้ทำงานเบื้องหลัง', en: 'Turn off battery optimisation for this browser/app and allow background activity' }) }}</p>
        }
      </section>

      <a class="btn secondary" routerLink="/settings/notifications">{{ i18n.t({ th: 'กลับไปตั้งค่าการแจ้งเตือน', en: 'Back to notification settings' }) }}</a>
    </div>
  `,
})
export class DeviceCheck implements OnInit {
  protected readonly i18n = inject(I18n);
  protected readonly camera = signal<'idle' | 'ok' | 'fail'>('idle');
  protected readonly cameraBusy = signal(false);
  protected readonly gps = signal<{ accuracy: number; lat: number; lng: number; verdict: ReturnType<typeof gpsVerdict> } | null>(null);
  protected readonly gpsBusy = signal(false);
  protected readonly gpsError = signal(false);
  protected readonly vendor = signal<DeviceVendor>('other');
  protected readonly installed = signal(false);
  protected readonly vendorLabel = computed(() => {
    const map: Record<DeviceVendor, Tr> = {
      iphone: { th: 'iPhone / iPad', en: 'iPhone / iPad' },
      samsung: { th: 'Samsung', en: 'Samsung' },
      xiaomi: { th: 'Xiaomi / Redmi / POCO', en: 'Xiaomi / Redmi / POCO' },
      oppo: { th: 'OPPO / realme', en: 'OPPO / realme' },
      vivo: { th: 'vivo', en: 'vivo' },
      android: { th: 'Android', en: 'Android' },
      other: { th: 'คอมพิวเตอร์/อื่น ๆ', en: 'Desktop / other' },
    };
    return this.i18n.t(map[this.vendor()]);
  });
  protected readonly tips = computed<Tr[]>(() => batteryTipKeys(this.vendor()).map((k) => TIPS[k]).filter(Boolean));

  ngOnInit(): void {
    const ua = navigator.userAgent;
    this.vendor.set(deviceVendor(ua));
    const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const standaloneMql = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    this.installed.set(isInstalled({ standaloneMql, iosStandalone }));
  }

  protected async checkCamera(): Promise<void> {
    if (this.cameraBusy()) return;
    this.cameraBusy.set(true);
    try {
      const stream = await navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' } });
      stream?.getTracks().forEach((t) => t.stop());
      this.camera.set(stream ? 'ok' : 'fail');
    } catch {
      this.camera.set('fail');
    } finally {
      this.cameraBusy.set(false);
    }
  }

  protected checkGps(): void {
    if (this.gpsBusy()) return;
    this.gpsBusy.set(true);
    this.gpsError.set(false);
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        this.gps.set({
          accuracy: Math.round(p.coords.accuracy ?? 0),
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          verdict: gpsVerdict(p.coords.accuracy ?? null),
        });
        this.gpsBusy.set(false);
      },
      () => {
        this.gpsError.set(true);
        this.gpsBusy.set(false);
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  }
}

const TIPS: Record<string, Tr> = {
  'ios-lowpower': { th: 'ปิดโหมดประหยัดพลังงานระหว่างเข้าเวร (Settings → Battery → Low Power Mode)', en: 'Turn off Low Power Mode during a shift (Settings → Battery)' },
  'ios-background': { th: 'อนุญาต Background App Refresh ให้ Safari/แอปนี้', en: 'Allow Background App Refresh for Safari/this app' },
  'ios-notifications': { th: 'ตั้งค่า → การแจ้งเตือน → Smart Mailbox → อนุญาต + เสียง', en: 'Settings → Notifications → Smart Mailbox → Allow + Sound' },
  'samsung-sleep': { th: 'Settings → Battery → Background usage limits → เอาแอปนี้ออกจาก “Sleeping apps”', en: 'Settings → Battery → Background usage limits → remove this app from “Sleeping apps”' },
  'samsung-battery': { th: 'ปิด “Put unused apps to sleep” สำหรับเบราว์เซอร์/แอปนี้', en: 'Turn off “Put unused apps to sleep” for this browser/app' },
  'samsung-notifications': { th: 'อนุญาตการแจ้งเตือนและปิด “Optimise battery usage” ของแอปนี้', en: 'Allow notifications and turn off “Optimise battery usage” for this app' },
  'xiaomi-autostart': { th: 'Settings → Apps → Autostart → เปิดให้เบราว์เซอร์/แอปนี้', en: 'Settings → Apps → Autostart → enable for this browser/app' },
  'xiaomi-battery': { th: 'Battery saver → No restrictions สำหรับแอปนี้', en: 'Battery saver → No restrictions for this app' },
  'xiaomi-notifications': { th: 'อนุญาตการแจ้งเตือน + ปิด “Battery saver” ของแอป', en: 'Allow notifications and turn off battery saver for the app' },
  'oppo-autostart': { th: 'Settings → Battery → App battery management → อนุญาตให้ทำงานเบื้องหลัง', en: 'Settings → Battery → App battery management → allow background activity' },
  'oppo-battery': { th: 'ปิด “Sleep” ของแอปนี้ใน App battery management', en: 'Turn off “Sleep” for this app in App battery management' },
  'oppo-notifications': { th: 'อนุญาตการแจ้งเตือนและปิดการจำกัดพลังงาน', en: 'Allow notifications and disable power saving for the app' },
  'vivo-autostart': { th: 'iManager → App manager → Autostart → เปิดให้แอปนี้', en: 'iManager → App manager → Autostart → enable for this app' },
  'vivo-battery': { th: 'Settings → Battery → Background power consumption management → ไม่จำกัด', en: 'Settings → Battery → Background power consumption management → unrestricted' },
  'vivo-notifications': { th: 'อนุญาตการแจ้งเตือนและปิดการจำกัดเบื้องหลัง', en: 'Allow notifications and disable background restrictions' },
  'android-battery': { th: 'ปิดการประหยัดแบตสำหรับเบราว์เซอร์/แอปนี้ (Settings → Apps → Battery → Unrestricted)', en: 'Set this browser/app battery usage to Unrestricted (Settings → Apps → Battery)' },
  'android-notifications': { th: 'อนุญาตการแจ้งเตือนของเว็บนี้ในเบราว์เซอร์', en: 'Allow notifications for this site in the browser' },
};

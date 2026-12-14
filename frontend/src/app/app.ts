import { DOCUMENT } from '@angular/common';
import { Component, computed, DestroyRef, type ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { SosBanner } from './shared/sos-banner';
import { ErrorScreen } from './pages/error-screen';
import { I18n } from './core/i18n';
import { DisplaySettings } from './core/display-settings';
import { AppUpdate } from './core/app-update';
import { PrefsSync } from './core/prefs-sync';
import { PageTitle } from './core/page-title';
import { OfflineHold } from './core/offline-hold';
import { Session } from './core/session';
import { startFieldA11y } from './core/field-a11y';
import { installArrowNav } from './core/arrow-nav';
import { ClientErrors } from './core/client-errors';

@Component({
  imports: [RouterOutlet, SosBanner, ErrorScreen],
  selector: 'app-root',
  templateUrl: './app.html',
})
export class App {
  // สร้างตั้งแต่เปิดแอป → ใส่ธีม/ขนาดตัวอักษร/ภาษาบน <html> ทันที
  private readonly display = inject(DisplaySettings);
  /** ซิงก์ภาษา/ธีมกับบัญชี (PATCH /me) */
  private readonly prefsSync = inject(PrefsSync);
  /** deploy ใหม่แล้วไฟล์เก่าค้าง cache → โหลดหน้าใหม่ให้เอง */
  private readonly appUpdate = inject(AppUpdate);
  /** ชื่อแท็บตามหน้าจอ + ภาษา */
  private readonly pageTitle = inject(PageTitle);

  protected readonly i18n = inject(I18n);
  /** เน็ตหลุด = ซ้อนหน้าแจ้งทับ ไม่ย้าย route */
  protected readonly offline = signal(false);
  private readonly offlineLayer = viewChild<ElementRef<HTMLDialogElement>>('offlineLayer');

  private readonly me = inject(Session).me;
  private readonly currentRouter = inject(Router);
  private readonly currentUrl = toSignal(
    this.currentRouter.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.currentRouter.url),
      startWith(this.currentRouter.url),
    ),
  );
  /** หน้า /settings/* อยู่นอก AreaShell — เจ้าหน้าที่/หัวหน้าต้องยังเห็นแถบ SOS และได้ยินไซเรน */
  protected readonly settingsSos = computed(() => {
    const roles: string[] = this.me()?.roles ?? [];
    if (!this.currentUrl()?.startsWith('/settings/') || !roles.some((r) => r === 'officer' || r === 'head')) return null;
    return { head: roles.includes('head') };
  });

  constructor() {
    // แคนวาส ErrOffline: เน็ตหลุด → ซ้อนหน้า "ไม่มีอินเทอร์เน็ต" ทับหน้าเดิม · เน็ตกลับมาปิดเอง ข้อมูลที่กรอกยังอยู่
    const doc = inject(DOCUMENT);
    startFieldA11y(doc);
    const win = doc.defaultView;
    const router = inject(Router);
    const session = inject(Session);
    const offlineHold = inject(OfflineHold);
    // ดัก error/unhandledrejection ของเบราว์เซอร์ (A4) — ต้องเริ่มก่อนหน้าจอทำงาน
    inject(ClientErrors).install();
    const onOffline = () => {
      if (!win || win.location.pathname.startsWith('/error/') || offlineHold.active()) return;
      this.showOffline();
    };
    const onOnline = () => {
      this.hideOffline();
      // เปิดแอปตอนไม่มีเน็ต guard พามาที่ route นี้ — ไม่มีหน้าเดิมให้กลับ
      if (win?.location.pathname.startsWith('/error/offline')) win.location.assign('/');
    };
    const onExpired = (e: Event) => {
      // 401 ตอนยังไม่เคยล็อกอิน (เช่น เช็ก /me ตอนเปิดแอป) ไม่ใช่ "session หมดอายุ" — ปล่อยให้ guard ของ route ตัดสิน
      // ไม่งั้นลิงก์ตรงของหน้าสาธารณะ (สมัคร · QR เปิดใช้ตู้ · /in/<บทบาท>) ถูกเด้งไปหน้าเข้าสู่ระบบและ ?next= หาย
      if (!session.me()) return;
      session.invalidate();
      const next = (e as CustomEvent<{ next?: string }>).detail?.next;
      void router.navigateByUrl(next ? `/auth/signin?next=${encodeURIComponent(next)}` : '/auth/signin', { replaceUrl: true });
    };
    const removeArrowNav = win?.document ? installArrowNav(win.document) : undefined;
    win?.addEventListener('offline', onOffline);
    win?.addEventListener('online', onOnline);
    win?.addEventListener('smmb:session-expired', onExpired);
    inject(DestroyRef).onDestroy(() => {
      removeArrowNav?.();
      win?.removeEventListener('offline', onOffline);
      win?.removeEventListener('online', onOnline);
      win?.removeEventListener('smmb:session-expired', onExpired);
    });
  }

  private showOffline(): void {
    this.offline.set(true);
    const layer = this.offlineLayer()?.nativeElement;
    if (!layer || layer.open) return;
    // showModal = อยู่เหนือ dialog อื่น และหน้าข้างใต้กดไม่ได้ · ปิดแล้วโฟกัสกลับที่เดิม
    layer.showModal();
    layer.focus();
  }

  protected hideOffline(): void {
    this.offline.set(false);
    this.offlineLayer()?.nativeElement.close();
  }

  /** เบราว์เซอร์ยอมให้กด Esc ซ้ำปิด dialog ได้ — ยังไม่มีเน็ตให้เปิดคืน */
  protected keepOffline(): void {
    if (this.offline()) this.showOffline();
  }
}

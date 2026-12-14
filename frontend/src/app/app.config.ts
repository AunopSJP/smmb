import { ApplicationConfig, ErrorHandler, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { ApiConfig, apiInterceptor } from './core/api';
import { ReportingErrorHandler } from './core/client-errors';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // error ที่ไม่มีใครดัก (Angular/uncaught) → ส่งขึ้นเซิร์ฟเวอร์เพื่อดูว่าเกิดอะไรกับผู้ใช้ (A4)
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    // ?id=… ของ URL ส่งเข้า input() ของหน้าได้ตรง ๆ
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' })),
    // API อยู่โดเมนเดียวกับเว็บแอป (cookie `sid`) — dev ใช้ proxy.conf.json · path นำหน้าตั้งใน config.json (apiBase)
    provideHttpClient(withFetch(), withInterceptors([apiInterceptor])),
    provideAppInitializer(() => inject(ApiConfig).load()),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      // ลงทะเบียนทันที: เดิมรอแอปนิ่งสูงสุด 30 วิ → ผูกเครื่องกับ session ใหม่ตอนล็อกอินพลาด (ยังไม่มี service worker) แจ้งเตือนเลยไม่ถึง
      registrationStrategy: 'registerImmediately',
    }),
  ],
};

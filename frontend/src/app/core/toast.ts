import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
import { I18n, type Tr } from './i18n';
import { Icon } from '../shared/icon';

/** ข้อความยืนยันสั้น ๆ ด้านล่างจอ (เช่น "อนุมัติแล้ว") — หายเองใน 4 วิ (error 8 วิ) */
@Injectable({ providedIn: 'root' })
export class Toast {
  readonly message = signal<Tr | null>(null);
  readonly kind = signal<'ok' | 'error'>('ok');
  /** มีค่า = toast นี้มีปุ่ม "เลิกทำ" (การกระทำที่ย้อนกลับได้จริงเท่านั้น) */
  readonly undoAction = signal<(() => void | Promise<void>) | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /**
   * `kind` ไม่ส่ง = เดาจากข้อความ (ข้อความแจ้งล้มเหลวต้องไม่หน้าตาเหมือนสำเร็จ)
   * ผู้เรียกใหม่ควรส่ง 'error' ตรง ๆ
   */
  show(message: Tr, kind?: 'ok' | 'error'): void {
    const isError = kind ? kind === 'error' : /ไม่สำเร็จ|ไม่ได้|ผิดพลาด|ล้มเหลว|Could not|Couldn’t|Couldn't|failed/i.test(`${message.th} ${message.en}`);
    this.kind.set(isError ? 'error' : 'ok');
    this.undoAction.set(null);
    this.message.set(message);
    this.arm(isError ? 8000 : 4000);
  }

  /**
   * ทำไปแล้วทันที + ให้เวลาเลิกทำ 8 วิ — ใช้กับการกระทำที่ย้อนกลับได้จริงด้วยคำสั่งตรงข้าม
   * (งานย้อนไม่ได้ เช่น คืนตู้ ปิดบริการ รีเซ็ตรหัส ยังต้องใช้ ConfirmDialog ก่อนทำ)
   */
  showUndo(message: Tr, undo: () => void | Promise<void>, ms = 8000): void {
    this.kind.set('ok');
    this.undoAction.set(undo);
    this.message.set(message);
    this.arm(ms);
  }

  async runUndo(): Promise<void> {
    const fn = this.undoAction();
    this.dismiss();
    if (fn) await fn();
  }

  dismiss(): void {
    if (this.timer) clearTimeout(this.timer);
    this.undoAction.set(null);
    this.message.set(null);
  }

  private arm(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.dismiss(), ms);
  }

  error(message: Tr): void {
    this.show(message, 'error');
  }
}

@Component({
  selector: 'app-toast',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- ลอยเหนือแถบเมนูล่าง · สลับสีตามธีม (พื้นตัวอักษรสวนกับพื้นหน้า) ให้เห็นชัดทั้งโหมดสว่างและมืด · กรอบโฟกัสใช้สีตัวอักษรของ toast (ตัดกัน ≥14:1) -->
    @if (toast.message(); as m) {
      <div class="fixed left-4 right-4 bottom-[calc(176px+env(safe-area-inset-bottom,0px))] z-50 flex justify-center pointer-events-none" [attr.role]="toast.kind() === 'error' ? 'alert' : 'status'" [attr.aria-live]="toast.kind() === 'error' ? 'assertive' : 'polite'">
        <div class="pointer-events-auto flex items-center gap-3 w-fit max-w-[min(100%,520px)] px-4 py-3 border-0 rounded-control [font:inherit] text-base! font-semibold! leading-[1.45]! text-left shadow-[0_8px_24px_rgb(0_0_0/35%)] cursor-pointer {{ toast.kind() === 'error' ? 'bg-sos-bg text-sos-fg' : 'bg-text text-surface' }} focus-visible:outline-3! focus-visible:outline-solid! focus-visible:outline-surface! focus-visible:outline-offset-2!">
          <button type="button" class="flex-1 min-w-0 flex items-start gap-3 p-0 border-0 bg-transparent text-inherit [font:inherit] text-left cursor-pointer focus-visible:outline-3! focus-visible:outline-solid! focus-visible:outline-surface! focus-visible:outline-offset-2!" (click)="toast.dismiss()" [attr.aria-label]="i18n.t({ th: 'ปิดข้อความ', en: 'Dismiss' })">
            <span class="flex-none grid place-items-center size-6 mt-px rounded-full {{ toast.kind() === 'error' ? 'bg-sos-fg text-sos-bg' : 'bg-success-bg text-success-fg' }}"><app-icon [name]="toast.kind() === 'error' ? 'alert' : 'check'" [size]="16" /></span>
            <span class="flex-1 min-w-0 wrap-break-word">{{ i18n.t(m) }}</span>
          </button>
          @if (toast.undoAction()) {
            <button type="button" class="flex-none min-h-11 px-3 border border-current rounded-control bg-transparent text-inherit [font:inherit] font-strong! cursor-pointer focus-visible:outline-3! focus-visible:outline-solid! focus-visible:outline-surface! focus-visible:outline-offset-2!" (click)="toast.runUndo()">{{ i18n.t({ th: 'เลิกทำ', en: 'Undo' }) }}</button>
          }
        </div>
      </div>
    }
  `,
})
export class ToastHost {
  protected readonly i18n = inject(I18n);
  protected readonly toast = inject(Toast);
}

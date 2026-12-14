import { LiveAnnouncer } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, inject, Injectable, signal } from '@angular/core';
import { I18n, type Tr } from './i18n';
import { Icon } from '../shared/icon';

/**
 * ข้อความยืนยันสั้น ๆ — DaisyUI `toast` + `alert` (Tech-Stack) และประกาศผ่าน CDK `LiveAnnouncer`
 * สำเร็จหายเองใน 4 วิ · error ค้างจนผู้ใช้กดปิด (ตาม Tech-Stack)
 */
@Injectable({ providedIn: 'root' })
export class Toast {
  private readonly i18n = inject(I18n);
  private readonly live = inject(LiveAnnouncer);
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
    void this.live.announce(this.i18n.t(message), isError ? 'assertive' : 'polite').catch(() => undefined);
    if (isError) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
    } else {
      this.arm(4000);
    }
  }

  /**
   * ทำไปแล้วทันที + ให้เวลาเลิกทำ 8 วิ — ใช้กับการกระทำที่ย้อนกลับได้จริงด้วยคำสั่งตรงข้าม
   * (งานย้อนไม่ได้ เช่น คืนตู้ ปิดบริการ รีเซ็ตรหัส ยังต้องใช้ ConfirmDialog ก่อนทำ)
   */
  showUndo(message: Tr, undo: () => void | Promise<void>, ms = 8000): void {
    this.kind.set('ok');
    this.undoAction.set(undo);
    this.message.set(message);
    void this.live.announce(this.i18n.t(message), 'polite').catch(() => undefined);
    this.arm(ms);
  }

  async runUndo(): Promise<void> {
    const fn = this.undoAction();
    this.dismiss();
    if (fn) await fn();
  }

  dismiss(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.undoAction.set(null);
    this.message.set(null);
  }

  error(message: Tr): void {
    this.show(message, 'error');
  }

  private arm(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.dismiss(), ms);
  }
}

@Component({
  selector: 'app-toast',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (toast.message(); as m) {
      <div class="d-toast d-toast-top d-toast-end z-50">
        <div
          class="d-alert {{ toast.kind() === 'error' ? 'd-alert-error' : 'd-alert-success' }} pointer-events-auto w-fit max-w-[min(100%,520px)] items-start gap-3 rounded-box border-0 px-4 py-3 text-body shadow-none ring-1 ring-edge"
        >
          <span class="grid size-6 flex-none place-items-center rounded-full {{ toast.kind() === 'error' ? 'bg-error-soft text-error' : 'bg-success-soft text-success' }}">
            <app-icon [name]="toast.kind() === 'error' ? 'alert' : 'check'" [size]="16" />
          </span>
          <span class="min-w-0 flex-1 wrap-break-word">{{ i18n.t(m) }}</span>
          @if (toast.undoAction()) {
            <button type="button" class="d-btn d-btn-sm d-btn-ghost" (click)="toast.runUndo()">
              {{ i18n.t({ th: 'เลิกทำ', en: 'Undo' }) }}
            </button>
          }
          <button
            type="button"
            class="d-btn d-btn-sm d-btn-ghost d-btn-square"
            (click)="toast.dismiss()"
            [attr.aria-label]="i18n.t({ th: 'ปิดข้อความ', en: 'Dismiss' })"
          >
            <app-icon name="close" [size]="16" />
          </button>
        </div>
      </div>
    }
  `,
})
export class ToastHost {
  protected readonly i18n = inject(I18n);
  protected readonly toast = inject(Toast);
}

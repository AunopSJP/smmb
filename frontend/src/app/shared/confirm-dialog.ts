import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, Injectable, signal, viewChild } from '@angular/core';
import { I18n, type Tr } from '../core/i18n';

export interface ConfirmOptions {
  title: Tr;
  body?: Tr;
  /** ป้ายปุ่มยืนยัน เช่น “ลบตู้” · ไม่ใส่ = “ยืนยัน” */
  confirm?: Tr;
  cancel?: Tr;
  /** งานที่ย้อนกลับไม่ได้ (ลบ/ปิดบริการ/คืนตู้) → ปุ่มยืนยันเป็นสีแดง */
  danger?: boolean;
}

/**
 * กล่องยืนยันแบบในแอป แทน `window.confirm`
 * — ใช้ธีม/ฟอนต์/ภาษาเดียวกับแอป, รองรับโหมดง่าย (ปุ่มใหญ่), โฟกัสย้ายเข้าปุ่มแรก, Esc = ยกเลิก
 */
@Injectable({ providedIn: 'root' })
export class Confirm {
  readonly state = signal<ConfirmOptions | null>(null);
  private resolver: ((ok: boolean) => void) | null = null;

  ask(opts: ConfirmOptions): Promise<boolean> {
    this.resolver?.(false);
    this.state.set(opts);
    return new Promise((resolve) => (this.resolver = resolve));
  }

  answer(ok: boolean): void {
    const resolve = this.resolver;
    this.resolver = null;
    this.state.set(null);
    resolve?.(ok);
  }
}

@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (confirm.state(); as o) {
      <div class="fixed inset-0 z-90 bg-[rgb(10_12_14/55%)]" aria-hidden="true" (click)="confirm.answer(false)"></div>
      <div
        class="fixed inset-x-4 bottom-[calc(16px+env(safe-area-inset-bottom,0px))] z-91 flex flex-col gap-2.5 w-[min(100%-32px,420px)] mx-auto p-5 rounded-card bg-surface shadow-[0_12px_40px_rgb(0_0_0/28%)] sm:top-1/2 sm:bottom-auto sm:[translate:0_-50%]"
        #sheet
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        (keydown.escape)="confirm.answer(false)"
        (keydown.tab)="trap($event)"
      >
        <h2 class="m-0 text-lg leading-[1.35]" id="confirm-title">{{ i18n.t(o.title) }}</h2>
        @if (o.body) {
          <p class="muted m-0 text-base wrap-break-word">{{ i18n.t(o.body) }}</p>
        }
        <button #first type="button" class="btn" [class]="o.danger ? 'bg-sos-bg! text-sos-fg!' : ''" (click)="confirm.answer(true)">
          {{ i18n.t(o.confirm ?? { th: 'ยืนยัน', en: 'Confirm' }) }}
        </button>
        <button type="button" class="btn secondary" (click)="confirm.answer(false)">
          {{ i18n.t(o.cancel ?? { th: 'ยกเลิก', en: 'Cancel' }) }}
        </button>
      </div>
    }
  `,
})
export class ConfirmDialog {
  protected readonly confirm = inject(Confirm);
  protected readonly i18n = inject(I18n);
  private readonly first = viewChild<ElementRef<HTMLButtonElement>>('first');
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  private previous: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const open = this.confirm.state();
      if (open) {
        this.previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        // ให้ template วาดปุ่มก่อนแล้วค่อยย้ายโฟกัส (คีย์บอร์ด/โปรแกรมอ่านหน้าจอ)
        setTimeout(() => this.first()?.nativeElement.focus(), 0);
      } else if (this.previous) {
        const back = this.previous;
        this.previous = null;
        setTimeout(() => back.focus(), 0);
      }
    });
  }

  /** กักโฟกัสในไดอะล็อก (Tab/Shift+Tab) แล้วคืนโฟกัสเมื่อปิด */
  protected trap(event: Event): void {
    const e = event as KeyboardEvent;
    const root = this.sheet()?.nativeElement;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((el) => !el.hasAttribute('disabled'));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
}

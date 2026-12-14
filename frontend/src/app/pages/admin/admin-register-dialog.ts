import { DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AdminApi, type RegisteredBox } from '../../core/admin-api';
import { AdminBoxesRefresh } from '../../core/admin-boxes-refresh';
import { apiError } from '../../core/api';
import { I18n } from '../../core/i18n';
import { Toast } from '../../core/toast';
import { Icon } from '../../shared/icon';

/** กล่องลงทะเบียนตู้ 480px (Marlow §7.3) — ใช้ CDK Dialog, ฟอร์มสั้น, error แสดงในฟอร์ม */
@Component({
  selector: 'app-admin-register-dialog',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'admin-dialog' },
  template: `
    <form (submit)="$event.preventDefault(); submit()" class="grid gap-4 p-5 sm:p-6">
      <header class="grid gap-1.5 pe-10">
        <h2 id="admin-register-title" class="m-0 text-title font-medium leading-snug">
          {{ i18n.t({ th: 'ลงทะเบียนตู้ใหม่', en: 'Register mailboxes' }) }}
        </h2>
        <p class="m-0 text-body leading-relaxed text-ink-muted">
          {{ i18n.t({ th: 'สร้างตู้เปล่าพร้อม QR 3 ใบ (หน้าตู้ · สำรอง · เปิดใช้) แล้วนำรหัสไปเขียนลงบอร์ด', en: 'Create empty mailboxes with 3 QR codes (front · backup · activate), then write the secret onto each board.' }) }}
        </p>
      </header>

      @if (error(); as e) {
        <p class="d-alert d-alert-error m-0 text-body" role="alert">{{ i18n.t(e) }}</p>
      }

      <label class="grid gap-1.5">
        <span class="text-body font-medium">{{ i18n.t({ th: 'จำนวนตู้', en: 'How many' }) }}</span>
        <input
          class="d-input d-input-sm reg-count w-full text-body"
          type="number"
          min="1"
          max="50"
          inputmode="numeric"
          [value]="count()"
          (input)="count.set(clamp(+$any($event.target).value))"
          [attr.aria-label]="i18n.t({ th: 'จำนวนตู้ (1–50)', en: 'Number of mailboxes (1–50)' })"
        />
        <small class="text-meta text-ink-muted easy-hide">{{ i18n.t({ th: '1–50 ใบ · ตู้ที่สร้างจะยังไม่ผูกบ้าน', en: '1–50 · new mailboxes are not linked to a house yet' }) }}</small>
      </label>

      <footer class="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" class="d-btn d-btn-sm d-btn-ghost" (click)="ref.close()">
          {{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}
        </button>
        <button type="submit" class="d-btn d-btn-sm d-btn-primary" [disabled]="busy() || count() < 1 || count() > 50">
          {{ busy() ? i18n.t({ th: 'กำลังสร้าง…', en: 'Creating…' }) : i18n.t({ th: 'สร้างตู้', en: 'Create mailboxes' }) }}
        </button>
      </footer>

      <button
        type="button"
        class="absolute end-3.5 top-3.5 grid size-7 place-items-center rounded-[6px] border-0 bg-transparent text-ink-muted hover:bg-base-300 hover:text-base-content"
        (click)="ref.close()"
        [attr.aria-label]="i18n.t({ th: 'ปิด', en: 'Close' })"
      >
        <app-icon name="close" [size]="16" />
      </button>
    </form>
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      border-radius: var(--radius-box, 12px);
      background: var(--color-base-100, #fff);
      color: var(--color-base-content, #0a0a0a);
      box-shadow: var(--shadow-overlay);
      font-family: 'Sarabun', 'Noto Sans Thai', system-ui, sans-serif;
    }
  `,
})
export class AdminRegisterDialog {
  protected readonly i18n = inject(I18n);
  protected readonly ref = inject<DialogRef<RegisteredBox[]>>(DialogRef);
  private readonly api = inject(AdminApi);
  private readonly refresh = inject(AdminBoxesRefresh);
  private readonly toast = inject(Toast);
  private readonly router = inject(Router);

  protected readonly count = signal(1);
  protected readonly busy = signal(false);
  protected readonly error = signal<{ th: string; en: string } | null>(null);

  protected clamp(n: number): number {
    return Number.isFinite(n) ? Math.min(50, Math.max(1, Math.trunc(n))) : 1;
  }

  protected async submit(): Promise<void> {
    if (this.busy() || this.count() < 1 || this.count() > 50) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const created = await this.api.registerBoxes(this.count());
      this.refresh.bump(created);
      this.toast.show({ th: 'ลงทะเบียนตู้แล้ว', en: 'Mailboxes registered' });
      this.ref.close(created);
      if (!this.router.url.startsWith('/admin/boxes')) void this.router.navigateByUrl('/admin/boxes');
    } catch (err) {
      const e = apiError(err);
      this.error.set({
        th: e.code === 'FORBIDDEN' ? 'ไม่มีสิทธิ์ลงทะเบียนตู้' : 'ลงทะเบียนไม่สำเร็จ · ลองอีกครั้ง',
        en: e.code === 'FORBIDDEN' ? 'You cannot register mailboxes' : 'Could not register · try again',
      });
    } finally {
      this.busy.set(false);
    }
  }
}

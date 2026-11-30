import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { AdminApi } from '../../core/admin-api';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';

/** D09 · สร้างบัญชีช่างติดตั้ง — เบอร์ที่มีบัญชีแล้วแค่เพิ่มบทบาท (api.md §10) */
@Component({
  selector: 'app-admin-technician-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details class="card">
      <summary><strong>{{ i18n.t({ th: 'เพิ่มช่างติดตั้ง', en: 'Add an installer' }) }}</strong></summary>
      <form class="stack" (submit)="$event.preventDefault(); save()">
        <label class="field">
          <span>{{ i18n.t({ th: 'ชื่อ', en: 'Name' }) }}</span>
          <input maxlength="100" autocomplete="off" [value]="name()" (input)="name.set($any($event.target).value)" />
        </label>
        <label class="field">
          <span>{{ i18n.t({ th: 'เบอร์โทร', en: 'Phone' }) }}</span>
          <input type="tel" inputmode="tel" maxlength="20" autocomplete="off" [value]="phone()" (input)="phone.set($any($event.target).value)" />
        </label>
        <button type="submit" class="btn" [disabled]="busy() || !name().trim() || !phone().trim()">{{ i18n.t({ th: 'สร้างบัญชีช่าง', en: 'Create installer' }) }}</button>
        @if (result(); as r) {
          <div class="info-box" role="status">
            @if (r.temp_password) {
              <span class="small">{{ i18n.t({ th: 'รหัสชั่วคราว (แสดงครั้งเดียว — ช่างต้องเปลี่ยนตอนเข้าสู่ระบบ)', en: 'Temporary password (shown once — they must change it at sign-in)' }) }}</span>
              <p><strong>{{ r.temp_password }}</strong></p>
            } @else {
              <span class="small">{{ i18n.t({ th: 'เบอร์นี้มีบัญชีอยู่แล้ว — เพิ่มบทบาทช่างให้แล้ว ใช้รหัสผ่านเดิม', en: 'This number already has an account — installer role added, same password' }) }}</span>
            }
          </div>
        }
        @if (error(); as e) {
          <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
        }
      </form>
    </details>
  `,
  styles: `
    form {
      margin-block-start: 12px;
    }
  `,
})
export class AdminTechnicianCreate {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  readonly created = output<void>();
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly busy = signal(false);
  protected readonly result = signal<{ temp_password: string | null } | null>(null);
  protected readonly error = signal<Tr | null>(null);

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.result.set(null);
    try {
      this.result.set(await this.api.createTechnician(this.name().trim(), this.phone().trim()));
      this.name.set('');
      this.phone.set('');
      this.created.emit();
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'ADMIN_ROLE_EXCLUSIVE'
          ? { th: 'เบอร์นี้เป็นบัญชีแอดมิน มีบทบาทอื่นไม่ได้', en: 'That number is an admin account — it can’t have other roles' }
          : e.status === 400
            ? { th: 'ตรวจชื่อและเบอร์โทร (เช่น 0812345678)', en: 'Check the name and phone (e.g. 0812345678)' }
            : { th: 'สร้างบัญชีไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t create the account — try again' },
      );
    } finally {
      this.busy.set(false);
    }
  }
}

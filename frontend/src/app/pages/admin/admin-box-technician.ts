import { ChangeDetectionStrategy, Component, inject, input, output, signal, type OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AdminApi, type AdminBoxDetail, type AdminUser } from '../../core/admin-api';
import { I18n, type Tr } from '../../core/i18n';
import { fmtWhen } from '../../core/time';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';

/** D04 · ช่างที่ดูแลตู้นี้ — เลือก 1 คน สิทธิ์หมดเองใน 7 วัน (api.md §10) */
@Component({
  selector: 'app-admin-box-technician',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card stack">
      <h2 class="section-title">{{ i18n.t({ th: 'ช่างที่ดูแล', en: 'Installer' }) }}</h2>
      @if (box().technician; as t) {
        <p>
          <strong>{{ t.display_name }}</strong>
          <span class="muted small"> · {{ i18n.t({ th: 'ดูได้ถึง ', en: 'access until ' }) }}{{ when(t.expires_at) }}</span>
        </p>
        <button type="button" class="btn secondary" [disabled]="busy()" (click)="assign(null)">{{ i18n.t({ th: 'ถอนสิทธิ์ช่าง', en: 'Remove access' }) }}</button>
      } @else {
        <p class="muted small">{{ i18n.t({ th: 'ยังไม่ได้มอบหมาย', en: 'Not assigned' }) }}</p>
      }
      @if (technicians().length) {
        <label class="field">
          <span>{{ i18n.t({ th: 'มอบหมายให้ (สิทธิ์หมดเองใน 7 วัน)', en: 'Assign to (access ends after 7 days)' }) }}</span>
          <select [value]="picked()" (change)="picked.set($any($event.target).value)">
            <option value="">{{ i18n.t({ th: 'เลือกช่าง', en: 'Pick an installer' }) }}</option>
            @for (u of technicians(); track u.id) {
              <option [value]="u.id">{{ u.display_name }} · {{ u.phone }}</option>
            }
          </select>
        </label>
        <button type="button" class="btn" [disabled]="busy() || !picked()" (click)="assign(picked())">{{ i18n.t({ th: 'มอบหมาย', en: 'Assign' }) }}</button>
      } @else if (loaded()) {
        <a class="btn secondary" [routerLink]="url('D09')">{{ i18n.t({ th: 'ยังไม่มีบัญชีช่าง — สร้างที่หน้าผู้ใช้', en: 'No installer accounts — create one on Users' }) }}</a>
      }
      @if (error(); as e) {
        <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p>
      }
    </section>
  `,
})
export class AdminBoxTechnician implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  protected readonly url = screenUrl;
  readonly box = input.required<AdminBoxDetail>();
  readonly changed = output<void>();
  protected readonly technicians = signal<AdminUser[]>([]);
  protected readonly loaded = signal(false);
  protected readonly picked = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);

  async ngOnInit(): Promise<void> {
    try {
      const r = await this.api.users('', 'technician');
      this.technicians.set(r.data.filter((u) => u.status === 'active' && u.roles.some((x) => x.role === 'technician' && x.status === 'active')));
      this.loaded.set(true);
    } catch {
      this.error.set({ th: 'โหลดรายชื่อช่างไม่สำเร็จ', en: 'Couldn’t load installers' });
    }
  }

  protected when(iso: string): string {
    return fmtWhen(iso, this.i18n.lang());
  }

  protected async assign(userId: string | null): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.assignTechnician(this.box().id, userId);
      this.picked.set('');
      this.toast.show(userId ? { th: 'มอบหมายตู้แล้ว', en: 'Box assigned' } : { th: 'ถอนสิทธิ์ช่างแล้ว', en: 'Access removed' });
      this.changed.emit();
    } catch {
      this.error.set({ th: 'บันทึกไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t save — try again' });
    } finally {
      this.busy.set(false);
    }
  }
}

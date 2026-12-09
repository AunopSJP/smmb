import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../core/i18n';
import { Icon, type IconName } from './icon';

/**
 * หน้าแจ้งผล/ข้อผิดพลาดแบบเดียวทั้งแอป (A7)
 * ลำดับ: ไอคอน → หัวข้อ → คำอธิบาย → หมายเหตุ → เนื้อหาเสริม (ng-content) → ปุ่มหลัก → ปุ่มรอง
 * ปุ่มอยู่ใต้ข้อความทันที (ไม่ดันไปชิดล่างจอ) และจัดกลางแนวตั้งเมื่อมีพื้นที่ว่าง
 */
@Component({
  selector: 'app-result-view',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // ห้ามใส่ flex: 1 ที่ .result — host เป็นแถว จะยืดจนเพดาน 440px ไม่มีผล
  host: { class: 'flex flex-1 min-w-0' },
  template: `
    <section class="flex flex-col items-center justify-center gap-3 w-[min(440px,100%)] mx-auto py-6 text-center wrap-break-word" [class.thumb]="thumb()">
      <!-- 64px: เดิม 92px ทำให้ไอคอนในวงกลมใหญ่กลายเป็นตัวเอกของหน้า ทั้งที่ตัวเอกคือหัวข้อ+ปุ่ม · สีสื่อความหมาย (A9): เขียว = สำเร็จ · ส้ม = ต้องดู · แดง = ปัญหา -->
      <span class="grid place-items-center size-16 rounded-full {{ toneClass() }}" aria-hidden="true">
        <app-icon [name]="icon()" [size]="28" />
      </span>
      <!-- role อยู่แค่ข้อความ โปรแกรมอ่านหน้าจอไม่ต้องอ่านปุ่มทั้งหน้า -->
      <div class="flex flex-col items-center gap-3" [attr.role]="role()">
        <h1 class="mt-1 text-xl leading-[1.35] text-balance">{{ title() }}</h1>
        @if (body()) {
          <p class="text-text-muted text-base leading-[1.55] text-balance">{{ body() }}</p>
        }
      </div>
      @if (note()) {
        <p class="w-full px-3.5 py-3 rounded-control bg-surface leading-[1.5] border border-line text-sm">{{ note() }}</p>
      }

      <ng-content />

      <div class="actions flex flex-col gap-3 w-full mt-1">
        @if (primaryLink()) {
          <a class="btn min-h-11! {{ primaryClass() }}" [routerLink]="primaryLink()" [queryParams]="primaryQuery()">{{ primaryLabel() }}</a>
        } @else if (primaryLabel()) {
          <button type="button" class="btn min-h-11! {{ primaryClass() }}" (click)="primary.emit()">{{ primaryLabel() }}</button>
        }
        @if (secondaryLink()) {
          <a class="btn secondary min-h-11!" [routerLink]="secondaryLink()" [queryParams]="secondaryQuery()">{{ secondaryLabel() }}</a>
        } @else if (secondaryLabel()) {
          <button type="button" class="btn secondary min-h-11!" (click)="secondary.emit()">{{ secondaryLabel() }}</button>
        }
      </div>
      <!-- มีกล่องไว้ตลอดเพื่อให้โปรแกรมอ่านหน้าจอได้ยินข้อความที่เปลี่ยน -->
      <p class="text-text-muted text-sm leading-[1.5] text-balance empty:absolute" aria-live="polite">{{ footnote() }}</p>
    </section>
  `,
  // thumb: หน้าเต็มจอที่ใช้มือเดียว (เจ้าหน้าที่หน้าตู้) — เนื้อหาบน ปุ่มชิดล่างจอ
  styles: `
    .thumb {
      justify-content: flex-start;
      min-block-size: 100%;
    }
    .thumb .actions {
      margin-block-start: auto;
    }
  `,
})
export class ResultView {
  protected readonly i18n = inject(I18n);
  readonly icon = input.required<IconName>();
  readonly tone = input<'neutral' | 'ok' | 'warn' | 'danger'>('neutral');
  protected readonly toneClass = computed(
    () => ({ neutral: 'bg-icon-bg text-brand-text', ok: 'bg-ok-bg text-ok', warn: 'bg-ib-warn-bg text-ib-warn-fg', danger: 'bg-danger-bg text-sos' })[this.tone()],
  );
  readonly role = input<'status' | 'alert' | null>('status');
  readonly title = input.required<string>();
  readonly body = input('');
  readonly note = input('');
  /** บรรทัดสถานะใต้ปุ่ม */
  readonly footnote = input('');
  readonly primaryLabel = input('');
  readonly primaryLink = input<string | null>(null);
  readonly primaryQuery = input<Record<string, unknown> | null>(null);
  /** คลาสเพิ่มของปุ่มหลัก เช่น 'orange' (แจ้งปัญหาตู้) */
  readonly primaryClass = input('');
  /** ปุ่มชิดล่างจอ (thumb zone) แทนการวางต่อใต้ข้อความ */
  readonly thumb = input(false);
  readonly secondaryLabel = input('');
  readonly secondaryLink = input<string | null>(null);
  readonly secondaryQuery = input<Record<string, unknown> | null>(null);
  readonly primary = output<void>();
  readonly secondary = output<void>();
}

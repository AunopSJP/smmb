import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18n, type Tr } from '../core/i18n';
import { Icon, type IconName } from './icon';

/**
 * Skeleton กลางสำหรับสถานะ "กำลังโหลด" — ใช้แทนข้อความลอย ๆ
 * เพื่อให้จังหวะหน้าจอไม่กระโดด และผู้ใช้เห็นโครงของเนื้อหาที่กำลังมา
 * (แถวสูงเท่าเนื้อหาจริงโดยประมาณ · ไม่มี animation ที่กระตุ้น motion sickness — เฉพาะเมื่อผู้ใช้ไม่ปิดการเคลื่อนไหว)
 */
@Component({
  selector: 'app-loading-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col rounded-card bg-surface [box-shadow:var(--shadow)] overflow-hidden" role="status" [attr.aria-label]="label()">
      @for (i of items(); track i) {
        <div class="flex items-start gap-3 px-4 py-3.5 not-first:border-t not-first:border-line">
          <span class="flex-none size-10 rounded-control bg-icon-bg motion-safe:animate-skeleton" aria-hidden="true"></span>
          <span class="flex-1 min-w-0 flex flex-col gap-2 pt-[3px]" aria-hidden="true">
            <i class="block h-3 rounded-sheet bg-icon-bg w-[min(72%,28ch)] motion-safe:animate-skeleton" [style.animation-delay]="delay(i)"></i>
            <i class="block h-3 rounded-sheet bg-icon-bg w-[min(46%,18ch)] motion-safe:animate-skeleton" [style.animation-delay]="delay(i)"></i>
          </span>
        </div>
      }
      <span class="sr-only">{{ label() }}</span>
    </div>
  `,
})
export class LoadingRows {
  readonly rows = input(3);
  readonly label = input('Loading…');
  protected readonly items = computed(() => Array.from({ length: Math.max(1, this.rows()) }, (_, i) => i));
  /** แถวที่ 2 และ 3 เริ่มช้าลงทีละนิดให้จังหวะไม่พร้อมกัน */
  protected delay(i: number): string | null {
    return i === 1 ? '0.12s' : i === 2 ? '0.24s' : null;
  }
}

export type EmptyKind = 'first' | 'cleared' | 'search' | 'error';

const KIND_DEFAULTS: Record<EmptyKind, { icon: IconName; title: Tr; hint: Tr }> = {
  first: { icon: 'info', title: { th: 'ยังไม่มีรายการ', en: 'Nothing here yet' }, hint: { th: '', en: '' } },
  cleared: { icon: 'info', title: { th: 'จัดการครบแล้ว', en: 'All done' }, hint: { th: 'ไม่มีรายการค้างอยู่', en: 'Nothing is waiting' } },
  search: { icon: 'info', title: { th: 'ไม่พบรายการที่ค้นหา', en: 'No matches found' }, hint: { th: 'ลองเปลี่ยนคำค้นหรือล้างตัวกรอง', en: 'Try another search or clear the filters' } },
  error: { icon: 'alert', title: { th: 'โหลดข้อมูลไม่สำเร็จ', en: 'Couldn’t load' }, hint: { th: 'ตรวจการเชื่อมต่อแล้วลองอีกครั้ง — ไม่ได้แปลว่าไม่มีข้อมูล', en: 'Check your connection and try again — this does not mean there is no data' } },
};

/**
 * สถานะ "ว่าง" กลาง 4 แบบ (ใช้ `kind` เลือก — ห้ามสลับกัน เพราะความหมายต่อผู้ใช้ต่างกัน):
 * - `first`   ว่างครั้งแรก: ยังไม่เคยมีข้อมูล (ชวนให้เริ่ม · ใส่ปุ่มผ่าน ng-content)
 * - `cleared` ว่างหลังเคลียร์: เคยมีแต่จัดการครบแล้ว (ข้อความเชิงบวก)
 * - `search`  ค้นไม่พบ: มีข้อมูลแต่ตัวกรอง/คำค้นไม่ตรง (ชวนล้างตัวกรอง)
 * - `error`   โหลดไม่ได้: หน้าตาต่างจากสามแบบข้างบนชัดเจน (กรอบ+สีเตือน · role=alert · ปุ่ม "ลองอีกครั้ง" เมื่อมี (retry))
 * `compact` ใช้ในแถวของรายการ/การ์ดที่ฝังอยู่ (ไม่มีพื้นหลังการ์ดซ้อน)
 */
@Component({
  selector: 'app-empty-state',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center gap-2 text-center wrap-break-word {{ boxClass() }}" [attr.role]="kind() === 'error' ? 'alert' : kind() === 'cleared' ? 'status' : null">
      <span class="grid place-items-center rounded-full {{ icoClass() }}" aria-hidden="true"><app-icon [name]="icon() ?? d().icon" [size]="compact() ? 24 : 30" /></span>
      <strong class="text-md leading-[1.4]">{{ title() || i18n.t(d().title) }}</strong>
      @if (hint() || i18n.t(d().hint)) {
        <span class="muted small max-w-[34ch] leading-[1.5]!">{{ hint() || i18n.t(d().hint) }}</span>
      }
      <ng-content />
      @if (kind() === 'error') {
        <button type="button" class="btn secondary w-auto! mt-1" (click)="retry.emit()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
      }
    </div>
  `,
})
export class EmptyState {
  protected readonly i18n = inject(I18n);
  readonly kind = input<EmptyKind>('first');
  /** ไม่ใส่ = ใช้ไอคอน/ข้อความตาม kind */
  readonly icon = input<IconName | undefined>(undefined);
  readonly title = input<string>('');
  readonly hint = input<string>('');
  readonly compact = input(false, { transform: booleanAttribute });
  /** kind="error" เท่านั้น — ผู้ใช้กด "ลองอีกครั้ง" */
  readonly retry = output<void>();
  protected readonly d = computed(() => KIND_DEFAULTS[this.kind()]);
  protected readonly boxClass = computed(() => {
    const compact = this.compact();
    const error = this.kind() === 'error';
    return [compact ? 'py-5 px-3' : 'py-10 px-4 rounded-card bg-surface [box-shadow:var(--shadow)]', error ? 'border border-line-strong' : ''].join(' ');
  });
  protected readonly icoClass = computed(() => `${this.compact() ? 'size-12' : 'size-18'} ${this.kind() === 'error' ? 'bg-danger-bg text-sos' : 'bg-brand-light text-brand-text'}`);
}

/**
 * สถานะ "โหลดไม่สำเร็จ" กลาง — ใช้แทนการกลืน error แล้วแสดง empty state
 * (ผู้ใช้ต้องแยกออกว่า "ไม่มีข้อมูลจริง" กับ "โหลดพัง" — กดลองใหม่ได้)
 */
@Component({
  selector: 'app-load-error',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="card flex flex-col items-start gap-2 border border-line-strong" role="alert">
      <span class="grid place-items-center size-11 rounded-control bg-danger-bg text-sos" aria-hidden="true"><app-icon name="alert" [size]="26" /></span>
      <strong>{{ i18n.t({ th: 'โหลดข้อมูลไม่สำเร็จ', en: 'Couldn’t load' }) }}</strong>
      <span class="muted small">{{ i18n.t({ th: 'ตรวจการเชื่อมต่อแล้วลองอีกครั้ง — ข้อมูลเดิมยังไม่ถูกแทนที่', en: 'Check your connection and try again — nothing was replaced' }) }}</span>
      <button type="button" class="btn secondary mt-1 w-auto!" (click)="retry.emit()">{{ i18n.t({ th: 'ลองอีกครั้ง', en: 'Retry' }) }}</button>
    </div>
  `,
})
export class LoadError {
  protected readonly i18n = inject(I18n);
  readonly retry = output<void>();
}

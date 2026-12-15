import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AdminApi, type AdminBoxRow, type FirmwareInfo } from '../../core/admin-api';
import { apiError } from '../../core/api';
import { I18n } from '../../core/i18n';
import { fmtDate } from '../../core/time';
import { Toast } from '../../core/toast';
import { Confirm } from '../../shared/confirm-dialog';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { EmptyState, LoadingRows } from '../../shared/state-view';

const kb = (n: number) => (n >= 1_048_576 ? (n / 1_048_576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

/** D17 เฟิร์มแวร์ (ตามแคนวาสดีไซน์) — ใช้ API เดิม: รายการ/อัปโหลด/ลบ/อัปเดตอัตโนมัติ (`/admin/firmware*`) */
@Component({
  selector: 'app-admin-firmware',
  imports: [Icon, EmptyState, LoadingRows],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mw-page" data-testid="admin-d17">
      <div class="mw-ph">
        <div>
          <h1>{{ i18n.t({ th: 'เฟิร์มแวร์', en: 'Firmware' }) }}</h1>
          <p>{{ i18n.t({ th: 'ตู้ดึงรุ่นใหม่เองตอนบูต (OTA)', en: 'Boxes pull new versions on boot (OTA)' }) }}</p>
        </div>
        <div class="act">
          <button type="button" class="mw-btn primary" data-testid="admin-d17-upload-top" (click)="scrollToUpload()"><app-icon name="plus" [size]="16" />{{ i18n.t({ th: 'อัปโหลดรุ่นใหม่', en: 'Upload a new version' }) }}</button>
        </div>
      </div>
      <div class="mw-2">
        <section class="mw-card" data-testid="admin-d17-versions">
          <div class="ch"><b>{{ i18n.t({ th: 'รุ่น', en: 'Versions' }) }}</b><span>{{ list().length }}</span></div>
          <table class="mw-tbl">
            <thead><tr><th>{{ i18n.t({ th: 'รุ่น', en: 'Version' }) }}</th><th>{{ i18n.t({ th: 'ช่องทาง', en: 'Channel' }) }}</th><th>{{ i18n.t({ th: 'ขนาด', en: 'Size' }) }}</th><th class="r">{{ i18n.t({ th: 'ตู้ที่ใช้', en: 'Boxes' }) }}</th><th></th></tr></thead>
            <tbody>
              @for (f of list(); track f.version) {
                <tr [attr.data-testid]="'admin-d17-version-' + f.version">
                  <td class="mono">{{ f.version }}</td>
                  <td>
                    @if (f.version === auto()) {
                      <span class="chip ok">{{ i18n.t({ th: 'ใช้จริง', en: 'In use' }) }}</span>
                    } @else {
                      <span class="chip">{{ i18n.t({ th: 'เก่า', en: 'Older' }) }}</span>
                    }
                  </td>
                  <td>{{ size(f.size) }}</td>
                  <td class="r">{{ usedBy(f.version) }}</td>
                  <td class="r">
                    @if (f.version === auto()) {
                      <button type="button" class="mw-btn sm" [disabled]="busy()" (click)="setAuto(null)">{{ i18n.t({ th: 'ปิดอัตโนมัติ', en: 'Turn off' }) }}</button>
                    } @else {
                      <button type="button" class="mw-btn sm" [disabled]="busy()" (click)="setAuto(f.version)">{{ i18n.t({ th: 'ใช้รุ่นนี้', en: 'Use' }) }}</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5">
                    @if (loading()) {
                      <app-loading-rows [rows]="2" [label]="i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' })" />
                    } @else if (loadFailed()) {
                      <app-empty-state kind="error" compact [hint]="i18n.t({ th: 'โหลดรายการเฟิร์มแวร์ไม่สำเร็จ — ไม่ได้แปลว่าไม่มีไฟล์', en: 'Could not load the firmware list — this does not mean there are no files' })" (retry)="reload()" />
                    } @else {
                      <app-empty-state compact [title]="i18n.t({ th: 'ยังไม่มีไฟล์เฟิร์มแวร์', en: 'No firmware files yet' })" [hint]="i18n.t({ th: 'อัปโหลดไฟล์ด้านล่างเพื่อเริ่มใช้งาน', en: 'Upload a file below to get started' })" />
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </section>
        <div class="stack">
          <section class="mw-card" data-testid="admin-d17-progress">
            <div class="ch"><b>{{ i18n.t({ th: 'อัปเดตอยู่', en: 'Rolling out' }) }}</b><span class="mono">{{ latest() || '—' }}</span></div>
            <div class="cb">
              <div class="fw-progress-head">
                <b>{{ i18n.t({ th: 'ตู้ที่ใช้รุ่นล่าสุด', en: 'Boxes on latest' }) }}</b>
                <span>{{ applied() }}/{{ boxesTotal() }}</span>
              </div>
              <span class="fwbar" aria-hidden="true"><i [style.width.%]="appliedPct()"></i></span>
              <div class="mw-note">
                {{ auto() ? i18n.t({ th: 'อัปเดตอัตโนมัติ: เปิด · ตู้ที่หลับลึกจะอัปเดตตอนตื่นช่วงตรวจถัดไป', en: 'Auto update: on · sleeping boxes update at their next patrol wake-up' }) : i18n.t({ th: 'อัปเดตอัตโนมัติ: ปิด · เลือกรุ่นในตารางเพื่อสั่งอัปเดต', en: 'Auto update: off · pick a version in the table to roll out' }) }}
              </div>
              <p class="muted small">{{ i18n.t({ th: 'ตู้ตรวจไฟล์ก่อนติดตั้ง และย้อนกลับรุ่นเดิมเองถ้าอัปเดตไม่สำเร็จ', en: 'Boxes verify the file first and roll back by themselves if an update fails' }) }}</p>
            </div>
          </section>
          <section class="mw-card" id="firmware-upload" data-testid="admin-d17-upload">
            <div class="ch"><b>{{ i18n.t({ th: 'อัปโหลดรุ่นใหม่', en: 'Upload a new version' }) }}</b></div>
            <div class="cb">
              <label class="field">
                <span>{{ i18n.t({ th: 'ชื่อรุ่น (ต้องตรงกับในไฟล์)', en: 'Version (must match the file)' }) }}</span>
                <input maxlength="32" [value]="version()" (input)="version.set($any($event.target).value)" />
              </label>
              <label class="file-pick flex items-center gap-2.5 flex-wrap min-w-0 [&:focus-within_.btn]:[outline:2px_solid_var(--brand)] [&:focus-within_.btn]:[outline-offset:2px]">
                <input class="absolute size-px opacity-0" type="file" accept=".bin" (change)="file.set($any($event.target).files?.[0] ?? null)" />
                <span class="btn secondary small-btn"><app-icon name="plus" [size]="16" />{{ i18n.t({ th: 'เลือกไฟล์ .bin', en: 'Choose a .bin file' }) }}</span>
                <span class="muted small [overflow-wrap:anywhere]">{{ file()?.name ?? i18n.t({ th: 'ยังไม่ได้เลือกไฟล์', en: 'No file selected' }) }}</span>
              </label>
              <button type="button" class="mw-btn primary" [disabled]="busy() || !file() || !version().trim()" (click)="upload()">{{ i18n.t({ th: 'อัปโหลด', en: 'Upload' }) }}</button>
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
})
export class AdminFirmware {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(AdminApi);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly url = screenUrl;
  protected readonly list = signal<FirmwareInfo[]>([]);
  protected readonly boxes = signal<AdminBoxRow[]>([]);
  protected readonly auto = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadFailed = signal(false);
  protected readonly busy = signal(false);
  protected readonly version = signal('');
  protected readonly file = signal<File | null>(null);
  protected readonly size = kb;
  protected readonly latest = computed(() => this.list()[0]?.version ?? '');
  protected readonly boxesTotal = computed(() => this.boxes().length);
  protected readonly applied = computed(() => {
    const latest = this.latest();
    return latest ? this.boxes().filter((b) => b.fw === latest).length : 0;
  });
  protected readonly appliedPct = computed(() => (this.boxesTotal() ? (this.applied() / this.boxesTotal()) * 100 : 0));

  constructor() {
    void this.load();
  }

  protected date(iso: string): string {
    return fmtDate(iso, this.i18n.lang());
  }

  protected usedBy(version: string): number {
    return this.boxes().filter((b) => b.fw === version).length;
  }

  protected scrollToUpload(): void {
    document.getElementById('firmware-upload')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected reload(): void {
    void this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    try {
      const [list, auto, boxes] = await Promise.all([
        this.api.firmwareList(),
        this.api.firmwareAuto(),
        this.allBoxes().catch(() => [] as AdminBoxRow[]),
      ]);
      this.list.set(list);
      this.auto.set(auto.version);
      this.boxes.set(boxes);
    } catch {
      this.loadFailed.set(true);
      this.toast.show({ th: 'โหลดข้อมูลเฟิร์มแวร์ไม่สำเร็จ — กด “ลองอีกครั้ง” ในรายการด้านล่าง', en: 'Could not load firmware — press “Retry” in the list below' });
    } finally {
      this.loading.set(false);
    }
  }

  /** โหลดตู้ทั้งหมด (API แบ่งหน้า 100) — ตัวเลข “ใช้รุ่นล่าสุด” ต้องไม่นับแค่ 100 ใบแรก */
  private async allBoxes(): Promise<AdminBoxRow[]> {
    // หน้าละ 100 → รู้จำนวนหน้าจาก total แล้วยิงที่เหลือพร้อมกัน (เดิมยิงเรียงทีละหน้า = ช้าเป็นเท่าตัว)
    const first = await this.api.boxes('', 1);
    const out = [...first.data];
    const pages = Math.min(50, Math.ceil(first.total / Math.max(1, first.per_page)));
    if (pages > 1) {
      const rest = await Promise.all(
        Array.from({ length: pages - 1 }, (_, i) =>
          this.api
            .boxes('', i + 2)
            .then((r) => r.data)
            .catch(() => [] as AdminBoxRow[]),
        ),
      );
      for (const rows of rest) out.push(...rows);
    }
    return out;
  }

  protected async setAuto(version: string | null): Promise<void> {
    if (version) {
      const ok = await this.confirm.ask({
        title: { th: 'ให้ตู้ทุกใบอัปเดตเป็นรุ่นนี้?', en: 'Update every box to this version?' },
        body: {
          th: `ตู้ทุกใบในระบบจะอัปเดตเป็น ${version} เมื่อกลับมาออนไลน์ — ถ้าไฟล์มีปัญหา ตู้จะได้รับผลทั้งหมด`,
          en: `Every box in the system will update to ${version} when it comes online — a bad file affects all of them.`,
        },
        confirm: { th: 'ใช้รุ่นนี้กับทุกตู้', en: 'Use for all boxes' },
        danger: true,
      });
      if (!ok) return;
    }
    this.busy.set(true);
    try {
      this.auto.set((await this.api.setFirmwareAuto(version)).version);
    } catch (err) {
      this.toast.show({ th: 'ตั้งค่าไม่สำเร็จ — รีเฟรชรายการแล้วลองอีกครั้ง' + (apiError(err).code ? ' (' + apiError(err).code + ')' : ''), en: 'Could not save — refresh the list and try again' + (apiError(err).code ? ' (' + apiError(err).code + ')' : '') });
    } finally {
      this.busy.set(false);
    }
  }

  protected async upload(): Promise<void> {
    const f = this.file();
    if (!f) return;
    this.busy.set(true);
    try {
      await this.api.uploadFirmware(this.version().trim(), f);
      this.version.set('');
      this.file.set(null);
      await this.load();
      this.toast.show({ th: 'อัปโหลดแล้ว', en: 'Uploaded' });
    } catch (err) {
      this.toast.show({ th: 'อัปโหลดไม่สำเร็จ — ตรวจไฟล์ (.bin) และเวอร์ชันที่ไม่ซ้ำ แล้วลองอีกครั้ง' + (apiError(err).code ? ' (' + apiError(err).code + ')' : ''), en: 'Upload failed — check the .bin file and a unique version, then try again' + (apiError(err).code ? ' (' + apiError(err).code + ')' : '') });
    } finally {
      this.busy.set(false);
    }
  }
}

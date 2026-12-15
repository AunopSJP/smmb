import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AdminApi, type AdminBoxDetail, type AdminQrIssue } from '../../core/admin-api';
import { AdminQrState } from '../../core/admin-qr-state';
import { I18n } from '../../core/i18n';
import { Toast } from '../../core/toast';
import { Confirm } from '../../shared/confirm-dialog';
import { AdminQrCase } from './admin-qr';

const base = (over: Partial<AdminQrIssue>): AdminQrIssue => ({
  id: 'q1',
  box_id: 'BX-00041',
  house_no: '110/55',
  slot: 1,
  health: 'damaged',
  health_reasons: ['burnt'],
  last_scanned_at: null,
  backup_used: false,
  fix: null,
  status: 'open',
  step: 0,
  resolved: false,
  created_at: '2026-12-10T03:00:00.000Z',
  updated_at: '2026-12-12T07:00:00.000Z',
  delivery_method: null,
  confirmed_by: null,
  confirmed_at: null,
  ...over,
});

const boxWithQr = {
  qr: [
    { id: 'a', slot: 1, version: 2, status: 'active', health: 'ok', issued_at: '2026-12-12T00:00:00.000Z', url: 'https://x/q1', print_code: 'AAAA-1111' },
    { id: 'b', slot: 2, version: 2, status: 'active', health: 'ok', issued_at: '2026-12-12T00:00:00.000Z', url: 'https://x/q2', print_code: 'BBBB-2222' },
  ],
} as unknown as AdminBoxDetail;

async function mount(issue: AdminQrIssue, box: AdminBoxDetail | null = null) {
  const issues = signal<AdminQrIssue[]>([issue]);
  const state = {
    issues,
    refresh: vi.fn().mockResolvedValue(undefined),
    get: vi.fn().mockResolvedValue(issue),
    recordReissue: vi.fn(),
    dispatchTechnician: vi.fn(),
    resolve: vi.fn(),
  };
  const api = { box: vi.fn().mockResolvedValue(box ?? boxWithQr) };
  TestBed.configureTestingModule({
    imports: [AdminQrCase],
    providers: [
      provideRouter([]),
      { provide: AdminQrState, useValue: state },
      { provide: AdminApi, useValue: api },
      { provide: I18n, useValue: { t: (m: { th: string }) => m.th, lang: () => 'th' } },
      { provide: Toast, useValue: { show: vi.fn() } },
      { provide: Confirm, useValue: { ask: vi.fn().mockResolvedValue(true) } },
    ],
  });
  const fixture = TestBed.createComponent(AdminQrCase);
  fixture.componentRef.setInput('id', issue.id);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

describe('AdminQrCase — กรอบหน้าตาตาม D06–D08', () => {
  it('D06 QR ปลอม: หัวเรื่องรุ่นใหม่ + การ์ดหลักฐาน', async () => {
    const f = await mount(base({ health: 'maybe_fake' }));
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-testid="admin-qr-case"]')?.getAttribute('data-case-state')).toBe('maybe_fake');
    expect(el.querySelector('[data-testid="admin-qr-case-title"]')?.textContent).toContain('QR ปลอม · BX-00041');
    expect(el.querySelector('[data-testid="admin-qr-evidence"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="admin-qr-evidence"]')?.textContent).toContain('อย่าเปิดลิงก์ใน QR ปลอม');
  });

  it('D06-b QR เสีย: ตัวเลือกวิธีแก้แบบกระเบื้อง', async () => {
    const f = await mount(base({}));
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-testid="admin-qr-case-title"]')?.textContent).toContain('QR เสีย · BX-00041');
    const opts = el.querySelector('[data-testid="admin-qr-fix-options"]');
    expect(opts).not.toBeNull();
    expect(opts?.querySelectorAll('label').length).toBe(2);
  });

  it('D07 รอเจ้าของบ้าน: ไทม์ไลน์แจ้ง/เตือน/ครบ 7 วัน', async () => {
    const f = await mount(base({ fix: 'swap', status: 'owner_notified' }));
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-testid="admin-qr-case-title"]')?.textContent).toContain('รอเจ้าของสลับใบสำรอง');
    const steps = el.querySelector('[data-testid="admin-qr-owner-steps"]');
    expect(steps).not.toBeNull();
    expect(steps?.textContent).toContain('แจ้งเจ้าของ');
    expect(steps?.textContent).toContain('เตือนครั้งที่ 2');
    expect(steps?.textContent).toContain('ครบ 7 วัน');
  });

  it('D07-b ใช้ใบสำรองแล้ว/ออก QR ใหม่: กระเบื้อง QR ใหม่ + QR เดิม', async () => {
    const f = await mount(base({ fix: 'reissue', status: 'qr_reissued' }));
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-testid="admin-qr-case-title"]')?.textContent).toContain('ออก QR ใหม่');
    const tiles = el.querySelector('[data-testid="admin-qr-new-tiles"]');
    expect(tiles).not.toBeNull();
    expect(tiles?.querySelectorAll('.mw-tile').length).toBe(3);
    expect(tiles?.textContent).toContain('QR เดิม');
  });

  it('D08 แก้แล้ว: การ์ดสรุปปิดเคส + ปุ่มกลับสุขภาพ QR', async () => {
    const f = await mount(base({ fix: 'swap', status: 'resolved', resolved: true, confirmed_by: 'inspection' }));
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelector('[data-testid="admin-qr-case-title"]')?.textContent).toContain('แก้แล้ว · BX-00041');
    const done = el.querySelector('[data-testid="admin-qr-case-resolved"]');
    expect(done).not.toBeNull();
    expect(done?.textContent).toContain('ปิดเคสแล้ว');
    expect(done?.textContent).toContain('ปิดโดย');
    expect(done?.textContent).toContain('กลับไปสุขภาพ QR');
  });
});

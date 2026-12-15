import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { signal } from '@angular/core';
import { DisplaySettings } from '../../core/display-settings';
import { I18n } from '../../core/i18n';
import { screenUrl } from '../../screens/registry';
import { RiderApi, RiderCode, RiderDeliver, RiderDone, RiderLimited } from './rider';

const createRiderCode = (api: { open: ReturnType<typeof vi.fn> }, router: { navigateByUrl: ReturnType<typeof vi.fn> }) => {
  TestBed.configureTestingModule({
    imports: [RiderCode],
    providers: [
      { provide: RiderApi, useValue: api },
      { provide: Router, useValue: router },
      { provide: I18n, useValue: { t: (message: { th: string }) => message.th } },
      { provide: DisplaySettings, useValue: { easyMode: () => false } },
    ],
  });
  TestBed.overrideComponent(RiderCode, {
    set: {
      template: `
        <input [value]="code()" (input)="code.set($any($event.target).value)" />
        <button type="button" [disabled]="!ready() || busy()" (click)="go()">Continue</button>
      `,
    },
  });
  return TestBed.createComponent(RiderCode);
};

describe('RiderCode user flow', () => {
  it('normalizes the printed code, asks the backend for a ticket, and opens delivery after success', async () => {
    const api = { open: vi.fn().mockResolvedValue(null) };
    const router = { navigateByUrl: vi.fn() };
    const fixture = createRiderCode(api, router);
    fixture.detectChanges();

    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Rider code root was not rendered');
    const input = root.querySelector('input');
    const button = root.querySelector('button');
    if (!input || !button) throw new Error('Rider code controls were not rendered');
    input.value = 'h4kd - 9trw';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button.click();

    await vi.waitFor(() => expect(api.open).toHaveBeenCalledWith('/api/v1/public/codes/H4KD9TRW'));
    await vi.waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith(screenUrl('R02')));
    fixture.destroy();
  });

  it('opens the service-closed screen when the backend refuses delivery', async () => {
    const api = { open: vi.fn().mockResolvedValue('BOX_SERVICE_CLOSED') };
    const router = { navigateByUrl: vi.fn() };
    const fixture = createRiderCode(api, router);
    fixture.detectChanges();

    const root: unknown = fixture.nativeElement;
    if (!(root instanceof HTMLElement)) throw new Error('Rider code root was not rendered');
    const input = root.querySelector('input');
    const button = root.querySelector('button');
    if (!input || !button) throw new Error('Rider code controls were not rendered');
    input.value = 'H4KD9TRW';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    button.click();

    await vi.waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith(screenUrl('R03-b')));
    fixture.destroy();
  });
});

const setUpRider = () =>
  TestBed.configureTestingModule({
    imports: [RiderDeliver, RiderLimited, RiderDone],
    providers: [
      provideRouter([{ path: '**', children: [] }]),
      { provide: RiderApi, useValue: { ticket: signal(null), retryAt: signal(null), open: vi.fn(), deliver: vi.fn() } },
      { provide: I18n, useValue: { t: (message: { th: string }) => message.th, lang: () => 'th' } },
      { provide: DisplaySettings, useValue: { easyMode: () => false, lang: { set: vi.fn() } } },
    ],
  });

describe('Rider screens (prototype)', () => {
  it('R02 sends the optional message to the owner', async () => {
    setUpRider();
    const api = TestBed.inject(RiderApi) as unknown as {
      ticket: ReturnType<typeof signal<{ house_no: string; box_code: string; box_status: 'active'; delivery_ticket: string } | null>>;
      deliver: ReturnType<typeof vi.fn>;
    };
    api.ticket.set({ house_no: '110/55', box_code: 'BX-00041', box_status: 'active', delivery_ticket: 't' });
    const fixture = TestBed.createComponent(RiderDeliver);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent).toContain('ตู้ BX-00041');
    expect(root.textContent).toContain('บ้านเลขที่ 110/55');
    const textarea = root.querySelector('textarea')!;
    textarea.value = 'ฝากไว้ในตู้แล้วครับ';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    api.deliver.mockResolvedValue(null);
    root.querySelector<HTMLButtonElement>('[data-testid="rider-deliver-submit"]')!.click();
    await vi.waitFor(() => expect(api.deliver).toHaveBeenCalledWith('ฝากไว้ในตู้แล้วครับ'));
    fixture.destroy();
  });

  it('R03-c shows the retry time from retry_at in Bangkok time', async () => {
    setUpRider();
    const fixture = TestBed.createComponent(RiderLimited);
    fixture.componentRef.setInput('at', '2026-12-15T10:00:00.000Z');
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('แจ้งที่ตู้นี้ครบ 5 ครั้งในชั่วโมงนี้แล้ว');
    expect(text).toContain('ลองใหม่ได้อีกครั้งเวลา 17:00');
    fixture.destroy();
  });

  it('R04 shows owner notified with house and time', async () => {
    setUpRider();
    const fixture = TestBed.createComponent(RiderDone);
    fixture.componentRef.setInput('house', '110/55');
    fixture.componentRef.setInput('at', '16:02');
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('แจ้งเจ้าของบ้านแล้ว');
    expect(text).toContain('บ้านเลขที่ 110/55 · 16:02');
    expect(text).toContain('ขอบคุณที่ใช้ Smart Mailbox');
    fixture.destroy();
  });
});

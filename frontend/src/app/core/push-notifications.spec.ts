import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SwPush } from '@angular/service-worker';
import { PushBlockedError, PushNotifications, PushStuckError } from './push-notifications';

describe('PushNotifications', () => {
  const sub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: vi.fn().mockResolvedValue(true),
  };
  // Angular รอ "ตัวคุมหน้า" (navigator.serviceWorker.controller) ก่อนสมัคร — ไม่มีตัวคุม = promise ค้างตลอดกาล
  const swPush = { isEnabled: true, requestSubscription: vi.fn(() => new Promise<never>(() => undefined)) };
  const pushManager = { getSubscription: vi.fn(), subscribe: vi.fn() };
  const stubServiceWorker = (value: object) => Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value });

  let push: PushNotifications;
  let http: HttpTestingController;
  let notification: { permission: NotificationPermission; requestPermission: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    pushManager.getSubscription.mockReset().mockResolvedValue(null);
    pushManager.subscribe.mockReset().mockResolvedValue(sub);
    // หน้าที่ไม่มีตัวคุม: service worker active แล้ว แต่ controller = null
    stubServiceWorker({ controller: null, ready: Promise.resolve({ pushManager }) });
    notification = { permission: 'default', requestPermission: vi.fn().mockResolvedValue('granted') };
    vi.stubGlobal('Notification', notification);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: SwPush, useValue: swPush }],
    });
    push = TestBed.inject(PushNotifications);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    try {
      http.verify();
    } finally {
      vi.useRealTimers();
      delete (navigator as unknown as Record<string, unknown>)['serviceWorker'];
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
      TestBed.resetTestingModule();
    }
  });

  it('enable: subscribes even when no service worker controls the page, then sends it to the server', async () => {
    const done = push.enable('มือถือ');
    await vi.waitFor(() => expect(notification.requestPermission).toHaveBeenCalledOnce());
    const keyRequest = await vi.waitFor(() => http.expectOne('/api/v1/me/push/vapid-key'));
    keyRequest.flush({ public_key: 'S0VZ' });
    await vi.waitFor(() =>
      expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([75, 69, 89]) }),
    );
    const req = await vi.waitFor(() => http.expectOne('/api/v1/me/push/subscriptions'));
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({ endpoint: sub.endpoint, keys: { p256dh: 'p', auth: 'a' }, device_label: 'มือถือ' });
    req.flush({ ok: true });
    await done;
  });

  it('disable: tells the server, then unsubscribes the browser', async () => {
    pushManager.getSubscription.mockResolvedValue(sub);
    const done = push.disable();
    const req = await vi.waitFor(() => http.expectOne('/api/v1/me/push/subscriptions'));
    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual({ endpoint: sub.endpoint });
    req.flush({ ok: true });
    await done;
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it.each([
    ['permission', () => notification.requestPermission.mockReturnValue(new Promise(() => undefined))],
    ['service-worker', () => stubServiceWorker({ ready: new Promise(() => undefined) })],
    ['subscribe', () => pushManager.subscribe.mockReturnValue(new Promise(() => undefined))],
  ])('enable: gives up with the stuck step instead of hanging (%s)', async (step, hang) => {
    vi.useFakeTimers();
    hang();
    const result = push.enable().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(0);
    for (const req of http.match('/api/v1/me/push/vapid-key')) req.flush({ public_key: 'S0VZ' });
    await vi.advanceTimersByTimeAsync(120_000);
    const error = await result;
    expect(error).toBeInstanceOf(PushStuckError);
    expect((error as PushStuckError).step).toBe(step);
  });

  it('LINE in-app browser is blocked before asking for permission', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Line/14.0.0');
    expect(push.blocker()).toBe('line-browser');
    await expect(push.enable()).rejects.toBeInstanceOf(PushBlockedError);
  });

  it('permission denied is reported', () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: vi.fn() });
    expect(push.blocker()).toBe('denied');
  });
});

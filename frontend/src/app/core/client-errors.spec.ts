import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClientErrors } from './client-errors';

// A4 — error ฝั่งผู้ใช้ส่งขึ้นเซิร์ฟเวอร์แบบไม่ถ่วงแอป + ไม่ส่งซ้ำรัว ๆ
describe('ClientErrors', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports a 5xx once per signature with path (no query) and code', () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({ providers: [] });
    const errors = TestBed.inject(ClientErrors);

    const err = new HttpErrorResponse({
      status: 503,
      statusText: 'Service Unavailable',
      url: '/api/v1/tour/sites?token=secret',
      error: { code: 'UPSTREAM_DOWN' },
    });
    errors.reportServerError(err);
    errors.reportServerError(err);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(url).toBe('/api/v1/client-errors');
    expect(JSON.parse(init.body)).toMatchObject({
      kind: 'server',
      status: 503,
      code: 'UPSTREAM_DOWN',
      path: '/api/v1/tour/sites',
    });
  });

  it('does not report 4xx (a wrong request is not an app crash)', () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({ providers: [] });
    TestBed.inject(ClientErrors).reportServerError(new HttpErrorResponse({ status: 404, url: '/api/v1/x' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

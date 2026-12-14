import type { Request } from 'express';
import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { ClientErrorService, fingerprintOf, normalizeMessage, safePath } from './client-error.service.js';

function makeService() {
  const query = vi.fn().mockResolvedValue({ rows: [] });
  return { service: new ClientErrorService({ query } as unknown as pg.Pool), query };
}

describe('ClientErrorService (A4)', () => {
  it('keeps only the pathname and removes phone numbers / query strings', () => {
    expect(safePath('/home?phone=0812345678&x=1#top')).toBe('/home');
    expect(safePath('/officer/box/abc?token=secret')).toBe('/officer/box/abc');
    expect(safePath('/g/ABCDEFGHIJKLMNOPQRSTUVWX')).toBe('/g/…');
    expect(normalizeMessage('cannot call 0812345678 at /x?token=abc')).toBe('cannot call 0xxxxxxxxx at /x?…');
    expect(normalizeMessage('')).toBe('Unknown error');
  });

  it('writes one row per fingerprint (same error twice = same hash)', async () => {
    const { service, query } = makeService();
    await service.record({ kind: 'error', source: 'client', message: 'boom 0812345678', path: '/home?x=1', stack: 'at run (/home?x=1:1)' });
    await service.record({ kind: 'error', source: 'client', message: 'boom 0812345678', path: '/home?x=1', stack: 'at run (/home?x=1:1)' });

    expect(query).toHaveBeenCalledTimes(2);
    const sql = String(query.mock.calls[0][0]);
    expect(sql).toContain('ON CONFLICT (fingerprint) DO UPDATE');
    const first = query.mock.calls[0][1] as unknown[];
    const second = query.mock.calls[1][1] as unknown[];
    expect(first[2]).toBe(second[2]); // fingerprint
    expect(first[3]).toBe('boom 0xxxxxxxxx');
    expect(first[5]).toBe('/home');
    expect(String(first[4])).toContain('?…');
  });

  it('records 5xx with the request path and signed-in user', async () => {
    const { service, query } = makeService();
    const req = {
      path: '/api/v1/tour/sites',
      method: 'post',
      auth: { userId: 'U-0001' },
    } as unknown as Request;

    await service.recordServer(new Error('db down'), req, 500);

    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('INSERT INTO app.client_error_tb');
    expect(args.slice(0, 3)).toEqual(['server', 'server', fingerprintOf({ kind: 'server', source: 'server', status: 500, code: null, message: 'db down', path: '/api/v1/tour/sites', app_version: null })]);
    expect(args[5]).toBe('/api/v1/tour/sites');
    expect(args[6]).toBe('POST');
    expect(args[11]).toBe('U-0001');
  });

  it('never throws when the database write fails', async () => {
    const query = vi.fn().mockRejectedValue(new Error('db down'));
    const service = new ClientErrorService({ query } as unknown as pg.Pool);
    await expect(service.record({ kind: 'rejection', source: 'client', message: 'x' })).resolves.toBeUndefined();
  });
});

import { ApiConfig } from './api-config';

describe('ApiConfig — runtime config (D-31)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('config ปกติ = production ไม่แสดงแถบทดสอบ', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ apiBase: '/smmb-api', devTools: false }) }));
    const cfg = new ApiConfig();
    await cfg.load();
    expect(cfg.apiBase()).toBe('/smmb-api');
    expect(cfg.environment()).toBe('production');
    expect(cfg.staging()).toBe(false);
  });

  it('environment=staging → เปิดแถบระบบทดสอบ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ apiBase: '/smmb-staging-api', devTools: false, environment: 'staging' }),
      }),
    );
    const cfg = new ApiConfig();
    await cfg.load();
    expect(cfg.apiBase()).toBe('/smmb-staging-api');
    expect(cfg.environment()).toBe('staging');
    expect(cfg.staging()).toBe(true);
  });
});

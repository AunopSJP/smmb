import { defineConfig, devices } from '@playwright/test';

/** พอร์ต e2e แยกจากงาน dev: backend 3211 · web 4211 · PGlite 54339 (ไม่ชน 3000/3100/3111/4200/4201)
 *  override ได้ด้วย env (E2E_WEB_PORT/E2E_API_PORT/E2E_WEB_URL/E2E_API_URL/E2E_PROXY_CONFIG) เมื่อพอร์ตเริ่มต้นถูกใช้ */
const WEB_PORT = process.env['E2E_WEB_PORT'] ?? '4211';
const API_PORT = process.env['E2E_API_PORT'] ?? '3211';
export const E2E_WEB = process.env['E2E_WEB_URL'] ?? `http://localhost:${WEB_PORT}`;
export const E2E_API = process.env['E2E_API_URL'] ?? `http://localhost:${API_PORT}`;
const proxyConfig = process.env['E2E_PROXY_CONFIG'] ?? 'e2e/proxy.e2e.json';
const reuse = process.env['E2E_REUSE'] === '1'; // dev: ใช้ server ที่เปิดค้างไว้ (ไม่ล้างฐาน)

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: E2E_WEB,
    viewport: { width: 375, height: 812 },
    trace: 'retain-on-failure',
    locale: 'th-TH',
  },
  projects: [{ name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 } } }],
  webServer: [
    {
      command: 'node e2e/scripts/start-backend.mjs',
      url: `${E2E_API}/api/health/live`,
      timeout: 240_000,
      reuseExistingServer: reuse,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `node node_modules/@angular/cli/bin/ng.js serve --port ${WEB_PORT} --proxy-config ${proxyConfig}`,
      url: `${E2E_WEB}/`,
      timeout: 240_000,
      reuseExistingServer: reuse,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});

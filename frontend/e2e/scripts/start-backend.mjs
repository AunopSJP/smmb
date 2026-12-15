// เปิด backend mock สำหรับ e2e: ลบเฉพาะ backend/.mockdb-e2e → build → dev-mock (พอร์ต 3211)
import { spawn, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = resolve(dirname(fileURLToPath(import.meta.url)), '../../../backend');
const mockDir = process.env.E2E_MOCK_DIR ?? '.mockdb-e2e';
const apiPort = process.env.E2E_API_PORT ?? '3211';
const webUrl = process.env.E2E_WEB_URL ?? `http://localhost:${process.env.E2E_WEB_PORT ?? '4211'}`;
rmSync(resolve(backend, mockDir), { recursive: true, force: true }); // ลบได้เฉพาะโฟลเดอร์นี้
execFileSync(process.execPath, [resolve(backend, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'], { cwd: backend, stdio: 'inherit' });

const child = spawn(process.execPath, ['scripts/dev-mock.mjs'], {
  cwd: backend,
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: apiPort,
    MOCK_DB_PORT: process.env.E2E_DB_PORT ?? '54339', // เครื่อง Windows บางเครื่องสำรองช่วง 54330–54429 ไว้ → ตั้ง E2E_DB_PORT เป็นพอร์ตอื่น
    SMMB_MOCK_DATA_DIR: mockDir,
    SMMB_DEMO_HOST: 'localhost',
    PUBLIC_BASE_URL: webUrl,
    QR_ALLOWED_HOSTS: 'localhost',
    SCHEDULER: 'off',
    PASSKEY_ENFORCE: 'off',
    // e2e รันหลายสเปกจาก IP เดียวกัน — เพดาน signin 20/นาทีจะชนกันเอง (production ไม่เกี่ยว)
    SKIP_RATE_LIMIT: '1',
  },
});
child.on('exit', (code) => process.exit(code ?? 0));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill());

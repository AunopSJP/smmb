import { healthResult } from './health.controller.js';

describe('healthResult — Postgres จำเป็น · Redis/Push ล่มแค่ degraded (D-48)', () => {
  it('ทุกอย่าง up → 200 ok', () => {
    expect(healthResult('up', 'up', 'up')).toEqual({ status: 'ok', http: 200 });
  });

  it('Redis ล่ม → 200 degraded (ระบบหลักยังทำงาน)', () => {
    expect(healthResult('up', 'down', 'up')).toEqual({ status: 'degraded', http: 200 });
  });

  it('Push ล่ม → 200 degraded', () => {
    expect(healthResult('up', 'up', 'down')).toEqual({ status: 'degraded', http: 200 });
  });

  it('Postgres ล่ม → 503 error แม้ Redis/Push ยัง up', () => {
    expect(healthResult('down', 'up', 'up')).toEqual({ status: 'error', http: 503 });
  });
});

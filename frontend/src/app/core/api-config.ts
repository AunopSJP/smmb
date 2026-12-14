import { Injectable, signal } from '@angular/core';

/**
 * ค่าที่ตั้งตอนรัน (ไม่ต้อง build ใหม่) — ไฟล์ `config.json` ข้าง index.html
 * - `apiBase`: path นำหน้า API เมื่อ API ไม่ได้อยู่ที่ `/api` ของโดเมนเดียวกัน เช่น `/smmb-api`
 *   (ห้ามฮาร์ดโค้ดโดเมน — CLAUDE.md กฎข้อ 8 · ใส่เป็น path ของโดเมนเดียวกันเท่านั้น cookie `sid` จึงไปด้วย)
 */
@Injectable({ providedIn: 'root' })
export class ApiConfig {
  readonly apiBase = signal('');
  /** เครื่องมือทดสอบ (เช่น ปุ่มคัดลอกข้อความ QR ประจำตัวให้ตู้จำลอง) — เปิดเฉพาะเครื่อง dev / ทดสอบ */
  readonly devTools = signal(false);

  async load(): Promise<void> {
    try {
      const res = await fetch('config.json', { cache: 'no-store' });
      if (!res.ok) return;
      const cfg = (await res.json()) as { apiBase?: unknown; devTools?: unknown };
      this.devTools.set(cfg.devTools === true);
      if (typeof cfg.apiBase === 'string') this.apiBase.set(cfg.apiBase.replace(/\/+$/, ''));
    } catch {
      // ไม่มีไฟล์ = API อยู่ /api ของโดเมนเดียวกัน (dev ใช้ proxy.conf.json)
    }
  }
}

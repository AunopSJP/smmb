import { Injectable } from '@angular/core';

/** พักการเด้งไปหน้า "ไม่มีอินเทอร์เน็ต" ชั่วคราว — ช่างต้องสลับไป Wi-Fi ของตู้ (ไม่มีเน็ต) โดยหน้าเดิมต้องอยู่ */
@Injectable({ providedIn: 'root' })
export class OfflineHold {
  private count = 0;

  /** คืนฟังก์ชันปล่อย (เรียกซ้ำได้) */
  acquire(): () => void {
    this.count++;
    let held = true;
    return () => {
      if (held) this.count--;
      held = false;
    };
  }

  active(): boolean {
    return this.count > 0;
  }
}

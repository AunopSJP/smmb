import { Injectable, signal } from '@angular/core';
import type { RegisteredBox } from './admin-api';

/**
 * สะพานระหว่างกล่องลงทะเบียนตู้ (CDK Dialog) กับหน้า D03
 * — กล่องเขียนผลลัพธ์แล้ว bump; D03 โหลดรายการใหม่และแสดง QR ที่เพิ่งสร้าง
 */
@Injectable({ providedIn: 'root' })
export class AdminBoxesRefresh {
  readonly version = signal(0);
  private lastCreated: RegisteredBox[] = [];

  bump(created: RegisteredBox[] = []): void {
    this.lastCreated = created;
    this.version.update((v) => v + 1);
  }

  /** อ่านผลลัพธ์ครั้งเดียวแล้วล้าง (กันแสดงซ้ำเมื่อกลับมาหน้าเดิม) */
  consume(): RegisteredBox[] {
    const out = this.lastCreated;
    this.lastCreated = [];
    return out;
  }
}

import { computed, inject } from '@angular/core';
import { screenUrl } from '../screens/registry';
import { I18n, type Tr } from './i18n';
import { Session } from './session';

export type SettingsRole = 'owner' | 'officer' | 'head' | 'admin';

const ROLE_LABEL: Record<SettingsRole, Tr> = {
  admin: { th: 'ผู้ดูแลระบบ', en: 'Administrator' },
  head: { th: 'หัวหน้าหน่วยงาน', en: 'Agency head' },
  officer: { th: 'เจ้าหน้าที่', en: 'Officer' },
  owner: { th: 'เจ้าของบ้าน', en: 'Homeowner' },
};

/** หน้าย่อยของ "ตั้งค่า" ที่ใช้ร่วมทุกบทบาท (/settings/*) — บทบาทหลัก · บรรทัดบน · ปุ่มย้อนกลับไปหน้าตั้งค่าของบทบาทนั้น
 *  เรียกใน field initializer ของคอมโพเนนต์ (ต้องอยู่ใน injection context) */
export function settingsContext() {
  const session = inject(Session);
  const i18n = inject(I18n);
  const role = computed<SettingsRole>(() => {
    const roles = session.me()?.roles ?? [];
    if (roles.includes('admin')) return 'admin';
    if (roles.includes('head')) return 'head';
    if (roles.includes('officer')) return 'officer';
    return 'owner';
  });
  const roleLabel = computed(() => ROLE_LABEL[role()]);
  return {
    role,
    roleLabel,
    /** หัวหน้า/เจ้าหน้าที่: บรรทัดบนเป็นชื่อหน่วยงาน เหมือน L11/O13 */
    caption: computed(() => (role() === 'head' || role() === 'officer' ? session.me()?.agency?.name : null) ?? i18n.t(roleLabel())),
    back: computed(() => screenUrl(({ admin: 'D16', head: 'L11', officer: 'O13', owner: 'H13' } as const)[role()])),
  };
}

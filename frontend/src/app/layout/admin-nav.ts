import type { Tr } from '../core/i18n';
import type { IconName } from '../shared/icon';

/** เมนูข้างของแอดมิน — 2 กลุ่มตามต้นแบบ (งานประจำวัน · ระบบ) */
export interface NavItem {
  code: string;
  icon: IconName;
  label: Tr;
  query?: Record<string, string>;
  /** หน้าอยู่นอก registry (เช่น /settings/display) */
  path?: string;
  children?: NavItem[];
}

export const ADMIN_NAV: { id: string; title: Tr; icon: IconName; items: NavItem[] }[] = [
  {
    id: 'daily',
    title: { th: 'งานประจำวัน', en: 'Daily work' },
    icon: 'home',
    items: [
      { code: 'D01', icon: 'home', label: { th: 'ภาพรวม', en: 'Overview' } },
      { code: 'D03', icon: 'box', label: { th: 'ตู้', en: 'Mailboxes' } },
      { code: 'D09', icon: 'user', label: { th: 'ผู้ใช้', en: 'Users' } },
      { code: 'D13', icon: 'shield', label: { th: 'หน่วยงาน', en: 'Agencies' } },
      { code: 'D05', icon: 'scan', label: { th: 'สุขภาพ QR', en: 'QR health' } },
      { code: 'D15', icon: 'wrench', label: { th: 'คำขอช่าง', en: 'Technician requests' } },
      { code: 'D18', icon: 'pin', label: { th: 'จุดตรวจ', en: 'Guard tour' } },
    ],
  },
  {
    id: 'system',
    title: { th: 'ระบบ', en: 'System' },
    icon: 'settings',
    items: [
      { code: 'D14', icon: 'list', label: { th: 'แพ็กเกจ', en: 'Plans' } },
      { code: 'D10', icon: 'layers', label: { th: 'ค่าตั้งค่าตู้', en: 'Mailbox config' } },
      { code: 'D17', icon: 'layers', label: { th: 'เฟิร์มแวร์', en: 'Firmware' } },
      { code: 'D11', icon: 'list', label: { th: 'Log ทั้งหมด', en: 'All logs' } },
      { code: 'D12', icon: 'bell', label: { th: 'แจ้งเตือน', en: 'Notifications' } },
    ],
  },
];

/** แถบไอคอน 56px — 5 ปุ่มตามต้นแบบ (ภาพรวม · ตู้ · ผู้ใช้ · QR · ตั้งค่า) */
export const ADMIN_RAIL: { id: string; icon: IconName; label: Tr; path: string }[] = [
  { id: 'home', icon: 'home', label: { th: 'ภาพรวม', en: 'Overview' }, path: '/admin' },
  { id: 'boxes', icon: 'box', label: { th: 'ตู้', en: 'Mailboxes' }, path: '/admin/boxes' },
  { id: 'users', icon: 'user', label: { th: 'ผู้ใช้', en: 'Users' }, path: '/admin/users' },
  { id: 'qr', icon: 'scan', label: { th: 'สุขภาพ QR', en: 'QR health' }, path: '/admin/qr' },
  { id: 'settings', icon: 'settings', label: { th: 'ตั้งค่า', en: 'Settings' }, path: '/admin/system' },
];

/** หน้าใดอยู่กลุ่มไอคอนไหน (ใช้ไฮไลต์แถบไอคอน) */
export function railForCode(code: string | null): string {
  if (!code) return 'home';
  if (code === 'D01') return 'home';
  if (code === 'D03' || code === 'D04' || code === 'D15' || code === 'T01' || code === 'T02' || code === 'T02-b' || code === 'T02-c')
    return 'boxes';
  if (code === 'D09' || code === 'D13' || code === 'D02' || code === 'D18') return 'users';
  if (code === 'D05' || code === 'D06' || code === 'D06-b' || code === 'D07' || code === 'D07-b' || code === 'D08') return 'qr';
  return 'settings';
}

/** จำการพับเมนูไว้ในเครื่อง (ไม่ใช่ข้อมูลสำคัญ — เปิดไม่ได้ก็ใช้ค่าเริ่มต้น) */
export const NAV_KEY = 'smmb.adminNav';

export function readNav(): { mini: boolean; closed: string[]; open: string[] } {
  try {
    const v = JSON.parse(localStorage.getItem(NAV_KEY) ?? '{}');
    return {
      mini: !!v.mini,
      closed: Array.isArray(v.closed) ? v.closed : [],
      open: Array.isArray(v.open) ? v.open : [],
    };
  } catch {
    return { mini: false, closed: [], open: [] };
  }
}

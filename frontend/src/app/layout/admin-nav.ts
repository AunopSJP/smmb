import type { Tr } from '../core/i18n';
import type { IconName } from '../shared/icon';

/** เมนูข้างของแอดมิน — จัดกลุ่มตามงาน · เมนูที่มี children กางเป็นเมนูย่อยได้ */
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
    id: 'overview',
    title: { th: 'ภาพรวม', en: 'Overview' },
    icon: 'home',
    items: [
      { code: 'D01', icon: 'home', label: { th: 'ภาพรวม', en: 'Overview' } },
      { code: 'D12', icon: 'bell', label: { th: 'แจ้งเตือน', en: 'Notifications' } },
    ],
  },
  {
    id: 'boxes',
    title: { th: 'ตู้', en: 'Boxes' },
    icon: 'box',
    items: [
      {
        code: 'D03',
        icon: 'box',
        label: { th: 'ตู้ทั้งหมด', en: 'All boxes' },
        children: [
          { code: 'D03', icon: 'box', label: { th: 'ทั้งหมด', en: 'All' } },
          { code: 'D03', icon: 'alert', label: { th: 'ไม่ออนไลน์', en: 'Offline' }, query: { filter: 'offline' } },
          { code: 'D03', icon: 'target', label: { th: 'ยังไม่ผูก', en: 'Unbound' }, query: { filter: 'unbound' } },
          { code: 'D03', icon: 'info', label: { th: 'แบตต่ำ', en: 'Low battery' }, query: { filter: 'low' } },
        ],
      },
      { code: 'D05', icon: 'scan', label: { th: 'จัดการ QR', en: 'QR cases' } },
      { code: 'D10', icon: 'layers', label: { th: 'ค่าตั้งค่าตู้', en: 'Mailbox config' } },
      { code: 'D17', icon: 'layers', label: { th: 'เฟิร์มแวร์', en: 'Firmware' } },
      {
        code: 'T01',
        icon: 'settings',
        label: { th: 'งานช่าง', en: 'Technician' },
        children: [
          { code: 'T01', icon: 'check', label: { th: 'เช็กลิสต์ติดตั้ง', en: 'Install checklist' } },
          { code: 'D15', icon: 'list', label: { th: 'คำขอช่าง', en: 'Technician requests' } },
        ],
      },
    ],
  },
  {
    id: 'people',
    title: { th: 'ผู้ใช้และหน่วยงาน', en: 'People' },
    icon: 'user',
    items: [
      {
        code: 'D09',
        icon: 'user',
        label: { th: 'ผู้ใช้', en: 'Users' },
        children: [
          { code: 'D09', icon: 'user', label: { th: 'ทั้งหมด', en: 'All' } },
          { code: 'D09', icon: 'home', label: { th: 'เจ้าของบ้าน', en: 'Owners' }, query: { role: 'owner' } },
          { code: 'D09', icon: 'shield', label: { th: 'เจ้าหน้าที่', en: 'Officers' }, query: { role: 'officer' } },
          { code: 'D09', icon: 'pin', label: { th: 'หัวหน้า', en: 'Heads' }, query: { role: 'head' } },
          { code: 'D09', icon: 'settings', label: { th: 'แอดมิน', en: 'Admins' }, query: { role: 'admin' } },
          { code: 'D09', icon: 'alert', label: { th: 'ปิดบัญชี', en: 'Disabled' }, query: { role: 'off' } },
        ],
      },
      {
        code: 'D13',
        icon: 'shield',
        label: { th: 'หน่วยงาน', en: 'Agencies' },
        children: [
          { code: 'D13', icon: 'shield', label: { th: 'ทั้งหมด', en: 'All' } },
          { code: 'D02', icon: 'check', label: { th: 'รออนุมัติ', en: 'Pending' } },
        ],
      },
      { code: 'D14', icon: 'list', label: { th: 'แพ็กเกจ', en: 'Plans' } },
      { code: 'D18', icon: 'pin', label: { th: 'คำขอแพ็กเกจจุดตรวจ', en: 'Guard-tour requests' } },
    ],
  },
  {
    id: 'system',
    title: { th: 'ระบบ', en: 'System' },
    icon: 'settings',
    items: [
      { code: 'D16', icon: 'settings', label: { th: 'ระบบและเครื่องมือ', en: 'System and tools' } },
      { code: 'D11', icon: 'list', label: { th: 'บันทึกทั้งหมด', en: 'All logs' } },
      { code: 'display', path: '/settings/display', icon: 'sun', label: { th: 'การแสดงผล', en: 'Display' } },
      { code: 'notifications', path: '/settings/notifications', icon: 'bell', label: { th: 'การแจ้งเตือน', en: 'Notifications' } },
      { code: 'A14', icon: 'user', label: { th: 'เปลี่ยนรหัสผ่าน', en: 'Change password' } },
    ],
  },
];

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

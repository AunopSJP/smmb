// ข้อความแจ้งเตือนทุก type (api.md §14) — ต้องมีทั้งไทยและอังกฤษ (CLAUDE.md กฎข้อ 11)
// เก็บแค่ type + data ในฐานข้อมูล แล้วแปลตอนส่ง/ตอนอ่าน → เปลี่ยนภาษาแล้วประวัติเปลี่ยนตาม

export type Lang = 'th' | 'en';

export const NOTIFICATION_TYPES = [
  'inspected',
  'delivered',
  'box_offline',
  'swap_backup_qr',
  'box_problem',
  'sos_new',
  'sos_taken',
  'sos_accepted',
  'sos_closed',
  'sos_cancelled',
  'sos_returned',
  'sos_no_coverage',
  'member_pending',
  'member_approved',
  'member_rejected',
  'agency_pending',
  'agency_approved',
  'agency_rejected',
  'agency_suspended',
  'qr_fake',
  'qr_health',
  'box_silent_26h',
  'technician_request',
  'technician_scheduled',
  'technician_done',
  'technician_cancelled',
  'technician_request_cancelled',
  'install_request',
  'install_result',
  'qr_technician_dispatch',
  'qr_swap_overdue',
  'plan_expiring',
  'address_incomplete',
  'box_wifi_reset',
  'box_service_closed',
  'box_service_opened',
  'box_unbound',
  'box_released',
  'zone_join_request',
  'zone_join_accepted',
  'zone_join_rejected',
  'zone_left',
  'agency_request',
  'agency_request_result',
  'officer_new_device',
  'admin_new_device',
  'tour_missed',
  'tour_issue',
  'tour_guard_invite',
  'tour_invite_answered',
  'tour_owner_request',
  'tour_owner_result',
  'tour_reset_request',
  'tour_digest',
  'tour_dispute',
  'tour_dispute_result',
  'plan_payment_review',
  'plan_change_result',
  'plan_expired',
  'test',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * แจ้งเตือนที่ผู้ใช้ปิดรับเองได้ (`prefs.muted_types`) — ที่เหลือเกี่ยวกับความปลอดภัย/สิทธิ์/ตู้ใช้งานไม่ได้ ปิดไม่ได้
 * (SOS · ตู้มีปัญหา/หลุด · QR ปลอม · คำขอเข้าหน่วยงาน · ทดสอบ ฯลฯ) · เพิ่ม type ที่ปิดได้ต้องเพิ่มชื่อในหน้า "การแสดงผล" ของเว็บด้วย
 */
export const MUTABLE_NOTIFICATION_TYPES = [
  'inspected',
  'delivered',
  'sos_taken',
  'qr_health',
  'technician_scheduled',
  'technician_done',
  'plan_expiring',
  'box_service_opened',
  'box_service_closed',
  'tour_missed',
  'tour_issue',
] as const satisfies readonly NotificationType[];

type Data = Record<string, unknown>;
type Text = { title: string; body: string };
type Render = (d: Data) => Text;

/** ค่าธรรมดาเท่านั้น — object/array ไม่ใส่ในข้อความ (กันขึ้น "[object Object]") */
const s = (v: unknown, fallback = '') =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? String(v) : fallback;

/** เวลาไทย HH:mm จาก ISO */
const hhmm = (iso: unknown) => {
  if (typeof iso !== 'string') return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
};

/** วันที่ + เวลาไทยจาก ISO — ใช้กับวันนัดช่าง */
const dayTime = (iso: unknown, locale: 'th-TH' | 'en-GB') =>
  `${new Date(s(iso)).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' })} ${hhmm(iso)}`;

const box = (d: Data, lang: Lang) => s(d.box_name, s(d.box_id, lang === 'th' ? 'ตู้ของคุณ' : 'your mailbox'));

const MESSAGES: Record<NotificationType, Record<Lang, Render>> = {
  inspected: {
    th: (d) => ({ title: '👮 มีเจ้าหน้าที่มาตรวจ', body: `${s(d.agency_name)} · ${s(d.officer_name)} มาตรวจ ${hhmm(d.at)}` }),
    en: (d) => ({ title: '👮 Patrol check', body: `${s(d.agency_name)} · ${s(d.officer_name)} checked at ${hhmm(d.at)}` }),
  },
  delivered: {
    th: () => ({ title: '🛵 มีของมาส่ง', body: 'มีคนแจ้งส่งของที่ตู้ของคุณ' }),
    en: () => ({ title: '🛵 Delivery', body: 'Someone left a delivery at your mailbox' }),
  },
  box_offline: {
    th: (d) => ({ title: '⚠️ ตู้ไม่ออนไลน์', body: `${box(d, 'th')} ไม่ออนไลน์ตอนถึงเวลาตรวจ` }),
    en: (d) => ({ title: '⚠️ Mailbox offline', body: `${box(d, 'en')} was offline during patrol hours` }),
  },
  swap_backup_qr: {
    th: () => ({ title: '📮 เปลี่ยน QR หน้าตู้', body: 'โปรดนำ QR สำรองในตู้ไปติดแทนใบเดิม' }),
    en: () => ({ title: '📮 Replace the front QR', body: 'Please put the backup QR from inside the box on the front' }),
  },
  box_problem: {
    th: (d) => ({ title: '⚠️ ตู้มีปัญหา', body: `เจ้าหน้าที่แจ้งว่า ${box(d, 'th')} ไม่ตอบ` }),
    en: (d) => ({ title: '⚠️ Mailbox problem', body: `An officer reported ${box(d, 'en')} did not respond` }),
  },
  sos_no_coverage: {
    th: (d) => ({ title: '🆘 SOS จากบ้านที่ไม่มีผู้ดูแล', body: `บ้าน ${s(d.house_no)} (${s(d.box_id)}) กด SOS แต่ไม่มีหน่วยงานรับ · แอปให้โทร 191/1669 เอง` }),
    en: (d) => ({ title: '🆘 SOS from an uncovered house', body: `House ${s(d.house_no)} (${s(d.box_id)}) sent an SOS but no agency covers it · they were told to call 191/1669` }),
  },
  sos_new: {
    // ไม่ใส่เบอร์เจ้าของบ้านในข้อความ: push ถูกส่งถึงหลายคนและค้างอยู่ในประวัติแจ้งเตือน — เบอร์เห็นในแอปเฉพาะตอน SOS เปิดอยู่ (และมีบันทึกการเปิดดู)
    // returned = ผู้รับคืนเรื่อง กลับมารอคนรับ
    // repeat = ส่งซ้ำเพราะยังไม่มีคนรับ (type เดิม → เด้งค้าง และปิดรับไม่ได้เหมือนครั้งแรก)
    th: (d) => ({
      title: d.returned ? '🆘 SOS ถูกคืน รอคนรับ' : d.repeat ? '🆘 SOS ยังไม่มีคนรับ' : '🆘 SOS',
      body: `บ้าน ${s(d.house_no)} ต้องการความช่วยเหลือ · แตะเพื่อดูรายละเอียดและรับเรื่อง`,
    }),
    en: (d) => ({
      title: d.returned ? '🆘 SOS returned, needs an officer' : d.repeat ? '🆘 SOS still unanswered' : '🆘 SOS',
      body: `House ${s(d.house_no)} needs help · tap to see details and accept`,
    }),
  },
  sos_taken: {
    th: (d) => ({ title: 'SOS มีคนรับแล้ว', body: `รับแล้วโดย ${s(d.officer_name)}` }),
    en: (d) => ({ title: 'SOS taken', body: `Accepted by ${s(d.officer_name)}` }),
  },
  sos_accepted: {
    th: (d) => ({ title: '✅ มีเจ้าหน้าที่รับเรื่องแล้ว', body: `${s(d.officer_name)} กำลังดูแล` }),
    en: (d) => ({ title: '✅ Help is on the way', body: `${s(d.officer_name)} accepted your SOS` }),
  },
  sos_closed: {
    th: () => ({ title: 'ปิดเรื่อง SOS แล้ว', body: 'เจ้าหน้าที่ปิดเรื่องแล้ว' }),
    en: () => ({ title: 'SOS closed', body: 'The officer closed your SOS' }),
  },
  sos_returned: {
    th: () => ({ title: '⚠️ เจ้าหน้าที่คืนเรื่อง SOS', body: 'กำลังหาคนรับใหม่ · ถ้าฉุกเฉินให้โทร 191 / 1669 ทันที' }),
    en: () => ({ title: '⚠️ Officer returned your SOS', body: 'Finding someone else · in an emergency call 191 / 1669 now' }),
  },
  sos_cancelled: {
    th: (d) => ({ title: 'SOS ถูกยกเลิก', body: `บ้าน ${s(d.house_no)} ยกเลิก SOS แล้ว` }),
    en: (d) => ({ title: 'SOS cancelled', body: `House ${s(d.house_no)} cancelled the SOS` }),
  },
  member_pending: {
    th: (d) => ({ title: 'มีคนขอเข้าหน่วยงาน', body: `${s(d.name)} รอให้คุณยืนยัน` }),
    en: (d) => ({ title: 'New member request', body: `${s(d.name)} is waiting for your approval` }),
  },
  member_approved: {
    th: (d) => ({ title: 'เข้าหน่วยงานแล้ว', body: `${s(d.agency_name)} ยืนยันคุณแล้ว` }),
    en: (d) => ({ title: 'You are approved', body: `${s(d.agency_name)} approved your request` }),
  },
  member_rejected: {
    th: (d) => ({ title: 'คำขอไม่ผ่าน', body: `${s(d.agency_name)} ปฏิเสธคำขอของคุณ` }),
    en: (d) => ({ title: 'Request declined', body: `${s(d.agency_name)} declined your request` }),
  },
  agency_pending: {
    th: (d) => ({ title: 'หน่วยงานใหม่รออนุมัติ', body: s(d.agency_name) }),
    en: (d) => ({ title: 'New agency to review', body: s(d.agency_name) }),
  },
  agency_approved: {
    th: (d) => ({ title: 'อนุมัติหน่วยงานแล้ว', body: `${s(d.agency_name)} ใช้งานได้แล้ว แชร์รหัสกลุ่มให้ลูกทีมได้ทันที` }),
    en: (d) => ({ title: 'Agency approved', body: `${s(d.agency_name)} is ready — share the group code with your team` }),
  },
  agency_rejected: {
    th: (d) => ({ title: 'หน่วยงานไม่ผ่านการอนุมัติ', body: s(d.agency_name) }),
    en: (d) => ({ title: 'Agency not approved', body: s(d.agency_name) }),
  },
  agency_suspended: {
    th: (d) => ({ title: '⚠️ หน่วยงานที่ดูแลถูกระงับ', body: `${s(d.agency_name)} หยุดดูแลบ้านเลขที่ ${s(d.house_no)} ชั่วคราว · ฉุกเฉินโทร 191 / 1669` }),
    en: (d) => ({ title: '⚠️ Agency suspended', body: `${s(d.agency_name)} has stopped covering house ${s(d.house_no)} for now · in an emergency call 191 / 1669` }),
  },
  qr_fake: {
    // ไม่มี box_id = สแกนเจอลิงก์ไปเว็บอื่น ระบบไม่รู้ว่าติดอยู่ที่ตู้ไหน
    th: (d) => ({ title: '🚨 พบ QR ที่ไม่ใช่ของระบบ', body: d.box_id ? `ตู้ ${s(d.box_id)}` : `เจ้าหน้าที่สแกนเจอลิงก์เว็บอื่น: ${s(d.raw)}` }),
    en: (d) => ({ title: '🚨 Unrecognised QR found', body: d.box_id ? `Mailbox ${s(d.box_id)}` : `An officer scanned a link to another site: ${s(d.raw)}` }),
  },
  qr_health: {
    th: (d) => ({ title: 'QR ไม่ปกติ', body: `${s(d.count)} ใบ` }),
    en: (d) => ({ title: 'QR codes need attention', body: `${s(d.count)} codes` }),
  },
  box_silent_26h: {
    th: (d) => ({ title: 'ตู้ไม่รายงาน', body: `ตู้ ${s(d.box_id)} ไม่รายงานเกิน 26 ชม.` }),
    en: (d) => ({ title: 'Mailbox silent', body: `Mailbox ${s(d.box_id)} has not reported for 26 hours` }),
  },
  box_service_closed: {
    th: (d) => ({ title: '⛔ ตู้ปิดบริการชั่วคราว', body: `${box(d, 'th')} ถูกปิดบริการ${s(d.reason) ? ' — ' + s(d.reason) : ''} · เจ้าหน้าที่จะตรวจตู้นี้ไม่ได้จนกว่าจะเปิดใหม่` }),
    en: (d) => ({ title: '⛔ Mailbox service paused', body: `${box(d, 'en')} was switched off${s(d.reason) ? ' — ' + s(d.reason) : ''} · officers cannot check it until it is switched back on` }),
  },
  box_unbound: {
    th: (d) => ({ title: 'ยกเลิกการผูกตู้แล้ว', body: `${box(d, 'th')} ถูกยกเลิกการผูกกับบัญชีของคุณ (เช่น ขายบ้าน/ย้ายออก) · ถ้าไม่ได้ขอ ติดต่อผู้ดูแล` }),
    en: (d) => ({ title: 'Mailbox unlinked', body: `${box(d, 'en')} was unlinked from your account (e.g. house sold / moved) · if you did not ask for this, contact the admin` }),
  },
  box_released: {
    th: (d) => ({ title: 'เจ้าของยกเลิกการผูกตู้เอง', body: `${box(d, 'th')} ถูกยกเลิกการผูกโดยเจ้าของบ้าน${d.wifi_reset ? ' · สั่งตู้ลืม Wi-Fi แล้ว (ตู้ต้องออนไลน์ถึงจะรับ)' : ''} · ตู้พร้อมให้เจ้าของใหม่สแกน QR เปิดใช้ตู้` }),
    en: (d) => ({ title: 'Owner released a mailbox', body: `${box(d, 'en')} was unlinked by its owner${d.wifi_reset ? ' · Wi-Fi reset requested (box must be online to take it)' : ''} · ready for a new owner to scan the activation QR` }),
  },
  box_service_opened: {
    th: (d) => ({ title: '✅ ตู้กลับมาให้บริการแล้ว', body: `${box(d, 'th')} เปิดบริการอีกครั้ง` }),
    en: (d) => ({ title: '✅ Mailbox service resumed', body: `${box(d, 'en')} is back in service` }),
  },
  box_wifi_reset: {
    th: (d) => ({
      title: '📶 ตู้กำลังเข้าโหมดตั้ง Wi-Fi ใหม่',
      body: `ต่อมือถือกับ Wi-Fi ชื่อ ${s(d.ap_name)} แล้วเปิด 192.168.4.1 ภายใน 10 นาที (ไม่ตั้งใหม่ ตู้จะกลับไปใช้ Wi-Fi เดิม)`,
    }),
    en: (d) => ({
      title: '📶 Mailbox is ready for new Wi-Fi',
      body: `Join the Wi-Fi named ${s(d.ap_name)} and open 192.168.4.1 within 10 minutes (otherwise it goes back to the old Wi-Fi)`,
    }),
  },
  zone_join_request: {
    th: (d) => ({ title: '🏠 หน่วยงานขอดูแลบ้านของคุณ', body: `${s(d.agency_name)} ขอเพิ่มตู้ ${s(d.box_id)} เข้าโซน ${s(d.zone_name)} · แตะเพื่อยอมรับหรือปฏิเสธ` }),
    en: (d) => ({ title: '🏠 An agency asks to cover your house', body: `${s(d.agency_name)} asks to add mailbox ${s(d.box_id)} to zone ${s(d.zone_name)} · tap to accept or decline` }),
  },
  zone_join_accepted: {
    th: (d) => ({ title: 'เจ้าของบ้านยอมรับแล้ว', body: `บ้านเลขที่ ${s(d.house_no)} เข้าโซน ${s(d.zone_name)} แล้ว` }),
    en: (d) => ({ title: 'Homeowner accepted', body: `House ${s(d.house_no)} is now in zone ${s(d.zone_name)}` }),
  },
  zone_join_rejected: {
    th: (d) => ({ title: 'เจ้าของบ้านปฏิเสธ', body: `บ้านเลขที่ ${s(d.house_no)} ไม่เข้าโซน ${s(d.zone_name)}` }),
    en: (d) => ({ title: 'Homeowner declined', body: `House ${s(d.house_no)} will not join zone ${s(d.zone_name)}` }),
  },
  zone_left: {
    th: (d) => ({ title: 'เจ้าของบ้านเลิกรับการดูแล', body: `บ้านเลขที่ ${s(d.house_no)} ออกจากโซน ${s(d.zone_name)} แล้ว` }),
    en: (d) => ({ title: 'Homeowner ended coverage', body: `House ${s(d.house_no)} has left zone ${s(d.zone_name)}` }),
  },
  agency_request: {
    th: (d) => ({ title: '🏠 เจ้าของบ้านขอให้ดูแล', body: `บ้านเลขที่ ${s(d.house_no)} · ${s(d.owner_name)} ขอให้ ${s(d.agency_name)} ดูแล` }),
    en: (d) => ({ title: '🏠 Homeowner asked for coverage', body: `House ${s(d.house_no)} · ${s(d.owner_name)} asked ${s(d.agency_name)} to cover it` }),
  },
  agency_request_result: {
    th: (d) => ({
      title: d.accepted ? '✅ หน่วยงานรับดูแลบ้านแล้ว' : '❌ หน่วยงานปฏิเสธคำขอ',
      body: `บ้านเลขที่ ${s(d.house_no)} · ${s(d.agency_name)}${d.zone_name ? ` · โซน ${s(d.zone_name)}` : ''}`,
    }),
    en: (d) => ({
      title: d.accepted ? '✅ Agency accepted coverage' : '❌ Agency declined the request',
      body: `House ${s(d.house_no)} · ${s(d.agency_name)}${d.zone_name ? ` · zone ${s(d.zone_name)}` : ''}`,
    }),
  },
  officer_new_device: {
    th: (d) => ({ title: '📱 เจ้าหน้าที่เข้าสู่ระบบจากเครื่องใหม่', body: `${s(d.officer_name)} · ${s(d.device)}` }),
    en: (d) => ({ title: '📱 Officer signed in on a new device', body: `${s(d.officer_name)} · ${s(d.device)}` }),
  },
  admin_new_device: {
    th: (d) => ({ title: '🔐 แอดมินเข้าสู่ระบบจากเครื่องใหม่', body: `${s(d.name)} · ${s(d.device)}` }),
    en: (d) => ({ title: '🔐 Admin signed in on a new device', body: `${s(d.name)} · ${s(d.device)}` }),
  },
  technician_request: {    th: (d) => ({ title: 'มีคนขอช่าง', body: `ตู้ ${s(d.box_id)} · ${s(d.reason)}` }),
    en: (d) => ({ title: 'Technician requested', body: `Mailbox ${s(d.box_id)} · ${s(d.reason)}` }),
  },
  install_request: {
    th: (d) => ({ title: '📦 มีคำขอติดตั้งตู้', body: `${s(d.requester_name)} · ${s(d.quantity)} ใบ · ${s(d.phone)}` }),
    en: (d) => ({ title: '📦 Mailbox install request', body: `${s(d.requester_name)} · ${s(d.quantity)} box(es) · ${s(d.phone)}` }),
  },
  install_result: {
    th: (d) => ({ title: d.status === 'done' ? '✅ ติดตั้งตู้เรียบร้อย' : '📦 อัปเดตคำขอติดตั้งตู้', body: `${s(d.note) || s(d.status)}` }),
    en: (d) => ({ title: d.status === 'done' ? '✅ Mailbox installed' : '📦 Install request updated', body: `${s(d.note) || s(d.status)}` }),
  },
  technician_scheduled: {
    th: (d) => ({ title: 'ช่างนัดหมายแล้ว', body: `ตู้ ${s(d.box_id)} · ${hhmm(d.scheduled_at)}${s(d.note) ? ` · ${s(d.note)}` : ''}` }),
    en: (d) => ({ title: 'Technician scheduled', body: `Mailbox ${s(d.box_id)} · ${hhmm(d.scheduled_at)}${s(d.note) ? ` · ${s(d.note)}` : ''}` }),
  },
  technician_done: {
    th: (d) => ({ title: 'ช่างแก้ไขแล้ว', body: `ตู้ ${s(d.box_id)}${s(d.note) ? ` · ${s(d.note)}` : ''}` }),
    en: (d) => ({ title: 'Technician visit completed', body: `Mailbox ${s(d.box_id)}${s(d.note) ? ` · ${s(d.note)}` : ''}` }),
  },
  technician_cancelled: {
    th: (d) => ({ title: 'ยกเลิกนัดช่างแล้ว', body: `ตู้ ${s(d.box_id)}${s(d.note) ? ` · ${s(d.note)}` : ''}` }),
    en: (d) => ({ title: 'Technician appointment cancelled', body: `Mailbox ${s(d.box_id)}${s(d.note) ? ` · ${s(d.note)}` : ''}` }),
  },
  // เจ้าของยกเลิกคำขอเอง → แอดมิน (technician_cancelled ข้างบน = แอดมินยกเลิกนัด แจ้งเจ้าของ)
  technician_request_cancelled: {
    th: (d) => ({ title: 'เจ้าของบ้านยกเลิกคำขอช่าง', body: `ตู้ ${s(d.box_id)}${d.scheduled_at ? ` · ยกเลิกนัด ${dayTime(d.scheduled_at, 'th-TH')}` : ''}` }),
    en: (d) => ({ title: 'Owner cancelled a technician request', body: `Mailbox ${s(d.box_id)}${d.scheduled_at ? ` · cancel the visit on ${dayTime(d.scheduled_at, 'en-GB')}` : ''}` }),
  },
  qr_technician_dispatch: {
    th: (d) => ({ title: '🔧 งาน QR รอช่างแก้ไข', body: `ตู้ ${s(d.box_id)} · ตรวจ/ติด QR ใหม่` }),
    en: (d) => ({ title: '🔧 QR technician task', body: `Mailbox ${s(d.box_id)} · inspect and replace the QR` }),
  },
  qr_swap_overdue: {
    th: (d) => ({ title: 'รอสลับ QR สำรองนานแล้ว', body: `ตู้ ${s(d.box_id)} · เจ้าของบ้านยังไม่ยืนยัน ครบ ${s(d.days)} วัน` }),
    en: (d) => ({ title: 'Backup QR swap overdue', body: `Mailbox ${s(d.box_id)} · no owner confirmation after ${s(d.days)} days` }),
  },
  address_incomplete: {
    th: (d) => ({ title: 'กรุณาอัปเดตที่อยู่บ้าน', body: `${box(d, 'th')} ข้อมูลที่อยู่ยังไม่ครบ · เลือกจังหวัด เขต/อำเภอ แขวง/ตำบล และปักหมุดบ้านใหม่ เพื่อให้หน่วยงานเพิ่มบ้านเข้าพื้นที่ดูแลได้` }),
    en: (d) => ({ title: 'Please update your house address', body: `${box(d, 'en')} has an incomplete address · choose province, district, subdistrict and pin your house so an agency can add it to its area` }),
  },
  plan_expiring: {
    th: (d) => ({ title: 'แพ็กเกจใกล้หมดอายุ', body: `แพ็กเกจจะหมดอายุใน ${s(d.days)} วัน` }),
    en: (d) => ({ title: 'Plan expiring', body: `Your plan expires in ${s(d.days)} days` }),
  },
  tour_missed: {
    th: (d) =>
      d.zero_scan
        ? { title: '🔴 รอบตรวจไม่มีการสแกนเลย', body: `${s(d.site_name)} · รอบ ${hhmm(d.round_end)} ไม่มีการสแกนเลย` }
        : { title: '⚠️ รอบตรวจมีจุดพลาด', body: `${s(d.site_name)} · รอบ ${hhmm(d.round_end)} พลาด ${s(d.missed_count)} จุด` },
    en: (d) =>
      d.zero_scan
        ? { title: '🔴 No scans in this round', body: `${s(d.site_name)} · round ${hhmm(d.round_end)} had no scans at all` }
        : { title: '⚠️ Missed checkpoints', body: `${s(d.site_name)} · round ${hhmm(d.round_end)} missed ${s(d.missed_count)} checkpoints` },
  },
  tour_digest: {
    th: (d) => ({ title: '☀️ สรุปเมื่อคืน', body: s(d.line) }),
    en: (d) => ({ title: '☀️ Last night', body: s(d.line) }),
  },
  tour_dispute: {
    th: (d) => ({
      title: '📝 มีคำโต้แย้งจุดพลาด',
      body: `${s(d.site_name)} · ${s(d.disputed_by)} โต้แย้ง ${s(d.missed_count)} จุด: ${s(d.reason)}`,
    }),
    en: (d) => ({
      title: '📝 Missed-point dispute',
      body: `${s(d.site_name)} · ${s(d.disputed_by)} disputed ${s(d.missed_count)} points: ${s(d.reason)}`,
    }),
  },
  tour_dispute_result: {
    th: (d) => ({
      title: d.status === 'accepted' ? '✅ รับคำโต้แย้งแล้ว' : '❌ ปฏิเสธคำโต้แย้ง',
      body: `${s(d.site_name)} · รอบ ${hhmm(d.round_at)}${d.note ? ` · ${s(d.note)}` : ''}`,
    }),
    en: (d) => ({
      title: d.status === 'accepted' ? '✅ Dispute accepted' : '❌ Dispute rejected',
      body: `${s(d.site_name)} · round ${hhmm(d.round_at)}${d.note ? ` · ${s(d.note)}` : ''}`,
    }),
  },
  tour_issue: {
    th: (d) => ({ title: '⚠️ ยามแจ้งปัญหา', body: `${s(d.site_name)} · ${s(d.checkpoint_name)}: ${s(d.note)}` }),
    en: (d) => ({ title: '⚠️ Guard reported a problem', body: `${s(d.site_name)} · ${s(d.checkpoint_name)}: ${s(d.note)}` }),
  },
  tour_guard_invite: {
    th: (d) => ({ title: '🛡️ คำชวนเป็นยาม', body: `${s(d.owner_name)} เชิญคุณเป็นยาม · เปิดลิงก์เพื่อตอบรับ` }),
    en: (d) => ({ title: '🛡️ Guard invite', body: `${s(d.owner_name)} invited you to be a guard · open the link to respond` }),
  },
  tour_invite_answered: {
    th: (d) => ({
      title: d.status === 'accepted' ? 'ยามรับคำชวนแล้ว' : 'ยามปฏิเสธคำชวน',
      body: `${s(d.guard_name)} ${d.status === 'accepted' ? 'รับ' : 'ปฏิเสธ'}คำชวน`,
    }),
    en: (d) => ({
      title: d.status === 'accepted' ? 'Guard accepted' : 'Guard declined',
      body: `${s(d.guard_name)} ${d.status === 'accepted' ? 'accepted' : 'declined'} your invite`,
    }),
  },
  tour_owner_request: {
    th: (d) => ({ title: '📝 คำขอเปิดใช้แพ็กเกจจุดตรวจ', body: `${s(d.name)} (${s(d.phone)}) รออนุมัติ` }),
    en: (d) => ({ title: '📝 Guard-tour request', body: `${s(d.name)} (${s(d.phone)}) is waiting for approval` }),
  },
  tour_owner_result: {
    th: (d) => ({
      title: d.approved ? '✅ เปิดใช้แพ็กเกจจุดตรวจแล้ว' : 'คำขอเปิดใช้ไม่ผ่าน',
      body: d.approved ? 'เริ่มสร้างสถานที่และปักจุดตรวจได้' : s(d.reason, 'ติดต่อผู้ดูแลระบบ'),
    }),
    en: (d) => ({
      title: d.approved ? '✅ Guard tour enabled' : 'Guard-tour request declined',
      body: d.approved ? 'You can create sites and pin checkpoints now' : s(d.reason, 'Contact the administrator'),
    }),
  },
  tour_reset_request: {
    th: (d) =>
      d.kind === 'login_help'
        ? { title: '🔑 แจ้งว่าเข้าระบบไม่ได้', body: `${s(d.name)} (${s(d.phone)}) แจ้งจากหน้าเข้าสู่ระบบ — ตรวจ/ติดต่อกลับ` }
        : { title: '🔑 ยามขอลืมรหัส', body: `${s(d.name)} (${s(d.phone)}) · โทรยืนยันแล้วออกtemp password` },
    en: (d) =>
      d.kind === 'login_help'
        ? { title: '🔑 Cannot sign in', body: `${s(d.name)} (${s(d.phone)}) reported from the sign-in page — check and call back` }
        : { title: '🔑 Guard forgot password', body: `${s(d.name)} (${s(d.phone)}) · verify by phone, then reset` },
  },
  plan_payment_review: {
    th: () => ({ title: '💳 มีสลิปรอตรวจ', body: 'เจ้าของบ้านแนบสลิปเปลี่ยนแพ็กเกจ — ตรวจแล้วอนุมัติที่หน้าแพ็กเกจ' }),
    en: () => ({ title: '💳 Payment slip to review', body: 'A homeowner attached a slip for a plan change — review it in Plans' }),
  },
  plan_change_result: {
    th: (d) => ({
      title: d.approved ? '✅ เปลี่ยนแพ็กเกจแล้ว' : 'คำขอเปลี่ยนแพ็กเกจไม่ผ่าน',
      body: d.approved ? 'แพ็กใหม่มีผลแล้ว' : s(d.reason, 'ติดต่อผู้ดูแลระบบ'),
    }),
    en: (d) => ({
      title: d.approved ? '✅ Plan changed' : 'Plan change declined',
      body: d.approved ? 'Your new plan is active' : s(d.reason, 'Contact the administrator'),
    }),
  },
  plan_expired: {
    th: () => ({ title: 'แพ็กเกจหมดอายุ', body: 'กลับเป็นแพ็กเกจฟรีแล้ว — ต่ออายุได้ที่หน้าตั้งค่า › แพ็กเกจ' }),
    en: () => ({ title: 'Plan expired', body: 'You are back on the free plan — renew in Settings › Plan' }),
  },
  test: {
    th: () => ({ title: 'Smart Mailbox', body: 'เปิดแจ้งเตือนสำเร็จ ✅' }),
    en: () => ({ title: 'Smart Mailbox', body: 'Notifications are on ✅' }),
  },
};

export function renderMessage(type: NotificationType, data: Data, lang: Lang): Text {
  return MESSAGES[type][lang](data);
}

/** SOS ต้องเด้งค้างจนกด (api.md §14) */
export const isUrgent = (type: NotificationType) => type === 'sos_new';

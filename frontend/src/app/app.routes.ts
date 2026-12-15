import type { CanActivateFn, Route, Routes } from '@angular/router';
import { inject, isDevMode } from '@angular/core';
import { Router } from '@angular/router';
import { ApiConfig } from './core/api';
import { guestOnly, homeRedirect, requireRole, requireSignedIn, roleEntry } from './core/session';
import { AREA_PREFIX, SCREENS, type Area } from './screens/registry';

type Loader = NonNullable<Route['loadComponent']>;

/** หน้าที่ทำจริงแล้ว — ที่เหลือแสดงเป็นหน้าโครง (screen-placeholder) */
const owner = {
  sos: () => import('./pages/owner/owner-sos'),
  history: () => import('./pages/owner/owner-history'),
  settings: () => import('./pages/owner/owner-settings'),
  wifi: () => import('./pages/owner/owner-wifi'),
  technician: () => import('./pages/owner/owner-technician'),
  display: () => import('./pages/owner/owner-display'),
};

const officer = {
  check: () => import('./pages/officer/officer-check'),
  sos: () => import('./pages/officer/officer-sos'),
};

const head = {
  members: () => import('./pages/head/head-members'),
  zones: () => import('./pages/head/head-zones'),
  log: () => import('./pages/head/head-log'),
};

const admin = {
  boxes: () => import('./pages/admin/admin-boxes'),
  box: () => import('./pages/admin/admin-box'),
  qr: () => import('./pages/admin/admin-qr'),
  people: () => import('./pages/admin/admin-people'),
  system: () => import('./pages/admin/admin-system'),
  tech: () => import('./pages/admin/technician'),
  plans: () => import('./pages/admin/admin-plans'),
};

const rider = () => import('./pages/rider/rider');
const technician = () => import('./pages/technician/technician-boxes');

const auth = {
  start: () => import('./pages/auth/auth-start'),
  owner: () => import('./pages/auth/auth-owner'),
  officer: () => import('./pages/auth/auth-officer'),
  account: () => import('./pages/auth/auth-account'),
};
const headSetup = () => import('./pages/head/head-setup');

const BUILT: Record<string, Loader> = {
  H03: () => import('./pages/owner-home').then((m) => m.OwnerHome),
  H09: () => owner.sos().then((m) => m.SosWaiting),
  H08: () => owner.sos().then((m) => m.SosNoOfficer),
  H10: () => owner.sos().then((m) => m.SosCancel),
  H11: () => owner.sos().then((m) => m.SosAccepted),
  'H11-b': () => owner.sos().then((m) => m.SosClosed),
  H12: () => owner.history().then((m) => m.OwnerHistory),
  'H12-b': () => owner.history().then((m) => m.OwnerInspection),
  'H12-c': () => owner.history().then((m) => m.OwnerDelivery),
  'H12-d': () => owner.history().then((m) => m.OwnerOffline),
  'H12-e': () => owner.history().then((m) => m.OwnerRange),
  H13: () => owner.settings().then((m) => m.OwnerSettings),
  'H13-b': () => owner.wifi().then((m) => m.OwnerWifi),
  'H13-c': () => owner.technician().then((m) => m.OwnerTechnician),
  'H13-d': () => owner.display().then((m) => m.OwnerDisplay),
  'H13-e': () => import('./pages/owner/owner-plan').then((m) => m.OwnerPlan),
  H14: () => import('./pages/owner/owner-notifications').then((m) => m.OwnerNotifications),
  H16: () => import('./pages/owner/owner-agencies').then((m) => m.OwnerAgencies),
  L10: () => import('./pages/head/head-agency-profile').then((m) => m.HeadAgencyProfile),
  L11: () => import('./pages/head/head-settings').then((m) => m.HeadSettings),
  O01: () => import('./pages/officer/officer-home').then((m) => m.OfficerHome),
  O15: () => import('./pages/officer/officer-history').then((m) => m.OfficerHistory),
  O16: () => import('./pages/officer/officer-box-detail').then((m) => m.OfficerBoxDetailPage),
  O02: () => officer.check().then((m) => m.OfficerScan),
  'O02-b': () => officer.check().then((m) => m.OfficerCode),
  'O02-c': () => officer.check().then((m) => m.OfficerCamera),
  O03: () => officer.check().then((m) => m.OfficerQrCondition),
  O04: () => officer.check().then((m) => m.OfficerNotSystem),
  'O04-b': () => officer.check().then((m) => m.OfficerDenied),
  O05: () => officer.check().then((m) => m.OfficerWake),
  O06: () => officer.check().then((m) => m.OfficerBadge),
  'O06-c': () => officer.check().then((m) => m.OfficerBadgeFailed),
  O08: () => officer.check().then((m) => m.OfficerDone),
  O12: () => officer.sos().then((m) => m.OfficerSosList),
  O09: () => officer.sos().then((m) => m.OfficerSosCase),
  O10: () => officer.sos().then((m) => m.OfficerSosHandling),
  O11: () => officer.sos().then((m) => m.OfficerSosClose),
  O13: () => import('./pages/officer/officer-account').then((m) => m.OfficerAccount),
  O14: () => import('./pages/officer/officer-notifications').then((m) => m.OfficerNotifications),
  'O13-b': () => owner.display().then((m) => m.OwnerDisplay),
  L04: () => import('./pages/head-home').then((m) => m.HeadHome),
  L05: () => head.members().then((m) => m.HeadMembers),
  'L05-b': () => head.members().then((m) => m.HeadMember),
  L06: () => head.zones().then((m) => m.HeadZones),
  L07: () => head.zones().then((m) => m.HeadZoneEdit),
  'L07-b': () => head.zones().then((m) => m.HeadZonePicker),
  'L07-c': () => head.zones().then((m) => m.HeadZonePicker),
  L08: () => head.log().then((m) => m.HeadLog),
  L09: () => head.log().then((m) => m.HeadNotifications),
  D01: () => import('./pages/admin-home').then((m) => m.AdminHome),
  D02: () => admin.people().then((m) => m.AdminAgencyRequests),
  D03: () => admin.boxes().then((m) => m.AdminBoxes),
  D04: () => admin.box().then((m) => m.AdminBox),
  D05: () => admin.qr().then((m) => m.AdminQr),
  // ทุกขั้นของเคส QR อยู่หน้าเดียว (รหัสหน้าเดิมยังใช้ได้เพื่อลิงก์เก่า)
  D06: () => admin.qr().then((m) => m.AdminQrCase),
  'D06-b': () => admin.qr().then((m) => m.AdminQrCase),
  D07: () => admin.qr().then((m) => m.AdminQrCase),
  'D07-b': () => admin.qr().then((m) => m.AdminQrCase),
  D08: () => admin.qr().then((m) => m.AdminQrCase),
  D09: () => admin.people().then((m) => m.AdminUsers),
  D10: () => admin.system().then((m) => m.AdminConfig),
  D11: () => admin.system().then((m) => m.AdminLogs),
  D12: () => admin.system().then((m) => m.AdminNotifications),
  D13: () => admin.people().then((m) => m.AdminAgencies),
  D14: () => admin.plans().then((m) => m.AdminPlans),
  D15: () => import('./pages/admin/admin-technician-requests').then((m) => m.AdminTechnicianRequests),
  D16: () => import('./pages/admin/admin-hub').then((m) => m.AdminHub),
  D17: () => import('./pages/admin/admin-firmware').then((m) => m.AdminFirmware),
  T03: () => technician().then((m) => m.TechnicianBoxes),
  T04: () => technician().then((m) => m.TechnicianBox),
  T05: () => technician().then((m) => m.TechnicianSettings),
  T01: () => admin.tech().then((m) => m.TechChecklist),
  T02: () => admin.tech().then((m) => m.TechWifi),
  'T02-b': () => admin.tech().then((m) => m.TechLights),
  'T02-c': () => admin.tech().then((m) => m.TechWifiFailed),
  R01: () => rider().then((m) => m.RiderCode),
  R02: () => rider().then((m) => m.RiderDeliver),
  R03: () => rider().then((m) => m.RiderInvalid),
  'R03-b': () => rider().then((m) => m.RiderClosed),
  'R03-c': () => rider().then((m) => m.RiderLimited),
  R04: () => rider().then((m) => m.RiderDone),
  A01: () => auth.start().then((m) => m.AuthLine),
  A02: () => auth.start().then((m) => m.AuthInstall),
  A03: () => auth.start().then((m) => m.AuthNotifications),
  A04: () => auth.start().then((m) => m.AuthSignin),
  A05: () => auth.start().then((m) => m.AuthChoose),
  A06: () => auth.owner().then((m) => m.AuthSignupOwner),
  A07: () => auth.owner().then((m) => m.AuthActivate),
  A08: () => auth.owner().then((m) => m.AuthNameBox),
  A09: () => auth.owner().then((m) => m.AuthOwnerDone),
  A10: () => auth.officer().then((m) => m.AuthSignupOfficer),
  A11: () => auth.officer().then((m) => m.AuthWaitingHead),
  A12: () => auth.officer().then((m) => m.AuthPushRequired),
  A13: () => auth.officer().then((m) => m.AuthTerms),
  A14: () => auth.account().then((m) => m.AuthChangePassword),
  A15: () => auth.account().then((m) => m.AuthAddOwner),
  A16: () => auth.account().then((m) => m.AuthJoinAgency),
  L01: () => headSetup().then((m) => m.HeadSignup),
  L02: () => headSetup().then((m) => m.HeadPending),
  L03: () => headSetup().then((m) => m.HeadApproved),
  P00: () => import('./pages/tour/tour-owner').then((m) => m.TourSitePending),
  P01: () => import('./pages/tour/tour-owner').then((m) => m.TourSiteHome),
  P02: () => import('./pages/tour/tour-owner').then((m) => m.TourSiteNew),
  P03: () => import('./pages/tour/tour-owner').then((m) => m.TourSiteDetail),
  P04: () => import('./pages/tour/tour-owner-edit').then((m) => m.TourSiteEdit),
  P05: () => import('./pages/tour/tour-owner-edit').then((m) => m.TourSiteQr),
  P06: () => import('./pages/tour/tour-owner-edit').then((m) => m.TourSiteLog),
  P07: () => import('./pages/tour/tour-owner-edit').then((m) => m.TourSiteGuards),
  P08: () => import('./pages/tour/tour-owner-edit').then((m) => m.TourSiteSettings),
  P09: () => import('./pages/tour/tour-owner-edit').then((m) => m.TourSiteNotifications),
  P10: () => import('./pages/tour/digest').then((m) => m.TourDigestPage),
  G01: () => import('./pages/guard/guard').then((m) => m.GuardHome),
  G02: () => import('./pages/guard/guard').then((m) => m.GuardScan),
  G03: () => import('./pages/guard/guard').then((m) => m.GuardResult),
  G04: () => import('./pages/guard/guard').then((m) => m.GuardSitePage),
  G05: () => import('./pages/guard/guard').then((m) => m.GuardIssue),
  G06: () => import('./pages/guard/guard').then((m) => m.GuardInvites),
  G07: () => import('./pages/guard/guard').then((m) => m.GuardSettings),
  M01: () => import('./pages/tour/manager').then((m) => m.ManagerHome),
  M02: () => import('./pages/tour/manager').then((m) => m.ManagerSite),
  M03: () => import('./pages/tour/digest').then((m) => m.TourDigestPage),
  A17: () => import('./pages/auth/join-site').then((m) => m.JoinSite),
  D18: () => import('./pages/admin/admin-tour').then((m) => m.AdminTour),
};

/** ใช้ในเทสต์: หน้าที่ทำแล้วทุกหน้าต้องมีอยู่ใน registry */
export const BUILT_CODES = Object.keys(BUILT);

const placeholder: Loader = () => import('./screens/screen-placeholder').then((m) => m.ScreenPlaceholder);

/** ทุกพื้นที่ใช้ข้อมูลจริง ต้องล็อกอินด้วยบัญชีที่มีบทบาทนั้น (ไรเดอร์ / สมัคร-ล็อกอินไม่ต้อง) */
const GUARD: Partial<Record<Area, CanActivateFn>> = {
  owner: requireRole('owner'),
  officer: requireRole('officer'),
  head: requireRole('head'),
  admin: requireRole('admin'),
  technician: requireRole('technician'),
  site: requireRole('site_owner'),
  guard: requireRole('guard'),
  manager: requireRole('tour_manager'),
};
/** หน้าที่ต้องล็อกอินแต่ยังไม่มีบทบาทก็เข้าได้ (รออนุมัติ) */
const SIGNED_IN_ONLY = new Set(['A11', 'L02', 'P00', 'G06']);
/** หน้าก่อนล็อกอิน — ล็อกอินอยู่แล้วเข้าไม่ได้ (เด้งไปหน้าของบทบาท) · A01/A02 เป็นหน้าช่วยเหลือ ต้องเปิดได้ทั้งก่อนและหลังล็อกอิน */
const GUEST_ONLY = new Set(['A03', 'A04', 'A05']);

function areaRoute(area: Area): Route {
  return {
    path: AREA_PREFIX[area],
    loadComponent: () => import('./layout/area-shell').then((m) => m.AreaShell),
    data: { area },
    children: SCREENS.filter((s) => s.area === area).map((s) => ({
      path: s.path,
      loadComponent: BUILT[s.code] ?? placeholder,
      ...(SIGNED_IN_ONLY.has(s.code)
        ? { canActivate: [requireSignedIn] }
        : GUEST_ONLY.has(s.code)
          ? { canActivate: [guestOnly] }
          : GUARD[area]
            ? { canActivate: [GUARD[area]] }
            : {}),
      data: { code: s.code },
      title: `${s.title.th} · Smart Mailbox`,
    })),
  };
}

export const routes: Routes = [
  // หน้าแรก: ล็อกอินอยู่ → หน้าของบทบาท · ไม่งั้น → เข้าสู่ระบบ
  { path: '', pathMatch: 'full', canActivate: [homeRedirect], children: [] },
  // หน้าเลือกบัญชี seed จาก backend สำหรับเดโม พร้อมตั้งค่าการแสดงผล
  {
    path: 'demo',
    // หน้าเดโมใช้บัญชี seed (demo1234) — เปิดเฉพาะ dev หรือเครื่องที่ config.json ตั้ง devTools=true
    canActivate: [
      () => {
        const api = inject(ApiConfig);
        const router = inject(Router);
        return api.devTools() || isDevMode() ? true : router.createUrlTree(['/auth/signin']);
      },
    ],
    loadComponent: () => import('./pages/demo-start').then((m) => m.DemoStart),
    title: 'Smart Mailbox · demo',
  },
  {
    path: 'demo/kit',
    // ตัวอย่างชิ้นส่วนกลาง (B3) — devTools เท่านั้น
    canActivate: [
      () => {
        const api = inject(ApiConfig);
        const router = inject(Router);
        return api.devTools() || isDevMode() ? true : router.createUrlTree(['/auth/signin']);
      },
    ],
    loadComponent: () => import('./pages/kit-demo').then((m) => m.KitDemo),
    title: 'UI kit · Smart Mailbox',
  },
  ...(['owner', 'officer', 'head', 'admin', 'technician', 'rider', 'auth', 'site', 'guard', 'manager'] as const).map(areaRoute),
  // ลิงก์ใน QR จุดตรวจ (PUBLIC_BASE_URL/p/<token>) → หน้าสแกนของยาม (ต้องล็อกอินเป็นยาม)
  { path: 'p/:token', redirectTo: ({ params }) => `/guard/scan?qr=${encodeURIComponent(params['token'])}` },
  // ลิงก์คำชวนยาม (PUBLIC_BASE_URL/g/<token>) → หน้าเปิดรับคำชวน (ก่อนล็อกอินได้)
  { path: 'g/:token', loadComponent: () => import('./pages/tour/invite-landing').then((m) => m.InviteLanding), title: 'คำชวนเป็นยาม · Smart Mailbox' },
  // ลิงก์คำชวนผู้ดูแลสถานที่ (PUBLIC_BASE_URL/mi/<token>) — D-34
  { path: 'mi/:token', loadComponent: () => import('./pages/tour/manager-invite').then((m) => m.ManagerInviteLanding), title: 'คำชวนผู้ดูแลสถานที่ · Smart Mailbox' },
  // โหมดเดินติดตั้ง (D-22) — เจ้าของหรือผู้ได้รับสิทธิ์ผู้ติดตั้ง
  { path: 'install', loadComponent: () => import('./pages/tour/install').then((m) => m.TourInstallPage), canActivate: [requireSignedIn], title: 'โหมดเดินติดตั้ง · Smart Mailbox' },
  // สมัครเจ้าของสถานที่ (สมัครเอง → รอแอดมินอนุมัติ)
  { path: 'join/site', loadComponent: () => import('./pages/auth/join-site').then((m) => m.JoinSite), title: 'สมัครเจ้าของสถานที่ · Smart Mailbox' },
  // ลิงก์ใน QR หน้าตู้ (PUBLIC_BASE_URL/b/<token>) — กล้องมือถือเปิดแล้วไปหน้าส่งของของไรเดอร์ (api.md §5)
  { path: 'in/:role', canActivate: [roleEntry], children: [] },
  { path: 'b/:token', redirectTo: ({ params }) => `/r/deliver?qr=${encodeURIComponent(params['token'])}` },
  // ลิงก์ใน QR เปิดใช้ตู้ (PUBLIC_BASE_URL/a/<16 ตัว>) → หน้าผูกตู้ A07 (api.md §4.1)
  { path: 'a/:token', redirectTo: ({ params }) => `/auth/activate?qr=${encodeURIComponent(params['token'])}` },
  // หน้า error สาธารณะ (ไม่ผ่าน AreaShell) — ตามแคนวาส ErrOffline / ErrNoAccess / ErrSession
  { path: 'error/offline', loadComponent: () => import('./pages/error-screen').then((m) => m.ErrorScreen), data: { kind: 'offline', titleTr: { th: 'ไม่มีอินเทอร์เน็ต', en: 'No internet connection' } }, title: 'ไม่มีอินเทอร์เน็ต · Smart Mailbox' },
  { path: 'error/session', loadComponent: () => import('./pages/error-screen').then((m) => m.ErrorScreen), data: { kind: 'session', titleTr: { th: 'หมดเวลาเข้าสู่ระบบ', en: 'Session expired' } }, title: 'หมดเวลาเข้าสู่ระบบ · Smart Mailbox' },
  { path: 'error/not-found', loadComponent: () => import('./pages/error-screen').then((m) => m.ErrorScreen), data: { kind: 'not-found', titleTr: { th: 'ไม่พบหน้านี้', en: 'Page not found' } }, title: 'ไม่พบหน้านี้ · Smart Mailbox' },
  // ตั้งค่าการแจ้งเตือน (ทุกบทบาท) — ตามแคนวาส NotifSettings.dc.html
  {
    path: 'settings/notifications',
    canActivate: [requireSignedIn],
    loadComponent: () => import('./pages/notif-settings').then((m) => m.NotifSettings),
    data: { titleTr: { th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' } },
    title: 'ตั้งค่าการแจ้งเตือน · Smart Mailbox',
  },
  // เลือกโหมดการแสดงผล (ทุกบทบาท) — ตามแคนวาส ModePicker.dc.html
  {
    path: 'settings/display',
    canActivate: [requireSignedIn],
    loadComponent: () => import('./pages/owner/owner-display').then((m) => m.OwnerDisplay),
    data: { shared: true, titleTr: { th: 'การแสดงผล', en: 'Display' } },
    title: 'การแสดงผล · Smart Mailbox',
  },
  {
    path: 'settings/device-check',
    canActivate: [requireSignedIn],
    loadComponent: () => import('./pages/device-check').then((m) => m.DeviceCheck),
    data: { titleTr: { th: 'ตรวจความพร้อมเครื่อง', en: 'Device readiness' } },
    title: 'ตรวจความพร้อมเครื่อง · Smart Mailbox',
  },
  // ข้อมูลของฉัน (ทุกบทบาท) — เครื่องที่ล็อกอิน · ส่งออกข้อมูล · ลบบัญชี (ใช้ API ตามข้อเสนอ F-002 · ยังไม่มี = หน้าขึ้นว่ายังไม่เปิดให้ใช้)
  {
    path: 'settings/my-data',
    canActivate: [requireSignedIn],
    loadComponent: () => import('./pages/my-data').then((m) => m.MyData),
    data: { titleTr: { th: 'ข้อมูลของฉัน', en: 'My data' } },
    title: 'ข้อมูลของฉัน · Smart Mailbox',
  },
  // ลิงก์ผิด/หน้าที่ถูกถอด → บอกว่าไม่พบ (เดิมเด้งไปหน้าแรกเงียบ ๆ ผู้ใช้ไม่รู้ว่าลิงก์เสีย)
  { path: '**', redirectTo: 'error/not-found' },
];

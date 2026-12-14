// ข้อมูลตัวอย่าง: เจ้าของ 1 คน · ยาม 1 คน
// 1) คลังสินค้า 4 อาคาร: ผังรวม (ภาพ) → โกดัง A (2 ชั้น) / B / C / สำนักงาน (2 ชั้น)
// 2) Varee Valley Driving Range (สมุทรสาคร): แผนที่ดาวเทียม · จุดวางจากภาพดาวเทียม
import fs from 'node:fs';
import crypto from 'node:crypto';
import { currentRound, pastRounds, DEFAULT_SCHEDULE } from './rounds.mjs';

const randomPassword = () => crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x');
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WAREHOUSE = { url: '/plans/warehouse-floor.svg', w: 1600, h: 1000 };
const OFFICE = { url: '/plans/office-floor.svg', w: 1600, h: 1000 };
export const VAREE_POINTS = [
  ['หน้าแท่นตี (กลาง)', 'range', -78, -76],
  ['ทางเข้าหลัก', 'entry', 9, 3],
  ['ลานจอดรถ', 'entry', -15, -65],
  ['แท่นตีฝั่งซ้าย', 'range', -123, -109],
  ['แท่นตีฝั่งขวา', 'range', -36, -42],
  ['ธงระยะ 100 หลา', 'range', -135, -4],
  ['ธงระยะ 50 หลา', 'range', -107, -40],
  ['ตาข่ายปลายสนาม', 'range', -194, 26],
  ['สนามพัตต์', 'range', -35, -11],
  ['ห้องเก็บลูกกอล์ฟ', 'bldg', -53, -70],
  ['ร้านอาหาร', 'bldg', -1, -42],
  ['บ่อน้ำและเครื่องปั๊ม', 'bldg', -71, 6],
  ['คลับเฮาส์ / เคาน์เตอร์', 'bldg', -20, -28],
];

export function seed({ hashPassword, newId, accountsFile }) {
  const ownerPw = randomPassword();
  const guardPw = randomPassword();
  const owner = { id: newId('usr'), phone: '0810000001', name: 'คุณวิภา (เจ้าของสถานที่)', role: 'owner', pw_hash: hashPassword(ownerPw) };
  const guard = { id: newId('usr'), phone: '0810000002', name: 'สมชาย ใจดี', role: 'guard', owner_id: owner.id, pw_hash: hashPassword(guardPw) };

  const db = {
    secret: crypto.randomBytes(32).toString('hex'),
    users: [owner, guard],
    sessions: {},
    sites: [],
    buildings: [],
    floors: [],
    groups: [],
    checkpoints: [],
    scans: [],
    issues: [],
    notifications: [],
    notified: {},
  };
  const addSite = (s) => {
    const site = { id: newId('site'), owner_id: owner.id, guard_ids: [guard.id], created: Date.now(), ...s };
    db.sites.push(site);
    return site;
  };
  const addGroups = (site, list) =>
    list.map(([name, color, schedule]) => {
      const g = { id: newId('grp'), site_id: site.id, name, color, schedule: schedule || null };
      db.groups.push(g);
      return g;
    });
  const addCp = (site, group, pos, name) => {
    const cp = { id: newId('cp'), site_id: site.id, group_id: group.id, floor_id: null, name, note: '', qr_ver: 1, created: 0, ...pos };
    db.checkpoints.push(cp);
    return cp;
  };

  // ---------- 1) คลังสินค้า 4 อาคาร ----------
  const wh = addSite({
    name: 'คลังสินค้าบางนา 4 อาคาร (ตัวอย่าง)',
    kind: 'image',
    map_style: 'satellite',
    image: { url: '/plans/site-plan.svg', w: 1600, h: 1000 },
    boundary: { lat: 13.6683, lng: 100.6512, radius: 250 },
    point_radius: { enabled: false, default_m: 30 },
    schedule: DEFAULT_SCHEDULE,
  });
  const [tGate, tOut, tIn, tFire, tOffice] = addGroups(wh, [
    ['ประตูและรั้ว', '#9A2F36', { days: ALL_DAYS, mode: 'interval', every_h: 1, from: '00:00', to: '24:00' }],
    ['ลานภายนอก', '#7A5B1E'],
    ['ภายในโกดัง', '#2F5D8A'],
    ['ระบบไฟและดับเพลิง', '#B5542B'],
    ['สำนักงาน', '#6A4C93'],
  ]);
  // จุดภายนอกบนผังรวม
  for (const [name, g, x, y] of [
    ['ประตูหน้า (ป้อมยาม)', tGate, 0.07, 0.9],
    ['ประตูหลัง', tGate, 0.955, 0.515],
    ['รั้วด้านเหนือ', tGate, 0.5, 0.085],
    ['รั้วด้านตะวันออก', tGate, 0.955, 0.2],
    ['ลานจอดรถ', tOut, 0.5, 0.7],
    ['ลานพักรถบรรทุก', tOut, 0.806, 0.735],
    ['ถังน้ำดับเพลิง', tFire, 0.931, 0.89],
  ]) addCp(wh, g, { x, y }, name);

  // อาคาร + ชั้น + จุดภายใน
  const building = (name, x, y, floors) => {
    const b = { id: newId('bld'), site_id: wh.id, name, x, y };
    db.buildings.push(b);
    floors.forEach(([fname, image, points], i) => {
      const f = { id: newId('flr'), site_id: wh.id, building_id: b.id, name: fname, order: i + 1, image };
      db.floors.push(f);
      for (const [pname, g, px, py] of points) addCp(wh, g, { floor_id: f.id, x: px, y: py }, pname);
    });
  };
  building('โกดัง A', 0.244, 0.295, [
    ['ชั้น 1', WAREHOUSE, [
      ['ลานขึ้นสินค้า A1', tIn, 0.33, 0.1],
      ['ชั้นวาง A', tIn, 0.33, 0.42],
      ['ชั้นวาง C', tIn, 0.55, 0.42],
      ['ตู้ไฟหลัก โกดัง A', tFire, 0.82, 0.68],
    ]],
    ['ชั้นลอย', OFFICE, [
      ['ห้องเอกสาร', tOffice, 0.4, 0.29],
      ['ทางหนีไฟ ชั้นลอย', tFire, 0.9, 0.5],
    ]],
  ]);
  building('โกดัง B', 0.519, 0.295, [
    ['ชั้น 1', WAREHOUSE, [
      ['ลานขึ้นสินค้า B', tIn, 0.6, 0.1],
      ['ชั้นวาง B', tIn, 0.48, 0.42],
      ['ห้องไฟฟ้า โกดัง B', tFire, 0.84, 0.68],
    ]],
  ]);
  building('โกดัง C', 0.794, 0.295, [
    ['ชั้น 1', WAREHOUSE, [
      ['ห้องเย็น', tIn, 0.82, 0.42],
      ['ลานขึ้นสินค้า C', tIn, 0.33, 0.1],
      ['ตู้ไฟหลัก โกดัง C', tFire, 0.84, 0.68],
    ]],
  ]);
  building('อาคารสำนักงาน', 0.219, 0.725, [
    ['ชั้น 1', OFFICE, [
      ['ห้องเซิร์ฟเวอร์', tOffice, 0.615, 0.29],
      ['ทางหนีไฟ สำนักงาน', tFire, 0.9, 0.5],
    ]],
    ['ชั้น 2', OFFICE, [
      ['ห้องประชุม', tOffice, 0.18, 0.29],
      ['ห้องพักพนักงาน', tOffice, 0.49, 0.73],
    ]],
  ]);

  // ---------- 2) Varee Valley Driving Range ----------
  // หมุดของสนามใน Google Maps (พันท้ายนรสิงห์ เมืองสมุทรสาคร) · ตำแหน่งจุดวางจากภาพดาวเทียม (ประมาณ ลากแก้ได้)
  const pin = { lat: 13.5757801, lng: 100.3456667 };
  const golf = addSite({
    name: 'Varee Valley Driving Range (ตัวอย่าง)',
    kind: 'map',
    map_style: 'satellite',
    image: null,
    boundary: { lat: 13.575405, lng: 100.344808, radius: 170 },
    point_radius: { enabled: true, default_m: 30 },
    schedule: { days: ALL_DAYS, mode: 'interval', every_h: 2, from: '00:00', to: '24:00' },
  });
  const [gEntry, gRange, gBldg] = addGroups(golf, [
    ['ทางเข้าและลานจอด', '#9A2F36'],
    ['สนามไดร์ฟ', '#2E7D4F'],
    ['อาคารและอุปกรณ์', '#2F5D8A'],
  ]);
  const off = (dx, dy) => ({
    lat: +(pin.lat + dy / 111320).toFixed(7),
    lng: +(pin.lng + dx / (111320 * Math.cos((pin.lat * Math.PI) / 180))).toFixed(7),
  });
  // [ชื่อ, ประเภท, เมตรไปทางตะวันออก, เมตรไปทางเหนือ] จากหมุดของสนาม
  for (const [name, g, dx, dy] of VAREE_POINTS.map(([n, k, x, y]) => [n, { entry: gEntry, range: gRange, bldg: gBldg }[k], x, y])) addCp(golf, g, off(dx, dy), name);

  // ---------- ประวัติการสแกนตัวอย่าง ----------
  const now = Date.now();
  const fakeScan = (site, cp, at) => {
    const pos = cp.lat != null ? { lat: cp.lat + 0.00005, lng: cp.lng } : { lat: site.boundary.lat + 0.0002, lng: site.boundary.lng };
    const s = {
      id: newId('scan'), at, user_id: guard.id, site_id: site.id, checkpoint_id: cp.id, checkpoint_name: cp.name,
      method: 'qr', ...pos, accuracy: 12, result: 'pass', reason: null, distance_site: 22, distance_point: cp.lat != null ? 6 : null,
    };
    db.scans.push(s);
    return s;
  };
  for (const site of [wh, golf]) {
    const cps = db.checkpoints.filter((c) => c.site_id === site.id);
    const schedOf = (cp) => db.groups.find((g) => g.id === cp.group_id).schedule || site.schedule;
    cps.forEach((cp, i) => {
      for (const r of pastRounds(schedOf(cp), now, 26)) {
        if ((i + Math.floor(r.start / 3600e3)) % 9 === 0) continue; // พลาดบางจุด
        fakeScan(site, cp, r.start + (8 + (i % 20) * 2) * 60e3);
      }
      const r = currentRound(schedOf(cp), now);
      if (r && i % 2 === 0) {
        const at = Math.min(now - 60e3, r.start + (2 + i) * 60e3);
        if (at > r.start) fakeScan(site, cp, at);
      }
    });
  }
  // ปัญหาตัวอย่าง (ไม่มีรูป)
  const issueAt = (cpName, note, hoursAgo, resolved) => {
    const cp = db.checkpoints.find((c) => c.name === cpName);
    const site = db.sites.find((s) => s.id === cp.site_id);
    const scan = fakeScan(site, cp, now - hoursAgo * 3600e3);
    db.issues.push({
      id: newId('iss'), scan_id: scan.id, site_id: site.id, checkpoint_id: cp.id, checkpoint_name: cp.name,
      user_id: guard.id, note, photo: null, created: scan.at, status: resolved ? 'resolved' : 'open',
      ...(resolved ? { resolved_by: owner.id, resolved_at: scan.at + 2 * 3600e3, resolve_note: 'ช่างซ่อมให้แล้ว' } : {}),
    });
  };
  issueAt('รั้วด้านตะวันออก', 'รั้วตาข่ายขาด มีช่องกว้างประมาณ 1 เมตร', 3, false);
  issueAt('ตู้ไฟหลัก โกดัง A', 'ไฟฉุกเฉินหน้าตู้ไม่ติด', 7, false);
  issueAt('ห้องเย็น', 'ประตูห้องเย็นปิดไม่สนิท', 20, true);
  issueAt('บ่อน้ำและเครื่องปั๊ม', 'มีน้ำรั่วซึมที่ท่อด้านหลัง', 5, false);
  // สแกนไม่ผ่านตัวอย่าง
  const far = db.checkpoints.find((c) => c.name === 'ธงระยะ 100 หลา');
  db.scans.push({
    id: newId('scan'), at: now - 25 * 60e3, user_id: guard.id, site_id: golf.id, checkpoint_id: far.id, checkpoint_name: far.name,
    method: 'qr', lat: far.lat - 0.0012, lng: far.lng, accuracy: 9, result: 'fail', reason: 'OUT_OF_POINT', distance_site: 70, distance_point: 133,
  });
  db.scans.sort((a, b) => a.at - b.at);

  fs.writeFileSync(
    accountsFile,
    `# บัญชีทดสอบ patrol-demo (ไฟล์นี้ไม่เข้า git)\n\n` +
      `| บทบาท | เบอร์โทร | รหัสผ่าน |\n|---|---|---|\n` +
      `| เจ้าของสถานที่ | ${owner.phone} | ${ownerPw} |\n` +
      `| ยาม | ${guard.phone} | ${guardPw} |\n\n` +
      `สร้างใหม่ (ล้างข้อมูลทั้งหมด + รหัสผ่านใหม่): \`npm run reset\`\n`,
  );
  return db;
}

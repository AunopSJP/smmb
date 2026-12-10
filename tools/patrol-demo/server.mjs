// เว็บเทสแพ็กเกจจุดตรวจ — เซิร์ฟเวอร์ตัวเดียว ไม่มี framework
// เก็บข้อมูลเป็น JSON ไฟล์เดียว (data/db.json) · แยกขาดจาก backend/ และ frontend/ ของโปรดักต์จริง
// โครงสร้าง: สถานที่ (ผังรวม) → อาคาร → ชั้น (ภาพฟลอร์แปลน) · จุดตรวจอยู่บนผังรวม (floor_id = null) หรือบนชั้น
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { seed } from './seed.mjs';
import { currentRound, pastRounds, nextRound, roundsOnDay, bangkokDayStart, bangkokToday, DEFAULT_SCHEDULE } from './rounds.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA, 'db.json');
const UPLOADS = path.join(DATA, 'uploads'); // ภาพผัง (เปิดได้ทั่วไป)
const PHOTOS = path.join(DATA, 'photos'); // รูปปัญหา (ต้องมีสิทธิ์ ผ่าน /api เท่านั้น)
const PORT = Number(process.env.PORT || 4310);
const STARTED_AT = Date.now();

fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(PHOTOS, { recursive: true });
if (process.argv.includes('--reset') && fs.existsSync(DB_FILE)) fs.rmSync(DB_FILE);

// ---------- ที่เก็บข้อมูล ----------
// ไอคอนของประเภทจุดตรวจ (ชื่อไฟล์ Lucide) · เลือกได้เฉพาะในรายการนี้
const GROUP_ICONS = ['map-pin', 'door-open', 'fence', 'car', 'truck', 'warehouse', 'package', 'zap', 'flame', 'fire-extinguisher', 'building-2', 'flag', 'trees', 'droplets', 'cctv', 'snowflake', 'utensils', 'shield-check'];
/** เดาไอคอนจากชื่อประเภท (ใช้ตอนสร้างประเภทใหม่ และเติมให้ข้อมูลเก่า) */
function guessIcon(name = '') {
  const rules = [
    [/ประตู|รั้ว|ทางเข้า|gate/i, 'door-open'],
    [/จอด|รถ/, 'car'],
    [/ลาน|ภายนอก/, 'trees'],
    [/ดับเพลิง|ไฟไหม้|หนีไฟ/, 'fire-extinguisher'],
    [/ไฟฟ้า|ระบบไฟ/, 'zap'],
    [/โกดัง|คลัง|ภายใน/, 'warehouse'],
    [/สำนักงาน|อาคาร|ออฟฟิศ/, 'building-2'],
    [/สนาม|ไดร์ฟ|กอล์ฟ|ธง/, 'flag'],
    [/น้ำ|ปั๊ม/, 'droplets'],
    [/กล้อง|cctv/i, 'cctv'],
    [/เย็น/, 'snowflake'],
    [/อาหาร|ร้าน/, 'utensils'],
  ];
  return rules.find(([re]) => re.test(name))?.[1] || 'map-pin';
}
let db;
let saveTimer = null;
if (fs.existsSync(DB_FILE)) {
  db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
} else {
  db = seed({ hashPassword, newId, accountsFile: path.join(ROOT, 'ACCOUNTS.local.md') });
  save();
  console.log('สร้างข้อมูลตัวอย่างแล้ว · รหัสผ่านอยู่ใน ACCOUNTS.local.md');
}
for (const k of ['buildings', 'floors', 'issues', 'notifications']) db[k] ||= [];
db.notified ||= {};
for (const g of db.groups) g.icon ||= guessIcon(g.name);
// ข้อมูลเก่าที่จุดไม่มีเวลาสร้าง: จุดของสถานที่ตัวอย่าง = มีมาตลอด · สถานที่ที่สร้างเอง = เริ่มนับตั้งแต่สร้างสถานที่
for (const cp of db.checkpoints) {
  if (cp.created != null) continue;
  const site = db.sites.find((s) => s.id === cp.site_id);
  cp.created = site && !site.name.endsWith('(ตัวอย่าง)') ? site.created || 0 : 0;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)), 50);
}
function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 32);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  const got = crypto.scryptSync(pw, Buffer.from(salt, 'hex'), 32);
  return crypto.timingSafeEqual(got, Buffer.from(hash, 'hex'));
}

// ---------- QR ประจำจุด: ลายเซ็นของเซิร์ฟเวอร์ ----------
// พิมพ์ใหม่ = qr_ver + 1 → ใบเก่าใช้ไม่ได้ทันที
const SECRET = db.secret;
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const qrToken = (cp) => `P1.${cp.id}.${cp.qr_ver}.${sign(`${cp.id}.${cp.qr_ver}`).slice(0, 16)}`;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function shortCode(cp) {
  const h = crypto.createHmac('sha256', SECRET).update(`code.${cp.id}.${cp.qr_ver}`).digest();
  let s = '';
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[h[i] % CODE_ALPHABET.length];
  return `${s.slice(0, 3)}-${s.slice(3)}`;
}

function meters(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// ---------- ตัวช่วยตอบ ----------
function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
const fail = (res, status, code, message) => send(res, status, { error: { code, message } });
const notFound = (res) => fail(res, 404, 'NOT_FOUND', 'ไม่พบข้อมูล');

async function readJson(req, limit = 12 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error('too large'), { status: 413 });
    chunks.push(c);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function cookieSid(req) {
  const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}
function currentUser(req) {
  const sid = cookieSid(req);
  const s = sid && db.sessions[sid];
  if (!s) return null;
  return db.users.find((u) => u.id === s.user_id) || null;
}

// ---------- ขอบเขตข้อมูล: นอกขอบเขต = 404 ----------
function siteFor(user, siteId) {
  const site = db.sites.find((s) => s.id === siteId);
  if (!site) return null;
  if (user.role === 'owner' && site.owner_id === user.id) return site;
  if (user.role === 'guard' && site.guard_ids.includes(user.id)) return site;
  return null;
}
const ownSite = (user, siteId) => (user.role === 'owner' ? siteFor(user, siteId) : null);

// ---------- ตำแหน่งในสถานที่: ผังรวม / อาคาร · ชั้น ----------
const floorOf = (cp) => (cp.floor_id ? db.floors.find((f) => f.id === cp.floor_id) : null);
const buildingOfFloor = (f) => (f ? db.buildings.find((b) => b.id === f.building_id) : null);
function placeLabel(cp) {
  const f = floorOf(cp);
  // สถานที่ที่ไม่มีอาคาร: ไม่ต้องบอกว่า "ภายนอก"
  if (!f) return db.buildings.some((b) => b.site_id === cp.site_id) ? 'ภายนอก' : '';
  const b = buildingOfFloor(f);
  const floors = db.floors.filter((x) => x.building_id === b.id);
  return floors.length > 1 ? `${b.name} · ${f.name}` : b.name;
}

// ---------- สถานะจุดตรวจในรอบปัจจุบัน ----------
function scheduleOf(site, cp) {
  const g = db.groups.find((x) => x.id === cp.group_id);
  return g?.schedule || site.schedule;
}
const passIn = (cpId, r) => db.scans.findLast((s) => s.checkpoint_id === cpId && s.result === 'pass' && s.at >= r.start && s.at < r.end);
function cpStatus(site, cp, now = Date.now()) {
  const round = currentRound(scheduleOf(site, cp), now);
  if (!round) return { status: 'off', round: null, last: null };
  const hit = passIn(cp.id, round);
  return {
    status: hit ? 'done' : 'todo',
    round,
    last: hit ? { at: new Date(hit.at).toISOString(), by: userName(hit.user_id), flag: hit.flag || null } : null,
  };
}
const userName = (id) => db.users.find((u) => u.id === id)?.name || '—';
const openIssues = (cpId) => db.issues.filter((i) => i.checkpoint_id === cpId && i.status === 'open').length;

function siteSummary(site) {
  const cps = db.checkpoints.filter((c) => c.site_id === site.id);
  const count = { done: 0, todo: 0, off: 0 };
  for (const cp of cps) count[cpStatus(site, cp).status]++;
  return {
    id: site.id,
    name: site.name,
    kind: site.kind,
    total: cps.length,
    ...count,
    buildings: db.buildings.filter((b) => b.site_id === site.id).length,
    missed_24h: history(site, Date.now() - 24 * 3600e3, Date.now()).reduce((n, r) => n + r.missed.length, 0),
    open_issues: db.issues.filter((i) => i.site_id === site.id && i.status === 'open').length,
    guards: site.guard_ids.length,
    round_end: currentRound(site.schedule, Date.now()) ? new Date(currentRound(site.schedule, Date.now()).end).toISOString() : null,
    next_round: nextRound(site.schedule, Date.now()) ? new Date(nextRound(site.schedule, Date.now()).start).toISOString() : null,
  };
}

/** รอบที่จบแล้วในช่วง [from, to): จุดไหนพลาด (จัดกลุ่มตามช่วงเวลาของรอบ) */
function history(site, from, to) {
  const cps = db.checkpoints.filter((c) => c.site_id === site.id);
  const byRound = new Map();
  const hours = Math.ceil((Date.now() - from) / 3600e3) + 1;
  for (const cp of cps) {
    for (const r of pastRounds(scheduleOf(site, cp), Date.now(), hours)) {
      if (r.end <= from || r.end > to) continue;
      if (r.start < (cp.created || 0)) continue; // จุดที่เพิ่งเพิ่ม: ไม่นับรอบก่อนมีจุดนี้
      const key = `${r.start}-${r.end}`;
      if (!byRound.has(key)) byRound.set(key, { start: r.start, end: r.end, total: 0, done: 0, missed: [] });
      const row = byRound.get(key);
      row.total++;
      if (passIn(cp.id, r)) row.done++;
      else row.missed.push(placeLabel(cp) ? `${cp.name} (${placeLabel(cp)})` : cp.name);
    }
  }
  return [...byRound.values()].sort((a, b) => b.start - a.start);
}
const isoRound = (r) => ({ ...r, start: new Date(r.start).toISOString(), end: new Date(r.end).toISOString() });

// ---------- mapper: ระบุฟิลด์ชัด ไม่ส่งแถวดิบ ----------
function mapCheckpoint(site, cp, withQr) {
  const st = cpStatus(site, cp);
  const out = {
    id: cp.id,
    name: cp.name,
    group_id: cp.group_id,
    floor_id: cp.floor_id || null,
    place: placeLabel(cp),
    note: cp.note || '',
    x: cp.x ?? null,
    y: cp.y ?? null,
    lat: cp.lat ?? null,
    lng: cp.lng ?? null,
    radius_m: cp.radius_m ?? null,
    status: st.status,
    round_end: st.round ? new Date(st.round.end).toISOString() : null,
    last: st.last,
    open_issues: openIssues(cp.id),
  };
  if (withQr) {
    out.qr = qrToken(cp);
    out.code = shortCode(cp);
    out.qr_ver = cp.qr_ver;
  }
  return out;
}
function mapSite(user, site) {
  const isOwner = user.role === 'owner';
  const groups = db.groups
    .filter((g) => g.site_id === site.id)
    .map((g) => ({ id: g.id, name: g.name, color: g.color, icon: g.icon || 'map-pin', schedule: g.schedule || null }));
  const buildings = db.buildings
    .filter((b) => b.site_id === site.id)
    .map((b) => ({
      id: b.id,
      name: b.name,
      x: b.x ?? null,
      y: b.y ?? null,
      lat: b.lat ?? null,
      lng: b.lng ?? null,
      floors: db.floors
        .filter((f) => f.building_id === b.id)
        .sort((a, c) => a.order - c.order)
        .map((f) => ({ id: f.id, name: f.name, image: f.image })),
    }));
  const round = currentRound(site.schedule, Date.now());
  const next = nextRound(site.schedule, Date.now());
  const out = {
    id: site.id,
    name: site.name,
    kind: site.kind,
    map_style: site.map_style,
    image: site.image,
    boundary: site.boundary,
    point_radius: site.point_radius,
    schedule: site.schedule,
    round: round ? { start: new Date(round.start).toISOString(), end: new Date(round.end).toISOString() } : null,
    next_round: next ? new Date(next.start).toISOString() : null,
    groups,
    buildings,
    checkpoints: db.checkpoints.filter((c) => c.site_id === site.id).map((c) => mapCheckpoint(site, c, false)),
    summary: siteSummary(site),
  };
  if (isOwner) {
    out.guards = db.users
      .filter((u) => u.role === 'guard' && u.owner_id === user.id)
      .map((u) => ({ id: u.id, name: u.name, phone: u.phone, assigned: site.guard_ids.includes(u.id) }));
  } else {
    out.my_recent = db.scans
      .filter((s) => s.user_id === user.id && s.site_id === site.id)
      .slice(-10)
      .reverse()
      .map((s) => ({ at: new Date(s.at).toISOString(), checkpoint: s.checkpoint_name || null, result: s.result, reason: s.reason || null }));
  }
  return out;
}
const REASON_TH = {
  OUT_OF_SITE: 'อยู่นอกขอบเขตสถานที่',
  OUT_OF_POINT: 'อยู่ไกลจากจุดตรวจเกินไป',
  GPS_WEAK: 'สัญญาณ GPS ไม่แม่นพอ',
  NO_LOCATION: 'ไม่ได้รับตำแหน่งจากเครื่อง',
  BAD_QR: 'QR นี้ไม่ใช่ของระบบ',
  OLD_QR: 'QR ใบนี้ถูกยกเลิกแล้ว (มีการพิมพ์ใหม่)',
  NOT_YOUR_SITE: 'ไม่ใช่จุดตรวจของสถานที่ที่คุณได้รับมอบหมาย',
  OUTSIDE_ROUND: 'ตอนนี้ไม่อยู่ในรอบตรวจของจุดนี้',
  REPEAT: 'สแกนซ้ำในรอบเดิม',
};
function mapScanForOwner(s) {
  const cp = db.checkpoints.find((c) => c.id === s.checkpoint_id);
  return {
    id: s.id,
    at: new Date(s.at).toISOString(),
    guard: userName(s.user_id),
    checkpoint: s.checkpoint_name || null,
    place: cp ? placeLabel(cp) : null,
    result: s.result,
    reason: s.reason || null,
    flag: s.flag || null,
    method: s.method,
    lat: s.lat ?? null,
    lng: s.lng ?? null,
    accuracy: s.accuracy ?? null,
    distance_site: s.distance_site ?? null,
    distance_point: s.distance_point ?? null,
    issue_id: db.issues.find((i) => i.scan_id === s.id)?.id || null,
  };
}
function mapIssue(i) {
  const cp = db.checkpoints.find((c) => c.id === i.checkpoint_id);
  return {
    id: i.id,
    site_id: i.site_id,
    checkpoint: i.checkpoint_name,
    checkpoint_id: i.checkpoint_id,
    place: cp ? placeLabel(cp) : null,
    note: i.note,
    has_photo: !!i.photo,
    by: userName(i.user_id),
    created_at: new Date(i.created).toISOString(),
    status: i.status,
    resolved_by: i.resolved_by ? userName(i.resolved_by) : null,
    resolved_at: i.resolved_at ? new Date(i.resolved_at).toISOString() : null,
    resolve_note: i.resolve_note || '',
  };
}

// ---------- แจ้งเตือนในแอป ----------
function notify(userId, n) {
  db.notifications.push({ id: newId('ntf'), user_id: userId, created: Date.now(), read: false, ...n });
  save();
}
// เช็กทุก 30 วิ: รอบที่เพิ่งจบ (หลังเซิร์ฟเวอร์เริ่ม) มีจุดพลาด → แจ้งเจ้าของครั้งเดียวต่อรอบ
function checkMissedRounds() {
  const now = Date.now();
  for (const site of db.sites) {
    const rounds = history(site, Math.max(STARTED_AT, now - 3 * 3600e3), now);
    for (const r of rounds) {
      const key = `${site.id}:${r.start}-${r.end}`;
      if (db.notified[key] || !r.missed.length) continue;
      db.notified[key] = true;
      notify(site.owner_id, {
        site_id: site.id,
        type: 'missed',
        title: `${site.name}: รอบ ${hhmm(r.start)}–${hhmm(r.end)} พลาด ${r.missed.length} จุด`,
        body: r.missed.slice(0, 5).join(', ') + (r.missed.length > 5 ? ' …' : ''),
        link: `#/site/${site.id}/log/rounds`,
      });
    }
  }
}
const hhmm = (ms) => new Date(ms + 7 * 3600e3).toISOString().slice(11, 16);
setInterval(checkMissedRounds, 30_000);

// ---------- ตัดสินผลการสแกน (ที่เซิร์ฟเวอร์เท่านั้น) ----------
function judgeScan(user, body) {
  const now = Date.now();
  const log = {
    id: newId('scan'),
    at: now,
    user_id: user.id,
    site_id: null,
    checkpoint_id: null,
    checkpoint_name: null,
    method: body.code ? 'code' : 'qr',
    lat: num(body.lat),
    lng: num(body.lng),
    accuracy: num(body.accuracy),
    result: 'fail',
    reason: null,
  };
  const finish = (result, reason, extra = {}) => {
    Object.assign(log, { result, reason }, extra);
    db.scans.push(log); // append-only: ไม่มี route แก้/ลบ
    save();
    return log;
  };

  // 1) หาจุดตรวจจาก QR หรือรหัสใต้ QR
  let cp = null;
  if (body.code) {
    const code = String(body.code).toUpperCase().replace(/[^A-Z0-9]/g, '');
    cp = db.checkpoints.find((c) => shortCode(c).replace('-', '') === code) || null;
    if (!cp) return finish('fail', 'BAD_QR');
  } else {
    const m = /^P1\.([a-z]+_[0-9a-f]+)\.(\d+)\.([A-Za-z0-9_-]{16})$/.exec(String(body.qr || '').trim());
    if (!m) return finish('fail', 'BAD_QR');
    const [, id, ver, sig] = m;
    const expect = sign(`${id}.${ver}`).slice(0, 16);
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return finish('fail', 'BAD_QR');
    cp = db.checkpoints.find((c) => c.id === id) || null;
    if (!cp) return finish('fail', 'BAD_QR');
    if (Number(ver) !== cp.qr_ver) {
      Object.assign(log, { checkpoint_id: cp.id, checkpoint_name: cp.name, site_id: cp.site_id });
      return finish('fail', 'OLD_QR');
    }
  }
  const site = db.sites.find((s) => s.id === cp.site_id);
  log.site_id = site.id;
  if (!site.guard_ids.includes(user.id)) return finish('fail', 'NOT_YOUR_SITE');
  log.checkpoint_id = cp.id;
  log.checkpoint_name = cp.name;

  // 2) อยู่ในรอบตรวจ
  const round = currentRound(scheduleOf(site, cp), now);
  if (!round) return finish('fail', 'OUTSIDE_ROUND');

  // 3) เช็กตำแหน่ง 2 ชั้น · จุดในอาคาร (มี floor_id) เช็กเฉพาะขอบเขตสถานที่
  if (log.lat == null || log.lng == null) return finish('fail', 'NO_LOCATION');
  const here = { lat: log.lat, lng: log.lng };
  const acc = log.accuracy ?? 9999;
  log.distance_site = Math.round(meters(here, site.boundary));
  const pointCheck = site.kind === 'map' && site.point_radius.enabled && !cp.floor_id && cp.lat != null;
  const pointRadius = cp.radius_m || site.point_radius.default_m;
  const tightest = pointCheck ? Math.min(pointRadius, site.boundary.radius) : site.boundary.radius;
  if (acc > Math.max(tightest, 25)) return finish('retry', 'GPS_WEAK');
  if (log.distance_site > site.boundary.radius) return finish('fail', 'OUT_OF_SITE');
  if (pointCheck) {
    log.distance_point = Math.round(meters(here, { lat: cp.lat, lng: cp.lng }));
    if (log.distance_point > pointRadius) return finish('fail', 'OUT_OF_POINT', { point_radius: pointRadius });
  }

  // 4) ผ่าน · ติดธงถ้าเดินจากจุดก่อนหน้าเร็วผิดปกติ
  const prev = db.scans.findLast((s) => s.user_id === user.id && s.result === 'pass');
  let flag = null;
  if (prev && prev.checkpoint_id !== cp.id) {
    const sec = (now - prev.at) / 1000;
    if (sec < 15) flag = 'FAST';
    else if (prev.lat != null && sec < 600 && meters(prev, here) / sec > 8) flag = 'FAST';
  }
  return finish('pass', passIn(cp.id, round) ? 'REPEAT' : null, { flag });
}
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// ---------- ตรวจค่าที่รับจาก client ----------
const str = (v, max = 80) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const HHMM = /^([01]\d|2[0-4]):[0-5]\d$/;
function cleanSchedule(s) {
  if (!s || typeof s !== 'object') return null;
  const days = Array.isArray(s.days) ? [...new Set(s.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
  if (!days.length) return null;
  if (s.mode === 'times') {
    const times = Array.isArray(s.times) ? [...new Set(s.times.filter((t) => HHMM.test(t) && t !== '24:00'))].sort() : [];
    const duration = Math.min(Math.max(Number(s.duration_min) || 60, 10), 720);
    if (!times.length) return null;
    return { days, mode: 'times', times, duration_min: duration };
  }
  const every = Math.min(Math.max(Number(s.every_h) || 2, 0.5), 12);
  return { days, mode: 'interval', every_h: every, from: HHMM.test(s.from) ? s.from : '00:00', to: HHMM.test(s.to) ? s.to : '24:00' };
}
function cleanBoundary(b) {
  if (!b) return null;
  const lat = num(b.lat);
  const lng = num(b.lng);
  const radius = Math.min(Math.max(Math.round(Number(b.radius) || 150), 20), 5000);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, radius };
}
const COLOR = /^#[0-9a-fA-F]{6}$/;
const clamp01 = (v) => Math.min(Math.max(Number(v) || 0, 0), 1);

function decodeImage(dataUrl, allowSvg) {
  const m = /^data:image\/(png|jpeg|webp|svg\+xml);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m || (!allowSvg && m[1] === 'svg+xml')) return null;
  return { ext: { png: 'png', jpeg: 'jpg', webp: 'webp', 'svg+xml': 'svg' }[m[1]], buf: Buffer.from(m[2], 'base64') };
}

// เปลี่ยนแบบผังรวม: จุดภายนอกและหมุดอาคารที่ยังไม่มีพิกัดของผังแบบใหม่ ไปอยู่กลางผัง
function fillPositions(site) {
  const items = [
    ...db.checkpoints.filter((c) => c.site_id === site.id && !c.floor_id),
    ...db.buildings.filter((b) => b.site_id === site.id),
  ];
  for (const it of items) {
    if (site.kind === 'image' && it.x == null) Object.assign(it, { x: 0.5, y: 0.5 });
    if (site.kind === 'map' && it.lat == null) Object.assign(it, { lat: site.boundary.lat, lng: site.boundary.lng });
  }
}

// ---------- เส้นทาง API ----------
const routes = [];
const route = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler, ...opts });
};

route('POST', '/api/login', async (req, res) => {
  const body = await readJson(req, 4096);
  const phone = str(body.phone, 20).replace(/\D/g, '');
  const user = db.users.find((u) => u.phone === phone);
  if (!user || !checkPassword(String(body.password || ''), user.pw_hash)) {
    return fail(res, 401, 'BAD_CREDENTIALS', 'เบอร์โทรหรือรหัสผ่านไม่ถูกต้อง');
  }
  const sid = crypto.randomBytes(24).toString('base64url');
  db.sessions[sid] = { user_id: user.id, created: Date.now() };
  save();
  res.setHeader('set-cookie', `sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`);
  send(res, 200, { ok: true });
}, { public: true });

route('POST', '/api/logout', async (req, res) => {
  delete db.sessions[cookieSid(req)];
  save();
  res.setHeader('set-cookie', 'sid=; Path=/; Max-Age=0');
  send(res, 200, { ok: true });
}, { public: true });

route('GET', '/api/me', (req, res, { user }) => {
  send(res, 200, {
    id: user.id,
    name: user.name,
    phone: user.phone,
    role: user.role,
    unread: db.notifications.filter((n) => n.user_id === user.id && !n.read).length,
  });
});

// ----- แจ้งเตือน -----
route('GET', '/api/notifications', (req, res, { user }) => {
  send(res, 200, db.notifications.filter((n) => n.user_id === user.id).slice(-100).reverse().map((n) => ({
    id: n.id, type: n.type, title: n.title, body: n.body || '', link: n.link || null, read: n.read, created_at: new Date(n.created).toISOString(),
  })));
});
route('POST', '/api/notifications/read', (req, res, { user }) => {
  for (const n of db.notifications) if (n.user_id === user.id) n.read = true;
  save();
  send(res, 200, { ok: true });
});

// ----- สถานที่ -----
route('GET', '/api/sites', (req, res, { user }) => {
  const list = db.sites.filter((s) => (user.role === 'owner' ? s.owner_id === user.id : s.guard_ids.includes(user.id)));
  send(res, 200, list.map(siteSummary));
});

route('POST', '/api/sites', async (req, res, { user }) => {
  if (user.role !== 'owner') return notFound(res);
  const body = await readJson(req);
  const name = str(body.name);
  const boundary = cleanBoundary(body.boundary);
  if (!name) return fail(res, 400, 'NAME_REQUIRED', 'ใส่ชื่อสถานที่');
  if (!boundary) return fail(res, 400, 'BOUNDARY_REQUIRED', 'ปักขอบเขตสถานที่บนแผนที่');
  const kind = body.kind === 'image' ? 'image' : 'map';
  const site = {
    id: newId('site'),
    owner_id: user.id,
    name,
    kind,
    map_style: body.map_style === 'street' ? 'street' : 'satellite',
    image: null,
    boundary,
    point_radius: { enabled: kind === 'map', default_m: 30 },
    schedule: cleanSchedule(body.schedule) || DEFAULT_SCHEDULE,
    guard_ids: db.users.filter((u) => u.role === 'guard' && u.owner_id === user.id).map((u) => u.id),
    created: Date.now(),
  };
  db.sites.push(site);
  db.groups.push({ id: newId('grp'), site_id: site.id, name: 'ทั่วไป', color: '#5B6470', schedule: null });
  save();
  send(res, 201, { id: site.id });
});

route('GET', '/api/sites/:id', (req, res, { user, p }) => {
  const site = siteFor(user, p.id);
  if (!site) return notFound(res);
  send(res, 200, mapSite(user, site));
});

route('PATCH', '/api/sites/:id', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req);
  if (body.name !== undefined) {
    const n = str(body.name);
    if (!n) return fail(res, 400, 'NAME_REQUIRED', 'ใส่ชื่อสถานที่');
    site.name = n;
  }
  if (body.map_style) site.map_style = body.map_style === 'street' ? 'street' : 'satellite';
  if (body.boundary) {
    const b = cleanBoundary(body.boundary);
    if (!b) return fail(res, 400, 'BOUNDARY_INVALID', 'ขอบเขตไม่ถูกต้อง');
    site.boundary = b;
  }
  if (body.point_radius) {
    site.point_radius = {
      enabled: site.kind === 'map' && !!body.point_radius.enabled,
      default_m: Math.min(Math.max(Math.round(Number(body.point_radius.default_m) || 30), 5), 500),
    };
  }
  if (body.schedule) {
    const s = cleanSchedule(body.schedule);
    if (!s) return fail(res, 400, 'SCHEDULE_INVALID', 'ตั้งรอบตรวจไม่ครบ (เลือกวันและเวลาอย่างน้อยหนึ่งค่า)');
    site.schedule = s;
  }
  save();
  send(res, 200, mapSite(user, site));
});

route('DELETE', '/api/sites/:id', (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  db.sites = db.sites.filter((s) => s !== site);
  db.groups = db.groups.filter((g) => g.site_id !== site.id);
  db.checkpoints = db.checkpoints.filter((c) => c.site_id !== site.id);
  db.buildings = db.buildings.filter((b) => b.site_id !== site.id);
  db.floors = db.floors.filter((f) => f.site_id !== site.id);
  save();
  send(res, 200, { ok: true });
});

// ย้ายทั้งสถานที่มาไว้ที่ตำแหน่งของผู้ทดสอบ (หมุดบนแผนที่จริงเลื่อนตามกัน)
route('POST', '/api/sites/:id/move-here', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req, 4096);
  const lat = num(body.lat);
  const lng = num(body.lng);
  if (lat == null || lng == null) return fail(res, 400, 'NO_LOCATION', 'ไม่ได้รับตำแหน่ง');
  const dLat = lat - site.boundary.lat;
  const dLng = lng - site.boundary.lng;
  site.boundary = { ...site.boundary, lat, lng };
  for (const it of [...db.checkpoints, ...db.buildings]) {
    if (it.site_id === site.id && it.lat != null && !it.floor_id) {
      it.lat += dLat;
      it.lng += dLng;
    }
  }
  save();
  send(res, 200, mapSite(user, site));
});

route('POST', '/api/sites/:id/image', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req);
  const img = decodeImage(body.data_url, true);
  const w = Math.round(Number(body.w));
  const h = Math.round(Number(body.h));
  if (!img || !(w > 0 && h > 0)) return fail(res, 400, 'IMAGE_INVALID', 'รองรับเฉพาะไฟล์ PNG, JPG, WEBP หรือ SVG');
  const file = `${site.id}-${crypto.randomBytes(6).toString('hex')}.${img.ext}`;
  fs.writeFileSync(path.join(UPLOADS, file), img.buf);
  site.image = { url: `/uploads/${file}`, w, h };
  site.kind = 'image';
  site.point_radius.enabled = false;
  fillPositions(site);
  save();
  send(res, 200, mapSite(user, site));
});

route('POST', '/api/sites/:id/kind', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req, 4096);
  if (body.kind === 'map') site.kind = 'map';
  else if (body.kind === 'image' && site.image) site.kind = 'image';
  else return fail(res, 400, 'IMAGE_REQUIRED', 'อัปโหลดภาพผังรวมก่อน');
  if (site.kind === 'image') site.point_radius.enabled = false;
  fillPositions(site);
  save();
  send(res, 200, mapSite(user, site));
});

// ----- อาคาร + ชั้น -----
route('POST', '/api/sites/:id/buildings', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req, 4096);
  const name = str(body.name, 40);
  if (!name) return fail(res, 400, 'NAME_REQUIRED', 'ใส่ชื่ออาคาร');
  const b = { id: newId('bld'), site_id: site.id, name };
  fillPositions(site);
  if (site.kind === 'image') Object.assign(b, { x: 0.5, y: 0.5 });
  else Object.assign(b, { lat: site.boundary.lat, lng: site.boundary.lng });
  db.buildings.push(b);
  // ชั้นแรกใช้ภาพผังโกดังตัวอย่างไปก่อน (อัปโหลดภาพจริงทีหลัง)
  db.floors.push({ id: newId('flr'), site_id: site.id, building_id: b.id, name: 'ชั้น 1', order: 1, image: TEMPLATE_FLOORS.warehouse });
  save();
  send(res, 201, mapSite(user, site));
});
const TEMPLATE_FLOORS = {
  warehouse: { url: '/plans/warehouse-floor.svg', w: 1600, h: 1000 },
  office: { url: '/plans/office-floor.svg', w: 1600, h: 1000 },
};
function buildingFor(user, id) {
  const b = db.buildings.find((x) => x.id === id);
  return b && ownSite(user, b.site_id) ? b : null;
}
route('PATCH', '/api/buildings/:id', async (req, res, { user, p }) => {
  const b = buildingFor(user, p.id);
  if (!b) return notFound(res);
  const body = await readJson(req, 4096);
  if (body.name !== undefined) b.name = str(body.name, 40) || b.name;
  if (body.x !== undefined) b.x = clamp01(body.x);
  if (body.y !== undefined) b.y = clamp01(body.y);
  if (num(body.lat) != null && num(body.lng) != null) Object.assign(b, { lat: body.lat, lng: body.lng });
  save();
  send(res, 200, mapSite(user, ownSite(user, b.site_id)));
});
route('DELETE', '/api/buildings/:id', (req, res, { user, p }) => {
  const b = buildingFor(user, p.id);
  if (!b) return notFound(res);
  const floorIds = new Set(db.floors.filter((f) => f.building_id === b.id).map((f) => f.id));
  db.checkpoints = db.checkpoints.filter((c) => !floorIds.has(c.floor_id));
  db.floors = db.floors.filter((f) => !floorIds.has(f.id));
  db.buildings = db.buildings.filter((x) => x !== b);
  save();
  send(res, 200, mapSite(user, ownSite(user, b.site_id)));
});
route('POST', '/api/buildings/:id/floors', async (req, res, { user, p }) => {
  const b = buildingFor(user, p.id);
  if (!b) return notFound(res);
  const body = await readJson(req, 4096);
  const floors = db.floors.filter((f) => f.building_id === b.id);
  const order = Math.max(0, ...floors.map((f) => f.order)) + 1;
  db.floors.push({
    id: newId('flr'),
    site_id: b.site_id,
    building_id: b.id,
    name: str(body.name, 30) || `ชั้น ${order}`,
    order,
    image: TEMPLATE_FLOORS[body.template] || TEMPLATE_FLOORS.warehouse,
  });
  save();
  send(res, 201, mapSite(user, ownSite(user, b.site_id)));
});
function floorFor(user, id) {
  const f = db.floors.find((x) => x.id === id);
  return f && ownSite(user, f.site_id) ? f : null;
}
route('PATCH', '/api/floors/:id', async (req, res, { user, p }) => {
  const f = floorFor(user, p.id);
  if (!f) return notFound(res);
  const body = await readJson(req);
  if (body.name !== undefined) f.name = str(body.name, 30) || f.name;
  if (TEMPLATE_FLOORS[body.template]) f.image = TEMPLATE_FLOORS[body.template];
  if (body.data_url) {
    const img = decodeImage(body.data_url, true);
    const w = Math.round(Number(body.w));
    const h = Math.round(Number(body.h));
    if (!img || !(w > 0 && h > 0)) return fail(res, 400, 'IMAGE_INVALID', 'รองรับเฉพาะไฟล์ PNG, JPG, WEBP หรือ SVG');
    const file = `${f.id}-${crypto.randomBytes(6).toString('hex')}.${img.ext}`;
    fs.writeFileSync(path.join(UPLOADS, file), img.buf);
    f.image = { url: `/uploads/${file}`, w, h };
  }
  save();
  send(res, 200, mapSite(user, ownSite(user, f.site_id)));
});
route('DELETE', '/api/floors/:id', (req, res, { user, p }) => {
  const f = floorFor(user, p.id);
  if (!f) return notFound(res);
  if (db.floors.filter((x) => x.building_id === f.building_id).length < 2) {
    return fail(res, 400, 'LAST_FLOOR', 'อาคารต้องมีอย่างน้อยหนึ่งชั้น ถ้าไม่ใช้แล้วให้ลบอาคาร');
  }
  db.checkpoints = db.checkpoints.filter((c) => c.floor_id !== f.id);
  db.floors = db.floors.filter((x) => x !== f);
  save();
  send(res, 200, mapSite(user, ownSite(user, f.site_id)));
});

// ----- ประเภทจุดตรวจ (ในข้อมูลยังชื่อ groups) -----
route('POST', '/api/sites/:id/groups', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req, 4096);
  const name = str(body.name, 40);
  if (!name) return fail(res, 400, 'NAME_REQUIRED', 'ใส่ชื่อประเภท');
  db.groups.push({ id: newId('grp'), site_id: site.id, name, color: COLOR.test(body.color) ? body.color : '#5B6470', icon: GROUP_ICONS.includes(body.icon) ? body.icon : guessIcon(name), schedule: null });
  save();
  send(res, 201, mapSite(user, site));
});
function groupFor(user, id) {
  const g = db.groups.find((x) => x.id === id);
  return g && ownSite(user, g.site_id) ? g : null;
}
route('PATCH', '/api/groups/:id', async (req, res, { user, p }) => {
  const g = groupFor(user, p.id);
  if (!g) return notFound(res);
  const body = await readJson(req, 8192);
  if (body.name !== undefined) g.name = str(body.name, 40) || g.name;
  if (COLOR.test(body.color || '')) g.color = body.color;
  if (GROUP_ICONS.includes(body.icon)) g.icon = body.icon;
  if (body.schedule === null) g.schedule = null;
  else if (body.schedule) {
    const s = cleanSchedule(body.schedule);
    if (!s) return fail(res, 400, 'SCHEDULE_INVALID', 'ตั้งรอบตรวจไม่ครบ');
    g.schedule = s;
  }
  save();
  send(res, 200, mapSite(user, ownSite(user, g.site_id)));
});
route('DELETE', '/api/groups/:id', (req, res, { user, p }) => {
  const g = groupFor(user, p.id);
  if (!g) return notFound(res);
  const others = db.groups.filter((x) => x.site_id === g.site_id && x.id !== g.id);
  if (!others.length) return fail(res, 400, 'LAST_GROUP', 'ต้องมีอย่างน้อยหนึ่งประเภท');
  for (const cp of db.checkpoints) if (cp.group_id === g.id) cp.group_id = others[0].id;
  db.groups = db.groups.filter((x) => x !== g);
  save();
  send(res, 200, mapSite(user, ownSite(user, g.site_id)));
});

// ----- จุดตรวจ -----
route('POST', '/api/sites/:id/checkpoints', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req, 8192);
  const group = db.groups.find((g) => g.id === body.group_id && g.site_id === site.id) || db.groups.find((g) => g.site_id === site.id);
  const count = db.checkpoints.filter((c) => c.site_id === site.id).length;
  const cp = { id: newId('cp'), site_id: site.id, group_id: group.id, floor_id: null, name: str(body.name, 60) || `จุดที่ ${count + 1}`, note: str(body.note, 200), qr_ver: 1, created: Date.now() };
  if (body.floor_id) {
    const f = db.floors.find((x) => x.id === body.floor_id && x.site_id === site.id);
    if (!f) return fail(res, 400, 'FLOOR_INVALID', 'ไม่พบชั้นนี้');
    Object.assign(cp, { floor_id: f.id, x: clamp01(body.x), y: clamp01(body.y) });
  } else if (site.kind === 'image') {
    Object.assign(cp, { x: clamp01(body.x), y: clamp01(body.y) });
  } else {
    Object.assign(cp, { lat: num(body.lat), lng: num(body.lng) });
    if (cp.lat == null || cp.lng == null) return fail(res, 400, 'POSITION_REQUIRED', 'แตะบนผังเพื่อวางจุด');
  }
  db.checkpoints.push(cp);
  save();
  send(res, 201, mapSite(user, site));
});
function cpFor(user, id) {
  const cp = db.checkpoints.find((c) => c.id === id);
  return cp && ownSite(user, cp.site_id) ? cp : null;
}
route('PATCH', '/api/checkpoints/:id', async (req, res, { user, p }) => {
  const cp = cpFor(user, p.id);
  if (!cp) return notFound(res);
  const site = ownSite(user, cp.site_id);
  const body = await readJson(req, 8192);
  if (body.name !== undefined) cp.name = str(body.name, 60) || cp.name;
  if (body.note !== undefined) cp.note = str(body.note, 200);
  if (body.group_id && db.groups.some((g) => g.id === body.group_id && g.site_id === site.id)) cp.group_id = body.group_id;
  if (body.x !== undefined) cp.x = clamp01(body.x);
  if (body.y !== undefined) cp.y = clamp01(body.y);
  if (!cp.floor_id && num(body.lat) != null && num(body.lng) != null) Object.assign(cp, { lat: body.lat, lng: body.lng });
  if (body.radius_m === null) cp.radius_m = null;
  else if (body.radius_m !== undefined) cp.radius_m = Math.min(Math.max(Math.round(Number(body.radius_m) || 30), 5), 500);
  save();
  send(res, 200, mapSite(user, site));
});
route('DELETE', '/api/checkpoints/:id', (req, res, { user, p }) => {
  const cp = cpFor(user, p.id);
  if (!cp) return notFound(res);
  db.checkpoints = db.checkpoints.filter((c) => c !== cp);
  save();
  send(res, 200, mapSite(user, ownSite(user, cp.site_id)));
});
route('POST', '/api/checkpoints/:id/reissue', (req, res, { user, p }) => {
  const cp = cpFor(user, p.id);
  if (!cp) return notFound(res);
  cp.qr_ver++;
  save();
  send(res, 200, { ok: true });
});
route('POST', '/api/sites/:id/reissue-all', (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  for (const cp of db.checkpoints) if (cp.site_id === site.id) cp.qr_ver++;
  save();
  send(res, 200, { ok: true });
});

route('GET', '/api/sites/:id/qr', (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const groups = Object.fromEntries(db.groups.filter((g) => g.site_id === site.id).map((g) => [g.id, g]));
  send(res, 200, {
    site: site.name,
    items: db.checkpoints
      .filter((c) => c.site_id === site.id)
      .map((c) => ({ ...mapCheckpoint(site, c, true), group: groups[c.group_id]?.name || '', color: groups[c.group_id]?.color })),
  });
});

// ----- ประวัติ / สรุป -----
route('GET', '/api/sites/:id/logs', (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  send(res, 200, db.scans.filter((s) => s.site_id === site.id).slice(-300).reverse().map(mapScanForOwner));
});
route('GET', '/api/sites/:id/history', (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  send(res, 200, history(site, Date.now() - 24 * 3600e3, Date.now()).map(isoRound));
});

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function daySpan(q) {
  const date = DATE.test(q) ? q : bangkokToday();
  const start = bangkokDayStart(date);
  return { date, start, end: start + 86400e3 };
}
route('GET', '/api/sites/:id/daily', (req, res, { user, p, q }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const { date, start, end } = daySpan(q.get('date'));
  const now = Date.now();
  const cps = db.checkpoints.filter((c) => c.site_id === site.id);
  // รอบที่เริ่มในวันนั้นและจบแล้ว
  let expected = 0;
  let done = 0;
  for (const cp of cps) {
    for (const r of roundsOnDay(scheduleOf(site, cp), date)) {
      if (r.end > now || r.start < (cp.created || 0)) continue;
      expected++;
      if (passIn(cp.id, r)) done++;
    }
  }
  const scans = db.scans.filter((s) => s.site_id === site.id && s.at >= start && s.at < end);
  const perGuard = {};
  for (const s of scans) {
    const g = (perGuard[s.user_id] ||= { name: userName(s.user_id), pass: 0, fail: 0, flagged: 0 });
    if (s.result === 'pass') g.pass++;
    else g.fail++;
    if (s.flag) g.flagged++;
  }
  const rounds = history(site, start, Math.min(end, now)).map(isoRound);
  send(res, 200, {
    date,
    expected,
    done,
    missed: expected - done,
    scans_total: scans.length,
    scans_failed: scans.filter((s) => s.result !== 'pass').length,
    guards: Object.values(perGuard),
    rounds,
    issues: db.issues.filter((i) => i.site_id === site.id && i.created >= start && i.created < end).map(mapIssue),
  });
});
const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
route('GET', '/api/sites/:id/daily.csv', (req, res, { user, p, q }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const { date, start, end } = daySpan(q.get('date'));
  const rows = [['เวลา', 'ยาม', 'จุดตรวจ', 'ตำแหน่ง', 'ผล', 'เหตุผล', 'ธง', 'วิธี', 'GPS ±ม.', 'ห่างกลางสถานที่ ม.', 'ห่างจุด ม.', 'ปัญหาที่แจ้ง']];
  for (const s of db.scans.filter((x) => x.site_id === site.id && x.at >= start && x.at < end)) {
    const m = mapScanForOwner(s);
    const issue = db.issues.find((i) => i.scan_id === s.id);
    rows.push([
      new Date(s.at + 7 * 3600e3).toISOString().slice(0, 19).replace('T', ' '),
      m.guard, m.checkpoint || '', m.place || '',
      { pass: 'ผ่าน', fail: 'ไม่ผ่าน', retry: 'ให้ลองใหม่' }[s.result],
      REASON_TH[s.reason] || '', s.flag ? 'เร็วผิดปกติ' : '', s.method === 'code' ? 'พิมพ์รหัส' : 'สแกน QR',
      m.accuracy ?? '', m.distance_site ?? '', m.distance_point ?? '', issue ? issue.note : '',
    ]);
  }
  // BOM ให้ Excel อ่านภาษาไทยถูก
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  res.writeHead(200, {
    'content-type': 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="patrol-${date}.csv"`,
    'cache-control': 'no-store',
  });
  res.end(csv);
});

// ----- ปัญหาที่ยามแจ้ง -----
// แจ้งได้ครั้งเดียวต่อการสแกน · เฉพาะยามที่สแกนผ่าน · ภายใน 30 นาที
route('POST', '/api/scans/:id/issue', async (req, res, { user, p }) => {
  if (user.role !== 'guard') return notFound(res);
  const scan = db.scans.find((s) => s.id === p.id && s.user_id === user.id && s.result === 'pass');
  if (!scan) return notFound(res);
  if (Date.now() - scan.at > 30 * 60e3) return fail(res, 400, 'REPORT_EXPIRED', 'เลยเวลาแจ้งปัญหาของการสแกนนี้แล้ว (30 นาที) ให้สแกนจุดนี้ใหม่');
  if (db.issues.some((i) => i.scan_id === scan.id)) return fail(res, 409, 'ALREADY_REPORTED', 'แจ้งปัญหาของการสแกนนี้ไปแล้ว');
  const body = await readJson(req, 3 * 1024 * 1024);
  const note = str(body.note, 500);
  if (!note) return fail(res, 400, 'NOTE_REQUIRED', 'บอกสั้น ๆ ว่าพบอะไร');
  let photo = null;
  if (body.photo) {
    const img = decodeImage(body.photo, false);
    if (!img) return fail(res, 400, 'PHOTO_INVALID', 'รูปไม่ถูกต้อง');
    photo = `${newId('ph')}.${img.ext}`;
    fs.writeFileSync(path.join(PHOTOS, photo), img.buf);
  }
  const site = db.sites.find((s) => s.id === scan.site_id);
  const issue = {
    id: newId('iss'), scan_id: scan.id, site_id: scan.site_id, checkpoint_id: scan.checkpoint_id,
    checkpoint_name: scan.checkpoint_name, user_id: user.id, note, photo, created: Date.now(), status: 'open',
  };
  db.issues.push(issue);
  const cp = db.checkpoints.find((c) => c.id === scan.checkpoint_id);
  notify(site.owner_id, {
    site_id: site.id,
    type: 'issue',
    title: `${site.name}: ${user.name} แจ้งปัญหาที่ ${scan.checkpoint_name}${cp && placeLabel(cp) ? ` (${placeLabel(cp)})` : ''}`,
    body: note,
    link: `#/site/${site.id}/log/issues`,
  });
  save();
  send(res, 201, mapIssue(issue));
});
function issueFor(user, id) {
  const i = db.issues.find((x) => x.id === id);
  if (!i) return null;
  if (user.role === 'owner' && ownSite(user, i.site_id)) return i;
  if (user.role === 'guard' && i.user_id === user.id) return i;
  return null;
}
route('GET', '/api/sites/:id/issues', (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const list = db.issues.filter((i) => i.site_id === site.id).sort((a, b) => (a.status === b.status ? b.created - a.created : a.status === 'open' ? -1 : 1));
  send(res, 200, list.map(mapIssue));
});
route('POST', '/api/issues/:id/resolve', async (req, res, { user, p }) => {
  const i = issueFor(user, p.id);
  if (!i || user.role !== 'owner') return notFound(res);
  const body = await readJson(req, 4096);
  Object.assign(i, { status: 'resolved', resolved_by: user.id, resolved_at: Date.now(), resolve_note: str(body.note, 300) });
  save();
  send(res, 200, mapIssue(i));
});
route('GET', '/api/issues/:id/photo', (req, res, { user, p }) => {
  const i = issueFor(user, p.id);
  if (!i || !i.photo) return notFound(res);
  const file = path.join(PHOTOS, path.basename(i.photo));
  if (!fs.existsSync(file)) return notFound(res);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'image/jpeg', 'cache-control': 'private, no-store' });
  fs.createReadStream(file).pipe(res);
});

// ----- ยาม -----
route('POST', '/api/guards', async (req, res, { user }) => {
  if (user.role !== 'owner') return notFound(res);
  const body = await readJson(req, 4096);
  const phone = str(body.phone, 20).replace(/\D/g, '');
  const name = str(body.name, 60);
  const password = String(body.password || '');
  if (!/^0\d{8,9}$/.test(phone)) return fail(res, 400, 'PHONE_INVALID', 'เบอร์โทรไม่ถูกต้อง');
  if (!name) return fail(res, 400, 'NAME_REQUIRED', 'ใส่ชื่อยาม');
  if (password.length < 8) return fail(res, 400, 'PASSWORD_SHORT', 'รหัสผ่านอย่างน้อย 8 ตัว');
  if (db.users.some((u) => u.phone === phone)) return fail(res, 409, 'PHONE_TAKEN', 'เบอร์นี้มีบัญชีแล้ว');
  const g = { id: newId('usr'), phone, name, role: 'guard', owner_id: user.id, pw_hash: hashPassword(password) };
  db.users.push(g);
  if (body.site_id) {
    const site = ownSite(user, body.site_id);
    if (site) site.guard_ids.push(g.id);
  }
  save();
  send(res, 201, { id: g.id });
});
route('PUT', '/api/sites/:id/guards', async (req, res, { user, p }) => {
  const site = ownSite(user, p.id);
  if (!site) return notFound(res);
  const body = await readJson(req, 8192);
  const mine = new Set(db.users.filter((u) => u.role === 'guard' && u.owner_id === user.id).map((u) => u.id));
  site.guard_ids = (Array.isArray(body.guard_ids) ? body.guard_ids : []).filter((id) => mine.has(id));
  save();
  send(res, 200, mapSite(user, site));
});

route('POST', '/api/scan', async (req, res, { user }) => {
  if (user.role !== 'guard') return notFound(res);
  const body = await readJson(req, 4096);
  const r = judgeScan(user, body);
  const cp = db.checkpoints.find((c) => c.id === r.checkpoint_id);
  // ความคืบหน้าของโครงการ (เฉพาะสถานที่ที่ยามได้รับมอบหมาย)
  const site = db.sites.find((x) => x.id === r.site_id && x.guard_ids.includes(user.id));
  const sum = site ? siteSummary(site) : null;
  send(res, 200, {
    scan_id: r.id,
    site_name: site ? site.name : null,
    site_progress: sum ? { done: sum.done, todo: sum.todo } : null,
    result: r.result,
    reason: r.reason,
    reason_text: REASON_TH[r.reason] || null,
    checkpoint: r.checkpoint_name,
    place: cp ? placeLabel(cp) : null,
    site_id: r.site_id,
    distance_site: r.distance_site ?? null,
    distance_point: r.distance_point ?? null,
    point_radius: r.point_radius ?? null,
    accuracy: r.accuracy,
    at: new Date(r.at).toISOString(),
  });
});

// ---------- ไฟล์คงที่ ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};
const STATIC = [
  ['/vendor/leaflet/', path.join(ROOT, 'node_modules/leaflet/dist/')],
  ['/vendor/markercluster/', path.join(ROOT, 'node_modules/leaflet.markercluster/dist/')],
  ['/vendor/jsqr/', path.join(ROOT, 'node_modules/jsqr/dist/')],
  ['/vendor/qrcode/', path.join(ROOT, 'node_modules/qrcode-generator/')],
  ['/vendor/lucide/', path.join(ROOT, 'node_modules/lucide-static/icons/')],
  ['/vendor/sarabun/', path.join(ROOT, 'node_modules/@fontsource/sarabun/files/')],
  ['/uploads/', UPLOADS + path.sep],
  ['/', path.join(ROOT, 'public') + path.sep],
];
function serveStatic(req, res, pathname) {
  for (const [prefix, dir] of STATIC) {
    if (!pathname.startsWith(prefix)) continue;
    const rel = decodeURIComponent(pathname.slice(prefix.length)) || 'index.html';
    const file = path.normalize(path.join(dir, rel));
    if (!file.startsWith(dir)) break;
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, {
        'content-type': MIME[path.extname(file)] || 'application/octet-stream',
        'cache-control': prefix === '/' ? 'no-cache' : 'public, max-age=3600',
      });
      fs.createReadStream(file).pipe(res);
      return;
    }
  }
  res.writeHead(200, { 'content-type': MIME['.html'], 'cache-control': 'no-cache' });
  fs.createReadStream(path.join(ROOT, 'public/index.html')).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const { pathname } = url;
  if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);
  const r = routes.find((x) => x.method === req.method && x.re.test(pathname));
  if (!r) return notFound(res);
  const values = r.re.exec(pathname).slice(1);
  const p = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(values[i])]));
  const user = currentUser(req);
  if (!r.public && !user) return fail(res, 401, 'SIGNED_OUT', 'กรุณาเข้าสู่ระบบ');
  try {
    await r.handler(req, res, { user, p, q: url.searchParams });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) fail(res, e.status || 500, e.status === 413 ? 'TOO_LARGE' : 'SERVER_ERROR', e.status === 413 ? 'ไฟล์ใหญ่เกินไป' : 'เกิดข้อผิดพลาด');
  }
});
server.listen(PORT, () => console.log(`patrol-demo → http://localhost:${PORT}`));

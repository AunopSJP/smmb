// เว็บเทสแพ็กเกจจุดตรวจ · เจ้าของสถานที่ + ยาม · หน้าเดียว (hash router)
// ผัง: ผังรวม (floorId = null) หรือชั้นในอาคาร (floorId)
import { SiteMap, BoundaryMap, metersBetween, shownStatus, buildingProgress } from './map.js';
import { scheduleEditor, scheduleText } from './sched.js';
import { ic, loadIcons, GROUP_ICONS } from './icons.js';

/* global jsQR, qrcode */

// ---------- ตัวช่วย ----------
const app = document.getElementById('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const TZ = { timeZone: 'Asia/Bangkok' };
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false, ...TZ });
const fmtWhen = (iso) => {
  const d = new Date(iso);
  const same = d.toLocaleDateString('th-TH', TZ) === new Date().toLocaleDateString('th-TH', TZ);
  return same ? fmtTime(iso) : `${d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', ...TZ })} ${fmtTime(iso)}`;
};
const todayBkk = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const minsLeft = (iso) => Math.max(0, Math.round((new Date(iso) - Date.now()) / 60000));
const dotPlace = (p) => (p ? ` · ${esc(p)}` : ''); // "· อาคาร A" หรือว่าง
const placeDot = (p) => (p ? `${esc(p)} · ` : '');
const durText = (m) => (m >= 60 ? `${Math.floor(m / 60)} ชม. ${m % 60} นาที` : `${m} นาที`);

// ชื่อย่อในโค้ด → ชื่อไอคอน Lucide
const LUCIDE = {
  back: 'chevron-left', out: 'log-out', edit: 'pencil', print: 'printer', list: 'list-checks', qr: 'scan-qr-code',
  check: 'check', x: 'x', alert: 'triangle-alert', nav: 'navigation', plus: 'plus', target: 'locate-fixed',
  fit: 'maximize', pin: 'map-pin', bell: 'bell', camera: 'camera', building: 'building-2', download: 'download',
};
const icon = (n, size) => ic(LUCIDE[n] || n, size || 20);

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || 'เกิดข้อผิดพลาด');
    err.code = data.error?.code;
    err.status = res.status;
    if (err.code === 'SIGNED_OUT') {
      me = null;
      location.hash = '#/login';
    }
    throw err;
  }
  return data;
}

// ---------- แผ่นล่าง ----------
function sheet(html, onMount) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-back"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  const back = $('.sheet-back', root);
  const close = () => (root.innerHTML = '');
  back.addEventListener('click', (e) => {
    if (e.target === back || e.target.closest('[data-close]')) close();
  });
  onMount?.($('.sheet', root), close);
  $('input:not([type=file]), select, textarea', root)?.focus();
  return close;
}
function confirmSheet(title, text, okLabel, danger = false) {
  return new Promise((resolve) => {
    let done = false;
    sheet(
      `<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p>
       <div class="row" style="justify-content:flex-end;margin-top:16px">
         <button class="btn secondary" data-close>ยกเลิก</button>
         <button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(okLabel)}</button>
       </div>`,
      (el, c) => {
        $('[data-ok]', el).onclick = () => {
          done = true;
          c();
          resolve(true);
        };
      },
    );
    const obs = new MutationObserver(() => {
      if (!$('#sheet-root').innerHTML) {
        obs.disconnect();
        if (!done) resolve(false);
      }
    });
    obs.observe($('#sheet-root'), { childList: true });
  });
}

// ---------- ตำแหน่ง GPS ----------
// เฝ้าตำแหน่งเฉพาะตอนหน้าที่ใช้เปิดอยู่ · ส่งไปเซิร์ฟเวอร์เฉพาะตอนกดสแกน
class Locator {
  constructor(onUpdate) {
    this.fix = null;
    this.error = null;
    this.onUpdate = onUpdate;
    if (!('geolocation' in navigator)) {
      this.error = 'unsupported';
      return;
    }
    this.watch = navigator.geolocation.watchPosition(
      (p) => {
        this.fix = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy), t: Date.now() };
        this.error = null;
        this.onUpdate?.(this);
      },
      (e) => {
        this.error = e.code === 1 ? 'denied' : 'unavailable';
        this.onUpdate?.(this);
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  }
  fresh(maxAge = 15000) {
    return this.fix && Date.now() - this.fix.t < maxAge ? this.fix : null;
  }
  async get(ms = 8000) {
    const f = this.fresh();
    if (f) return f;
    const start = Date.now();
    while (Date.now() - start < ms) {
      await new Promise((r) => setTimeout(r, 250));
      if (this.fresh()) return this.fix;
      if (this.error === 'denied' || this.error === 'unsupported') break;
    }
    return this.fresh(60000);
  }
  stop() {
    if (this.watch != null) navigator.geolocation.clearWatch(this.watch);
  }
}

// ---------- router ----------
let me = null;
let cleanup = [];
const onLeave = (fn) => cleanup.push(fn);

async function render() {
  cleanup.forEach((fn) => {
    try {
      fn();
    } catch {}
  });
  cleanup = [];
  $('#sheet-root').innerHTML = '';
  const hash = location.hash.slice(1) || '/';
  const [pathPart, query = ''] = hash.split('?');
  const parts = pathPart.split('/').filter(Boolean);
  const qs = new URLSearchParams(query);

  if (parts[0] !== 'login') {
    try {
      me = await api('GET', '/api/me');
    } catch {
      location.hash = '#/login';
      return;
    }
  }
  try {
    if (parts[0] === 'login') return viewLogin();
    if (parts.length === 0) return viewHome();
    if (parts[0] === 'new') return viewNewSite();
    if (parts[0] === 'notifications') return viewNotifications();
    if (parts[0] === 'scan') return viewScan(parts[1]);
    if (parts[0] === 'site') {
      const id = parts[1];
      if (parts[2] === 'edit') return viewEdit(id, parts[3] || 'points', qs);
      if (parts[2] === 'print') return viewPrint(id);
      if (parts[2] === 'log') return viewLog(id, parts[3] || 'day', qs);
      return me.role === 'owner' ? viewOwnerSite(id, qs) : viewGuardSite(id, qs);
    }
    viewNotFound();
  } catch (e) {
    if (e.status === 404) return viewNotFound();
    app.innerHTML = `<main><div class="card"><h2>เกิดข้อผิดพลาด</h2><p class="muted">${esc(e.message)}</p><a class="btn secondary" href="#/">กลับหน้าแรก</a></div></main>`;
  }
}
window.addEventListener('hashchange', render);

function bellBtn() {
  if (me?.role !== 'owner') return '';
  return `<a class="icon-btn bell" href="#/notifications" aria-label="แจ้งเตือน ${me.unread} รายการใหม่">${icon('bell')}${me.unread ? `<span class="count">${me.unread > 99 ? '99+' : me.unread}</span>` : ''}</a>`;
}
/** อัปเดตตัวเลขบนกระดิ่งระหว่างที่หน้าเปิดอยู่ (เรียกจากรอบดึงข้อมูลของแต่ละหน้า) */
async function refreshBell() {
  if (me?.role !== 'owner') return;
  const fresh = await api('GET', '/api/me').catch(() => null);
  if (!fresh) return;
  me.unread = fresh.unread;
  const bell = $('.bell');
  if (!bell) return;
  bell.setAttribute('aria-label', `แจ้งเตือน ${me.unread} รายการใหม่`);
  let c = $('.count', bell);
  if (!me.unread) return c?.remove();
  if (!c) bell.insertAdjacentHTML('beforeend', '<span class="count"></span>');
  $('.count', bell).textContent = me.unread > 99 ? '99+' : me.unread;
}
function topBar({ title, sub, back, actions = '' }) {
  return `<header class="top">
    ${back ? `<a class="icon-btn" href="${back}" aria-label="กลับ">${icon('back')}</a>` : `<div class="brand-mark" style="inline-size:36px;block-size:36px;border-radius:10px;margin:0">${icon('pin')}</div>`}
    <div class="title"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>
    ${actions}${bellBtn()}
  </header>`;
}
const roleText = () => (me.role === 'owner' ? 'เจ้าของสถานที่' : 'ยาม');
function viewNotFound() {
  app.innerHTML = `${topBar({ title: 'ไม่พบหน้านี้', back: '#/' })}<main><div class="card"><p class="muted">หน้านี้ไม่มี หรือคุณไม่มีสิทธิ์ดู</p><a class="btn secondary" href="#/">กลับหน้าแรก</a></div></main>`;
}

// ---------- ล็อกอิน ----------
function viewLogin() {
  app.innerHTML = `
    <div class="auth">
      <div class="brand-mark">${icon('pin')}</div>
      <h1>จุดตรวจ</h1>
      <p class="muted" style="margin:4px 0 24px">เว็บทดสอบแพ็กเกจจุดตรวจ สำหรับเจ้าของสถานที่และยาม</p>
      <form class="card stack" id="f" novalidate>
        <label class="field"><span>เบอร์โทร</span><input class="input" name="phone" inputmode="tel" autocomplete="username" required></label>
        <label class="field"><span>รหัสผ่าน</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
        <div class="err" id="err"></div>
        <button class="btn block big">เข้าสู่ระบบ</button>
      </form>
      <p class="xs muted" style="margin-top:16px">เว็บนี้แยกจากระบบ SMMB จริง ข้อมูลเป็นตัวอย่างเพื่อทดสอบเท่านั้น</p>
    </div>`;
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api('POST', '/api/login', { phone: fd.get('phone'), password: fd.get('password') });
      location.hash = '#/';
    } catch (err) {
      $('#err').textContent = err.message;
    }
  };
}
async function logout() {
  await api('POST', '/api/logout');
  me = null;
  location.hash = '#/login';
}

// ---------- หน้าแรก: รายการสถานที่ ----------
async function viewHome() {
  const sites = await api('GET', '/api/sites');
  if (me.role === 'guard') return viewGuardHome(sites);
  app.innerHTML = `
    ${topBar({ title: me.name, sub: roleText(), actions: `<button class="icon-btn" id="out" aria-label="ออกจากระบบ">${icon('out')}</button>` })}
    <main class="stack">
      <div class="row"><h1>${me.role === 'owner' ? 'สถานที่ของฉัน' : 'สถานที่ที่ต้องตรวจ'}</h1><span class="spacer"></span>
        ${me.role === 'owner' ? `<a class="btn" href="#/new">${icon('plus')}เพิ่มสถานที่</a>` : ''}</div>
      ${sites.length ? `<div class="sites">${sites.map(siteCard).join('')}</div>` : `<div class="card"><p class="muted">${me.role === 'owner' ? 'ยังไม่มีสถานที่ กด "เพิ่มสถานที่" เพื่อเริ่ม' : 'ยังไม่มีสถานที่ที่ได้รับมอบหมาย ติดต่อเจ้าของสถานที่'}</p></div>`}
    </main>`;
  $('#out').onclick = logout;
  const t = setInterval(async () => {
    const fresh = await api('GET', '/api/sites').catch(() => null);
    if (fresh && $('.sites')) $('.sites').innerHTML = fresh.map(siteCard).join('');
    refreshBell();
  }, 10000);
  onLeave(() => clearInterval(t));
}
// ---------- ยาม: หน้าหลัก = ปุ่มสแกน + ความคืบหน้ารายโครงการ ----------
function viewGuardHome(sites) {
  app.innerHTML = `
    ${topBar({ title: me.name, sub: 'ยาม', actions: `<button class="icon-btn" id="out" aria-label="ออกจากระบบ">${icon('out')}</button>` })}
    <main class="stack g-home">
      <a class="scan-hero" href="#/scan">
        <span class="ring"><span>${ic('scan-qr-code', 50, 1.75)}</span></span>
        <b>แตะเพื่อสแกน QR</b>
        <small>สแกนจุดไหนก็ได้ ระบบรู้เองว่าเป็นจุดของโครงการไหน</small>
      </a>
      <h2 style="margin-top:22px">โครงการที่ต้องตรวจ</h2>
      <div class="stack" id="projs">${projCards(sites)}</div>
    </main>`;
  $('#out').onclick = logout;
  const t = setInterval(async () => {
    const fresh = await api('GET', '/api/sites').catch(() => null);
    if (fresh && $('#projs')) $('#projs').innerHTML = projCards(fresh);
  }, 10000);
  onLeave(() => clearInterval(t));
}
function projCards(sites) {
  if (!sites.length) return '<div class="card"><p class="muted">ยังไม่มีโครงการที่ได้รับมอบหมาย ติดต่อเจ้าของสถานที่</p></div>';
  return sites.map((s) => {
    const active = s.done + s.todo;
    const left = !active
      ? `<div class="left off">${ic('clock', 24)}<span>นอกรอบ</span></div>`
      : s.todo
        ? `<div class="left todo"><b>${s.todo}</b><span>จุดเหลือ</span></div>`
        : `<div class="left done">${ic('circle-check', 28)}<span>ครบแล้ว</span></div>`;
    const line = active
      ? `ตรวจแล้ว ${s.done}/${active} จุด${s.round_end ? ` · รอบนี้ถึง ${fmtTime(s.round_end)}` : ''}`
      : s.next_round ? `รอบหน้า ${fmtWhen(s.next_round)}` : 'ยังไม่มีรอบตรวจ';
    return `<a class="card proj" href="#/site/${s.id}">
      ${left}
      <div class="mid"><b>${esc(s.name)}</b><div class="small muted">${line}</div>
        ${active ? `<div class="bar" style="margin-top:8px"><i style="inline-size:${(s.done / active) * 100}%"></i></div>` : ''}</div>
      <span class="chev">${ic('chevron-right', 22)}</span>
    </a>`;
  }).join('');
}
function siteCard(s) {
  const active = s.done + s.todo;
  const pct = active ? Math.round((s.done / active) * 100) : 0;
  const kind = s.buildings ? `${s.buildings} อาคาร` : s.kind === 'image' ? 'ฟลอร์แปลน' : 'แผนที่';
  return `<a class="card site-card" href="#/site/${s.id}">
    <div class="row"><h2 style="flex:1">${esc(s.name)}</h2><span class="pill off">${kind}</span></div>
    <div class="stats">
      <div><b style="color:var(--todo)">${s.todo}</b><span>ยังไม่ตรวจ</span></div>
      <div><b style="color:var(--done)">${s.done}</b><span>ตรวจแล้ว</span></div>
      ${me.role === 'owner' ? `<div><b style="color:${s.open_issues ? 'var(--issue)' : 'inherit'}">${s.open_issues}</b><span>ปัญหาค้าง</span></div>
      <div><b style="color:${s.missed_24h ? 'var(--warn)' : 'inherit'}">${s.missed_24h}</b><span>พลาด 24 ชม.</span></div>` : ''}
    </div>
    <div class="bar" style="margin-top:12px" aria-label="ตรวจแล้ว ${pct}%"><i style="inline-size:${pct}%"></i></div>
    <div class="xs muted" style="margin-top:6px">${active ? `รอบนี้ตรวจแล้ว ${s.done}/${active} จุด` : 'ไม่อยู่ในรอบตรวจ'}${s.off ? ` · นอกรอบ ${s.off} จุด` : ''}</div>
  </a>`;
}

// ---------- แถบเลือกผัง (ผังรวม / อาคาร / ชั้น) ----------
function floorById(site, floorId) {
  for (const b of site.buildings) for (const f of b.floors) if (f.id === floorId) return { b, f };
  return null;
}
function planNav(site, floorId) {
  if (!site.buildings.length) return '';
  const cur = floorById(site, floorId);
  const outdoorTodo = site.checkpoints.filter((c) => !c.floor_id && c.status === 'todo').length;
  const chip = (label, pressed, data, n, cls = '') => `<button class="chip ${cls}" ${data} aria-pressed="${pressed}">${label}${n ? ` <span class="n">${n}</span>` : ''}</button>`;
  return `<div class="plan-nav">
    <div class="chips" role="group" aria-label="เลือกผัง">
      ${chip('ผังรวม', !cur, 'data-plan=""', outdoorTodo ? `เหลือ ${outdoorTodo}` : '')}
      ${site.buildings.map((b) => {
        const pr = buildingProgress(site, b);
        return chip(`${icon('building', 16)}${esc(b.name)}`, cur?.b.id === b.id, `data-building="${b.id}"`, pr.todo ? `เหลือ ${pr.todo}` : '');
      }).join('')}
    </div>
    ${cur && cur.b.floors.length > 1 ? `<div class="floor-tabs" role="group" aria-label="เลือกชั้น">${cur.b.floors.map((f) => {
      const n = site.checkpoints.filter((c) => c.floor_id === f.id && c.status === 'todo').length;
      return `<button data-plan="${f.id}" aria-pressed="${f.id === floorId}">${esc(f.name)}${n ? ` · ${n}` : ''}</button>`;
    }).join('')}</div>` : ''}
  </div>`;
}
/** แตะแถบเลือกผัง → floorId ใหม่ (null = ผังรวม) */
function bindPlanNav(root, site, onPlan) {
  root.onclick = (e) => {
    const b = e.target.closest('[data-plan],[data-building]');
    if (!b) return;
    if (b.dataset.building) {
      const bld = site.buildings.find((x) => x.id === b.dataset.building);
      onPlan(bld.floors[0]?.id || null);
    } else onPlan(b.dataset.plan || null);
  };
}
const planTitle = (site, floorId) => {
  const cur = floorById(site, floorId);
  if (!cur) return site.buildings.length ? 'ผังรวม' : '';
  return cur.b.floors.length > 1 ? `${cur.b.name} · ${cur.f.name}` : cur.b.name;
};

// ---------- ตัวกรอง (ใช้ทั้งเจ้าของและยาม) ----------
function filterBar(site, state) {
  const count = (fn) => site.checkpoints.filter(fn).length;
  const groupChip = (g) => `<button class="chip" data-g="${g.id}" aria-pressed="${!state.groups || state.groups.has(g.id)}" style="--c:${g.color}"><span class="dot"></span>${esc(g.name)} <span class="n">${count((c) => c.group_id === g.id)}</span></button>`;
  const st = (key, label) => `<button class="chip" data-s="${key}" aria-pressed="${state.status === key}">${label} <span class="n">${key === 'all' ? site.checkpoints.length : count((c) => c.status === key)}</span></button>`;
  return `
    <div class="chips" role="group" aria-label="กรองตามสถานะ">${st('all', 'ทั้งหมด')}${st('todo', 'ยังไม่ตรวจ')}${st('done', 'ตรวจแล้ว')}${site.checkpoints.some((c) => c.status === 'off') ? st('off', 'นอกรอบ') : ''}</div>
    ${site.groups.length > 1 ? `<div class="chips" role="group" aria-label="กรองตามประเภท" style="margin-top:8px">${site.groups.map(groupChip).join('')}</div>` : ''}`;
}
function bindFilter(root, site, state, apply) {
  root.onclick = (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    if (b.dataset.s) state.status = b.dataset.s;
    if (b.dataset.g) {
      const all = site().groups.map((g) => g.id);
      // แตะครั้งแรกตอนเลือกทั้งหมด = ดูประเภทนั้นอย่างเดียว
      if (!state.groups) state.groups = new Set([b.dataset.g]);
      else if (state.groups.has(b.dataset.g)) state.groups.delete(b.dataset.g);
      else state.groups.add(b.dataset.g);
      if (state.groups.size === 0 || state.groups.size === all.length) state.groups = null;
    }
    apply();
  };
}
const passFilter = (state) => (c) => (!state.groups || state.groups.has(c.group_id)) && (state.status === 'all' || c.status === state.status);

function statusPill(c) {
  const issue = c.open_issues ? ` <span class="pill issue">ปัญหา ${c.open_issues}</span>` : '';
  if (c.status === 'done') return `<span class="pill done">ตรวจแล้ว ${c.last ? fmtTime(c.last.at) : ''}</span>${issue}`;
  if (c.status === 'todo') return `<span class="pill todo">ยังไม่ตรวจ</span>${issue}`;
  return `<span class="pill off">นอกรอบ</span>${issue}`;
}
/** ไอคอนประเภท + จุดสถานะ (ใช้แทนเลขลำดับในรายการ) */
const tico = (g, st = '') => `<span class="tico ${st}" style="--g:${g?.color || '#5B6470'}">${ic(g?.icon || 'map-pin', 18)}${st && st !== 'off' ? '<i></i>' : ''}</span>`;
function cpRows(site, list) {
  const groups = Object.fromEntries(site.groups.map((g) => [g.id, g]));
  return list.map((c) => `<li><button class="item" data-id="${c.id}">
      ${tico(groups[c.group_id], shownStatus(c))}
      <span class="main"><b>${esc(c.name)}</b><span class="xs muted">${esc(groups[c.group_id]?.name)}${dotPlace(c.place)}${c.last ? ` · ${esc(c.last.by)}` : ''}${c.last?.flag ? ' · <span style="color:var(--warn)">เร็วผิดปกติ</span>' : ''}</span></span>
      <span style="text-align:end">${statusPill(c)}</span></button></li>`).join('');
}

/** ผัง + แถบเลือกผัง + ตัวกรอง ที่ใช้ร่วมกันในหน้าเจ้าของ/ยาม */
function sitePlanView(getSite, state, { onPick, onPlanChange, extraMapOpts = {} } = {}) {
  let map = null;
  const mount = () => {
    map?.destroy();
    const site = getSite();
    map = new SiteMap($('#map'), site, {
      floorId: state.plan,
      onPick: (c) => onPick(c.id),
      onBuilding: (b) => setPlan(b.floors[0]?.id || null),
      ...extraMapOpts,
    });
    map.setFilter(state.groups, state.status === 'all' ? null : new Set([state.status]));
    $('#plan-title').textContent = planTitle(site, state.plan);
    $('#plan').innerHTML = planNav(site, state.plan);
  };
  const setPlan = (floorId) => {
    state.plan = floorId;
    mount();
    onPlanChange?.(); // ทั้งจากแถบเลือกผังและจากแตะป้ายอาคารบนผัง
  };
  bindPlanNav($('#plan'), getSite(), setPlan);
  onLeave(() => map?.destroy());
  mount();
  return {
    get map() {
      return map;
    },
    setPlan,
    refresh() {
      const site = getSite();
      map.setSite(site);
      map.setFilter(state.groups, state.status === 'all' ? null : new Set([state.status]));
      $('#plan').innerHTML = planNav(site, state.plan);
    },
    /** ไปที่จุด: สลับผังให้ตรงกับจุดนั้นก่อน */
    focus(cid) {
      const cp = getSite().checkpoints.find((c) => c.id === cid);
      if (!cp) return;
      if ((cp.floor_id || null) !== (state.plan || null)) setPlan(cp.floor_id || null);
      map.select(cid);
    },
  };
}
const planBlock = () => `
  <div id="plan"></div>
  <div class="map-wrap">
    <div class="map" id="map"></div>
    <span id="plan-title" class="pill off" style="position:absolute;left:56px;top:12px;z-index:500;background:#fff"></span>
    <button class="btn secondary sm" id="fit" style="position:absolute;right:10px;bottom:10px;z-index:500">${icon('fit')}ดูทั้งผัง</button>
  </div>`;

// ---------- เจ้าของ: ภาพรวมสถานที่ ----------
async function viewOwnerSite(id, qs) {
  let site = await api('GET', `/api/sites/${id}`);
  const state = { status: 'all', groups: null, plan: qs.get('plan') || null };
  app.innerHTML = `
    ${topBar({
      title: site.name,
      sub: scheduleText(site.schedule),
      back: '#/',
      actions: `
        <a class="icon-btn" href="#/site/${id}/log" aria-label="สรุปและประวัติ">${icon('list')}</a>
        <a class="icon-btn" href="#/site/${id}/print" aria-label="พิมพ์ QR">${icon('print')}</a>
        <a class="icon-btn" href="#/site/${id}/edit" aria-label="แก้ไขสถานที่">${icon('edit')}</a>`,
    })}
    <main class="stack">
      <div class="card round-strip" id="round"></div>
      <div id="filters"></div>
      <div class="split">
        <div class="stack">${planBlock()}</div>
        <div class="side card flush"><ul class="list" id="list"></ul></div>
      </div>
    </main>`;

  const pick = (cid) => {
    pv.focus(cid);
    $$('#list .item').forEach((el) => el.setAttribute('aria-current', el.dataset.id === cid));
    $(`#list [data-id="${cid}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const pv = sitePlanView(() => site, state, { onPick: pick });
  $('#fit').onclick = () => pv.map.fit();

  const draw = () => {
    const s = site.summary;
    const active = s.done + s.todo;
    const issues = s.open_issues ? `<a class="pill issue" href="#/site/${id}/log/issues" style="text-decoration:none">ปัญหาค้าง ${s.open_issues} →</a>` : '';
    $('#round').innerHTML = site.round
      ? `<div><div class="xs muted">รอบนี้ ${fmtTime(site.round.start)}–${fmtTime(site.round.end)}</div><div class="big">${s.done}<span class="muted" style="font-size:var(--fs);font-weight:500">/${active} จุด</span></div></div>
         <div style="flex:1;min-width:160px"><div class="bar"><i style="inline-size:${active ? (s.done / active) * 100 : 0}%"></i></div>
         <div class="xs muted" style="margin-top:6px">เหลือเวลา ${durText(minsLeft(site.round.end))} · ยังไม่ตรวจ ${s.todo} จุด${s.missed_24h ? ` · พลาด 24 ชม. ${s.missed_24h} จุด` : ''}</div></div>${issues}`
      : `<div><b>ตอนนี้ไม่อยู่ในรอบตรวจ</b><div class="xs muted">${site.next_round ? `รอบหน้าเริ่ม ${fmtWhen(site.next_round)}` : ''}</div></div>${issues}`;
    $('#filters').innerHTML = filterBar(site, state);
    const shown = site.checkpoints.filter(passFilter(state));
    $('#list').innerHTML = shown.length ? cpRows(site, shown) : '<li class="item muted">ไม่มีจุดตรวจตามตัวกรองนี้</li>';
    pv.refresh();
  };
  $('#list').onclick = (e) => {
    const b = e.target.closest('.item[data-id]');
    if (b) pick(b.dataset.id);
  };
  bindFilter($('#filters'), () => site, state, draw);
  draw();
  if (!site.checkpoints.length) toast('ยังไม่มีจุดตรวจ — กดปุ่มแก้ไขเพื่อปักหมุด');

  const t = setInterval(async () => {
    const fresh = await api('GET', `/api/sites/${id}`).catch(() => null);
    if (!fresh) return;
    site = fresh;
    draw();
    refreshBell();
  }, 6000);
  onLeave(() => clearInterval(t));
}

// ---------- แจ้งเตือน ----------
async function viewNotifications() {
  const list = await api('GET', '/api/notifications');
  app.innerHTML = `
    ${topBar({ title: 'แจ้งเตือน', back: '#/' })}
    <main class="stack" style="max-width:720px">
      <div class="card flush">${list.length ? list.map((n) => `
        <a class="ntf ${n.read ? '' : 'unread'}" href="${esc(n.link || '#/')}">
          <div class="row" style="align-items:flex-start"><span class="num ${n.type === 'issue' ? 'issue' : 'todo'}" style="flex:none">${icon(n.type === 'issue' ? 'alert' : 'x', 15)}</span>
          <div style="flex:1;min-width:0"><b>${esc(n.title)}</b><div class="small muted">${esc(n.body)}</div><div class="xs muted">${fmtWhen(n.created_at)}</div></div></div>
        </a>`).join('') : '<p class="muted" style="padding:16px">ยังไม่มีแจ้งเตือน · ระบบจะแจ้งเมื่อรอบตรวจจบแล้วยังมีจุดพลาด หรือเมื่อยามแจ้งปัญหา</p>'}</div>
    </main>`;
  if (list.some((n) => !n.read)) {
    await api('POST', '/api/notifications/read');
    me.unread = 0;
    const b = $('.bell .count');
    if (b) b.remove();
  }
}

// ---------- เจ้าของ: สรุป / ปัญหา / ประวัติ ----------
const REASON = {
  OUT_OF_SITE: 'นอกขอบเขตสถานที่',
  OUT_OF_POINT: 'ไกลจากจุดตรวจ',
  GPS_WEAK: 'GPS ไม่แม่น',
  NO_LOCATION: 'ไม่ได้รับตำแหน่ง',
  BAD_QR: 'QR ไม่ใช่ของระบบ',
  OLD_QR: 'QR ใบเก่า (ถูกยกเลิก)',
  NOT_YOUR_SITE: 'ไม่ใช่สถานที่ของยาม',
  OUTSIDE_ROUND: 'นอกรอบตรวจ',
  REPEAT: 'สแกนซ้ำในรอบเดิม',
};
const resultPill = (r) => (r === 'pass' ? '<span class="pill done">ผ่าน</span>' : r === 'retry' ? '<span class="pill warn">ให้ลองใหม่</span>' : '<span class="pill todo">ไม่ผ่าน</span>');

async function viewLog(id, tab, qs) {
  const site = await api('GET', `/api/sites/${id}`);
  const TABS = [['day', 'สรุปรายวัน'], ['issues', `ปัญหา${site.summary.open_issues ? ` (${site.summary.open_issues})` : ''}`], ['rounds', 'รอบที่ผ่านมา'], ['scans', 'การสแกนทั้งหมด']];
  app.innerHTML = `
    ${topBar({ title: 'สรุปและประวัติ', sub: site.name, back: `#/site/${id}` })}
    <main class="stack">
      <nav class="tabs">${TABS.map(([k, l]) => `<a href="#/site/${id}/log/${k}" ${tab === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <div id="body"></div>
    </main>`;
  const body = $('#body');

  if (tab === 'day') {
    const date = qs.get('date') || todayBkk();
    const d = await api('GET', `/api/sites/${id}/daily?date=${date}`);
    const pct = d.expected ? Math.round((d.done / d.expected) * 100) : 0;
    body.innerHTML = `
      <div class="stack">
        <div class="row wrap day-actions">
          <label class="field" style="margin:0"><span class="sr">วันที่</span><input class="input" type="date" id="date" value="${date}" max="${todayBkk()}" style="min-block-size:40px"></label>
          <span class="spacer"></span>
          <a class="btn secondary sm" href="/api/sites/${id}/daily.csv?date=${date}" download>${icon('download')}ดาวน์โหลด CSV</a>
          <button class="btn secondary sm" id="printDay">${icon('print')}พิมพ์</button>
        </div>
        <h2>${esc(site.name)} · ${new Date(`${date}T00:00:00+07:00`).toLocaleDateString('th-TH', { dateStyle: 'long', ...TZ })}</h2>
        <div class="tiles">
          <div class="tile"><b>${pct}%</b><span>ตรวจครบตามรอบ (${d.done}/${d.expected})</span></div>
          <div class="tile"><b style="color:${d.missed ? 'var(--todo)' : 'inherit'}">${d.missed}</b><span>จุด-รอบที่พลาด</span></div>
          <div class="tile"><b style="color:${d.issues.length ? 'var(--issue)' : 'inherit'}">${d.issues.length}</b><span>ปัญหาที่แจ้งวันนี้</span></div>
          <div class="tile"><b>${d.scans_total}</b><span>การสแกน (ไม่ผ่าน ${d.scans_failed})</span></div>
        </div>
        <p class="xs muted">นับเฉพาะรอบที่เริ่มในวันนี้และจบแล้ว</p>
        <div class="card flush"><div style="padding:14px 16px 4px"><h3>ยามแต่ละคน</h3></div>
          ${d.guards.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ยาม</th><th>ผ่าน</th><th>ไม่ผ่าน</th><th>เร็วผิดปกติ</th></tr></thead><tbody>${d.guards.map((g) => `<tr><td>${esc(g.name)}</td><td>${g.pass}</td><td>${g.fail}</td><td>${g.flagged}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="padding:0 16px 16px">ยังไม่มีการสแกนวันนี้</p>'}
        </div>
        <div class="card flush"><div style="padding:14px 16px 4px"><h3>ปัญหาที่แจ้งวันนี้</h3></div>
          ${d.issues.length ? `<ul class="list">${d.issues.map((i) => `<li class="item" style="cursor:default"><span class="num ${i.status === 'open' ? 'issue' : 'done'}">${icon(i.status === 'open' ? 'alert' : 'check', 15)}</span><span class="main"><b>${esc(i.checkpoint)}</b><span class="xs muted">${placeDot(i.place)}${esc(i.by)} · ${fmtTime(i.created_at)}</span><div class="small" style="white-space:normal">${esc(i.note)}</div></span>${i.status === 'open' ? '<span class="pill issue">ยังไม่แก้</span>' : '<span class="pill done">แก้แล้ว</span>'}</li>`).join('')}</ul>` : '<p class="muted" style="padding:0 16px 16px">ไม่มี</p>'}
        </div>
        <div class="card flush"><div style="padding:14px 16px 4px"><h3>รอบที่มีจุดพลาด</h3></div>
          ${roundsList(d.rounds.filter((r) => r.missed.length))}
        </div>
      </div>`;
    $('#date').onchange = (e) => (location.hash = `#/site/${id}/log/day?date=${e.target.value}`);
    $('#printDay').onclick = () => window.print();
  }

  if (tab === 'issues') {
    const draw = async () => {
      const list = await api('GET', `/api/sites/${id}/issues`);
      body.innerHTML = list.length
        ? `<div class="stack" style="max-width:760px">${list.map((i) => `
          <div class="card issue-card ${i.status}">
            <div class="row" style="align-items:flex-start"><div style="flex:1;min-width:0"><b>${esc(i.checkpoint)}</b><div class="xs muted">${placeDot(i.place)}แจ้งโดย ${esc(i.by)} · ${fmtWhen(i.created_at)}</div></div>
              ${i.status === 'open' ? '<span class="pill issue">ยังไม่แก้</span>' : '<span class="pill done">แก้แล้ว</span>'}</div>
            <div>${esc(i.note)}</div>
            ${i.has_photo ? `<img src="/api/issues/${i.id}/photo" alt="รูปที่ยามถ่ายที่ ${esc(i.checkpoint)}" loading="lazy">` : ''}
            ${i.status === 'open'
              ? `<div class="row"><a class="btn ghost sm" href="#/site/${id}?plan=${''}" data-cp="${i.checkpoint_id}">${icon('pin')}ดูบนผัง</a><span class="spacer"></span><button class="btn sm" data-resolve="${i.id}">${icon('check')}แก้ไขแล้ว</button></div>`
              : `<div class="xs muted">ปิดโดย ${esc(i.resolved_by)} · ${fmtWhen(i.resolved_at)}${i.resolve_note ? ` · ${esc(i.resolve_note)}` : ''}</div>`}
          </div>`).join('')}</div>`
        : '<div class="card"><p class="muted">ยังไม่มีปัญหาที่ยามแจ้ง</p></div>';
    };
    body.onclick = async (e) => {
      const r = e.target.closest('[data-resolve]');
      const c = e.target.closest('[data-cp]');
      if (c) {
        e.preventDefault();
        const cp = site.checkpoints.find((x) => x.id === c.dataset.cp);
        location.hash = `#/site/${id}${cp?.floor_id ? `?plan=${cp.floor_id}` : ''}`;
      }
      if (!r) return;
      sheet(`<h2>ปิดปัญหา</h2><form class="stack" id="rf"><label class="field"><span>แก้อย่างไร (ไม่บังคับ)</span><input class="input" name="note" placeholder="เช่น ช่างซ่อมแล้ว"></label>
        <div class="row" style="justify-content:flex-end"><button type="button" class="btn secondary" data-close>ยกเลิก</button><button class="btn">${icon('check')}ปิดปัญหา</button></div></form>`, (el, close) => {
        $('#rf', el).onsubmit = async (ev) => {
          ev.preventDefault();
          await api('POST', `/api/issues/${r.dataset.resolve}/resolve`, { note: new FormData(ev.target).get('note') });
          close();
          toast('ปิดปัญหาแล้ว');
          draw();
        };
      });
    };
    draw();
  }

  if (tab === 'scans') {
    const logs = await api('GET', `/api/sites/${id}/logs`);
    body.innerHTML = `<p class="small muted">บันทึกทุกการสแกน รวมที่ไม่ผ่าน · ระยะคือระยะจากตำแหน่งยามตอนกดสแกน</p>
      <div class="card flush">${logs.length ? logs.map((l) => `
        <div class="log-row">
          <div class="small mono">${fmtTime(l.at)}</div>
          <div><b>${esc(l.checkpoint || 'ไม่ทราบจุด')}</b>${l.place ? ` <span class="place">${esc(l.place)}</span>` : ''}
            <div class="xs muted">${esc(l.guard)} · ${l.method === 'code' ? 'พิมพ์รหัส' : 'สแกน QR'}${l.accuracy != null ? ` · GPS ±${l.accuracy} ม.` : ''}${l.distance_site != null ? ` · ห่างกลางสถานที่ ${l.distance_site} ม.` : ''}${l.distance_point != null ? ` · ห่างจุด ${l.distance_point} ม.` : ''}</div>
            ${l.lat != null ? `<a class="xs" href="https://www.google.com/maps?q=${l.lat},${l.lng}" target="_blank" rel="noopener">ดูตำแหน่งที่สแกน</a>` : ''}
          </div>
          <div style="text-align:end">${resultPill(l.result)}
            ${l.reason ? `<div class="xs muted" style="margin-top:4px">${REASON[l.reason] || l.reason}</div>` : ''}
            ${l.flag ? '<div class="xs" style="color:var(--warn);margin-top:4px">เร็วผิดปกติ</div>' : ''}
            ${l.issue_id ? '<div class="xs" style="color:var(--issue);margin-top:4px">แจ้งปัญหา</div>' : ''}</div>
        </div>`).join('') : '<p class="muted" style="padding:16px">ยังไม่มีการสแกน</p>'}</div>`;
  }

  if (tab === 'rounds') {
    const rounds = await api('GET', `/api/sites/${id}/history`);
    body.innerHTML = `<p class="small muted">รอบที่จบแล้วใน 24 ชั่วโมงล่าสุด · จุดที่หมดรอบแล้วไม่มีใครสแกน = พลาด</p><div class="card flush">${roundsList(rounds)}</div>`;
  }
}
function roundsList(rounds) {
  if (!rounds.length) return '<p class="muted" style="padding:0 16px 16px">ไม่มี</p>';
  return `<ul class="list">${rounds.map((r) => `
    <li><div class="item" style="cursor:default;align-items:flex-start">
      <span class="num ${r.missed.length ? 'todo' : 'done'}">${r.missed.length ? r.missed.length : icon('check', 16)}</span>
      <span class="main"><b>${fmtWhen(r.start)}–${fmtTime(r.end)}</b>
        <span class="xs muted">ตรวจ ${r.done}/${r.total} จุด</span>
        ${r.missed.length ? `<div class="xs" style="color:var(--todo);white-space:normal">พลาด: ${r.missed.map(esc).join(', ')}</div>` : ''}</span>
      ${r.missed.length ? `<span class="pill todo">พลาด ${r.missed.length}</span>` : '<span class="pill done">ครบ</span>'}
    </div></li>`).join('')}</ul>`;
}

// ---------- เจ้าของ: พิมพ์ QR ----------
async function viewPrint(id) {
  const data = await api('GET', `/api/sites/${id}/qr`);
  app.innerHTML = `
    ${topBar({ title: 'พิมพ์ QR จุดตรวจ', sub: data.site, back: `#/site/${id}` })}
    <main class="stack">
      <div class="card no-print stack">
        <p class="small">พิมพ์บนกระดาษ A4 ได้หน้าละ 9 ใบ ตัดตามเส้นประ แล้วติดที่จุดตรวจแต่ละจุด ใต้ QR มีรหัสให้ยามพิมพ์แทน ใช้ตอนที่กล้องอ่าน QR ไม่ได้</p>
        <div class="row wrap">
          <button class="btn" id="print">${icon('print')}พิมพ์</button>
          <button class="btn danger" id="reissue">พิมพ์ใหม่ทั้งหมด (ยกเลิกใบเก่า)</button>
        </div>
        <p class="xs muted">กด "พิมพ์ใหม่ทั้งหมด" เมื่อสงสัยว่ามีคนถ่ายรูป QR ไป ใบที่ติดอยู่ตอนนี้จะสแกนไม่ผ่านทันที ต้องติดใบใหม่ให้ครบทุกจุด</p>
      </div>
      <div class="qr-sheet">${data.items.map((c, i) => `
        <div class="qr-card">
          <div class="xs muted">${esc(data.site)}</div>
          <h3 style="margin:2px 0 0">${i + 1}. ${esc(c.name)}</h3>
          <div class="xs muted" style="margin-bottom:6px">${esc(c.place)}</div>
          <div class="qr">${qrSvg(c.qr)}</div>
          <div class="code mono">${esc(c.code)}</div>
          <div class="grp" style="--c:${c.color}"><i></i>${esc(c.group)} · ใบที่ ${c.qr_ver}</div>
        </div>`).join('')}</div>
    </main>`;
  $('#print').onclick = () => window.print();
  $('#reissue').onclick = async () => {
    if (!(await confirmSheet('พิมพ์ QR ใหม่ทั้งหมด?', 'QR ทุกใบที่ติดอยู่ตอนนี้จะสแกนไม่ผ่านทันที ต้องพิมพ์และติดใบใหม่ให้ครบทุกจุด', 'ยกเลิกใบเก่าและพิมพ์ใหม่', true))) return;
    await api('POST', `/api/sites/${id}/reissue-all`);
    toast('ออก QR ใหม่แล้ว');
    render();
  };
}
function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

// ---------- เจ้าของ: เพิ่มสถานที่ (ทีละขั้น) ----------
function viewNewSite() {
  const draft = { name: '', kind: 'map', map_style: 'satellite', boundary: { lat: 13.7563, lng: 100.5018, radius: 150 } };
  let step = 1;
  let bmap = null;
  onLeave(() => bmap?.destroy());

  const draw = () => {
    bmap?.destroy();
    bmap = null;
    app.innerHTML = `
      ${topBar({ title: 'เพิ่มสถานที่', sub: `ขั้นที่ ${step} จาก 2`, back: '#/' })}
      <main class="stack" style="max-width:640px">
        ${step === 1 ? `
          <div class="card stack">
            <label class="field"><span>ชื่อสถานที่</span><input class="input" id="name" value="${esc(draft.name)}" placeholder="เช่น คลังสินค้าบางนา"></label>
            <div>
              <h3 style="margin-bottom:8px">ผังรวม</h3>
              <div class="kind-cards">
                <button type="button" class="kind-card" data-kind="image" aria-pressed="${draft.kind === 'image'}">${icon('fit')}<b>ภาพผัง</b><span class="xs muted">ภาพมุมบนของทั้งพื้นที่ เช่น ผังนิคม ผังโกดัง</span></button>
                <button type="button" class="kind-card" data-kind="map" aria-pressed="${draft.kind === 'map'}">${icon('pin')}<b>แผนที่จริง</b><span class="xs muted">สนามกอล์ฟ หมู่บ้าน กลางแจ้ง · ใช้ GPS นำทางได้</span></button>
              </div>
              <p class="xs muted" style="margin-top:8px">เพิ่มอาคารและชั้น (แต่ละชั้นมีฟลอร์แปลนของตัวเอง) ได้ทีหลังในหน้าแก้ไข</p>
            </div>
            <div class="err" id="err"></div>
            <button class="btn block big" id="next">ถัดไป</button>
          </div>` : `
          <div class="card stack">
            <h2>ขอบเขตสถานที่</h2>
            <p class="small muted">ยามต้องอยู่ในวงนี้จึงจะสแกนผ่าน แตะบนแผนที่หรือลากหมุดเพื่อย้ายจุดกลาง</p>
            <div class="map" id="bmap" style="block-size:46vh"></div>
            <div class="row wrap"><button class="btn secondary" id="here">${icon('target')}ใช้ตำแหน่งปัจจุบัน</button></div>
            <label class="field"><span>รัศมี <b id="rv">${draft.boundary.radius}</b> เมตร</span>
              <input type="range" id="radius" min="30" max="2000" step="10" value="${draft.boundary.radius}" style="inline-size:100%"></label>
            ${draft.kind === 'image' ? '<p class="notice">สร้างแล้วจะพาไปอัปโหลดภาพผังรวม แล้วค่อยปักจุดตรวจ</p>' : ''}
            <div class="err" id="err"></div>
            <div class="row"><button class="btn secondary" id="prev">ย้อนกลับ</button><span class="spacer"></span><button class="btn" id="create">สร้างสถานที่</button></div>
          </div>`}
      </main>`;

    if (step === 1) {
      $('.kind-cards').onclick = (e) => {
        const b = e.target.closest('[data-kind]');
        if (!b) return;
        draft.kind = b.dataset.kind;
        $$('.kind-card').forEach((x) => x.setAttribute('aria-pressed', x === b));
      };
      $('#name').oninput = (e) => (draft.name = e.target.value);
      $('#next').onclick = () => {
        if (!draft.name.trim()) {
          $('#err').textContent = 'ใส่ชื่อสถานที่';
          return;
        }
        step = 2;
        draw();
        navigator.geolocation?.getCurrentPosition((p) => {
          bmap?.set({ lat: p.coords.latitude, lng: p.coords.longitude });
          bmap?.recenter();
        }, () => {}, { enableHighAccuracy: true, timeout: 8000 });
      };
    } else {
      bmap = new BoundaryMap($('#bmap'), draft.boundary, 'satellite', (b) => (draft.boundary = b));
      $('#radius').oninput = (e) => {
        $('#rv').textContent = e.target.value;
        bmap.set(null, Number(e.target.value));
      };
      $('#here').onclick = () => {
        navigator.geolocation.getCurrentPosition(
          (p) => {
            bmap.set({ lat: p.coords.latitude, lng: p.coords.longitude });
            bmap.recenter();
          },
          () => toast('หาตำแหน่งไม่ได้ ตรวจว่าอนุญาตตำแหน่งให้เบราว์เซอร์แล้ว'),
          { enableHighAccuracy: true, timeout: 10000 },
        );
      };
      $('#prev').onclick = () => {
        step = 1;
        draw();
      };
      $('#create').onclick = async () => {
        try {
          const r = await api('POST', '/api/sites', draft);
          location.hash = draft.kind === 'image' ? `#/site/${r.id}/edit/plan` : `#/site/${r.id}/edit/points`;
        } catch (err) {
          $('#err').textContent = err.message;
        }
      };
    }
  };
  draw();
}

// ---------- ภาพ: อ่านไฟล์ → data URL (+ขนาด) ----------
async function readImage(file, { maxSide = 0, quality = 0.7 } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || 1600;
    let h = img.naturalHeight || 1000;
    if (!maxSide || file.type === 'image/svg+xml') {
      const data = await new Promise((r) => {
        const fr = new FileReader();
        fr.onload = () => r(fr.result);
        fr.readAsDataURL(file);
      });
      return { data, w, h };
    }
    // ย่อรูปบนเครื่องก่อนส่ง (รูปปัญหา)
    const s = Math.min(1, maxSide / Math.max(w, h));
    w = Math.round(w * s);
    h = Math.round(h * s);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return { data: c.toDataURL('image/jpeg', quality), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- เจ้าของ: แก้ไขสถานที่ ----------
const PALETTE = ['#9A2F36', '#2F5D8A', '#2E7D4F', '#7A5B1E', '#6A4C93', '#B5542B', '#1F7A7A', '#5B6470'];
const TEMPLATES = [['warehouse', 'ผังโกดังตัวอย่าง'], ['office', 'ผังสำนักงานตัวอย่าง']];
async function viewEdit(id, tab, qs) {
  let site = await api('GET', `/api/sites/${id}`);
  const TABS = [['points', 'จุดตรวจ'], ['buildings', 'อาคาร'], ['groups', 'ประเภท'], ['rounds', 'รอบตรวจ'], ['area', 'ขอบเขต'], ['guards', 'ยาม'], ['plan', 'ผังรวม']];
  app.innerHTML = `
    ${topBar({ title: `แก้ไข: ${site.name}`, sub: 'เปลี่ยนแล้วบันทึกทันที', back: `#/site/${id}` })}
    <main class="stack">
      <nav class="tabs">${TABS.map(([k, l]) => `<a href="#/site/${id}/edit/${k}" ${k === tab ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
      <div id="body"></div>
    </main>`;
  const body = $('#body');
  const reload = async () => (site = await api('GET', `/api/sites/${id}`));

  if (tab === 'points') {
    if (site.kind === 'image' && !site.image) {
      body.innerHTML = `<div class="card"><p>ยังไม่มีภาพผังรวม</p><a class="btn" href="#/site/${id}/edit/plan">อัปโหลดภาพ</a></div>`;
      return;
    }
    const state = { status: 'all', groups: null, plan: qs.get('plan') || null };
    body.innerHTML = `
      <div class="split">
        <div class="stack">
          <p class="small muted">แตะบนผังเพื่อเพิ่มจุดตรวจ · ลากหมุดเพื่อย้าย · แตะหมุดเพื่อแก้ไข${site.buildings.length ? ' · บนผังรวมลากป้ายอาคารไปวางตรงตัวอาคารได้' : ''}</p>
          ${planBlock()}
        </div>
        <div class="side card flush"><ul class="list" id="list"></ul></div>
      </div>`;
    const pv = sitePlanView(() => site, state, {
      onPick: (cid) => pointSheet(site.checkpoints.find((c) => c.id === cid)),
      onPlanChange: () => drawList(),
      extraMapOpts: {
        editable: true,
        cluster: false,
        showPointRadius: true,
        onTap: (pos) => pointSheet(null, pos),
        onMove: async (c, pos) => {
          site = await api('PATCH', `/api/checkpoints/${c.id}`, pos);
          pv.refresh();
          toast('ย้ายจุดแล้ว');
        },
        onMoveBuilding: async (b, pos) => {
          site = await api('PATCH', `/api/buildings/${b.id}`, pos);
          pv.refresh();
          toast('ย้ายป้ายอาคารแล้ว');
        },
      },
    });
    $('#fit').onclick = () => pv.map.fit();
    const drawList = () => {
      const here = site.checkpoints.filter((c) => (c.floor_id || null) === (state.plan || null));
      const groups = Object.fromEntries(site.groups.map((g) => [g.id, g]));
      $('#list').innerHTML = `<li style="padding:12px 16px"><b>${esc(planTitle(site, state.plan) || 'จุดตรวจ')}</b> <span class="muted small">${here.length} จุด</span></li>` + (here.length
        ? here.map((c) => `<li><button class="item" data-id="${c.id}">${tico(groups[c.group_id])}<span class="main"><b>${esc(c.name)}</b><span class="xs muted">${esc(groups[c.group_id]?.name)}${c.radius_m ? ` · รัศมี ${c.radius_m} ม.` : ''}</span></span></button></li>`).join('')
        : '<li class="item muted">ยังไม่มีจุดตรวจบนผังนี้ แตะบนผังเพื่อเพิ่ม</li>');
    };
    const origRefresh = pv.refresh;
    pv.refresh = () => {
      origRefresh();
      drawList();
    };
    $('#list').onclick = (e) => {
      const b = e.target.closest('[data-id]');
      if (!b) return;
      const c = site.checkpoints.find((x) => x.id === b.dataset.id);
      pv.map.select(c.id);
      pointSheet(c);
    };
    drawList();

    const pointSheet = (cp, pos) => {
      const isNew = !cp;
      const outdoor = isNew ? !pos.floor_id : !cp.floor_id;
      const showRadius = site.kind === 'map' && site.point_radius.enabled && outdoor;
      sheet(`
        <h2>${isNew ? 'เพิ่มจุดตรวจ' : 'แก้ไขจุดตรวจ'}</h2>
        <p class="xs muted" style="margin-top:-6px">${esc(isNew ? planTitle(site, pos.floor_id || null) || 'ผังรวม' : cp.place)}</p>
        <form class="stack" id="pf">
          <label class="field"><span>ชื่อจุด</span><input class="input" name="name" value="${esc(cp?.name || '')}" placeholder="เช่น ประตูหลัง"></label>
          <label class="field"><span>ประเภท</span><select class="input" name="group_id">${site.groups.map((g) => `<option value="${g.id}" ${cp?.group_id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
          <details class="more"><summary>ตั้งค่าเพิ่มเติม</summary>
            <div class="stack" style="margin-top:8px">
              <label class="field"><span>หมายเหตุถึงยาม</span><input class="input" name="note" value="${esc(cp?.note || '')}" placeholder="เช่น ตรวจกุญแจประตูด้วย"></label>
              ${showRadius ? `<label class="field"><span>รัศมีจุดนี้ (เมตร) · เว้นว่าง = ใช้ค่ากลาง ${site.point_radius.default_m} ม.</span><input class="input" name="radius_m" type="number" min="5" max="500" value="${cp?.radius_m ?? ''}"></label>` : ''}
              ${isNew ? '' : '<button type="button" class="btn secondary" id="reissue">พิมพ์ QR จุดนี้ใหม่ (ยกเลิกใบเก่า)</button>'}
            </div>
          </details>
          <div class="row">${isNew ? '' : '<button type="button" class="btn danger" id="del">ลบจุด</button>'}<span class="spacer"></span>
            <button type="button" class="btn secondary" data-close>ยกเลิก</button><button class="btn">บันทึก</button></div>
        </form>`, (el, close) => {
        $('#pf', el).onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const data = { name: fd.get('name'), group_id: fd.get('group_id'), note: fd.get('note') || '' };
          if (showRadius) data.radius_m = fd.get('radius_m') ? Number(fd.get('radius_m')) : null;
          site = isNew ? await api('POST', `/api/sites/${id}/checkpoints`, { ...data, ...pos }) : await api('PATCH', `/api/checkpoints/${cp.id}`, data);
          pv.refresh();
          close();
          toast(isNew ? 'เพิ่มจุดตรวจแล้ว' : 'บันทึกแล้ว');
        };
        $('#del', el)?.addEventListener('click', async () => {
          site = await api('DELETE', `/api/checkpoints/${cp.id}`);
          pv.refresh();
          close();
          toast('ลบจุดแล้ว');
        });
        $('#reissue', el)?.addEventListener('click', async () => {
          await api('POST', `/api/checkpoints/${cp.id}/reissue`);
          toast('ออก QR ใหม่แล้ว · ใบเก่าใช้ไม่ได้ ไปที่หน้าพิมพ์ QR');
        });
      });
    };
  }

  if (tab === 'buildings') {
    const draw = () => {
      body.innerHTML = `
        <div class="stack" style="max-width:760px">
          <p class="small muted">อาคารแต่ละหลังมีได้หลายชั้น แต่ละชั้นมีภาพฟลอร์แปลนของตัวเอง ป้ายอาคารบนผังรวมลากย้ายได้ที่แท็บ "จุดตรวจ"</p>
          ${site.buildings.map((b) => `
            <div class="card stack" data-bid="${b.id}">
              <div class="row"><span style="color:var(--muted)">${icon('building')}</span><input class="input" data-bname value="${esc(b.name)}" aria-label="ชื่ออาคาร" style="flex:1">
                <button class="btn danger sm" data-del-b>ลบอาคาร</button></div>
              ${b.floors.map((f) => `
                <div class="row wrap" data-fid="${f.id}" style="border-top:1px solid var(--line);padding-top:10px">
                  <img src="${esc(f.image.url)}" alt="" style="inline-size:72px;block-size:45px;object-fit:cover;border-radius:6px;border:1px solid var(--line)">
                  <input class="input" data-fname value="${esc(f.name)}" aria-label="ชื่อชั้น" style="flex:1;min-width:100px">
                  <span class="xs muted">${site.checkpoints.filter((c) => c.floor_id === f.id).length} จุด</span>
                  <label class="btn secondary sm" style="cursor:pointer">อัปโหลดภาพ<input type="file" data-fimg accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden></label>
                  <a class="btn ghost sm" href="#/site/${id}/edit/points?plan=${f.id}">ปักจุด</a>
                  <button class="btn ghost sm" data-del-f ${b.floors.length < 2 ? 'disabled' : ''} aria-label="ลบชั้น ${esc(f.name)}">${icon('x')}</button>
                </div>`).join('')}
              <form class="row wrap" data-add-floor style="border-top:1px solid var(--line);padding-top:10px">
                <input class="input" name="name" placeholder="ชั้นใหม่ เช่น ชั้น ${b.floors.length + 1}" style="flex:1;min-width:120px">
                <select class="input" name="template" style="inline-size:auto">${TEMPLATES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
                <button class="btn secondary sm">${icon('plus')}เพิ่มชั้น</button>
              </form>
            </div>`).join('')}
          <form class="card row" id="addB"><input class="input" name="name" placeholder="ชื่ออาคารใหม่ เช่น โกดัง D" style="flex:1"><button class="btn">${icon('plus')}เพิ่มอาคาร</button></form>
        </div>`;
    };
    body.onclick = async (e) => {
      const card = e.target.closest('[data-bid]');
      if (!card) return;
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.hasAttribute('data-del-b')) {
          if (!(await confirmSheet('ลบอาคารนี้?', 'ทุกชั้นและจุดตรวจในอาคารนี้จะถูกลบ ประวัติการสแกนยังเก็บไว้', 'ลบอาคาร', true))) return;
          site = await api('DELETE', `/api/buildings/${card.dataset.bid}`);
          draw();
        } else if (b.hasAttribute('data-del-f')) {
          const fid = b.closest('[data-fid]').dataset.fid;
          if (!(await confirmSheet('ลบชั้นนี้?', 'จุดตรวจบนชั้นนี้จะถูกลบ', 'ลบชั้น', true))) return;
          site = await api('DELETE', `/api/floors/${fid}`);
          draw();
        }
      } catch (err) {
        toast(err.message);
      }
    };
    body.onchange = async (e) => {
      const t = e.target;
      try {
        if (t.hasAttribute('data-bname')) site = await api('PATCH', `/api/buildings/${t.closest('[data-bid]').dataset.bid}`, { name: t.value });
        else if (t.hasAttribute('data-fname')) site = await api('PATCH', `/api/floors/${t.closest('[data-fid]').dataset.fid}`, { name: t.value });
        else if (t.hasAttribute('data-fimg')) {
          const f = t.files[0];
          if (!f) return;
          if (f.size > 8 * 1024 * 1024) return toast('ไฟล์ใหญ่เกิน 8 MB');
          const img = await readImage(f);
          site = await api('PATCH', `/api/floors/${t.closest('[data-fid]').dataset.fid}`, { data_url: img.data, w: img.w, h: img.h });
          draw();
        } else return;
        toast('บันทึกแล้ว');
      } catch (err) {
        toast(err.message);
      }
    };
    body.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        if (e.target.id === 'addB') {
          site = await api('POST', `/api/sites/${id}/buildings`, { name: fd.get('name') });
          toast('เพิ่มอาคารแล้ว · ไปลากป้ายอาคารให้ตรงตำแหน่งที่แท็บ "จุดตรวจ"');
        } else if (e.target.hasAttribute('data-add-floor')) {
          site = await api('POST', `/api/buildings/${e.target.closest('[data-bid]').dataset.bid}/floors`, { name: fd.get('name'), template: fd.get('template') });
          toast('เพิ่มชั้นแล้ว');
        }
        draw();
      } catch (err) {
        toast(err.message);
      }
    };
    draw();
  }

  if (tab === 'groups') {
    const draw = () => {
      body.innerHTML = `
        <div class="stack" style="max-width:720px">
          <p class="small muted">ประเภท = หมวดของจุดตรวจ ใช้ข้ามอาคารได้ (เช่น ประตู ตู้ไฟ ห้องเย็น) · เลือกสีและไอคอนที่แสดงบนหมุด · ใช้กรองหมุดบนผัง และตั้งรอบตรวจแยกได้</p>
          ${site.groups.map((g) => `
            <div class="card stack" data-gid="${g.id}">
              <div class="row"><input class="input" data-name value="${esc(g.name)}" aria-label="ชื่อประเภท" style="flex:1">
                <button class="btn danger sm" data-del ${site.groups.length < 2 ? 'disabled' : ''}>ลบ</button></div>
              <div class="swatches">${PALETTE.map((c) => `<button data-color="${c}" style="--c:${c}" aria-pressed="${c === g.color}" aria-label="สี ${c}"></button>`).join('')}</div>
              <div class="icon-pick" style="--g:${g.color}" role="group" aria-label="ไอคอนบนหมุด">${GROUP_ICONS.map((n) => `<button data-icon="${n}" aria-pressed="${n === g.icon}" aria-label="ไอคอน ${n}" title="${n}">${ic(n, 20)}</button>`).join('')}</div>
              <div class="small">${site.checkpoints.filter((c) => c.group_id === g.id).length} จุด · รอบตรวจ: ${g.schedule ? esc(scheduleText(g.schedule)) : 'ใช้รอบของสถานที่'}</div>
              <details class="more"><summary>${g.schedule ? 'แก้รอบตรวจของประเภทนี้' : 'ตั้งรอบตรวจแยกสำหรับประเภทนี้'}</summary>
                <div data-sched style="margin-top:10px"></div>
                <div class="row" style="margin-top:12px">${g.schedule ? '<button class="btn secondary sm" data-unsched>กลับไปใช้รอบของสถานที่</button>' : ''}<span class="spacer"></span><button class="btn sm" data-save-sched>บันทึกรอบตรวจ</button></div>
              </details>
            </div>`).join('')}
          <form class="card row" id="add"><input class="input" name="name" placeholder="ประเภทใหม่ เช่น กล้องวงจรปิด" style="flex:1"><button class="btn">${icon('plus')}เพิ่มประเภท</button></form>
        </div>`;
      const editors = {};
      for (const g of site.groups) editors[g.id] = scheduleEditor($(`[data-gid="${g.id}"] [data-sched]`), g.schedule || site.schedule);
      body.onclick = async (e) => {
        const card = e.target.closest('[data-gid]');
        if (!card) return;
        const gid = card.dataset.gid;
        const b = e.target.closest('button');
        if (!b) return;
        try {
          if (b.dataset.color) site = await api('PATCH', `/api/groups/${gid}`, { color: b.dataset.color });
          else if (b.dataset.icon) site = await api('PATCH', `/api/groups/${gid}`, { icon: b.dataset.icon });
          else if (b.hasAttribute('data-del')) {
            if (!(await confirmSheet('ลบประเภทนี้?', 'จุดตรวจในประเภทนี้จะย้ายไปอยู่ประเภทอื่น', 'ลบประเภท', true))) return;
            site = await api('DELETE', `/api/groups/${gid}`);
          } else if (b.hasAttribute('data-save-sched')) {
            const s = editors[gid].get();
            if (!s) return toast('เลือกวันอย่างน้อยหนึ่งวัน');
            site = await api('PATCH', `/api/groups/${gid}`, { schedule: s });
            toast('บันทึกรอบตรวจของประเภทแล้ว');
          } else if (b.hasAttribute('data-unsched')) {
            site = await api('PATCH', `/api/groups/${gid}`, { schedule: null });
          } else return;
          draw();
        } catch (err) {
          toast(err.message);
        }
      };
      body.onchange = async (e) => {
        if (!e.target.hasAttribute('data-name')) return;
        site = await api('PATCH', `/api/groups/${e.target.closest('[data-gid]').dataset.gid}`, { name: e.target.value });
        toast('เปลี่ยนชื่อแล้ว');
      };
      $('#add').onsubmit = async (e) => {
        e.preventDefault();
        try {
          site = await api('POST', `/api/sites/${id}/groups`, { name: new FormData(e.target).get('name'), color: PALETTE[site.groups.length % PALETTE.length] });
          draw();
        } catch (err) {
          toast(err.message);
        }
      };
    };
    draw();
  }

  if (tab === 'rounds') {
    body.innerHTML = `
      <div class="card stack" style="max-width:640px">
        <h2>รอบตรวจของสถานที่</h2>
        <p class="small muted">เริ่มรอบใหม่ หมุดทุกจุดกลับเป็นสีแดง จุดที่หมดรอบแล้วไม่มีใครตรวจ บันทึกว่าพลาดและแจ้งเตือนเจ้าของ · ประเภทที่ตั้งรอบเองใช้รอบของประเภทแทน (แท็บ "ประเภท")</p>
        <div id="sched"></div>
        <button class="btn block" id="save">บันทึกรอบตรวจ</button>
      </div>`;
    const ed = scheduleEditor($('#sched'), site.schedule);
    $('#save').onclick = async () => {
      const s = ed.get();
      if (!s) return toast('เลือกวันอย่างน้อยหนึ่งวัน');
      try {
        site = await api('PATCH', `/api/sites/${id}`, { schedule: s });
        toast('บันทึกแล้ว');
      } catch (err) {
        toast(err.message);
      }
    };
  }

  if (tab === 'area') {
    let b = { ...site.boundary };
    body.innerHTML = `
      <div class="stack" style="max-width:820px">
        <div class="card stack">
          <h2>ขอบเขตสถานที่</h2>
          <p class="small muted">ชั้นที่ 1 ของการเช็กตำแหน่ง ยามต้องอยู่ในวงนี้ตอนกดสแกน ใช้กับทุกจุด รวมจุดในอาคาร</p>
          <div class="map" id="bmap" style="block-size:44vh"></div>
          <label class="field"><span>รัศมี <b id="rv">${b.radius}</b> เมตร</span><input type="range" id="radius" min="30" max="2000" step="10" value="${b.radius}" style="inline-size:100%"></label>
          <div class="row wrap"><button class="btn" id="saveb">บันทึกขอบเขต</button><span class="spacer"></span>
            <button class="btn secondary" id="move">${icon('target')}ย้ายทั้งสถานที่มาที่ตำแหน่งฉัน</button></div>
          <p class="xs muted">"ย้ายทั้งสถานที่" ใช้ตอนทดสอบ: ขอบเขตและหมุดบนแผนที่จริงเลื่อนตามมาที่ตำแหน่งของท่าน จะได้ลองสแกนผ่านได้ · กดจากมือถือ เพราะตำแหน่งที่คอมหาได้อาจคลาดหลายร้อยเมตร</p>
        </div>
        ${site.kind === 'map' ? `
        <div class="card stack">
          <h2>รัศมีจุดตรวจ</h2>
          <p class="small muted">ชั้นที่ 2 (เลือกเปิด): ยามต้องยืนใกล้จุดตรวจด้วย ใช้กับจุดภายนอกบนแผนที่จริงเท่านั้น จุดในอาคารเช็กแค่ขอบเขตสถานที่</p>
          <label class="check" style="padding:0"><input type="checkbox" id="pr-on" ${site.point_radius.enabled ? 'checked' : ''}> เปิดเช็กรัศมีจุดตรวจ</label>
          <label class="field"><span>ค่ากลาง (เมตร) · แก้รายจุดได้ที่แท็บ "จุดตรวจ"</span><input class="input" type="number" id="pr-m" min="5" max="500" value="${site.point_radius.default_m}"></label>
          <button class="btn secondary" id="savepr">บันทึก</button>
        </div>` : '<div class="card"><p class="small muted">ผังรวมแบบภาพใช้เฉพาะขอบเขตสถานที่ เพราะภาพไม่มีพิกัดจริง และ GPS ในอาคารคลาดได้หลายสิบเมตร</p></div>'}
      </div>`;
    const bm = new BoundaryMap($('#bmap'), b, site.kind === 'map' ? site.map_style : 'satellite', (nb) => (b = nb));
    onLeave(() => bm.destroy());
    $('#radius').oninput = (e) => {
      $('#rv').textContent = e.target.value;
      bm.set(null, Number(e.target.value));
    };
    $('#saveb').onclick = async () => {
      site = await api('PATCH', `/api/sites/${id}`, { boundary: b });
      toast('บันทึกขอบเขตแล้ว');
    };
    $('#move').onclick = () => {
      toast('กำลังหาตำแหน่ง…');
      navigator.geolocation.getCurrentPosition(
        async (p) => {
          site = await api('POST', `/api/sites/${id}/move-here`, { lat: p.coords.latitude, lng: p.coords.longitude });
          toast(`ย้ายแล้ว (GPS ±${Math.round(p.coords.accuracy)} ม.)`);
          render();
        },
        () => toast('หาตำแหน่งไม่ได้ ตรวจว่าอนุญาตตำแหน่งให้เบราว์เซอร์แล้ว'),
        { enableHighAccuracy: true, timeout: 12000 },
      );
    };
    $('#savepr')?.addEventListener('click', async () => {
      site = await api('PATCH', `/api/sites/${id}`, { point_radius: { enabled: $('#pr-on').checked, default_m: Number($('#pr-m').value) } });
      toast('บันทึกแล้ว');
    });
  }

  if (tab === 'guards') {
    const draw = () => {
      body.innerHTML = `
        <div class="stack" style="max-width:640px">
          <div class="card flush">
            <div style="padding:14px 16px 4px"><h2>ยามที่ตรวจสถานที่นี้</h2><p class="small muted">ติ๊กเพื่อส่งยามมาตรวจที่นี่ · ยามคนเดียวอยู่ได้หลายสถานที่</p></div>
            ${site.guards.length ? site.guards.map((g) => `<label class="check"><input type="checkbox" value="${g.id}" ${g.assigned ? 'checked' : ''}><span style="flex:1"><b>${esc(g.name)}</b><span class="xs muted" style="display:block">${esc(g.phone)}</span></span></label>`).join('') : '<p class="muted" style="padding:0 16px 16px">ยังไม่มียาม</p>'}
          </div>
          <form class="card stack" id="add">
            <h2>เพิ่มยาม</h2>
            <label class="field"><span>ชื่อ</span><input class="input" name="name"></label>
            <label class="field"><span>เบอร์โทร (ใช้ล็อกอิน)</span><input class="input" name="phone" inputmode="tel"></label>
            <label class="field"><span>รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัว) · แจ้งยามเอง</span><input class="input" name="password" type="text" autocomplete="off"></label>
            <div class="err" id="err"></div>
            <button class="btn">${icon('plus')}เพิ่มยามและส่งมาที่นี่</button>
          </form>
        </div>`;
      $$('.check input', body).forEach((cb) => {
        cb.onchange = async () => {
          site = await api('PUT', `/api/sites/${id}/guards`, { guard_ids: $$('.check input', body).filter((x) => x.checked).map((x) => x.value) });
          toast('บันทึกแล้ว');
        };
      });
      $('#add').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        try {
          await api('POST', '/api/guards', { name: fd.get('name'), phone: fd.get('phone'), password: fd.get('password'), site_id: id });
          await reload();
          draw();
          toast('เพิ่มยามแล้ว');
        } catch (err) {
          $('#err').textContent = err.message;
        }
      };
    };
    draw();
  }

  if (tab === 'plan') {
    body.innerHTML = `
      <div class="stack" style="max-width:720px">
        <div class="card stack">
          <h2>ผังรวม</h2>
          <p class="small muted">ผังของทั้งสถานที่ ใช้ปักจุดตรวจภายนอกและป้ายอาคาร (ผังในอาคารแต่ละชั้นตั้งที่แท็บ "อาคาร")</p>
          <div class="kind-cards">
            <button type="button" class="kind-card" data-kind="image" aria-pressed="${site.kind === 'image'}">${icon('fit')}<b>ภาพผัง</b><span class="xs muted">${site.image ? 'มีภาพแล้ว' : 'ยังไม่มีภาพ'}</span></button>
            <button type="button" class="kind-card" data-kind="map" aria-pressed="${site.kind === 'map'}">${icon('pin')}<b>แผนที่จริง</b><span class="xs muted">ดาวเทียม / ถนน</span></button>
          </div>
          <p class="xs muted">เปลี่ยนแบบผังแล้ว จุดภายนอกและป้ายอาคารที่ยังไม่เคยวางบนผังแบบนั้นจะไปอยู่ตรงกลาง ให้ลากไปวางใหม่</p>
        </div>
        <div class="card stack">
          <h3>อัปโหลดภาพผังรวม</h3>
          <p class="small muted">ภาพมุมบน (top view) PNG, JPG หรือ SVG · ไม่เกิน 8 MB</p>
          <input type="file" id="file" accept="image/png,image/jpeg,image/webp,image/svg+xml">
          ${site.image ? `<img src="${esc(site.image.url)}" alt="ภาพผังรวมปัจจุบัน" style="inline-size:100%;border-radius:10px;border:1px solid var(--line)">` : ''}
        </div>
        ${site.kind === 'map' ? `
        <div class="card stack">
          <h3>รูปแบบแผนที่</h3>
          <div class="seg"><button data-style="satellite" aria-pressed="${site.map_style === 'satellite'}">ภาพดาวเทียม</button><button data-style="street" aria-pressed="${site.map_style === 'street'}">แผนที่ถนน</button></div>
        </div>` : ''}
        <div class="card stack">
          <h3>ชื่อสถานที่</h3>
          <div class="row"><input class="input" id="sname" value="${esc(site.name)}" style="flex:1"><button class="btn secondary" id="saveName">บันทึก</button></div>
        </div>
        <div class="card"><button class="btn danger" id="delSite">ลบสถานที่นี้</button></div>
      </div>`;
    $('.kind-cards').onclick = async (e) => {
      const b = e.target.closest('[data-kind]');
      if (!b) return;
      try {
        site = await api('POST', `/api/sites/${id}/kind`, { kind: b.dataset.kind });
        toast('เปลี่ยนผังแล้ว');
        render();
      } catch (err) {
        toast(err.message);
      }
    };
    $('#file').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) return toast('ไฟล์ใหญ่เกิน 8 MB');
      const img = await readImage(f);
      try {
        site = await api('POST', `/api/sites/${id}/image`, { data_url: img.data, w: img.w, h: img.h });
        toast('อัปโหลดแล้ว ไปปักจุดตรวจต่อได้เลย');
        location.hash = `#/site/${id}/edit/points`;
      } catch (err) {
        toast(err.message);
      }
    };
    $$('[data-style]').forEach((b) => {
      b.onclick = async () => {
        site = await api('PATCH', `/api/sites/${id}`, { map_style: b.dataset.style });
        render();
      };
    });
    $('#saveName').onclick = async () => {
      try {
        site = await api('PATCH', `/api/sites/${id}`, { name: $('#sname').value });
        toast('บันทึกแล้ว');
      } catch (err) {
        toast(err.message);
      }
    };
    $('#delSite').onclick = async () => {
      if (!(await confirmSheet('ลบสถานที่นี้?', 'อาคาร ชั้น จุดตรวจ และประเภททั้งหมดจะถูกลบ ประวัติการสแกนยังเก็บไว้', 'ลบสถานที่', true))) return;
      await api('DELETE', `/api/sites/${id}`);
      location.hash = '#/';
    };
  }
}

// ---------- ยาม: โครงการเดียว · เหลือกี่จุด + รายการจุด (แผนผังเปิดเมื่อต้องการ) ----------
async function viewGuardSite(id, qs) {
  let site = await api('GET', `/api/sites/${id}`);
  const state = { status: 'todo', plan: qs.get('plan') || null };
  let pv = null;
  app.innerHTML = `
    ${topBar({ title: site.name, sub: me.name, back: '#/' })}
    <main class="stack g-home" style="padding-bottom:0">
      <div class="big-count" id="count"></div>
      <div class="small muted" id="round" style="text-align:center"></div>
      <div class="seg" role="group" aria-label="แสดงจุด"><button data-s="todo">ยังไม่ตรวจ</button><button data-s="done">ตรวจแล้ว</button></div>
      <div class="card flush"><ul class="list" id="list"></ul></div>
      <button class="btn secondary block" id="toggleMap">${ic('map', 20)}ดูแผนผัง</button>
      <div id="mapBox" class="stack" hidden>${planBlock()}</div>
    </main>
    <div class="guard-bottom"><a class="btn block big" href="#/scan/${id}">${icon('qr')}สแกน QR จุดตรวจ</a></div>`;

  // แผนผัง: สร้างเมื่อกดเปิดครั้งแรก
  const openMap = () => {
    $('#mapBox').hidden = false;
    $('#toggleMap').innerHTML = `${ic('x', 20)}ซ่อนแผนผัง`;
    if (!pv) {
      pv = sitePlanView(() => site, { status: 'all', groups: null, plan: state.plan }, { onPick: () => {} });
      $('#fit').onclick = () => pv.map.fit();
      if (loc?.fix) pv.map.showMe(loc.fix);
    }
  };
  $('#toggleMap').onclick = () => {
    if ($('#mapBox').hidden) openMap();
    else {
      $('#mapBox').hidden = true;
      $('#toggleMap').innerHTML = `${ic('map', 20)}ดูแผนผัง`;
    }
  };
  const showOnMap = (cid) => {
    openMap();
    pv.focus(cid);
    $('#mapBox').scrollIntoView({ block: 'center', behavior: 'smooth' });
  };

  // แผนที่จริง: ตำแหน่งเครื่องใช้เรียงจุดใกล้สุดก่อน (ไม่ส่งไปเก็บ)
  let loc = null;
  if (site.kind === 'map') {
    loc = new Locator((l) => {
      if (l.fix) pv?.map.showMe(l.fix);
      draw();
    });
    onLeave(() => loc.stop());
  }

  const fmtDist = (d) => (d < 1000 ? `${Math.round(d)} ม.` : `${(d / 1000).toFixed(1)} กม.`);
  const draw = () => {
    const s = site.summary;
    const active = s.done + s.todo;
    $('#count').innerHTML = active
      ? `<div class="todo"><b>${s.todo}</b><span>จุดที่เหลือ</span></div><div class="done"><b>${s.done}</b><span>ตรวจแล้ว</span></div>`
      : `<div style="background:var(--track);color:var(--muted)"><b>${ic('clock', 34)}</b><span>ตอนนี้ไม่อยู่ในรอบตรวจ</span></div>`;
    $('#round').textContent = site.round
      ? `รอบนี้ ${fmtTime(site.round.start)}–${fmtTime(site.round.end)} · เหลือเวลา ${durText(minsLeft(site.round.end))}`
      : site.next_round ? `รอบหน้าเริ่ม ${fmtWhen(site.next_round)}` : '';
    $$('.seg button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.s === state.status));
    const groups = Object.fromEntries(site.groups.map((g) => [g.id, g]));
    const list = site.checkpoints.filter((c) => c.status === state.status).map((c) => ({ c, d: null }));
    if (loc?.fix) {
      for (const it of list) if (!it.c.floor_id && it.c.lat != null) it.d = metersBetween(loc.fix, it.c);
      list.sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
    }
    $('#list').innerHTML = list.length
      ? list.map(({ c, d }) => {
          const nav = !c.floor_id && c.lat != null && state.status === 'todo'
            ? `<a class="btn secondary sm" href="https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lng}&travelmode=walking" target="_blank" rel="noopener">${icon('nav', 18)}นำทาง</a>`
            : `<button class="btn ghost sm" data-show="${c.id}" aria-label="ดู ${esc(c.name)} บนแผนผัง">${icon('pin', 18)}ผัง</button>`;
          const sub = [c.place, d != null ? `ห่าง ${fmtDist(d)}` : '', c.status === 'done' && c.last ? `ตรวจ ${fmtTime(c.last.at)}` : '', c.note]
            .filter(Boolean).map(esc).join(' · ');
          return `<li><div class="item" style="cursor:default">${tico(groups[c.group_id], shownStatus(c))}
            <span class="main"><b>${esc(c.name)}</b>${sub ? `<span class="xs muted">${sub}</span>` : ''}</span>${nav}</div></li>`;
        }).join('')
      : `<li class="item muted" style="cursor:default">${state.status === 'todo' ? (active ? 'ตรวจครบทุกจุดในรอบนี้แล้ว' : 'ไม่มีจุดที่ต้องตรวจตอนนี้') : 'ยังไม่ได้ตรวจจุดไหนในรอบนี้'}</li>`;
    pv?.refresh();
  };
  $('.seg').onclick = (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    state.status = b.dataset.s;
    draw();
  };
  $('#list').onclick = (e) => {
    const b = e.target.closest('[data-show]');
    if (b) showOnMap(b.dataset.show);
  };
  draw();

  const t = setInterval(async () => {
    const fresh = await api('GET', `/api/sites/${id}`).catch(() => null);
    if (!fresh) return;
    site = fresh;
    draw();
  }, 8000);
  onLeave(() => clearInterval(t));
}

// ---------- ยาม: สแกน ----------
async function viewScan(siteId) {
  app.innerHTML = `
    <div class="scan-screen">
      <video playsinline muted></video>
      <div class="scan-frame"></div>
      <div class="scan-top">
        <a class="icon-btn" href="${siteId ? `#/site/${siteId}` : '#/'}" aria-label="ปิด">${icon('x')}</a>
        <b style="flex:1">สแกน QR จุดตรวจ</b>
      </div>
      <div class="scan-bottom stack">
        <div style="text-align:center"><span class="gps-line" id="gps"><i></i><span>กำลังหาตำแหน่ง…</span></span></div>
        <p class="small" id="hint" style="text-align:center;margin:0">เล็ง QR ที่ติดอยู่ที่จุดตรวจให้อยู่ในกรอบ · สแกนได้ทุกจุด ไม่ต้องเลือกอาคารก่อน</p>
        <button class="btn secondary block" id="typeCode">พิมพ์รหัสใต้ QR แทน</button>
      </div>
    </div>`;

  const loc = new Locator((l) => {
    const el = $('#gps');
    if (!el) return;
    if (l.error === 'denied') {
      el.className = 'gps-line bad';
      el.lastElementChild.textContent = 'ไม่ได้อนุญาตตำแหน่ง — สแกนไม่ผ่านจนกว่าจะอนุญาต';
    } else if (l.error === 'unsupported') {
      el.className = 'gps-line bad';
      el.lastElementChild.textContent = 'เครื่องนี้ไม่รองรับการหาตำแหน่ง';
    } else if (l.fix) {
      el.className = `gps-line ${l.fix.accuracy <= 30 ? 'ok' : ''}`;
      el.lastElementChild.textContent = `ตำแหน่งพร้อม · แม่นยำ ±${l.fix.accuracy} ม.`;
    }
  });
  onLeave(() => loc.stop());

  let stream = null;
  let busy = false;
  let raf = 0;
  const stopCam = () => {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  onLeave(stopCam);

  const submit = async (payload) => {
    if (busy) return;
    busy = true;
    stopCam();
    $('#hint').textContent = 'กำลังตรวจสอบ…';
    const fix = await loc.get(8000);
    let r;
    try {
      r = await api('POST', '/api/scan', { ...payload, ...(fix ? { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy } : {}) });
    } catch (e) {
      r = { result: 'fail', reason_text: e.message };
    }
    showResult(siteId, r, fix, loc.error);
  };

  $('#typeCode').onclick = () => {
    sheet(`
      <h2>พิมพ์รหัสใต้ QR</h2>
      <form class="stack" id="cf">
        <input class="input mono" name="code" placeholder="ABC-123" autocomplete="off" autocapitalize="characters" style="font-size:22px;text-align:center;letter-spacing:.1em" maxlength="8">
        <button class="btn block big">ตรวจจุดนี้</button>
      </form>`, (el, close) => {
      const inp = $('input', el);
      inp.oninput = () => {
        const v = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
        inp.value = v.length > 3 ? `${v.slice(0, 3)}-${v.slice(3)}` : v;
      };
      $('#cf', el).onsubmit = (e) => {
        e.preventDefault();
        if (inp.value.replace('-', '').length < 6) return;
        close();
        submit({ code: inp.value });
      };
    });
  };

  // กล้อง: BarcodeDetector ถ้ามี (Android Chrome) ไม่มีก็ใช้ jsQR
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch {
    $('#hint').textContent = 'เปิดกล้องไม่ได้ อนุญาตกล้องให้เบราว์เซอร์ หรือกด "พิมพ์รหัสใต้ QR แทน"';
    return;
  }
  const video = $('video');
  video.srcObject = stream;
  await video.play().catch(() => {});
  const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let last = 0;
  const tick = async (t) => {
    if (!stream || busy) return;
    raf = requestAnimationFrame(tick);
    if (t - last < 180 || video.readyState < 2) return;
    last = t;
    let text = null;
    try {
      if (detector) {
        const codes = await detector.detect(video);
        text = codes[0]?.rawValue || null;
      } else {
        const w = 480;
        const h = Math.round((video.videoHeight / video.videoWidth) * w) || 360;
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(video, 0, 0, w, h);
        text = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || null;
      }
    } catch {}
    if (text) {
      navigator.vibrate?.(60);
      submit({ qr: text });
    }
  };
  raf = requestAnimationFrame(tick);
}

function showResult(siteId, r, fix, locError) {
  const back = me.role === 'guard' ? '#/' : `#/site/${r.site_id || siteId}`;
  const mark = r.result === 'pass' ? 'check' : r.result === 'retry' ? 'alert' : 'x';
  const title = r.result === 'pass' ? (r.reason === 'REPEAT' ? 'ตรวจซ้ำในรอบนี้' : 'ตรวจผ่าน') : r.result === 'retry' ? 'ลองใหม่อีกครั้ง' : 'สแกนไม่ผ่าน';
  let detail = '';
  if (r.reason === 'OUT_OF_SITE') detail = `คุณอยู่ห่างจากกลางสถานที่ ${r.distance_site} ม. ต้องเข้าไปในพื้นที่ก่อน`;
  else if (r.reason === 'OUT_OF_POINT') detail = `คุณอยู่ห่างจากจุดนี้ ${r.distance_point} ม. ต้องเข้าใกล้ไม่เกิน ${r.point_radius} ม.`;
  else if (r.reason === 'GPS_WEAK') detail = `ตำแหน่งคลาดเคลื่อน ±${r.accuracy} ม. ออกไปที่โล่ง หรือรอสักครู่แล้วสแกนใหม่`;
  else if (r.reason === 'NO_LOCATION') detail = locError === 'denied' ? 'เปิดสิทธิ์ตำแหน่งให้เบราว์เซอร์: แตะไอคอนแม่กุญแจข้างที่อยู่เว็บ → สิทธิ์ → ตำแหน่ง → อนุญาต แล้วสแกนใหม่' : 'เครื่องยังหาตำแหน่งไม่ได้ ลองใหม่อีกครั้ง';
  else if (r.result !== 'pass') detail = r.reason_text || '';
  else detail = `บันทึกเวลา ${fmtTime(r.at)}${fix ? ` · GPS ±${fix.accuracy} ม.` : ''} · ถ้าเรียบร้อยดี ไปจุดต่อไปได้เลย`;

  app.innerHTML = `
    ${topBar({ title: 'ผลการสแกน', back })}
    <div class="result ${r.result}">
      <div class="mark">${icon(mark)}</div>
      <h1>${title}</h1>
      ${r.checkpoint ? `<h2>${esc(r.checkpoint)}</h2>` : ''}
      ${r.site_name || r.place ? `<div class="pill off">${esc([r.site_name, r.place].filter(Boolean).join(' · '))}</div>` : ''}
      ${r.site_progress && r.result === 'pass' ? `<div class="prog"><span class="pill ${r.site_progress.todo ? 'todo' : 'done'}">${r.site_progress.todo ? `โครงการนี้เหลือ ${r.site_progress.todo} จุด` : 'โครงการนี้ตรวจครบแล้ว'}</span><span class="pill done">ตรวจแล้ว ${r.site_progress.done} จุด</span></div>` : ''}
      <p class="muted" style="max-width:420px">${esc(detail)}</p>
      <div class="actions">
        <a class="btn big block" href="#/scan">${icon('qr')}${r.result === 'pass' ? 'สแกนจุดต่อไป' : 'สแกนอีกครั้ง'}</a>
        ${r.result === 'pass' ? `<button class="btn warn block" id="issue">${icon('alert')}พบปัญหาที่จุดนี้</button>` : ''}
        <a class="btn secondary block" href="${back}">${ic('house', 20)}กลับหน้าหลัก</a>
      </div>
    </div>`;
  if (r.result === 'pass') navigator.vibrate?.([40, 60, 40]);
  $('#issue')?.addEventListener('click', () => issueSheet(r));
}

/** ยามแจ้งปัญหา: ข้อความ + รูป (ไม่บังคับ) · ย่อรูปบนเครื่องก่อนส่ง */
function issueSheet(r) {
  let photo = null;
  sheet(`
    <h2>พบปัญหาที่ ${esc(r.checkpoint)}</h2>
    <form class="stack" id="isf">
      <label class="field"><span>พบอะไร</span><textarea class="input" name="note" rows="3" placeholder="เช่น ประตูล็อกไม่ได้ ไฟดับ มีน้ำรั่ว" required></textarea></label>
      <div class="photo-pick">
        <label class="btn secondary" style="cursor:pointer">${icon('camera')}ถ่ายรูป / เลือกรูป (ไม่บังคับ)<input type="file" id="ph" accept="image/*" capture="environment" hidden></label>
        <img id="pv" alt="รูปที่จะส่ง" hidden>
      </div>
      <div class="err" id="ierr"></div>
      <div class="row" style="justify-content:flex-end"><button type="button" class="btn secondary" data-close>ยกเลิก</button><button class="btn" id="send">ส่งให้เจ้าของ</button></div>
    </form>`, (el, close) => {
    $('#ph', el).onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const img = await readImage(f, { maxSide: 1280, quality: 0.7 });
        photo = img.data;
        const pv = $('#pv', el);
        pv.src = photo;
        pv.hidden = false;
      } catch {
        $('#ierr', el).textContent = 'อ่านรูปไม่ได้ ลองรูปอื่น';
      }
    };
    $('#isf', el).onsubmit = async (e) => {
      e.preventDefault();
      const note = new FormData(e.target).get('note');
      $('#send', el).disabled = true;
      try {
        await api('POST', `/api/scans/${r.scan_id}/issue`, { note, photo });
        close();
        toast('ส่งปัญหาให้เจ้าของแล้ว');
        const btn = $('#issue');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'แจ้งปัญหาแล้ว';
        }
      } catch (err) {
        $('#ierr', el).textContent = err.message;
        $('#send', el).disabled = false;
      }
    };
  });
}

// โหลดไอคอนก่อนวาดหน้าแรก (หมุดและปุ่มใช้ไอคอนแบบ inline)
loadIcons().finally(render);

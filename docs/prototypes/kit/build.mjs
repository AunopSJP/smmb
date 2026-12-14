// รวมชิ้นต้นแบบเป็นไฟล์เดียว: node docs/prototypes/kit/build.mjs
// ชิ้นหน้าจออยู่ใน kit/screens/*.html · บรรทัดแรกของแต่ละไฟล์ = <!--area:รหัส|ชื่อ|คำอธิบาย-->
// แท็กย่อ: <phone code name st tabs nav sos full dark> … </phone> · <desk …> (แอดมิน Marlow) · <cdesk …> (หัวหน้า Cairn)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(kit, f), 'utf8');
const attrs = (s) => {
  const o = {};
  for (const m of s.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) o[m[1]] = m[2] ?? true;
  return o;
};
const ic = (id) => `<svg class="i"><use href="#${id}"/></svg>`;

// แท็บล่างของแต่ละบทบาท (ตาม screens/registry.ts)
const TABS = {
  owner: [['home', 'หน้าหลัก'], ['list', 'ประวัติ'], ['gear', 'ตั้งค่า']],
  officer: [['home', 'หน้าหลัก'], ['list', 'ประวัติ'], ['siren', 'SOS'], ['gear', 'ตั้งค่า']],
  head: [['dash', 'ภาพรวม'], ['pin', 'โซน'], ['users', 'สมาชิก'], ['gear', 'ตั้งค่า']],
  site: [['pin', 'สถานที่'], ['users', 'ยาม'], ['gear', 'ตั้งค่า']],
  guard: [['home', 'หน้าหลัก'], ['gear', 'ตั้งค่า']],
  tech: [['box', 'ตู้ของฉัน'], ['gear', 'ตั้งค่า']],
  admin: [['dash', 'ภาพรวม'], ['box', 'ตู้'], ['users', 'ผู้ใช้'], ['gear', 'ระบบ']],
};
// spec = "officer:0:2" → แท็บที่ 0 เลือกอยู่ · จุดแดงที่แท็บ 2
const tabbar = (spec) => {
  const [role, on, dot] = spec.split(':');
  return `<nav class="tabbar" aria-label="แท็บ">${TABS[role]
    .map(([i, t], n) => `<button${n == on ? ' aria-current="page"' : ''}>${ic(i)}<span>${t}</span>${dot !== undefined && n == dot ? '<i class="tdot"></i>' : ''}</button>`)
    .join('')}</nav>`;
};
const navbar = (spec) => {
  const [back, title = '', act = ''] = spec.split('|');
  return `<div class="navbar"><button class="nb-back">${ic('back')}${back}</button><b>${title}</b><span class="nb-act">${act}</span></div>`;
};
const SOS = `<div class="sos-dock"><button class="sos-hold" aria-label="กดค้าง 3 วินาทีเพื่อส่ง SOS"><span class="fill"></span><span class="lbl">${ic('siren')}<span class="txt">กดค้างไว้ 3 วินาที เพื่อส่ง SOS</span></span></button></div>`;
const label = (a) =>
  `<div class="label"><span class="code">${a.code}</span><span>${a.name}${a.st ? ` <span class="st">· ${a.st}</span>` : ''}</span>${a.tag ? ` <span class="new-tag">${a.tag}</span>` : ''}</div>`;

function phone(a, body) {
  let bottom = '';
  let overlay = '';
  body = body.replace(/<bottom>([\s\S]*?)<\/bottom>/, (_, b) => ((bottom = b), ''));
  body = body.replace(/<overlay>([\s\S]*?)<\/overlay>/, (_, b) => ((overlay = b), ''));
  const cls = ['phone'];
  if (a.sos || overlay.includes('sos-dock')) cls.push('has-sos');
  if (bottom) cls.push('has-actions');
  let inner;
  if (a.full) inner = body;
  else {
    const top = a.nav ? navbar(a.nav) : `<div class="statusbar"><span class="small-title">${a.t || a.name}</span></div>`;
    inner = `<div class="screen">${top}${body}</div>`;
  }
  if (bottom) inner += `<div class="bottom-actions">${bottom}</div>`;
  if (a.sos) inner += SOS;
  if (a.tabs) inner += tabbar(a.tabs);
  inner += overlay;
  return `<div class="phone-wrap" data-code="${a.code}">${label(a)}<div class="${cls.join(' ')}"${a.dark ? ' data-theme="dark"' : ''}>${inner}</div></div>`;
}

// แอดมิน: โครง Marlow (แถบไอคอน 56 + เมนู 248 + แถบบน 56) ตาม docs/UI-ADMIN-MARLOW.md
const ADMIN_MENU = [
  ['งานประจำวัน', [['D01', 'dash', 'ภาพรวม'], ['D03', 'box', 'ตู้'], ['D09', 'users', 'ผู้ใช้'], ['D13', 'building', 'หน่วยงาน', '2'], ['D05', 'qr', 'สุขภาพ QR', '3'], ['D15', 'wrench', 'คำขอช่าง', '1'], ['D18', 'flag', 'จุดตรวจ', '1']]],
  ['ระบบ', [['D14', 'card', 'แพ็กเกจ', '2'], ['D10', 'cpu', 'ค่าตั้งค่าตู้'], ['D17', 'download', 'เฟิร์มแวร์'], ['D11', 'file', 'Log ทั้งหมด'], ['D12', 'bell', 'แจ้งเตือน']]],
];
function desk(a, body) {
  const on = a.on || a.code;
  const menu = ADMIN_MENU.map(([g, items]) => `<div class="mw-grp">${g}</div>${items.map(([c, i, t, n]) => `<a class="${c === on ? 'on' : ''}">${ic(i)}<span>${t}</span>${n ? `<span class="cnt">${n}</span>` : ''}</a>`).join('')}`).join('');
  const rail = ['dash', 'box', 'users', 'qr', 'gear'].map((i, n) => `<button class="${n === 0 ? 'on' : ''}">${ic(i)}</button>`).join('');
  return `<div class="dwrap" data-code="${a.code}">${label(a)}<div class="dframe mw"><div class="mw-rail"><div class="mw-logo">${ic('mail')}</div>${rail}</div><nav class="mw-menu"><div class="mw-ws"><b>Smart Mailbox</b><span>แอดมิน</span></div>${menu}</nav><div class="mw-main"><header class="mw-top"><div class="mw-crumb">แอดมิน <span>/</span> <b>${a.crumb || a.name}</b></div><div class="mw-search">${ic('search')}ค้นหาเมนู <kbd>Ctrl K</kbd></div><button class="mw-btn primary">${ic('plus')}ลงทะเบียนตู้</button><button class="mw-icon">${ic('bell')}<i></i></button><span class="mw-me">อน</span></header><div class="mw-content">${body}</div></div></div></div>`;
}

// หัวหน้าบนจอคอม: กรอบ Cairn เดิม
function cdesk(a, body) {
  const items = [['L04', 'dash', 'ภาพรวม'], ['L06', 'pin', 'โซน'], ['L05', 'users', 'สมาชิก'], ['L08', 'list', 'Log การตรวจ'], ['L11', 'gear', 'ตั้งค่า']];
  const nav = items.map(([c, i, t]) => `<a class="${c === (a.on || a.code) ? 'on' : ''}">${ic(i)}${t}</a>`).join('');
  return `<div class="dwrap" data-code="${a.code}">${label(a)}<div class="dframe"><div class="desk"><aside class="side"><div class="brand"><span class="logo">${ic('shield')}</span><div><b>สภ.เมืองตัวอย่าง</b><span>หัวหน้า</span></div></div><div class="search">${ic('search')}ค้นหา</div>${nav}</aside><main class="sheet"><div class="topbar"><span class="t">${a.name}</span><button class="icon-btn">${ic('bell')}<span class="badge">2</span></button><span class="me">สม</span></div><div class="content">${body}</div></main></div></div></div>`;
}

const MACROS = { phone, desk, cdesk };
const areas = new Map();
for (const f of readdirSync(join(kit, 'screens')).filter((x) => x.endsWith('.html')).sort()) {
  // ตัวย่อไอคอน: {i:ชื่อ} {chev} {done} {miss} {todo}
  const src = read(`screens/${f}`)
    .replace(/\{done\}/g, '<span class="status-ico done">{i:check}</span>')
    .replace(/\{miss\}/g, '<span class="status-ico miss">{i:x}</span>')
    .replace(/\{todo\}/g, '<span class="status-ico todo"></span>')
    .replace(/\{chev\}/g, '<svg class="i chev"><use href="#chev"/></svg>')
    .replace(/\{i:([\w-]+)\}/g, (_, n) => ic(n));
  const head = src.match(/^<!--area:([^|]+)\|([^|]+)\|([\s\S]*?)-->/);
  if (!head) throw new Error(`${f}: ไม่มีหัว <!--area:…-->`);
  const [, key, name, desc] = head;
  if (!areas.has(key)) areas.set(key, { name, desc, phones: [], desks: [], codes: [] });
  const ar = areas.get(key);
  for (const m of src.matchAll(/<(phone|desk|cdesk)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const a = attrs(m[2]);
    ar.codes.push(a.code);
    (m[1] === 'phone' ? ar.phones : ar.desks).push(MACROS[m[1]](a, m[3]));
  }
}

const nav = [...areas].map(([k, a], i) => `<button data-area="${k}" aria-pressed="${i === 0}">${a.name}<small>${a.codes.length}</small></button>`).join('');
const sections = [...areas]
  .map(([k, a], i) => `<section class="gal-area${i === 0 ? ' on' : ''}" id="a-${k}"><div class="area-h"><h2>${a.name}</h2><p>${a.desc.trim()}</p></div>${a.phones.length ? `<div class="phones">${a.phones.join('\n')}</div>` : ''}${a.desks.length ? `<div class="dwraps">${a.desks.join('\n')}</div>` : ''}</section>`)
  .join('\n');
const total = [...areas.values()].reduce((n, a) => n + a.codes.length, 0);

const html = `<!DOCTYPE html>
<html lang="th" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ต้นแบบทุกหน้า · Smart Mailbox</title>
<!-- สร้างจาก docs/prototypes/kit/build.mjs · ห้ามแก้ไฟล์นี้ตรง ๆ · ข้อมูลเป็นตัวอย่าง ไม่ใช่โค้ดแอป -->
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Noto+Sans+Thai:wght@400;500;600&family=Sarabun:wght@400;500;600&family=JetBrains+Mono&display=swap" rel="stylesheet">
<style>
${read('base.css')}
${read('extra.css')}
${read('admin.css')}
</style>
</head>
<body>
${read('sprite.html')}
<header class="gal-bar">
  <div><h1>ต้นแบบหน้าตาทุกหน้า · Smart Mailbox</h1><p>${total} หน้าจอ · การใช้งานเหมือนเดิม เปลี่ยนแค่หน้าตา · ข้อมูลเป็นตัวอย่าง</p></div>
  <nav class="area-nav">${nav}</nav>
  <div class="seg" role="group" aria-label="ธีม"><button data-theme="light" aria-pressed="true">สว่าง</button><button data-theme="dark" aria-pressed="false">มืด</button></div>
</header>
${sections}
<script>
${read('app.js')}
</script>
</body>
</html>
`;
const out = join(kit, '..', 'ui-direction-v1-all.html');
writeFileSync(out, html);
console.log(`เขียน ${out} · ${total} หน้าจอ · ${areas.size} หมวด`);
for (const [k, a] of areas) console.log(`  ${k}: ${a.codes.join(' ')}`);

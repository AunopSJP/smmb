// codemod ย้ายสไตล์คอมโพเนนต์ (inline `styles`) ไปเป็น utility ของ Tailwind ทีละ "ประกาศ CSS"
//   node visual/migrate.mjs <ไฟล์.ts|โฟลเดอร์> [--write] [--report]
// หลักการ: ย้ายเฉพาะประกาศที่พิสูจน์ได้ว่าผลลัพธ์เท่าเดิม แล้ว "ตรวจกลับ" ด้วย Tailwind ว่าสร้างค่าตรงกับของเดิมทุกตัว
//   - กฎเดิมไม่อยู่ใน @layer ชนะ utility เสมอ → ถ้ามีกฎอื่น (global/ในไฟล์/::ng-deep) ที่ตรงกับ element เดียวกัน
//     ตั้งค่า property ซ้อนกัน และ specificity ≤ กฎที่จะย้าย (เดิมแพ้ ย้ายแล้วจะชนะ) → ไม่ย้าย
//   - ย้ายเฉพาะ `.name { … }` ที่ทุกการใช้ใน template เป็น class="..." แบบ static (ไม่มี [class.name]/ngClass/interpolation)
//   - คงชื่อคลาสเดิมไว้ใน markup แล้วเติม utility ต่อท้าย · ประกาศที่ไม่ผ่านเงื่อนไขคงอยู่ใน CSS เดิม
import { parseTemplate } from '@angular/compiler';
import { compile } from 'tailwindcss';
import postcss from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { selectorSpecificity } from '@csstools/selector-specificity';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const WRITE = args.includes('--write');
const REPORT = args.includes('--report');
const targets = args.filter((a) => !a.startsWith('--'));

// ───────────────────────── CSS ส่วนกลาง (build baseline) ─────────────────────────
const distDir = resolve('.visual/baseline-dist');
const globalCssFile = join(distDir, readdirSync(distDir).find((f) => /^styles-.*\.css$/.test(f)));
const globalRoot = postcss.parse(readFileSync(globalCssFile, 'utf8'));

const spec = (selector) => {
  try {
    const s = selectorSpecificity(selectorParser().astSync(selector));
    return [s.a, s.b, s.c];
  } catch {
    return [9, 9, 9];
  }
};
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** วงศ์ของ property: ตัวที่ซ้อนทับกันได้ (shorthand/longhand/logical/physical) */
const family = (p) => {
  if (p.startsWith('--')) return p;
  if (/^(width|inline-size)$/.test(p)) return 'inline-size';
  if (/^(height|block-size)$/.test(p)) return 'block-size';
  if (/^min-(width|inline-size)$/.test(p)) return 'min-inline-size';
  if (/^min-(height|block-size)$/.test(p)) return 'min-block-size';
  if (/^max-(width|inline-size)$/.test(p)) return 'max-inline-size';
  if (/^max-(height|block-size)$/.test(p)) return 'max-block-size';
  if (/^(top|right|bottom|left|inset.*)$/.test(p)) return 'inset';
  if (/^border(-(top|right|bottom|left|inline|block)(-(start|end))?)?-radius$|^border-(start|end)-(start|end)-radius$|^border-(top|bottom)-(left|right)-radius$/.test(p)) return 'radius';
  if (/^(row-gap|column-gap|gap)$/.test(p)) return 'gap';
  if (/^(overflow.*)$/.test(p)) return 'overflow';
  if (/^(flex|flex-.*)$/.test(p) && !/^flex-(direction|wrap|flow)$/.test(p)) return 'flex';
  if (/^(flex-direction|flex-wrap|flex-flow)$/.test(p)) return 'flex-flow';
  if (/^(place-.*|align-.*|justify-.*)$/.test(p)) return p.replace(/^place-/, '');
  const m = p.match(/^(margin|padding|border|font|background|outline|list-style|text-decoration|grid-template|grid-area|grid-row|grid-column|scroll-margin|scroll-padding|mask|white-space|word|overflow)(-.*)?$/);
  if (m) return m[1] === 'white-space' ? 'white-space' : m[1];
  return p;
};

/** กฎที่ "อาจ" ตรงกับ element (superset): ดู subject compound — tag/class ต้องไม่ขัด ส่วน attr/pseudo ถือว่าอาจตรง */
function flattenRules(root, { scopeAttr = false } = {}) {
  const out = [];
  const visit = (node) => {
    node.each((n) => {
      if (n.type === 'rule') {
        if (n.parent?.type === 'atrule' && /keyframes/.test(n.parent.name)) return;
        let selectors;
        try {
          selectors = selectorParser().astSync(n.selector).nodes;
        } catch {
          selectors = [];
        }
        const props = [];
        const important = new Set();
        n.walkDecls((d) => {
          props.push(d.prop);
          if (d.important) important.add(d.prop);
        });
        for (const sel of selectors) {
          const text = String(sel).trim();
          const parts = sel.nodes;
          // subject compound = ส่วนหลังตัวเชื่อมสุดท้าย
          let start = 0;
          parts.forEach((p, i) => { if (p.type === 'combinator') start = i + 1; });
          const compound = parts.slice(start);
          if (compound.some((p) => p.type === 'pseudo' && p.value.startsWith('::'))) continue; // pseudo-element ไม่กระทบ element เอง
          if (compound.some((p) => p.type === 'pseudo' && /^:host/.test(p.value))) continue; // :host ไม่ตรง element ข้างใน
          const tag = compound.find((p) => p.type === 'tag')?.value ?? null;
          const classes = compound.filter((p) => p.type === 'class').map((p) => p.value);
          let sp = spec(text);
          if (scopeAttr && !/::ng-deep/.test(text)) sp = add(sp, [0, 1, 0]); // [_ngcontent-xxx] ของ Angular
          out.push({ text, tag, classes, parts, props, important, spec: sp });
        }
      } else if (n.type === 'atrule') {
        if (/keyframes|font-face|property|charset|import|namespace/.test(n.name)) return;
        visit(n);
      }
    });
  };
  visit(root);
  return out;
}
const globalRules = flattenRules(globalRoot);

// ───────────────────────── โทเคนสี/น้ำหนัก/มุมโค้ง → @theme inline ─────────────────────────
const rootTokens = new Map();
globalRoot.walkRules(':root', (r) => r.walkDecls(/^--/, (d) => { if (!rootTokens.has(d.prop)) rootTokens.set(d.prop, d.value); }));
const isColorValue = (v) => /^(#|rgb|hsl|color-mix|oklch|transparent|white|black|var\(--)/.test(v.trim());
const colorTokens = new Set();
for (const [k, v] of rootTokens) {
  if (/-(fs|gap|shadow)|^--(font|radius|text-scale|fs-|fw-|space|gap|shadow|icon-size)/.test(k)) continue;
  if (/^(rgb|#|hsl|color-mix)/.test(v.trim()) || (/^var\(--/.test(v.trim()) && /^--(brand|sos|surface|bg|text|ok|line|warn|orange|success|action|on-dark|qr|media|map|print|badge|call|track|switch|icon|tip|danger|info|muted)/.test(k))) colorTokens.add(k);
}
const themeCss = () => {
  const lines = ['--*: initial;'];
  for (const k of colorTokens) lines.push(`--color-${k.slice(2)}: var(${k});`);
  for (const [k] of rootTokens) {
    if (/^--fw-/.test(k)) lines.push(`--font-weight-${k.slice(5)}: var(${k});`);
    // ห้ามผูก --radius-* : ชื่อเดียวกับตัวแปรเดิม (--radius-sm: var(--radius-sm) วนรอบตัวเอง ทำให้มุมโค้งทั้งแอปหาย) — ใช้ rounded-[var(--radius-sm)] แทน
  }
  return `@theme inline {\n  ${lines.join('\n  ')}\n}\n@tailwind utilities;`;
};

// ───────────────────────── ตัวแปลง declaration → utility ─────────────────────────
const KEYWORD = {
  display: { flex: 'flex', grid: 'grid', block: 'block', 'inline-flex': 'inline-flex', 'inline-block': 'inline-block', none: 'hidden', inline: 'inline', contents: 'contents' },
  position: { relative: 'relative', absolute: 'absolute', fixed: 'fixed', sticky: 'sticky', static: 'static' },
  'flex-direction': { column: 'flex-col', row: 'flex-row', 'column-reverse': 'flex-col-reverse', 'row-reverse': 'flex-row-reverse' },
  'flex-wrap': { wrap: 'flex-wrap', nowrap: 'flex-nowrap' },
  'align-items': { center: 'items-center', 'flex-start': 'items-start', 'flex-end': 'items-end', stretch: 'items-stretch', baseline: 'items-baseline' },
  'justify-content': { center: 'justify-center', 'space-between': 'justify-between', 'flex-start': 'justify-start', 'flex-end': 'justify-end', 'space-around': 'justify-around' },
  'text-align': { center: 'text-center', left: 'text-left', right: 'text-right', start: 'text-start', end: 'text-end' },
  flex: { '1': 'flex-1', none: 'flex-none' },
  'flex-shrink': { '0': 'shrink-0' },
  'flex-grow': { '1': 'grow' },
  'min-width': { '0': 'min-w-0' },
  overflow: { hidden: 'overflow-hidden', auto: 'overflow-auto' },
  'white-space': { nowrap: 'whitespace-nowrap' },
  'text-overflow': { ellipsis: 'text-ellipsis' },
};
const SPACING = {
  padding: 'p', 'padding-inline': 'px', 'padding-block': 'py', 'padding-inline-start': 'ps', 'padding-inline-end': 'pe',
  'padding-top': 'pt', 'padding-bottom': 'pb', 'padding-left': 'pl', 'padding-right': 'pr',
  margin: 'm', 'margin-inline': 'mx', 'margin-block': 'my', 'margin-inline-start': 'ms', 'margin-inline-end': 'me',
  'margin-top': 'mt', 'margin-bottom': 'mb', 'margin-left': 'ml', 'margin-right': 'mr',
  gap: 'gap', 'row-gap': 'gap-y', 'column-gap': 'gap-x',
  'min-width': 'min-w', 'max-width': 'max-w', 'min-height': 'min-h', 'max-height': 'max-h', width: 'w', height: 'h',
  'border-radius': 'rounded',
};
const BLOCK_PROPS = /^(transition|animation|will-change|content|counter|quotes|src|--)/;

const enc = (v) => v.trim().replace(/\s+/g, '_');
const safeValue = (v) => !/[;"'`{}\\!\[\]]|url\(|_|\/\*/.test(v);

/** รายการ class ที่ลองได้ ตามลำดับ (สวยสุด → arbitrary property) */
function candidates(prop, value) {
  const v = value.trim();
  const out = [];
  const kw = KEYWORD[prop]?.[v];
  if (kw) out.push(kw);
  const color = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
  if (color && colorTokens.has(color)) {
    if (prop === 'color') out.push(`text-${color.slice(2)}`);
    if (prop === 'background' || prop === 'background-color') out.push(`bg-${color.slice(2)}`);
    if (prop === 'border-color') out.push(`border-${color.slice(2)}`);
  }
  if (prop === 'font-weight' && /^var\(--fw-([\w-]+)\)$/.test(v)) out.push(`font-${/^var\(--fw-([\w-]+)\)$/.exec(v)[1]}`);
  if (SPACING[prop] && safeValue(v)) out.push(`${SPACING[prop]}-[${enc(v)}]`);
  if (safeValue(v)) out.push(`[${prop}:${enc(v)}]`);
  // ห้ามใช้ชื่อ utility ที่ตรงกับโทเคนคลาสที่ template ใดใช้อยู่แล้ว (เช่น คลาสตกค้าง `block` ที่ไม่เคยมี CSS — พอมี .block { display:block } จะมีผลขึ้นมาทันที)
  return out;
}
const usedClassTokens = new Set();

const norm = (s) => s.replace(/\s+/g, '').toLowerCase().replace(/(^|[^\d])0+(\.\d)/g, '$1$2');
let twCompiler;
async function verify(cls, prop, value) {
  twCompiler ??= await compile(themeCss());
  const css = twCompiler.build([cls]);
  const root = postcss.parse(css);
  const decls = [];
  // build() สะสมผลของทุก class ที่เคยขอ → เลือกเฉพาะกฎของ class นี้ (ถอด backslash ออกเทียบ)
  root.walkRules((r) => {
    if (r.selector.replaceAll('\\', '') === '.' + cls) r.each((d) => d.type === 'decl' && decls.push([d.prop, d.value]));
  });
  if (decls.length !== 1) return false;
  const [p, val] = decls[0];
  const okProp = p === prop || (prop === 'background' && p === 'background-color');
  return okProp && norm(val) === norm(value);
}

// ───────────────────────── อ่านไฟล์คอมโพเนนต์ ─────────────────────────
const findBlock = (src, key) => {
  const re = new RegExp(`\\b${key}\\s*:\\s*\`|\\b${key}\\s*:\\s*\\[\\s*\``);
  const m = re.exec(src);
  if (!m) return null;
  const start = m.index + m[0].length;
  const end = src.indexOf('`', start);
  const body = src.slice(start, end);
  if (body.includes('${')) return { unsafe: true };
  return { start, end, body };
};

function elementsOf(templateBody) {
  const parsed = parseTemplate(templateBody, 'x.html', { preserveWhitespaces: true });
  const els = [];
  const seen = new WeakSet();
  const visit = (n, parentEl) => {
    if (!n || typeof n !== 'object' || seen.has(n)) return;
    seen.add(n);
    if (Array.isArray(n)) return n.forEach((x) => visit(x, parentEl));
    let here = parentEl;
    if (n.name && Array.isArray(n.attributes) && Array.isArray(n.inputs) && n.sourceSpan?.start !== undefined && n.startSourceSpan) {
      n.__parentEl = parentEl;
      els.push(n);
      here = n;
    }
    for (const k of Object.keys(n)) {
      if (/Span$|^parent$|^i18n$|^references$|^variables$|^__parentEl$/.test(k)) continue;
      visit(n[k], here);
    }
  };
  visit(parsed.nodes, null);
  return { nodes: parsed.nodes, errors: parsed.errors, els };
}

// ── ตรวจว่า selector "อาจ" ตรงกับ element ไหม (superset) โดยใช้โครง template ──────────────────
const classFiles = new Map(); // ชื่อคลาส → ไฟล์ที่มีคำนี้อยู่ (ใช้ดูว่าเป็นคลาสเฉพาะที่หรือไม่)
function compMay(nodes, info) {
  for (const p of nodes) {
    if (p.type === 'tag') { if (info.tag !== p.value) return false; }
    else if (p.type === 'class') { if (!info.unknownClasses && !info.classes.has(p.value)) return false; }
    else if (p.type === 'pseudo') {
      const v = p.value;
      if (v === ':is' || v === ':where') { if (!p.nodes.some((x) => compMay(x.nodes, info))) return false; }
      else if (v === ':not') { if (p.nodes.some((x) => compSure(x.nodes, info))) return false; }
      else if (v === ':host') { if (!info.isHost) return false; }
    }
  }
  return true;
}
function compSure(nodes, info) {
  return nodes.length > 0 && nodes.every((p) => (p.type === 'tag' && info.tag === p.value) || (p.type === 'class' && !info.unknownClasses && info.classes.has(p.value)));
}
function selMay(parts, info, file) {
  const comps = [[]];
  const combs = [];
  for (const p of parts) {
    if (p.type === 'combinator') { combs.push(p.value.trim() || ' '); comps.push([]); } else comps[comps.length - 1].push(p);
  }
  let i = comps.length - 1;
  let cur = info;
  if (!compMay(comps[i], cur)) return false;
  while (i > 0) {
    const c = combs[i - 1];
    const P = comps[i - 1];
    if (cur.isHost) return true;
    if (c === '>') {
      const par = cur.parent ?? cur.hostInfo;
      if (!compMay(P, par)) return false;
      cur = par; i--; continue;
    }
    if (c === ' ') {
      let anc = cur.parent ?? cur.hostInfo;
      for (;;) {
        if (compMay(P, anc)) return true;
        if (anc.isHost) break;
        anc = anc.parent ?? anc.hostInfo;
      }
      // ไม่พบใน template ของไฟล์นี้ → อาจมีตัวบรรพบุรุษอยู่นอกคอมโพเนนต์ เว้นแต่คลาสนั้นมีเฉพาะในไฟล์นี้
      const cls = P.filter((x) => x.type === 'class').map((x) => x.value);
      if (cls.length > 0 && cls.every((k) => [...(classFiles.get(k) ?? [])].every((f) => f === file))) return false;
      return true;
    }
    return true; // + ~ : ไม่ตรวจ ถือว่าอาจตรง
  }
  return true;
}

async function processFile(file) {
  const src = readFileSync(file, 'utf8');
  const stats = { file: relative(process.cwd(), file), rules: 0, declsTotal: 0, declsMoved: 0, why: {} };
  const why = (r) => { stats.why[r] = (stats.why[r] ?? 0) + 1; };
  if (/ViewEncapsulation\.None/.test(src)) { why('encapsulation-none'); return { stats }; }
  const styles = findBlock(src, 'styles');
  const tpl = findBlock(src, 'template');
  if (!styles || !tpl) { why('no-inline-styles-or-template'); return { stats }; }
  if (styles.unsafe || tpl.unsafe) { why('interpolated-template'); return { stats }; }

  let cssRoot;
  try { cssRoot = postcss.parse(styles.body); } catch { why('css-parse-fail'); return { stats }; }
  const { els, errors } = elementsOf(tpl.body);
  if (errors?.length) { why('template-parse-fail'); return { stats }; }

  // กฎของไฟล์นี้ (สำหรับตรวจชนกัน) — [_ngcontent] เพิ่ม (0,1,0)
  const localRules = flattenRules(cssRoot, { scopeAttr: true });
  const localTextAll = styles.body;
  const restOfTs = src.slice(0, styles.start) .replace(tpl.body, '') + src.slice(styles.end);

  // element ต่อ class
  const hostTag = /selector:\s*'([^']+)'/.exec(src)?.[1] ?? 'app-unknown';
  const hostInfo = { tag: hostTag, classes: new Set(), unknownClasses: true, isHost: true };
  const infoOf = new Map();
  const infos = els.map((e) => {
    const cls = e.attributes.find((a) => a.name === 'class');
    const staticTokens = cls ? cls.value.split(/\s+/).filter(Boolean) : [];
    const dynClasses = e.inputs.filter((i) => i.name.startsWith('class.')).map((i) => i.name.slice(6));
    const dynAll = e.inputs.some((i) => i.name === 'class' || i.name === 'ngClass') || e.attributes.some((a) => /^ngClass$/i.test(a.name));
    const interp = cls && /\{\{/.test(cls.value);
    const info = { el: e, tag: e.name.replace(/^:\w+:/, ''), cls, staticTokens, dynClasses, dynAll, interp, classes: new Set([...staticTokens, ...dynClasses]), unknownClasses: dynAll, hostInfo, parent: null };
    infoOf.set(e, info);
    return info;
  });
  for (const i of infos) i.parent = i.el.__parentEl ? infoOf.get(i.el.__parentEl) ?? null : null;

  const removeDecls = []; // postcss decl node

  const classAdds = new Map(); // name → string[]
  for (const rule of cssRoot.nodes.filter((n) => n.type === 'rule')) {
    const decls0 = rule.nodes.filter((n) => n.type === 'decl');
    stats.rules++;
    stats.declsTotal += decls0.length;
    if (rule.nodes.some((n) => n.type === 'rule')) { why('nested'); continue; }
    const m = /^\.([\w-]+)$/.exec(rule.selector.trim());
    if (!m) { why('selector-not-single-class'); if (process.env.SEL) console.log('SEL', rule.selector.trim().replace(/s+/g, ' '), decls0.length); continue; }
    const name = m[1];
    const users = infos.filter((i) => i.staticTokens.includes(name) || i.dynClasses.includes(name));
    if (users.length === 0) { why('class-unused-in-template'); continue; }
    if (users.some((u) => u.dynClasses.includes(name) || u.dynAll || u.interp || !u.cls)) { why('dynamic-class-use'); continue; }
    if ((localTextAll.match(new RegExp(`\\.${name}(?![\\w-])`, 'g'))?.length ?? 0) > 1) { why('class-mentioned-elsewhere-in-styles'); continue; }
    if (new RegExp('([\'"`.])' + name + '([\'"`\\s])').test(restOfTs)) { why('class-referenced-in-ts'); continue; }
    if (globalClassNames.has(name)) { why('class-also-global'); continue; }
    if (e2eClassNames.has(name)) { why('class-in-e2e'); continue; }
    const ours = add(spec(rule.selector.trim()), [0, 1, 0]);
    const done = [];
    for (const d of decls0) {
      if (d.important) { why('important'); continue; }
      if (BLOCK_PROPS.test(d.prop)) { why('kept-css:' + (d.prop.startsWith('--') ? 'custom-prop' : d.prop)); continue; }
      let conflict = false, conflictText = '', lower = false, higher = false;
      for (const u of users) {
        const have = new Set([...u.staticTokens, ...u.dynClasses]);
        for (const r of [...globalRules, ...localRules]) {
          if (r.text === rule.selector.trim() && localRules.includes(r)) continue;
          if (!selMay(r.parts, u, resolve(file))) continue;
          if (!r.props.some((p) => family(p) === family(d.prop))) continue;
          if ([...r.important].some((p) => family(p) === family(d.prop))) continue;
          if (cmp(r.spec, ours) <= 0) { lower = true; conflictText = r.text; } else higher = true;
        }
      }
      // เดิมกฎนี้ชนะกฎ specificity ต่ำกว่า: ถ้าไม่มีกฎ specificity สูงกว่าที่ตั้ง property เดียวกัน ใช้ utility แบบ ! (important) ให้ผลเท่าเดิม
      conflict = lower && higher;
      const bang = lower && !higher;
      if (conflict) { why('conflict-with-lower-or-equal-specificity-rule'); if (process.env.DBG) console.log('CONFLICT', stats.file, name, d.prop, 'vs', conflictText); continue; }
      done.push(Object.assign(d, { __bang: bang }));
    }
    const fams = done.map((d) => family(d.prop));
    if (new Set(fams).size !== fams.length) { why('overlapping-decls-in-rule'); continue; }
    const classes = [];
    const movedDecls = [];
    for (const d of done) {
      let chosen = null;
      for (const c0 of candidates(d.prop, d.value)) {
        const c = d.__bang ? c0 + '!' : c0;
        if (await verify(c, d.prop, d.value)) { chosen = c; break; }
      }
      if (!chosen) { why('tailwind-output-mismatch'); continue; }
      classes.push(chosen);
      movedDecls.push(d);
    }
    if (movedDecls.length === 0) continue;
    classAdds.set(name, classes);
    stats.declsMoved += movedDecls.length;
    movedDecls.forEach((d) => removeDecls.push(d));
  }


  if (classAdds.size === 0) return { stats };

  // แทรก utility ต่อท้ายชื่อคลาสเดิมใน class="…"
  const out = [];
  for (const u of infos) {
    if (!u.cls || u.interp) continue;
    const add = u.staticTokens.filter((t) => classAdds.has(t));
    if (add.length === 0) continue;
    const next = u.staticTokens.flatMap((t) => (classAdds.has(t) ? [t, ...classAdds.get(t)] : [t]));
    out.push({ start: u.cls.valueSpan.start.offset, end: u.cls.valueSpan.end.offset, text: next.join(' ') });
  }
  out.sort((a, b) => b.start - a.start);
  let newTpl = tpl.body;
  for (const e of out) newTpl = newTpl.slice(0, e.start) + e.text + newTpl.slice(e.end);

  // ลบ decl ที่ย้ายแล้ว (และกฎที่ว่าง)
  for (const d of removeDecls) { const p = d.parent; d.remove(); if (p && p.nodes.every((n) => n.type !== 'decl' && n.type !== 'rule')) p.remove(); }
  // คงช่องว่างท้ายบล็อกเดิมไว้ (กัน diff เปลี่ยนบรรทัดปิด)
  const tail = /\s*$/.exec(styles.body)[0];
  const newCss = cssRoot.toString().trimEnd() + tail;

  // แทนที่ในซอร์ส (ท้ายก่อนเพื่อ offset ไม่เลื่อน)
  const pieces = [
    { start: styles.start, end: styles.end, text: newCss },
    { start: tpl.start, end: tpl.end, text: newTpl },
  ].sort((a, b) => b.start - a.start);
  let result = src;
  for (const p of pieces) result = result.slice(0, p.start) + p.text + result.slice(p.end);
  stats.classes = [...classAdds.keys()];
  stats.addedClasses = [...classAdds.values()].flat();
  return { stats, result };
}

// ชื่อคลาสที่ห้ามย้าย: มีใน CSS ส่วนกลาง หรือ e2e
const globalClassNames = new Set();
globalRoot.walkRules((r) => { for (const m of r.selector.matchAll(/\.([\w-]+)/g)) globalClassNames.add(m[1]); });
const e2eClassNames = new Set();
const walk = (d, ext) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(join(d, e.name), ext)) : ext.test(e.name) ? [join(d, e.name)] : []);
for (const f of [...walk('e2e', /\.ts$/), ...walk('src', /\.spec\.ts$/)]) for (const m of readFileSync(f, 'utf8').matchAll(/\.([a-zA-Z][\w-]+)/g)) e2eClassNames.add(m[1]);

for (const f of walk('src/app', /.ts$/)) {
  const key = resolve(f);
  for (const t of new Set(readFileSync(f, 'utf8').match(/[A-Za-z][\w-]*/g) ?? [])) {
    if (!classFiles.has(t)) classFiles.set(t, new Set());
    classFiles.get(t).add(key);
  }
}
// โทเคนคลาสทั้งหมดที่ template/TS ใช้อยู่ก่อนย้าย (class="…" · [class.x] · classList/'x') — ต้องรันบนซอร์สที่ยังไม่ถูกแก้ (git checkout -- src/app ก่อน)
for (const f of walk('src/app', /\.ts$/)) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(/\bclass="([^"]*)"/g)) for (const t of m[1].split(/\s+/)) if (t && !t.includes('{')) usedClassTokens.add(t);
  for (const m of text.matchAll(/\[class\.([\w-]+)\]/g)) usedClassTokens.add(m[1]);
  for (const m of text.matchAll(/\bclass(?:List)?\b[^;\n]*?'([\w-]+)'/g)) usedClassTokens.add(m[1]);
}
const files = targets.flatMap((t) => (statSync(t).isDirectory() ? walk(t, /\.ts$/) : [t])).filter((f) => !/\.spec\.ts$/.test(f));
const usedClasses = new Set();
let total = { rules: 0, declsTotal: 0, declsMoved: 0, files: 0 };
const reasons = {};
for (const f of files) {
  const { stats, result } = await processFile(f);
  total.rules += stats.rules; total.declsTotal += stats.declsTotal; total.declsMoved += stats.declsMoved;
  if (stats.declsMoved > 0) total.files++;
  for (const [k, v] of Object.entries(stats.why)) reasons[k] = (reasons[k] ?? 0) + v;
  if (REPORT && stats.declsTotal) console.log(`${stats.file}: ${stats.declsMoved}/${stats.declsTotal} decls`);
  if (WRITE && result) { writeFileSync(f, result); for (const c of stats.addedClasses ?? []) usedClasses.add(c); }
}
console.log(JSON.stringify({ ...total, reasons }, null, 1));

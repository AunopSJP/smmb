// สร้าง src/tailwind.css (โทเคนเดิมใน styles.css → @theme inline) : node visual/gen-theme.mjs
// โทเคนจริงยังอยู่ใน styles.css (สลับตามธีม/โหมดด้วยตัวแปร CSS) · Tailwind แค่อ้างถึง var(--โทเคน) ด้วย `inline`
import { readFileSync, writeFileSync } from 'node:fs';

const css = readFileSync('src/styles.css', 'utf8');
const tokens = new Map();
// โทเคนที่ประกาศที่ใดก็ได้ในไฟล์ (บางตัว เช่น --line-strong อยู่ใน .admin-layout / media query ไม่ใช่ :root)
for (const m of css.matchAll(/^\s+(--[\w-]+):\s*([^;]+);/gm)) if (!tokens.has(m[1])) tokens.set(m[1], m[2].trim());
const isColor = (v, seen = new Set()) => {
  if (/^(#|rgb|hsl|color-mix|transparent)/.test(v)) return true;
  const ref = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
  return !!ref && tokens.has(ref) && !seen.has(ref) && isColor(tokens.get(ref), new Set([...seen, ref]));
};
const SKIP_COLOR = /^--(shadow|font|fs-|fw-|dur-|ease|radius|gap|text-scale|spacing)/;
const lines = [];
const colors = [...tokens].filter(([k, v]) => !SKIP_COLOR.test(k) && isColor(v)).map(([k]) => k);
for (const k of colors) lines.push(`--color-${k.slice(2)}: var(${k});`);
lines.push('');
for (const [k] of tokens) {
  if (/^--fs-/.test(k)) lines.push(`--text-${k.slice(5)}: var(${k});`);
  if (/^--fw-/.test(k)) lines.push(`--font-weight-${k.slice(5)}: var(${k});`);
}
lines.push('--font-weight-normal: 400;', '--font-weight-medium: 500;', '--font-weight-semibold: 600;', '--font-weight-bold: 700;');
lines.push('--font-sans: var(--font);', '--font-mono: var(--font-mono, "JetBrains Mono", ui-monospace, monospace);', '');
// มุมโค้ง: ใช้ชื่อใหม่ (ห้ามซ้ำกับตัวแปรเดิม --radius-* เพราะ inline จะวนรอบตัวเอง)
lines.push('--radius-chip: var(--radius-xs);', '--radius-control: var(--radius-sm);', '--radius-card: var(--radius);', '--radius-sheet: var(--radius-lg);', '--radius-pill: 999px;', '');

lines.push('--spacing: 4px;', '--animate-skeleton: skeleton-pulse 1.4s ease-in-out infinite;', '');
lines.push(
  '--radius-row: 10px;',
  '--shadow-float: 0 1px 2px rgb(0 0 0 / 6%), 0 8px 24px rgb(0 0 0 / 10%);',
  '--shadow-overlay: 0 2px 6px rgb(0 0 0 / 8%), 0 24px 64px rgb(0 0 0 / 18%);',
  '',
);
// breakpoint เดิม: ≤700 / ≥701 · ≤1023 / ≥1024 · ≥1280 (max-* ของ Tailwind เป็น "<" จึงตรงขอบ)
lines.push('--breakpoint-sm: 701px;', '--breakpoint-lg: 1024px;', '--breakpoint-xl: 1280px;');

// ── DaisyUI v5 (เอกสารกำหนด) — prefix d- เพื่อไม่ชนคลาสเดิมของโปรเจ็ค ──
// ธีม 2 ชุดตาม docs/ui-marlow.md · ชื่อ light/dark เพื่อใช้ data-theme เดิมของ DisplaySettings
const daisy = `@plugin "daisyui" {
  prefix: "d-";
  themes: false;
  logs: false;
  /* เฉพาะคอมโพเนนต์ที่ใช้/จะใช้ในหน้าผู้ดูแล — ลด CSS ที่ไม่ใช้ (Tech-Stack: DaisyUI เป็นเฟอร์นิเจอร์) */
  include: alert, avatar, badge, breadcrumbs, button, card, checkbox, divider, drawer, dropdown, indicator, input, kbd, link, loading, menu, modal, navbar, progress, select, skeleton, stat, tab, table, textarea, toast, toggle, tooltip;
}

@plugin "daisyui/theme" {
  name: "light";
  default: true;
  prefersdark: false;
  color-scheme: light;

  --color-base-100: #ffffff;
  --color-base-200: #f6f6f5;
  --color-base-300: #f3f3f2;
  --color-base-content: #0a0a0a;
  --color-primary: #9a2f36;
  --color-primary-content: #ffffff;
  --color-secondary: #f3f3f2;
  --color-secondary-content: #0a0a0a;
  --color-accent: #9a2f36;
  --color-accent-content: #ffffff;
  --color-neutral: #0a0a0a;
  --color-neutral-content: #ffffff;
  --color-info: #2c5fdd;
  --color-info-content: #fafafa;
  --color-success: #137738;
  --color-success-content: #fafafa;
  --color-warning: #a84f00;
  --color-warning-content: #171717;
  --color-error: #cc2631;
  --color-error-content: #fafafa;

  --radius-selector: 6px;
  --radius-field: 8px;
  --radius-box: 12px;
  --size-selector: 0.25rem;
  --size-field: 0.25rem;
  --border: 1px;
  --depth: 0;
  --noise: 0;
}

@plugin "daisyui/theme" {
  name: "dark";
  default: false;
  prefersdark: true;
  color-scheme: dark;

  --color-base-100: #151515;
  --color-base-200: #090909;
  --color-base-300: #202020;
  --color-base-content: #f5f5f5;
  --color-primary: #d4787f;
  --color-primary-content: #0a0a0a;
  --color-secondary: #202020;
  --color-secondary-content: #f5f5f5;
  --color-accent: #d4787f;
  --color-accent-content: #0a0a0a;
  --color-neutral: #f5f5f5;
  --color-neutral-content: #0f0f0f;
  --color-info: #6ca8ff;
  --color-info-content: #171717;
  --color-success: #59d38c;
  --color-success-content: #171717;
  --color-warning: #fcb442;
  --color-warning-content: #171717;
  --color-error: #f4595b;
  --color-error-content: #fafafa;

  --radius-selector: 6px;
  --radius-field: 8px;
  --radius-box: 12px;
  --size-selector: 0.25rem;
  --size-field: 0.25rem;
  --border: 1px;
  --depth: 0;
  --noise: 0;
}`;

const out = `/* Tailwind v4 — สร้างโดย visual/gen-theme.mjs (แก้ที่สคริปต์ ไม่แก้มือ) · ดู docs/TAILWIND_MIGRATION.md
   - โทเคนจริง (สี/ขนาด/ธีมมืด/โหมดง่าย/--text-scale) อยู่ใน styles.css เป็นตัวแปร CSS · @theme inline แค่ผูกชื่อ utility → var(--โทเคน)
     ธีมมืด · data-mode · ขนาดตัวอักษรจึงไหลตามอัตโนมัติ (ไม่ resolve ค่าครั้งเดียวที่ :root)
   - ไม่เปิด Preflight · ไม่ใช้ค่าเริ่มต้นของ Tailwind (--*: initial) */
@layer theme, base, components, utilities;
@import 'tailwindcss/utilities.css' layer(utilities);
@source './app';

${daisy}

@theme inline {
  --*: initial;
  ${lines.join('\n  ')}
}

@keyframes skeleton-pulse {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.55;
  }
}

/* variant ของแอป */
@custom-variant easy (:root[data-mode='easy'] &);
@custom-variant hover-device (@media (hover: hover) { &:hover });
@custom-variant coarse (@media (pointer: coarse));
`;
writeFileSync('src/tailwind.css', out);
console.log(colors.length, 'colors');

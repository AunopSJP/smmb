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
// breakpoint เดิม: ≤700 / ≥701 · ≤1023 / ≥1024 · ≥1280 (max-* ของ Tailwind เป็น "<" จึงตรงขอบ)
lines.push('--breakpoint-sm: 701px;', '--breakpoint-lg: 1024px;', '--breakpoint-xl: 1280px;');

const out = `/* Tailwind v4 — สร้างโดย visual/gen-theme.mjs (แก้ที่สคริปต์ ไม่แก้มือ) · ดู docs/TAILWIND_MIGRATION.md
   - โทเคนจริง (สี/ขนาด/ธีมมืด/โหมดง่าย/--text-scale) อยู่ใน styles.css เป็นตัวแปร CSS · @theme inline แค่ผูกชื่อ utility → var(--โทเคน)
     ธีมมืด · data-mode · ขนาดตัวอักษรจึงไหลตามอัตโนมัติ (ไม่ resolve ค่าครั้งเดียวที่ :root)
   - ไม่เปิด Preflight · ไม่ใช้ค่าเริ่มต้นของ Tailwind (--*: initial) */
@layer theme, base, components, utilities;
@import 'tailwindcss/utilities.css' layer(utilities);
@source './app';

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

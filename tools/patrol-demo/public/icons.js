// ไอคอน Lucide (lucide-static) · โหลดไฟล์ SVG ครั้งเดียวตอนเปิดเว็บ แล้วใช้แบบ inline (สีตาม currentColor)
const cache = new Map();

/** ชื่อไอคอนที่ใช้ทั้งเว็บ (ชื่อไฟล์ของ Lucide) */
export const UI_ICONS = [
  'chevron-left', 'log-out', 'pencil', 'printer', 'list-checks', 'scan-qr-code', 'check', 'x', 'triangle-alert',
  'navigation', 'plus', 'locate-fixed', 'maximize', 'map-pin', 'bell', 'camera', 'building-2', 'download',
  'circle-check', 'clock', 'layers', 'map', 'keyboard', 'chevron-right', 'house',
];
/** ไอคอนที่เลือกให้ประเภทจุดตรวจได้ (ต้องตรงกับ GROUP_ICONS ใน server.mjs) */
export const GROUP_ICONS = [
  'map-pin', 'door-open', 'fence', 'car', 'truck', 'warehouse', 'package', 'zap', 'flame', 'fire-extinguisher',
  'building-2', 'flag', 'trees', 'droplets', 'cctv', 'snowflake', 'utensils', 'shield-check',
];

export async function loadIcons(names = [...UI_ICONS, ...GROUP_ICONS]) {
  await Promise.all(
    [...new Set(names)].filter((n) => !cache.has(n)).map(async (n) => {
      const res = await fetch(`/vendor/lucide/${n}.svg`);
      if (!res.ok) return;
      const svg = await res.text();
      // เก็บเฉพาะเนื้อในของ <svg> ไว้ประกอบใหม่ตามขนาดที่ใช้
      const inner = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'));
      cache.set(n, inner.trim());
    }),
  );
}

/** <svg> ของไอคอน · size เป็น px · stroke = ความหนาเส้น */
export function ic(name, size = 20, stroke = 2) {
  const inner = cache.get(name) || cache.get('map-pin') || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

// สลับหมวด + ธีม + ลูกเล่นของต้นแบบ (ไม่มีการเรียกเซิร์ฟเวอร์)
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const show = (k) => {
  $$('.gal-area').forEach((s) => s.classList.toggle('on', s.id === 'a-' + k));
  $$('.area-nav button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.area === k));
  history.replaceState(null, '', '#' + k);
  window.scrollTo(0, 0);
};
$$('.area-nav button').forEach((b) => (b.onclick = () => show(b.dataset.area)));
if (location.hash && document.getElementById('a-' + location.hash.slice(1))) show(location.hash.slice(1));
$$('.gal-bar [data-theme]').forEach((b) => (b.onclick = () => {
  document.documentElement.dataset.theme = b.dataset.theme;
  $$('.gal-bar [data-theme]').forEach((x) => x.setAttribute('aria-pressed', x === b));
}));

// แถบบนเป็นกระจกเมื่อเลื่อน · แท็บล่างหดเมื่อเลื่อนลง
$$('.phone .screen').forEach((s) => {
  const t = s.parentElement.querySelector('.tabbar');
  let last = 0;
  s.addEventListener('scroll', () => {
    const y = s.scrollTop;
    s.classList.toggle('scrolled', y > 24);
    if (t && Math.abs(y - last) > 6) { t.classList.toggle('min', y > last && y > 80); last = y; }
  }, { passive: true });
});

// SOS กดค้าง 3 วิ (ตัวอย่าง ไม่ส่งจริง)
$$('.sos-hold').forEach((b) => {
  const txt = b.querySelector('.txt');
  let timer = 0;
  const idle = 'กดค้างไว้ 3 วินาที เพื่อส่ง SOS';
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (b.classList.contains('sent')) return;
    b.classList.add('holding');
    txt.textContent = 'กดค้างต่อ…';
    timer = setTimeout(() => { b.classList.remove('holding'); b.classList.add('sent'); txt.textContent = 'ส่ง SOS แล้ว (ตัวอย่าง) · แตะเพื่อรีเซ็ต'; }, 3000);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) => b.addEventListener(t, () => {
    if (b.classList.contains('sent') || !b.classList.contains('holding')) return;
    clearTimeout(timer);
    b.classList.remove('holding');
    txt.textContent = 'ยังไม่ได้ส่ง · กดค้างไว้ 3 วินาที';
  }));
  b.addEventListener('click', () => { if (b.classList.contains('sent')) { b.classList.remove('sent'); txt.textContent = idle; } });
});

// ลาย QR ตัวอย่าง (ไม่ใช่ QR จริง) · <svg class="fakeqr" data-seed="7">
$$('svg.fakeqr').forEach((svg) => {
  const n = 29;
  let seed = +(svg.dataset.seed || 7);
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const finder = (x, y) => (cx, cy) => {
    const dx = cx - x, dy = cy - y;
    if (dx < 0 || dy < 0 || dx > 6 || dy > 6) return null;
    return dx === 0 || dy === 0 || dx === 6 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4);
  };
  const fs = [finder(0, 0), finder(n - 7, 0), finder(0, n - 7)];
  let out = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = null;
    for (const f of fs) { const r = f(x, y); if (r !== null) v = r; }
    const near = (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
    if (v === null) v = near ? false : rnd() > 0.52;
    if (v) out += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
  }
  svg.setAttribute('viewBox', `0 0 ${n} ${n}`);
  svg.innerHTML = `<g fill="#1f1f1f">${out}</g>`;
});

// แผนที่ตัวอย่าง · <svg class="fakemap" data-pins="ok ok bad todo" data-zone data-home>
$$('svg.fakemap').forEach((svg, k) => {
  let seed = 11 + k * 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const W = 340, H = +(svg.dataset.h || 200);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const css = getComputedStyle(svg);
  let g = `<rect width="${W}" height="${H}" fill="var(--map-bg)"/>`;
  g += `<path d="M0 ${H * 0.35} Q${W * 0.4} ${H * 0.25} ${W} ${H * 0.45}" stroke="var(--map-line)" stroke-width="10" fill="none"/>`;
  g += `<path d="M${W * 0.3} 0 L${W * 0.38} ${H}" stroke="var(--map-line)" stroke-width="7" fill="none"/>`;
  g += `<path d="M${W * 0.72} 0 Q${W * 0.65} ${H * 0.6} ${W * 0.8} ${H}" stroke="var(--map-line)" stroke-width="5" fill="none"/>`;
  if (svg.hasAttribute('data-zone')) g += `<polygon points="${W * 0.12},${H * 0.14} ${W * 0.86},${H * 0.1} ${W * 0.92},${H * 0.82} ${W * 0.2},${H * 0.9}" fill="color-mix(in srgb, var(--accent) 8%, transparent)" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  const col = { ok: 'var(--ok)', bad: 'var(--bad)', warn: 'var(--warn)', todo: 'var(--placeholder)', ink: 'var(--ink)', acc: 'var(--accent)' };
  (svg.dataset.pins || '').split(' ').filter(Boolean).forEach((s, i) => {
    const x = W * (0.18 + rnd() * 0.64), y = H * (0.2 + rnd() * 0.6);
    g += `<circle cx="${x}" cy="${y}" r="9" fill="${col[s] || col.ink}" stroke="var(--b100)" stroke-width="2.5"/>`;
    if (svg.hasAttribute('data-num')) g += `<text x="${x}" y="${y + 3.5}" text-anchor="middle" font-size="9" font-weight="600" fill="#fff">${i + 1}</text>`;
  });
  if (svg.hasAttribute('data-home')) g += `<g transform="translate(${W / 2 - 14},${H / 2 - 34})"><path d="M14 0C6 0 0 6 0 14c0 10 14 22 14 22s14-12 14-22C28 6 22 0 14 0z" fill="var(--accent)"/><circle cx="14" cy="14" r="5" fill="#fff"/></g>`;
  if (svg.hasAttribute('data-me')) g += `<circle cx="${W * 0.42}" cy="${H * 0.62}" r="18" fill="color-mix(in srgb, var(--info) 18%, transparent)"/><circle cx="${W * 0.42}" cy="${H * 0.62}" r="7" fill="var(--info)" stroke="#fff" stroke-width="2.5"/>`;
  svg.innerHTML = g;
  void css;
});

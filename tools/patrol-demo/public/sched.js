// ตัวตั้งรอบตรวจ: เลือกวัน + (ทุก N ชั่วโมง ในช่วงเวลา) หรือ (ตามเวลาที่กำหนด)
const DAY_TH = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const EVERY = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 12];
const DURATION = [15, 30, 45, 60, 90, 120, 180];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const toMin = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};
const fmtMin = (m) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const hoursLabel = (h) => (h < 1 ? `${h * 60} นาที` : `${h} ชม.`);

/** สรุปเป็นประโยคสั้น เช่น "ทุกวัน · ทุก 2 ชม. ตลอดวัน" */
export function scheduleText(s) {
  if (!s) return '—';
  const days = s.days.length === 7 ? 'ทุกวัน'
    : sameSet(s.days, [1, 2, 3, 4, 5]) ? 'จันทร์–ศุกร์'
    : sameSet(s.days, [0, 6]) ? 'เสาร์–อาทิตย์'
    : DAY_ORDER.filter((d) => s.days.includes(d)).map((d) => DAY_TH[d]).join(' ');
  if (s.mode === 'times') return `${days} · ${s.times.join(', ')} (รอบละ ${s.duration_min} นาที)`;
  const allDay = toMin(s.from) === 0 && (s.to === '24:00' || s.to === '00:00');
  return `${days} · ทุก ${hoursLabel(s.every_h)} ${allDay ? 'ตลอดวัน' : `${s.from}–${s.to === '24:00' ? '00:00' : s.to}`}`;
}
const sameSet = (a, b) => a.length === b.length && b.every((x) => a.includes(x));

/** รายการเวลาเริ่มรอบในหนึ่งวัน (ไว้แสดงตัวอย่าง) */
function preview(s) {
  if (s.mode === 'times') return s.times;
  const from = toMin(s.from);
  let to = s.to === '24:00' ? 1440 : toMin(s.to);
  if (to <= from) to += 1440;
  const out = [];
  for (let t = from; t < to && out.length < 60; t += Math.round(s.every_h * 60)) out.push(fmtMin(t));
  return out;
}

export function scheduleEditor(root, initial, onChange) {
  let s = structuredClone(initial);
  if (!s.times) s.times = ['22:00', '01:00', '04:00'];
  if (!s.duration_min) s.duration_min = 60;
  if (!s.every_h) s.every_h = 2;
  if (!s.from) s.from = '00:00';
  if (!s.to) s.to = '24:00';

  const draw = () => {
    const pv = s.days.length ? preview(s) : [];
    root.innerHTML = `
      <div class="stack">
        <div>
          <div class="row" style="margin-bottom:8px"><h3>วันที่ตรวจ</h3><span class="spacer"></span>
            <button type="button" class="btn ghost sm" data-preset="all">ทุกวัน</button>
            <button type="button" class="btn ghost sm" data-preset="wk">จ–ศ</button>
          </div>
          <div class="days">${DAY_ORDER.map((d) => `<button type="button" data-day="${d}" aria-pressed="${s.days.includes(d)}" aria-label="วัน${DAY_TH[d]}">${DAY_TH[d]}</button>`).join('')}</div>
        </div>
        <div>
          <h3 style="margin-bottom:8px">เวลาตรวจ</h3>
          <div class="seg" role="group">
            <button type="button" data-mode="interval" aria-pressed="${s.mode !== 'times'}">ทุกกี่ชั่วโมง</button>
            <button type="button" data-mode="times" aria-pressed="${s.mode === 'times'}">ตามเวลาที่กำหนด</button>
          </div>
        </div>
        ${s.mode === 'times' ? `
          <div class="stack">
            ${s.times.map((t, i) => `
              <div class="row">
                <input class="input" type="time" value="${esc(t)}" data-time="${i}" aria-label="เวลาเริ่มรอบที่ ${i + 1}">
                <button type="button" class="btn secondary sm" data-del-time="${i}" ${s.times.length < 2 ? 'disabled' : ''}>ลบ</button>
              </div>`).join('')}
            <button type="button" class="btn secondary sm" data-add-time>+ เพิ่มเวลา</button>
            <label class="field"><span>แต่ละรอบให้เวลาเดินตรวจ</span>
              <select class="input" data-duration>${DURATION.map((m) => `<option value="${m}" ${m === s.duration_min ? 'selected' : ''}>${m} นาที</option>`).join('')}</select>
            </label>
          </div>` : `
          <div class="stack">
            <label class="field"><span>ตรวจทุก</span>
              <select class="input" data-every>${EVERY.map((h) => `<option value="${h}" ${h === s.every_h ? 'selected' : ''}>${hoursLabel(h)}</option>`).join('')}</select>
            </label>
            <div class="row">
              <label class="field" style="flex:1"><span>ตั้งแต่</span><input class="input" type="time" value="${esc(s.from)}" data-from></label>
              <label class="field" style="flex:1"><span>ถึง</span><input class="input" type="time" value="${esc(s.to === '24:00' ? '00:00' : s.to)}" data-to></label>
            </div>
            <div class="help">ตั้ง "ถึง" น้อยกว่า "ตั้งแต่" = ข้ามเที่ยงคืน · 00:00 ถึง 00:00 = ตลอดวัน</div>
          </div>`}
        <div class="notice">${s.days.length ? `วันที่ตรวจมี <b>${pv.length} รอบ</b>: ${pv.slice(0, 14).join(', ')}${pv.length > 14 ? ' …' : ''}` : 'เลือกวันอย่างน้อยหนึ่งวัน'}</div>
      </div>`;
  };

  const emit = () => {
    draw();
    onChange?.(get());
  };
  const get = () => {
    if (!s.days.length) return null;
    if (s.mode === 'times') return { days: s.days, mode: 'times', times: s.times.filter(Boolean), duration_min: s.duration_min };
    return { days: s.days, mode: 'interval', every_h: s.every_h, from: s.from, to: s.to === '00:00' ? '24:00' : s.to };
  };

  root.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.day) {
      const d = Number(b.dataset.day);
      s.days = s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d];
    } else if (b.dataset.preset) {
      s.days = b.dataset.preset === 'all' ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
    } else if (b.dataset.mode) {
      s.mode = b.dataset.mode;
    } else if (b.hasAttribute('data-add-time')) {
      s.times.push('12:00');
    } else if (b.dataset.delTime) {
      s.times.splice(Number(b.dataset.delTime), 1);
    } else return;
    emit();
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.time !== undefined) s.times[Number(t.dataset.time)] = t.value;
    else if (t.hasAttribute('data-duration')) s.duration_min = Number(t.value);
    else if (t.hasAttribute('data-every')) s.every_h = Number(t.value);
    else if (t.hasAttribute('data-from')) s.from = t.value || '00:00';
    else if (t.hasAttribute('data-to')) s.to = t.value || '00:00';
    else return;
    emit();
  });
  draw();
  return { get };
}

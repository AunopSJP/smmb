// คำนวณรอบตรวจจากตารางที่เจ้าของตั้ง · เวลาไทย (UTC+7 ไม่มี DST)
// schedule = { days:[0..6 อา=0], mode:'interval', every_h, from:'HH:mm', to:'HH:mm' }
//          | { days, mode:'times', times:['HH:mm'], duration_min }
const TZ = 7 * 3600e3;
const DAY = 86400e3;

export const DEFAULT_SCHEDULE = { days: [0, 1, 2, 3, 4, 5, 6], mode: 'interval', every_h: 2, from: '00:00', to: '24:00' };

const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

function roundsForDay(schedule, dayStartUtc) {
  const weekday = new Date(dayStartUtc + TZ).getUTCDay();
  if (!schedule.days.includes(weekday)) return [];
  const out = [];
  if (schedule.mode === 'times') {
    for (const t of schedule.times) {
      const s = toMin(t);
      out.push([s, s + schedule.duration_min]);
    }
  } else {
    const from = toMin(schedule.from);
    let to = toMin(schedule.to);
    if (to <= from) to += 1440; // ข้ามเที่ยงคืน
    const step = Math.round(schedule.every_h * 60);
    for (let t = from; t < to; t += step) out.push([t, Math.min(t + step, to)]);
  }
  return out.map(([a, b]) => ({ start: dayStartUtc + a * 60e3, end: dayStartUtc + b * 60e3 }));
}

function localDayStart(now) {
  return Math.floor((now + TZ) / DAY) * DAY - TZ;
}

function roundsAround(schedule, now, daysBack) {
  const today = localDayStart(now);
  const all = [];
  for (let d = daysBack; d >= -1; d--) all.push(...roundsForDay(schedule, today - d * DAY));
  return all.sort((a, b) => a.start - b.start);
}

/** รอบที่กำลังเปิดอยู่ตอนนี้ (ถ้าซ้อนกัน เอารอบที่เริ่มล่าสุด) · ไม่อยู่ในรอบ → null */
export function currentRound(schedule, now) {
  const open = roundsAround(schedule, now, 1).filter((r) => r.start <= now && now < r.end);
  return open.length ? open[open.length - 1] : null;
}

/** รอบที่จบไปแล้วภายใน N ชั่วโมงล่าสุด */
export function pastRounds(schedule, now, hours) {
  const since = now - hours * 3600e3;
  return roundsAround(schedule, now, 2).filter((r) => r.end <= now && r.end > since);
}

/** วันที่ตามเวลาไทย 'YYYY-MM-DD' → เวลาเริ่มวัน (UTC ms) */
export function bangkokDayStart(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d) - TZ;
}
export function bangkokToday(now = Date.now()) {
  return new Date(now + TZ).toISOString().slice(0, 10);
}

/** รอบที่เริ่มในวันนั้น (เวลาไทย) */
export function roundsOnDay(schedule, dateStr) {
  return roundsForDay(schedule, bangkokDayStart(dateStr));
}

/** รอบถัดไปที่ยังไม่เริ่ม (ใช้บอกว่า "รอบหน้าเริ่ม…") */
export function nextRound(schedule, now) {
  return roundsAround(schedule, now, 0).find((r) => r.start > now) || null;
}

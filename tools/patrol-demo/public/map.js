// ผังบน Leaflet: ผังรวม (ภาพ หรือแผนที่จริง) หรือผังของชั้นในอาคาร · หมุดจุดตรวจ + หมุดอาคาร + รวมกลุ่มเมื่อซูมออก
/* global L */
import { ic } from './icons.js';

const TILES = {
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    opts: { maxNativeZoom: 19, maxZoom: 21, attribution: 'Imagery © Esri' },
  },
  street: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opts: { maxNativeZoom: 19, maxZoom: 21, attribution: '© OpenStreetMap' },
  },
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** สถานะที่แสดง: ยังไม่ตรวจ > มีปัญหาค้าง > ตรวจแล้ว > นอกรอบ */
export const shownStatus = (cp) => (cp.status === 'todo' ? 'todo' : cp.open_issues ? 'issue' : cp.status);

/** ความคืบหน้าของอาคาร (ทุกชั้นรวมกัน) */
export function buildingProgress(site, b) {
  const floorIds = new Set(b.floors.map((f) => f.id));
  const cps = site.checkpoints.filter((c) => floorIds.has(c.floor_id));
  const done = cps.filter((c) => c.status === 'done').length;
  const todo = cps.filter((c) => c.status === 'todo').length;
  const issue = cps.filter((c) => c.open_issues).length;
  return { total: cps.length, done, todo, issue, status: todo ? 'todo' : issue ? 'issue' : done ? 'done' : 'off' };
}

export class SiteMap {
  /**
   * @param {HTMLElement} el
   * @param {object} site  ข้อมูลจาก GET /api/sites/:id
   * @param {object} opt   { floorId, editable, cluster, onTap(pos), onPick(cp), onMove(cp,pos), onBuilding(b), onMoveBuilding(b,pos), showPointRadius }
   */
  constructor(el, site, opt = {}) {
    this.el = el;
    this.opt = { cluster: true, floorId: null, ...opt };
    this.site = site;
    this.floor = null;
    for (const b of site.buildings) for (const f of b.floors) if (f.id === this.opt.floorId) this.floor = f;
    this.image = this.floor ? this.floor.image : site.kind === 'image' ? site.image : null;
    this.isImage = !!this.image;
    this.markers = new Map();
    this.filter = { groups: null, statuses: null };
    this.selected = null;
    this.next = null;

    if (this.isImage) {
      const { w, h } = this.image;
      // ความสูงกล่องผังตามสัดส่วนภาพ (จอแคบไม่เหลือที่ว่างบนล่าง) · ไม่เกิน 58% ของจอ
      const fitH = Math.round((el.clientWidth * h) / w) + 16;
      el.style.minBlockSize = "0";
      el.style.blockSize = `${Math.max(260, Math.min(fitH, Math.round(innerHeight * 0.58)))}px`;
      this.map = L.map(el, { crs: L.CRS.Simple, minZoom: -5, maxZoom: 3, zoomSnap: 0.25, attributionControl: false });
      this.bounds = L.latLngBounds([0, 0], [h, w]);
      L.imageOverlay(this.image.url, this.bounds).addTo(this.map);
      this.map.fitBounds(this.bounds, { padding: [8, 8] });
      this.map.setMaxBounds(this.bounds.pad(0.4));
    } else {
      el.style.blockSize = ''; // ใช้ความสูงจาก CSS (เคยถูกตั้งตอนเปิดผังภาพ)
      el.style.minBlockSize = '';
      this.map = L.map(el, { zoomControl: true, maxZoom: 21 });
      const t = TILES[site.map_style] || TILES.satellite;
      L.tileLayer(t.url, t.opts).addTo(this.map);
      const b = site.boundary;
      L.circle([b.lat, b.lng], { radius: b.radius, color: '#fff', weight: 2, dashArray: '6 6', fillOpacity: 0.04, interactive: false }).addTo(this.map);
      this.map.fitBounds(circleBounds(b), { padding: [10, 10] });
    }

    this.layer = this.opt.cluster
      ? L.markerClusterGroup({
          showCoverageOnHover: false,
          maxClusterRadius: 56,
          spiderfyOnMaxZoom: true,
          disableClusteringAtZoom: this.isImage ? 1 : 19,
          iconCreateFunction: (c) => clusterIcon(c.getAllChildMarkers()),
        })
      : L.layerGroup();
    this.layer.addTo(this.map);
    this.bldLayer = L.layerGroup().addTo(this.map);
    this.radiusLayer = L.layerGroup().addTo(this.map);

    if (this.opt.onTap) this.map.on('click', (e) => this.opt.onTap(this.fromLatLng(e.latlng)));
    this.setSite(site);
    setTimeout(() => this.map.invalidateSize(), 50);
  }

  /** ตำแหน่ง (จุดตรวจหรืออาคาร) → LatLng บนผัง · ไม่มีพิกัดของผังแบบนี้ → กลางผัง */
  toLatLng(it) {
    if (this.isImage) {
      const { w, h } = this.image;
      return L.latLng((1 - (it.y ?? 0.5)) * h, (it.x ?? 0.5) * w);
    }
    if (it.lat == null) return L.latLng(this.site.boundary.lat, this.site.boundary.lng);
    return L.latLng(it.lat, it.lng);
  }
  fromLatLng(ll) {
    if (this.isImage) {
      const { w, h } = this.image;
      const pos = { x: clamp01(ll.lng / w), y: clamp01(1 - ll.lat / h) };
      return this.floor ? { ...pos, floor_id: this.floor.id } : pos;
    }
    return { lat: round6(ll.lat), lng: round6(ll.lng) };
  }

  setSite(site) {
    this.site = site;
    this.groups = Object.fromEntries(site.groups.map((g) => [g.id, g]));
    this.order = Object.fromEntries(site.checkpoints.map((c, i) => [c.id, i + 1]));
    this.render();
  }
  setFilter(groups, statuses) {
    this.filter = { groups, statuses };
    this.render();
  }
  visible(cp) {
    if ((cp.floor_id || null) !== (this.opt.floorId || null)) return false;
    const { groups, statuses } = this.filter;
    if (groups && !groups.has(cp.group_id)) return false;
    if (statuses && !statuses.has(cp.status)) return false;
    return true;
  }

  render() {
    this.layer.clearLayers();
    this.bldLayer.clearLayers();
    this.radiusLayer.clearLayers();
    this.markers.clear();
    const list = [];
    for (const cp of this.site.checkpoints) {
      if (!this.visible(cp)) continue;
      const m = L.marker(this.toLatLng(cp), { icon: this.pinIcon(cp), draggable: !!this.opt.editable, title: cp.name, autoPan: true });
      m.cpStatus = shownStatus(cp);
      m.on('click', () => this.opt.onPick?.(cp));
      if (this.opt.editable) m.on('dragend', () => this.opt.onMove?.(cp, this.fromLatLng(m.getLatLng())));
      this.markers.set(cp.id, m);
      list.push(m);
      if (this.opt.showPointRadius && !this.isImage && this.site.point_radius?.enabled) {
        L.circle(this.toLatLng(cp), { radius: cp.radius_m || this.site.point_radius.default_m, color: '#fff', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(this.radiusLayer);
      }
    }
    if (this.opt.cluster) this.layer.addLayers(list);
    else list.forEach((m) => this.layer.addLayer(m));

    // หมุดอาคาร: เฉพาะผังรวม
    if (!this.floor) {
      for (const b of this.site.buildings) {
        const pr = buildingProgress(this.site, b);
        const active = pr.done + pr.todo;
        const pct = active ? Math.round((pr.done / active) * 100) : 0;
        const icon = L.divIcon({
          className: 'bld-wrap',
          html: `<div class="bld ${pr.status} ${this.next === b.id ? 'next' : ''}" role="button" aria-label="${esc(b.name)} ตรวจแล้ว ${pr.done} จาก ${active} จุด">
            <span class="bld-ico">${ic('building-2', 16)}</span>
            <span class="bld-txt"><b>${esc(b.name)}</b><span class="bld-bar"><i style="inline-size:${pct}%"></i></span></span>
            <span class="bld-n">${active ? `${pr.done}/${active}` : '—'}</span>
          </div>`,
          iconSize: null,
          iconAnchor: [0, 0],
        });
        const m = L.marker(this.toLatLng(b), { icon, draggable: !!this.opt.editable, zIndexOffset: 500, title: b.name });
        m.on('click', () => this.opt.onBuilding?.(b));
        if (this.opt.editable) m.on('dragend', () => this.opt.onMoveBuilding?.(b, this.fromLatLng(m.getLatLng())));
        m.addTo(this.bldLayer);
      }
    }
  }

  pinIcon(cp) {
    const g = this.groups[cp.group_id];
    const st = shownStatus(cp);
    const cls = ['mk', `mk-${st}`, cp.id === this.selected ? 'sel' : '', cp.id === this.next ? 'next' : ''].join(' ');
    // สถานะบอกด้วยสีหมุด + ไอคอนมุมขวาบน (ไม่พึ่งสีอย่างเดียว) · ไอคอนกลางหมุด = ประเภทจุดตรวจ
    const badgeIcon = { todo: 'clock', done: 'check', issue: 'triangle-alert' }[st];
    const extra = cp.open_issues && st === 'todo' ? '<i class="mk-flag" title="มีปัญหาค้าง"></i>' : '';
    return L.divIcon({
      className: 'mk-wrap',
      html: `<div class="${cls}" style="--g:${g?.color || '#5B6470'}">
        <svg class="mk-shape" viewBox="0 0 36 46" aria-hidden="true"><path d="M18 1.5C9 1.5 1.75 8.6 1.75 17.5c0 11.2 13.4 24.3 15.4 26.1a1.2 1.2 0 0 0 1.7 0c2-1.8 15.4-14.9 15.4-26.1C34.25 8.6 27 1.5 18 1.5z"/></svg>
        <span class="mk-ico">${ic(g?.icon || 'map-pin', 15, 2.25)}</span>
        ${badgeIcon ? `<span class="mk-badge">${ic(badgeIcon, 10, 3)}</span>` : ''}${extra}
      </div>`,
      iconSize: [36, 46],
      iconAnchor: [18, 45],
    });
  }

  select(id, { pan = true } = {}) {
    this.selected = id;
    this.render();
    const m = this.markers.get(id);
    if (m && pan) {
      if (this.opt.cluster) this.layer.zoomToShowLayer(m, () => {});
      else this.map.panTo(m.getLatLng());
    }
  }
  setNext(id) {
    if (this.next === id) return;
    this.next = id;
    this.render();
  }

  /** จุดสีฟ้า = ตำแหน่งของเครื่องนี้ (แสดงอย่างเดียว ไม่ส่งไปเก็บ) */
  showMe(pos) {
    if (this.isImage || !pos) return;
    const ll = [pos.lat, pos.lng];
    if (!this.meDot) {
      this.meAcc = L.circle(ll, { radius: pos.accuracy, color: '#1A73E8', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(this.map);
      this.meDot = L.marker(ll, { icon: L.divIcon({ className: 'me-dot', iconSize: [18, 18] }), interactive: false, zIndexOffset: 1000 }).addTo(this.map);
    } else {
      this.meDot.setLatLng(ll);
      this.meAcc.setLatLng(ll).setRadius(pos.accuracy);
    }
  }
  fit() {
    if (this.isImage) this.map.fitBounds(this.bounds, { padding: [8, 8] });
    else this.map.fitBounds(circleBounds(this.site.boundary), { padding: [10, 10] });
  }
  destroy() {
    this.map.remove();
  }
}

function clusterIcon(children) {
  const n = { done: 0, todo: 0, issue: 0, off: 0 };
  for (const m of children) n[m.cpStatus] = (n[m.cpStatus] || 0) + 1;
  const total = children.length;
  const active = n.done + n.todo + n.issue;
  // วงแหวนแบ่งสัดส่วนตามสถานะ: เขียว = ตรวจแล้ว · ส้ม = มีปัญหาค้าง · แดง = ยังไม่ตรวจ · เทา = นอกรอบ
  const p = (k) => (n[k] / total) * 100;
  const a = p('done');
  const b = a + p('issue');
  const c = b + p('todo');
  const size = Math.round(Math.min(60, 42 + Math.sqrt(total) * 3));
  const label = active ? `${n.done + n.issue}<small>/${active}</small>` : `${total}`;
  return L.divIcon({
    className: 'cl-wrap',
    html: `<div class="cl ${n.todo ? 'has-todo' : ''}" style="--a:${a}%;--b:${b}%;--c:${c}%;inline-size:${size}px;block-size:${size}px" aria-label="${total} จุด ยังไม่ตรวจ ${n.todo}"><b>${label}</b></div>`,
    iconSize: [size, size],
  });
}

/** แผนที่จริงสำหรับตั้งขอบเขตสถานที่ (จุดกลาง + รัศมี) */
export class BoundaryMap {
  constructor(el, boundary, style, onChange) {
    this.onChange = onChange;
    this.map = L.map(el, { maxZoom: 21 });
    const t = TILES[style] || TILES.satellite;
    L.tileLayer(t.url, t.opts).addTo(this.map);
    this.b = { ...boundary };
    this.circle = L.circle([this.b.lat, this.b.lng], { radius: this.b.radius, color: '#9A2F36', weight: 2, fillOpacity: 0.12 }).addTo(this.map);
    this.center = L.marker([this.b.lat, this.b.lng], { draggable: true }).addTo(this.map);
    this.center.on('drag', () => this.set(this.center.getLatLng()));
    this.map.on('click', (e) => this.set(e.latlng));
    this.map.fitBounds(circleBounds(this.b), { padding: [20, 20] });
    setTimeout(() => this.map.invalidateSize(), 50);
  }
  set(ll, radius) {
    if (ll) {
      this.b.lat = round6(ll.lat);
      this.b.lng = round6(ll.lng);
      this.circle.setLatLng(ll);
      this.center.setLatLng(ll);
    }
    if (radius) {
      this.b.radius = radius;
      this.circle.setRadius(radius);
    }
    this.onChange?.({ ...this.b });
  }
  recenter() {
    this.map.fitBounds(circleBounds(this.b), { padding: [20, 20] });
  }
  destroy() {
    this.map.remove();
  }
}

// วงกลมยังไม่มีขอบเขตจนกว่าแผนที่จะมี view → คำนวณเองจากจุดกลาง + รัศมี
const circleBounds = (b) => L.latLng(b.lat, b.lng).toBounds(b.radius * 2);
const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
const round6 = (n) => Math.round(n * 1e6) / 1e6;

export function metersBetween(a, b) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

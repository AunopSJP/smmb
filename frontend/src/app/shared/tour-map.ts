import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, effect, inject, input, output, viewChild } from '@angular/core';
import type * as Leaflet from 'leaflet';
import { ApiConfig } from '../core/api';
import { I18n } from '../core/i18n';
import { addBaseTiles } from './map-tiles';
import type { LatLng } from './map-pin';

export interface TourMapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  status: 'todo' | 'done' | 'issue';
}

/** วงพื้นที่ที่กำลังเลือก (เข้าหลายเส้นทาง) — D-17a */
export interface TourMapArea {
  lat: number;
  lng: number;
  radius_m: number;
}

/**
 * แผนที่จริงของแพ็กเกจจุดตรวจ (Leaflet + tile proxy เดิม)
 * - วงขอบเขตสถานที่ + หมุดจุดตรวจสีตามสถานะ
 * - `editable` = แตะแผนที่เพื่อส่งพิกัดออกไป (P04 ใช้ปักจุด)
 * - `selectMode` = โหมดเลือกจุดเข้าหลายเส้นทาง: แตะแผนที่ = วางวง, แตะหมุด = เลือก/ไม่เลือก
 * - ไม่ใช้ภาพดาวเทียม/ผังภาพ ตามข้อตกลง 2026-12-11
 */
@Component({
  selector: 'app-tour-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="tour-map"
      #host
      [style.block-size.px]="height()"
      role="region"
      [attr.aria-label]="i18n.t({ th: 'แผนที่สถานที่และจุดตรวจ', en: 'Map of the site and checkpoints' })"
    ></div>
    @if (editable()) {
      <p class="muted small">{{ i18n.t({ th: 'แตะบนแผนที่เพื่อใช้ตำแหน่งนั้น', en: 'Tap the map to use that location' }) }}</p>
    }
    @if (selectMode()) {
      <p class="muted small">{{ i18n.t({ th: 'แตะแผนที่เพื่อวางวงเลือกจุด · แตะหมุดเพื่อเลือก/ไม่เลือกทีละจุด', en: 'Tap the map to place a selection circle · tap a pin to toggle it' }) }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 6px;
    }
    .tour-map {
      inline-size: 100%;
      border-radius: var(--ui-radius-card, 20px);
      overflow: hidden;
      background: var(--ui-map-bg, var(--bg));
      box-shadow: var(--ui-ring, 0 0 0 1px var(--line));
      z-index: 0;
    }
    :host ::ng-deep .tour-pin {
      inline-size: 22px;
      block-size: 22px;
      border-radius: 50%;
      border: 3px solid var(--map-ring, #fff);
      box-shadow: 0 2px 6px rgb(0 0 0 / 35%);
      box-sizing: border-box;
    }
    :host ::ng-deep .tour-pin.todo {
      background: var(--warn, #b8860b);
    }
    :host ::ng-deep .tour-pin.done {
      background: var(--ok, #157347);
    }
    :host ::ng-deep .tour-pin.issue {
      background: var(--danger, #9e2227);
    }
    :host ::ng-deep .tour-boundary {
      border: 2px dashed var(--brand, #9a2f36);
      background: color-mix(in srgb, var(--brand, #9a2f36) 8%, transparent);
    }
    :host ::ng-deep .tour-pin.sel {
      box-shadow: 0 0 0 4px var(--brand, #9a2f36), 0 2px 6px rgb(0 0 0 / 35%);
      inline-size: 26px;
      block-size: 26px;
    }
    :host ::ng-deep .tour-area {
      border: 2px solid var(--brand, #9a2f36);
      background: color-mix(in srgb, var(--brand, #9a2f36) 14%, transparent);
    }
  `,
})
export class TourMap {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(ApiConfig);
  private readonly host = viewChild.required<ElementRef<HTMLElement>>('host');

  readonly center = input<LatLng>({ lat: 13.7563, lng: 100.5018 });
  readonly radius = input(150);
  readonly checkpoints = input<TourMapPoint[]>([]);
  readonly editable = input(false);
  readonly height = input(300);
  /** โหมดเลือกจุดเข้าหลายเส้นทาง (D-17a) — แตะแผนที่ = วางวง */
  readonly selectMode = input(false);
  /** หมุดที่เลือกอยู่ — แสดงวงแหวนรอบหมุด */
  readonly selectedIds = input<string[]>([]);
  /** วงพื้นที่ที่กำลังเลือก (วาดทับบนแผนที่) */
  readonly area = input<TourMapArea | null>(null);

  /** แตะแผนที่ (เฉพาะ editable) — พิกัดถูกปัด 6 ตำแหน่ง */
  readonly pointPicked = output<LatLng>();
  /** แตะแผนที่ในโหมดเลือกจุด — จุดศูนย์กลางของวง */
  readonly areaPicked = output<LatLng>();
  /** แตะหมุดในโหมดเลือกจุด */
  readonly pointClicked = output<string>();

  private L: typeof Leaflet | null = null;
  private map: Leaflet.Map | null = null;
  private circle: Leaflet.Circle | null = null;
  private areaCircle: Leaflet.Circle | null = null;
  private layer: Leaflet.LayerGroup | null = null;
  private resize: ResizeObserver | null = null;
  private destroyed = false;

  constructor() {
    void this.init();
    effect(() => {
      // อ่าน signal ให้ effect รู้ว่าต้อง sync เมื่อข้อมูลเปลี่ยน
      const center = this.center();
      const radius = this.radius();
      const points = this.checkpoints();
      const selected = this.selectedIds();
      const area = this.area();
      this.sync(center, radius, points, selected, area);
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.resize?.disconnect();
      this.map?.stop();
      this.map?.remove();
      this.map = null;
      this.circle = null;
      this.areaCircle = null;
      this.layer = null;
    });
  }

  private async init(): Promise<void> {
    const L = (await import('leaflet')).default ?? (await import('leaflet'));
    if (this.destroyed) return;
    this.L = L;
    const center = this.center();
    const map = L.map(this.host().nativeElement, { zoomControl: true, attributionControl: true }).setView(
      [center.lat, center.lng],
      16,
    );
    addBaseTiles(L, map, `${this.api.apiBase()}/api/v1/map-tiles`);
    if (this.editable()) {
      map.on('click', (e: Leaflet.LeafletMouseEvent) => {
        this.pointPicked.emit({ lat: Math.round(e.latlng.lat * 1e6) / 1e6, lng: Math.round(e.latlng.lng * 1e6) / 1e6 });
      });
    } else if (this.selectMode()) {
      map.on('click', (e: Leaflet.LeafletMouseEvent) => {
        this.areaPicked.emit({ lat: Math.round(e.latlng.lat * 1e6) / 1e6, lng: Math.round(e.latlng.lng * 1e6) / 1e6 });
      });
    }
    this.map = map;
    this.sync(this.center(), this.radius(), this.checkpoints(), this.selectedIds(), this.area());
    this.resize = new ResizeObserver(() => {
      if (this.host().nativeElement.clientWidth > 0) this.map?.invalidateSize();
    });
    this.resize.observe(this.host().nativeElement);
    setTimeout(() => {
      if (!this.destroyed) map.invalidateSize();
    }, 200);
  }

  private sync(
    center: LatLng,
    radius: number,
    points: TourMapPoint[],
    selected: string[],
    area: TourMapArea | null,
  ): void {
    const L = this.L;
    const map = this.map;
    if (!L || !map) return;

    if (!this.circle) {
      this.circle = L.circle([center.lat, center.lng], {
        radius,
        className: 'tour-boundary',
        interactive: false,
      }).addTo(map);
    } else {
      this.circle.setLatLng([center.lat, center.lng]);
      this.circle.setRadius(radius);
    }

    if (area) {
      if (!this.areaCircle) {
        this.areaCircle = L.circle([area.lat, area.lng], { radius: area.radius_m, className: 'tour-area', interactive: false }).addTo(map);
      } else {
        this.areaCircle.setLatLng([area.lat, area.lng]);
        this.areaCircle.setRadius(area.radius_m);
      }
    } else if (this.areaCircle) {
      this.areaCircle.remove();
      this.areaCircle = null;
    }

    this.layer?.remove();
    this.layer = L.layerGroup().addTo(map);
    for (const p of points) {
      const icon = L.divIcon({
        className: '',
        html: `<div class="tour-pin ${p.status}${selected.includes(p.id) ? ' sel' : ''}"></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      const marker = L.marker([p.lat, p.lng], { icon, keyboard: false, title: p.name })
        .bindTooltip(p.name, { direction: 'top', offset: [0, -8] })
        .addTo(this.layer);
      marker.on('click', () => this.pointClicked.emit(p.id));
    }

    const bounds = L.latLng(center.lat, center.lng).toBounds(radius * 2);
    for (const p of points) bounds.extend([p.lat, p.lng]);
    if (this.host().nativeElement.clientWidth > 0) {
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 18, animate: false });
    }
  }
}

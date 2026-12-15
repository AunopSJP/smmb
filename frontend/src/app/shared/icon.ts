import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import {
  lucideBell,
  lucideBox,
  lucideCamera,
  lucideCheck,
  lucideClock,
  lucideCopy,
  lucideFlag,
  lucideNavigation,
  lucidePhoneCall,
  lucideQrCode,
  lucideRefreshCw,
  lucideSiren,
  lucideSmartphone,
  lucideVolume2,
  lucideChevronDown,
  lucideChevronLeft,
  lucideChevronRight,
  lucideChevronUp,
  lucideDelete,
  lucideHouse,
  lucideInfo,
  lucideKeyboard,
  lucideKeyRound,
  lucideLayers,
  lucideLock,
  lucideList,
  lucideLogOut,
  lucideMapPin,
  lucideMonitor,
  lucideMoon,
  lucidePhone,
  lucidePlus,
  lucideScanLine,
  lucideSearch,
  lucideSettings,
  lucideShare2,
  lucideShieldCheck,
  lucideSlidersHorizontal,
  lucideSun,
  lucideTarget,
  lucideTrash2,
  lucideTriangleAlert,
  lucideTruck,
  lucideUser,
  lucideUsers,
  lucideWifi,
  lucideWifiOff,
  lucideWrench,
  lucideX,
} from '@ng-icons/lucide';

/**
 * ไอคอนกลางทั้งแอป — ชุด Lucide (Tech-Stack: @ng-icons/lucide)
 * ชื่อเดิมคงไว้เพื่อไม่ต้องแก้ทุกหน้าจอ: 1 ชื่อ = 1 ความหมาย (CLAUDE.md A4)
 */
const ICONS = {
  home: lucideHouse,
  list: lucideList,
  target: lucideTarget,
  alert: lucideTriangleAlert,
  user: lucideUser,
  pin: lucideMapPin,
  box: lucideBox,
  scan: lucideScanLine,
  bell: lucideBell,
  shield: lucideShieldCheck,
  check: lucideCheck,
  chevronRight: lucideChevronRight,
  chevronLeft: lucideChevronLeft,
  chevronDown: lucideChevronDown,
  chevronUp: lucideChevronUp,
  settings: lucideSettings,
  layers: lucideLayers,
  wifi: lucideWifi,
  'wifi-off': lucideWifiOff,
  phone: lucidePhone,
  signout: lucideLogOut,
  plus: lucidePlus,
  close: lucideX,
  search: lucideSearch,
  info: lucideInfo,
  sun: lucideSun,
  moon: lucideMoon,
  monitor: lucideMonitor,
  key: lucideKeyRound,
  sliders: lucideSlidersHorizontal,
  wrench: lucideWrench,
  camera: lucideCamera,
  backspace: lucideDelete,
  truck: lucideTruck,
  keyboard: lucideKeyboard,
  lock: lucideLock,
  clock: lucideClock,
  flag: lucideFlag,
  nav: lucideNavigation,
  'phone-call': lucidePhoneCall,
  qr: lucideQrCode,
  refresh: lucideRefreshCw,
  siren: lucideSiren,
  smartphone: lucideSmartphone,
  volume: lucideVolume2,
  copy: lucideCopy,
  share: lucideShare2,
  trash: lucideTrash2,
  users: lucideUsers,
} as const;

export type IconName = keyof typeof ICONS;

@Component({
  selector: 'app-icon',
  imports: [NgIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ng-icon [svg]="svg()" [size]="size().toString()" aria-hidden="true" />`,
  styles: `
    :host {
      display: inline-flex;
      line-height: 0;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(24);
  protected readonly svg = computed(() => ICONS[this.name()]);
}

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { OwnerApi, type BoxAddress, type BoxAgency, type BoxDetail, type BoxSummary, type PlanInfo, type ZoneRequest } from '../../core/owner-api';
import { apiError } from '../../core/api';
import { Confirm } from '../../shared/confirm-dialog';
import { Session } from '../../core/session';
import { SelectedBox } from '../../core/selected-box';
import { Toast } from '../../core/toast';
import { DisplaySettings, type TextSize, type UiMode } from '../../core/display-settings';
import { I18n, type Tr } from '../../core/i18n';
import { screenUrl } from '../../screens/registry';
import { BoxPicker } from '../../shared/box-picker';
import { MapPin, type LatLng } from '../../shared/map-pin';
import { PlacePicker, type PlaceChange } from '../../shared/place-picker';
import { Icon, type IconName } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { MyDataLink } from '../../shared/my-data-link';
import { LoadError } from '../../shared/state-view';
import { PushStatus } from '../../shared/push-status';
import { AccountActions } from '../auth/auth-account';
import { extrasFromProfile, extrasPayload, extrasValid, ProfileExtras } from '../../shared/profile-extras';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { fmtDate } from '../../core/time';

@Component({
  selector: 'app-owner-settings',
  imports: [NgTemplateOutlet, RouterLink, PageHeader, Icon, AccountActions, PushStatus, MapPin, PlacePicker, ProfileExtras, BoxPicker, LoadError, MyDataLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      [caption]="box() ? i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) + (box()!.house_no ?? '') : i18n.t({ th: 'ยังไม่ได้ผูกตู้', en: 'No mailbox yet' })"
      [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })"
      [bell]="url('H14')"
    />
    <div class="stack flex-1 min-w-0">
      <!-- การ์ดโปรไฟล์ตามต้นแบบ H13 -->
      <section class="card profile-card">
        <span class="avatar" aria-hidden="true">{{ initials() }}</span>
        <span class="profile-text">
          <strong>{{ me()?.display_name || me()?.name || '—' }}</strong>
          <span class="sub">{{ me()?.phone || '' }}</span>
        </span>
      </section>
      @if (failed()) {
        <app-load-error (retry)="retry()" />
      }
      <!-- 1) เรื่องที่ต้องทำก่อน -->
      <app-push-status class="easy-hide" [compact]="true" [dismissible]="true" />
      @for (r of zoneRequests(); track r.id) {
        <section class="card stack border border-brand!" role="status">
          <strong>{{ i18n.t({ th: 'หน่วยงานขอดูแลบ้านของคุณ', en: 'An agency asks to cover your house' }) }}</strong>
          <span>{{ r.agency.name }} · {{ i18n.t({ th: 'โซน ', en: 'zone ' }) }}{{ r.zone_name }}</span>
          <span class="muted small">{{ r.box.name }} · {{ i18n.t({ th: 'บ้านเลขที่ ', en: 'house ' }) }}{{ r.box.house_no }}</span>
          <span class="muted small">{{ i18n.t({ th: 'ถ้ายอมรับ เจ้าหน้าที่ของหน่วยงานนี้จะมาตรวจตู้ในเวลาตรวจ และได้รับ SOS ของบ้านนี้', en: 'If you accept, this agency’s officers will check your mailbox during patrol hours and receive your SOS' }) }}</span>
          <div class="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
            <button type="button" class="btn secondary" [disabled]="deciding() === r.id" (click)="decide(r.id, false)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}</button>
            <button type="button" class="btn" [disabled]="deciding() === r.id" (click)="decide(r.id, true)">{{ i18n.t({ th: 'ยอมรับ', en: 'Accept' }) }}</button>
          </div>
        </section>
      }
      @if (loaded() && !failed() && !boxes().length) {
        <section class="card flex flex-col gap-[8px] border-brand-text!" role="status">
          <strong>{{ i18n.t({ th: 'ยังไม่ได้ผูกตู้', en: 'No mailbox linked yet' }) }}</strong>
          <span class="muted small">{{ i18n.t({ th: 'โปรดผูกตู้ก่อน จึงจะตั้งค่าตู้ได้ — สแกน QR เปิดใช้ตู้ที่อยู่ด้านในตู้', en: 'Link your mailbox first to change its settings — scan the activation QR inside the box' }) }}</span>
          <a class="btn" [routerLink]="url('A07')" [queryParams]="{ from: 'H13' }">{{ i18n.t({ th: 'ผูกตู้', en: 'Link a mailbox' }) }}</a>
        </section>
      }
      @if (boxes().length > 1) {
        <app-box-picker [boxes]="boxes()" [value]="box()?.id ?? null" (pick)="switchBox($event)" />
      }

      <!-- 2) ตู้ของฉัน: แถวแบบ iOS ตามต้นแบบ H13 · ฟอร์มยาวเปิดในหน้าจอย่อย -->
      @if (box(); as b) {
        <div class="ios-group sub-pages">
          <button type="button" class="rowbtn" (click)="openSheet('box')">
            <span class="ico" aria-hidden="true"><app-icon name="box" [size]="18" /></span>
            <span class="grow">
              {{ i18n.t({ th: 'ตู้ ', en: 'Mailbox ' }) }}{{ b.house_no }}
              <span class="sub">{{ b.name || i18n.t({ th: 'ตู้ของฉัน', en: 'My mailbox' }) }}@if (b.coverage.agency_names.length) { · {{ b.coverage.agency_names.length }} {{ i18n.t({ th: 'หน่วยงาน', en: 'agencies' }) }} }</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </button>
          <button type="button" class="rowbtn" (click)="openSheet('address')">
            <span class="ico" aria-hidden="true"><app-icon name="pin" [size]="18" /></span>
            <span class="grow">
              {{ i18n.t({ th: 'ข้อมูลบ้านและหมุด', en: 'Home address and pin' }) }}
              <span class="sub">{{ addressText(b) || i18n.t({ th: 'ยังไม่ได้กรอกที่อยู่', en: 'No address yet' }) }}</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </button>
          <button type="button" class="rowbtn" (click)="openSheet('extras')">
            <span class="ico" aria-hidden="true"><app-icon name="user" [size]="18" /></span>
            <span class="grow">
              {{ i18n.t({ th: 'ข้อมูลผู้อยู่อาศัย', en: 'Resident details' }) }}
              <span class="sub">{{ extrasSummary() }}</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </button>
        </div>
      }

      <!-- ตู้ของฉัน: Wi-Fi อยู่ต่อจากข้อมูลตู้ -->
      @if (box()) {
        <nav class="menu">
          @for (m of menuOf('box'); track m.code) {
            <ng-container *ngTemplateOutlet="row; context: { $implicit: m }" />
          }
        </nav>
      }

      <!-- คนที่ดูแลบ้าน: ถอนความยินยอมได้เอง (ทุกโหมด) -->
      <div class="m-section">{{ i18n.t({ th: 'หน่วยงานที่ดูแล', en: 'Agencies covering your home' }) }}</div>
      @if (box(); as b) {
        @if (!agencies().length) {
          <p class="muted small">{{ i18n.t({ th: 'ยังไม่มีหน่วยงานดูแลบ้านนี้', en: 'No agency covers this house yet' }) }}</p>
          <!-- โหมดปกติมีแถว H16 ในเมนูด้านล่างอยู่แล้ว · โหมดง่ายซ่อนแถวนั้น จึงต้องมีทางไปที่นี่ -->
          <a class="see-all easy-only" [routerLink]="url('H16')">{{ i18n.t({ th: 'หาหน่วยงานใกล้บ้าน', en: 'Find agencies near you' }) }}</a>
        }
        @if (agencies().length) {
          <div class="menu">
            @for (a of agencies(); track a.id) {
              <div class="menu-row flex-wrap">
                <app-icon class="mi" name="shield" [size]="20" />
                <span class="flex-1 min-w-0">
                  <strong>{{ a.name }}</strong>
                  @if (a.suspended) {
                    <span class="sub">{{ i18n.t({ th: 'ถูกระงับชั่วคราว · ตอนนี้ไม่ได้ตรวจและไม่รับ SOS ของบ้านนี้ · ฉุกเฉินโทร 191 / 1669', en: 'Suspended · not inspecting or receiving SOS for this house now · in an emergency call 191 / 1669' }) }}</span>
                  } @else {
                    <span class="sub easy-hide">{{ i18n.t({ th: 'โซน ', en: 'Zone ' }) }}{{ a.zone_names.join(', ') }}</span>
                  }
                </span>
                <button type="button" class="flex-[1_0_100%] min-[640px]:flex-none min-h-11 py-0 px-4 border border-line rounded-control bg-surface text-text [font-family:inherit] [line-height:inherit] text-base font-strong cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed" [disabled]="leaving() !== null" (click)="leave(b, a)">
                  {{ i18n.t({ th: 'เลิกให้หน่วยงานนี้ดูแล', en: 'Stop this agency covering me' }) }}
                </button>
              </div>
            }
          </div>
        }
      }
      <nav class="menu">
        @for (m of menuOf('care'); track m.code) {
          <ng-container *ngTemplateOutlet="row; context: { $implicit: m }" />
        }
      </nav>

      <!-- แอป (ส่วนบัญชีมีหัวข้อของตัวเองใน app-account-actions) -->
      <div class="m-section">{{ i18n.t({ th: 'แอป', en: 'App' }) }}</div>
      <nav class="menu">
        <a class="menu-row" routerLink="/home/settings/plan">
          <app-icon class="mi" name="layers" [size]="20" />
          <span class="flex-1 min-w-0">
            <strong>{{ i18n.t({ th: 'แพ็กเกจ', en: 'Plan' }) }}</strong>
          </span>
          <span class="val">{{ plan()?.name || '—' }}</span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <a class="menu-row" [class.priority]="!pushOn()" routerLink="/settings/notifications">
          <app-icon class="mi" name="bell" [size]="20" />
          <span class="flex-1 min-w-0">
            <strong>{{ i18n.t({ th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' }) }}</strong>
            @if (!pushOn()) {
              <span class="sub">{{ i18n.t({ th: 'เครื่องนี้ยังไม่ได้เปิด — แตะเพื่อเปิด', en: 'Off on this device — tap to turn on' }) }}</span>
            }
          </span>
          <span class="chip" [class.ok]="pushOn()" [class.warn]="!pushOn()">{{ pushOn() ? i18n.t({ th: 'เปิด', en: 'On' }) : i18n.t({ th: 'ปิด', en: 'Off' }) }}</span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        @for (m of menuOf('app'); track m.code) {
          <ng-container *ngTemplateOutlet="row; context: { $implicit: m }" />
        }
        <app-my-data-link />
      </nav>

      <app-account-actions current="owner" from="H13" />

      <!-- C2: การกระทำที่ย้อนกลับไม่ได้อยู่ท้ายหน้า แยกกลุ่มชัดเจน + ยังมีขั้นยืนยัน -->
      <div class="menu [&>.menu-row:first-child:not(:last-child)_strong]:text-sos! [&>.menu-row:first-child:not(:last-child)_.mi]:text-sos! [&>.menu-row:last-child_strong]:text-brand-text!">
        @if (box(); as b) {
          <button type="button" class="menu-row easy-hide" [disabled]="releasing()" (click)="release(b)">
            <app-icon class="mi" name="box" [size]="20" />
            <span class="flex-1 min-w-0">
              <strong>{{ i18n.t({ th: 'ยกเลิกการผูกตู้นี้', en: 'Unlink this mailbox' }) }}</strong>
              <span class="sub">{{ i18n.t({ th: 'ใช้เมื่อขายบ้านหรือย้ายออก · ต้องทำก่อนลบบัญชี', en: 'For when you sell or move out · needed before deleting your account' }) }}</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </button>
        }
        <button type="button" class="menu-row" (click)="signout()">
          <app-icon class="mi" name="signout" [size]="20" />
          <span class="flex-1 min-w-0"><strong>{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</strong></span>
        </button>
      </div>
    </div>

    <!-- หน้าจอย่อยสำหรับฟอร์มยาว (ข้อมูลตู้ / ที่อยู่และหมุด / ผู้อยู่อาศัย) -->
    @if (sheet(); as sh) {
      <div class="sheet-page" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <header class="sheet-top">
          <button type="button" class="sheet-back" (click)="closeSheet()" [attr.aria-label]="i18n.t({ th: 'ย้อนกลับ', en: 'Back' })">
            <app-icon name="chevronLeft" [size]="22" />
          </button>
          <h2 id="sheet-title">
            @switch (sh) {
              @case ('box') { {{ i18n.t({ th: 'ข้อมูลตู้', en: 'Mailbox details' }) }} }
              @case ('address') { {{ i18n.t({ th: 'ข้อมูลบ้านและหมุด', en: 'Home address and pin' }) }} }
              @case ('extras') { {{ i18n.t({ th: 'ข้อมูลผู้อยู่อาศัย', en: 'Resident details' }) }} }
            }
          </h2>
        </header>
        <div class="sheet-body stack">
          @if (box(); as b) {
            @switch (sh) {
              @case ('box') {
                <dl class="kv">
                  <dt>{{ i18n.t({ th: 'ชื่อตู้', en: 'Name' }) }}</dt>
                  <dd>
                    @if (renaming()) {
                      <input class="w-full! min-h-11! py-1.5! px-2.5! rounded-control! border-[1.5px]! border-line! bg-surface! [font:inherit]! text-text" maxlength="50" [value]="draft()" (input)="draft.set($any($event.target).value)" />
                      <span class="rename-actions flex gap-[12px] [margin-block-start:4px]">
                        <button type="button" class="flex-none min-h-11 py-0 px-4 border border-line rounded-control bg-surface text-text [font-family:inherit] [line-height:inherit] text-sm font-strong cursor-pointer" (click)="renaming.set(false)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                        <button type="button" class="flex-none min-h-11 py-0 px-4 border border-line rounded-control bg-surface text-text [font-family:inherit] [line-height:inherit] text-sm font-strong cursor-pointer" [disabled]="!draft().trim()" (click)="rename()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
                      </span>
                    } @else {
                      {{ b.name }} <button type="button" class="link inline-flex! items-center! min-h-11! border-0! bg-transparent! p-1.5! -m-1.5! [font:inherit]! text-brand-text! cursor-pointer" (click)="startRename()">{{ i18n.t({ th: 'แก้ไข', en: 'Edit' }) }}</button>
                    }
                  </dd>
                  <dt>{{ i18n.t({ th: 'หมู่บ้าน / ย่าน', en: 'Village / area' }) }}</dt>
                  <dd>
                    @if (editingArea()) {
                      <input class="w-full! min-h-11! py-1.5! px-2.5! rounded-control! border-[1.5px]! border-line! bg-surface! [font:inherit]! text-text" maxlength="100" [value]="areaDraft()" (input)="areaDraft.set($any($event.target).value)" />
                      <span class="rename-actions flex gap-[12px] [margin-block-start:4px]">
                        <button type="button" class="flex-none min-h-11 py-0 px-4 border border-line rounded-control bg-surface text-text [font-family:inherit] [line-height:inherit] text-sm font-strong cursor-pointer" (click)="editingArea.set(false)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                        <button type="button" class="flex-none min-h-11 py-0 px-4 border border-line rounded-control bg-surface text-text [font-family:inherit] [line-height:inherit] text-sm font-strong cursor-pointer" (click)="saveArea()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
                      </span>
                    } @else {
                      {{ b.area || '—' }} <button type="button" class="link inline-flex! items-center! min-h-11! border-0! bg-transparent! p-1.5! -m-1.5! [font:inherit]! text-brand-text! cursor-pointer" (click)="startArea()">{{ i18n.t({ th: 'แก้ไข', en: 'Edit' }) }}</button>
                    }
                  </dd>
                  <dt>{{ i18n.t({ th: 'ผู้ดูแล', en: 'Covered by' }) }}</dt>
                  <dd>{{ b.coverage.agency_names.join(', ') || i18n.t({ th: 'ยังไม่มีเจ้าหน้าที่ดูแล', en: 'No agency yet' }) }}</dd>
                  <dt>{{ i18n.t({ th: 'เวลาตรวจ', en: 'Patrol hours' }) }}</dt>
                  <dd>{{ windows(b) }}</dd>
                  <dt class="easy-hide">{{ i18n.t({ th: 'แพ็กเกจ', en: 'Plan' }) }}</dt>
                  <dd class="easy-hide">
                    @if (plan(); as p) {
                      {{ p.name || '—' }}
                      <span class="muted small block [display:block]" [class.warn-text]="p.status === 'expiring' || p.status === 'expired'">{{ planNote(p) }}</span>
                    } @else { — }
                  </dd>
                </dl>
                <a class="btn secondary" [routerLink]="url('A07')" [queryParams]="{ from: 'H13' }"><app-icon name="plus" [size]="18" />{{ i18n.t({ th: 'ผูกตู้เพิ่ม', en: 'Link another mailbox' }) }}</a>
              }
              @case ('address') {
                @if (editingAddr()) {
                  @if (copySources().length) {
                    <label class="field">
                      <span>{{ i18n.t({ th: 'ใช้ที่อยู่เดียวกับตู้อื่น', en: 'Use the same address as another mailbox' }) }}</span>
                      <select (change)="copyAddrFrom($any($event.target).value)">
                        <option value="">{{ i18n.t({ th: '— เลือกตู้ที่จะคัดลอก —', en: '— Pick a mailbox to copy from —' }) }}</option>
                        @for (o of copySources(); track o.id) {
                          <option [value]="o.id">{{ o.house_no }} · {{ o.name || o.id }}</option>
                        }
                      </select>
                      <small>{{ i18n.t({ th: 'คัดลอกที่อยู่และหมุดบ้านมาให้ ตรวจแล้วกดบันทึก', en: 'Copies the address and house pin — review, then save' }) }}</small>
                    </label>
                  }
                  @if (copiedFrom(); as c) {
                    <p class="copied m-0! font-strong! flex items-center gap-[6px] text-ok small" role="status">
                      <app-icon name="check" [size]="16" />
                      {{ i18n.t({ th: 'คัดลอกจากบ้านเลขที่ ', en: 'Copied from house ' }) }}{{ c }}
                    </p>
                  }
                  <label class="field"><span>{{ i18n.t({ th: 'ที่อยู่ (ซอย / ถนน / หมู่)', en: 'Address (soi / road / moo)' }) }}</span>
                    <input maxlength="200" [value]="addr().line" (input)="setAddr('line', $any($event.target).value)" /></label>
                  <app-place-picker [province]="addr().province" [district]="addr().district" [subdistrict]="addr().subdistrict" (changed)="setPlace($event)" />
                  <app-map-pin [editable]="true" [(value)]="pin" />
                  <div class="grid grid-cols-1 min-[480px]:grid-cols-2 gap-3">
                    <button type="button" class="btn secondary" (click)="editingAddr.set(false)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                    <button type="button" class="btn" [disabled]="savingAddr()" (click)="saveAddr()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
                  </div>
                } @else {
                  @if (b.location) {
                    <app-map-pin [value]="b.location" [height]="180" />
                  } @else {
                    <p class="muted small">{{ i18n.t({ th: 'ยังไม่ได้ปักหมุด — ปักไว้ช่วยให้เจ้าหน้าที่มาถึงเร็วขึ้นตอน SOS', en: 'No pin yet — a pin helps officers reach you faster during an SOS' }) }}</p>
                  }
                  @if (suggestSource(); as s) {
                    <p class="muted small">
                      {{ i18n.t({ th: 'มีที่อยู่ของบ้านเลขที่ ', en: 'House ' }) }}{{ s.house_no || s.name }}{{ i18n.t({ th: ' อยู่แล้ว — กดแก้ไข ระบบจะเติมที่อยู่และหมุดเดียวกันให้', en: ' already has an address — tap edit to fill in the same address and pin' }) }}
                    </p>
                  }
                  <button type="button" class="btn secondary" (click)="startAddr()">{{ i18n.t({ th: 'แก้ไขที่อยู่และหมุด', en: 'Edit address and pin' }) }}</button>
                }
              }
              @case ('extras') {
                <app-profile-extras kind="owner" [(value)]="extras" [tried]="triedExtras()" />
                <button type="button" class="btn" [disabled]="savingExtras()" (click)="saveExtras()">{{ i18n.t({ th: 'บันทึกข้อมูล', en: 'Save details' }) }}</button>
              }
            }
          }
        </div>
      </div>
    }

    <!-- แถวเมนูเดียวใช้ทุกกลุ่ม ทั้งโหมดง่ายและปกติ -->
    <ng-template #row let-m>
      @if (m.needsBox && loaded() && !boxes().length) {
        <div class="menu-row opacity-[0.55] cursor-not-allowed" aria-disabled="true">
          <app-icon class="mi" [name]="m.icon" [size]="20" />
          <span class="flex-1 min-w-0">
            <strong>{{ i18n.t(m.title) }}</strong>
            <span class="sub">{{ i18n.t({ th: 'ผูกตู้ก่อนจึงจะใช้ได้', en: 'Link a mailbox first' }) }}</span>
          </span>
        </div>
      } @else {
        <a class="menu-row" [class.easy-hide]="m.easyHide" [routerLink]="url(m.code)" [queryParams]="m.needsBox ? boxQuery() : null">
          <app-icon class="mi" [name]="m.icon" [size]="20" />
          <span class="flex-1 min-w-0">
            <strong>{{ i18n.t(m.title) }}</strong>
            @if (m.sub) {
              <span class="sub">{{ i18n.t(m.sub) }}</span>
            }
          </span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
      }
    </ng-template>
  `,
  styles: `
    .profile-card {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 16px;
    }
    .profile-card .avatar {
      inline-size: 52px;
      block-size: 52px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      flex: none;
      background: var(--ui-b300);
      color: var(--text);
      font-size: var(--fs-lg);
      font-weight: 600;
    }
    .profile-card .profile-text {
      display: grid;
      gap: 2px;
      min-inline-size: 0;
    }
    .profile-card strong {
      font-size: var(--fs-lg);
      font-weight: 600;
    }
    .profile-card .sub {
      font-size: var(--fs-sm);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .sub-pages .rowbtn {
      display: flex;
      align-items: center;
      gap: 12px;
      inline-size: 100%;
      min-block-size: 56px;
      padding: 10px 16px;
      border: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: var(--fs-base);
      text-align: start;
      cursor: pointer;
    }
    .sub-pages .rowbtn + .rowbtn {
      border-block-start: 1px solid var(--ui-edge-soft, var(--line));
    }
    .sub-pages .rowbtn:active {
      background: var(--ui-b300);
    }
    .sub-pages .rowbtn .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .sub-pages .rowbtn .sub {
      display: block;
      margin-block-start: 1px;
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
    .sub-pages .rowbtn .ico {
      inline-size: 30px;
      block-size: 30px;
      border-radius: 9px;
      display: grid;
      place-items: center;
      flex: none;
      background: var(--ui-b300);
      color: var(--ui-subtle, var(--text-muted));
    }
    .sub-pages .rowbtn .chev {
      color: var(--ui-placeholder, var(--text-muted));
      flex: none;
    }
    /* หน้าจอย่อยของฟอร์มยาว — เต็มจอแบบ subpage */
    .sheet-page {
      position: fixed;
      inset: 0;
      z-index: 30;
      overflow-y: auto;
      background: var(--bg);
      padding: calc(12px + env(safe-area-inset-top)) 20px calc(28px + env(safe-area-inset-bottom));
    }
    .sheet-top {
      position: sticky;
      inset-block-start: 0;
      z-index: 1;
      display: flex;
      align-items: center;
      gap: 10px;
      padding-block: 6px 12px;
      background: var(--bg);
      max-inline-size: 640px;
      margin-inline: auto;
    }
    .sheet-top h2 {
      margin: 0;
      font-size: var(--fs-md);
      font-weight: 600;
    }
    .sheet-back {
      inline-size: 44px;
      block-size: 44px;
      border: 0;
      border-radius: 50%;
      display: grid;
      place-items: center;
      flex: none;
      background: var(--surface);
      color: var(--text);
      box-shadow: var(--shadow);
      cursor: pointer;
    }
    .sheet-body {
      max-inline-size: 640px;
      margin-inline: auto;
      padding-block-end: 24px;
    }
    .val {
      font-size: var(--fs-sm);
      color: var(--text-muted);
    }
  `,
})
export class OwnerSettings {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly display = inject(DisplaySettings);
  protected readonly me = inject(Session).me;
  protected initials(): string {
    const name = (this.me()?.display_name || this.me()?.name || '').trim();
    return name.slice(0, 2) || '—';
  }
  /** สรุปค่าการแสดงผลปัจจุบัน (โหมด · ขนาดตัวอักษร) อ่านจาก DisplaySettings จริง */
  protected readonly displaySummary = computed<Tr>(() => {
    const mode: Record<UiMode, Tr> = { easy: { th: 'ง่าย', en: 'easy' }, default: { th: 'ปกติ', en: 'default' } };
    const size: Record<TextSize, Tr> = { normal: { th: 'ตัวปกติ', en: 'normal text' }, large: { th: 'ตัวใหญ่', en: 'large text' }, xlarge: { th: 'ตัวใหญ่มาก', en: 'extra-large text' } };
    const m = mode[this.display.mode()];
    const z = size[this.display.textSize()];
    return { th: `ตอนนี้: ${m.th} · ${z.th}`, en: `Now: ${m.en} · ${z.en}` };
  });
  private readonly api = inject(OwnerApi);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(Toast);
  private readonly remembered = inject(SelectedBox);
  protected readonly boxes = signal<BoxSummary[]>([]);
  protected readonly box = signal<BoxDetail | null>(null);
  private readonly confirm = inject(Confirm);
  protected readonly releasing = signal(false);
  protected readonly renaming = signal(false);
  protected readonly draft = signal('');
  /** ส่ง ?box= ต่อให้หน้าลูก (Wi-Fi/ช่าง) — null = ไม่มีตู้ */
  protected boxQuery(): { box: string } | null {
    const id = this.box()?.id;
    return id ? { box: id } : null;
  }
  protected readonly plan = signal<PlanInfo | null>(null);
  protected readonly editingArea = signal(false);
  protected readonly areaDraft = signal('');
  protected readonly editingAddr = signal(false);
  protected readonly zoneRequests = signal<ZoneRequest[]>([]);
  protected readonly deciding = signal<string | null>(null);
  protected readonly agencies = signal<BoxAgency[]>([]);
  protected readonly leaving = signal<string | null>(null);
  protected readonly savingAddr = signal(false);
  protected readonly addr = signal<BoxAddress>({ line: '', subdistrict: '', district: '', province: '' });
  protected readonly pin = signal<LatLng | null>(null);
  private readonly http = inject(HttpClient);
  protected readonly extras = signal(extrasFromProfile(inject(Session).me()?.profile));
  protected readonly savingExtras = signal(false);
  /** หน้าจอย่อยที่เปิดอยู่ (ฟอร์มยาวถูกย้ายไปหน้าจอย่อยตามต้นแบบ H13) */
  protected readonly sheet = signal<'box' | 'address' | 'extras' | null>(null);
  protected openSheet(kind: 'box' | 'address' | 'extras'): void {
    this.sheet.set(kind);
  }
  protected closeSheet(): void {
    this.sheet.set(null);
    this.renaming.set(false);
    this.editingArea.set(false);
    this.editingAddr.set(false);
  }
  /** คัดลอกที่อยู่จากตู้ใบอื่นแล้ว — บอกว่ามาจากบ้านไหน */
  protected readonly copiedFrom = signal<string | null>(null);
  /** ตู้ใบอื่นที่มีที่อยู่/หมุดแล้ว (ใช้เป็นต้นแบบคัดลอก) */
  protected readonly copySources = computed(() =>
    this.boxes().filter((x) => x.id !== this.box()?.id && (!!x.address?.line || !!x.address?.subdistrict || !!x.address?.district || !!x.address?.province || !!x.location)),
  );
  /** ตู้ที่ควรใช้เป็นต้นแบบอัตโนมัติ เมื่อตู้ปัจจุบันยังไม่มีที่อยู่/หมุด (เลือกบ้านเลขที่เดียวกันก่อน) */
  protected readonly suggestSource = computed(() => {
    const b = this.box();
    if (!b) return null;
    const a = b.address;
    if (a?.line || a?.subdistrict || a?.district || a?.province || b.location) return null;
    const list = this.copySources();
    return list.find((x) => x.house_no && x.house_no === b.house_no) ?? list[0] ?? null;
  });
  /** ลำดับคำขอโหลดตู้ — สลับตู้เร็ว ๆ แล้วคำตอบเก่าห้ามทับ */
  private openSeq = 0;
  /** บรรทัดสรุปตอนพับอยู่ — บอกว่ากรอกครบหรือยัง */
  protected readonly extrasSummary = computed(() => {
    const f = this.extras();
    if (!extrasValid(f, 'owner')) return this.i18n.t({ th: 'ยังกรอกไม่ครบ — แตะเพื่อเติม', en: 'Not complete yet — tap “Edit” to finish' });
    return this.i18n.t({ th: 'กรอกครบแล้ว', en: 'Complete' });
  });
  protected readonly triedExtras = signal(false);
  /** โหลดรายการตู้เสร็จแล้ว — ยังไม่มีตู้ = ตั้งค่าตู้ไม่ได้ ให้ผูกตู้ก่อน */
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  /** เครื่องนี้เปิดแจ้งเตือนแล้ว (ใช้ในเมนูโหมดง่าย) */
  protected readonly pushOn = computed(() => this.session.me()?.push.subscribed === true);



  constructor() {
    void this.api.plan().then((p) => this.plan.set(p)).catch(() => undefined);
    void this.loadRequests();
    void this.loadBoxes();
  }

  protected retry(): void {
    void this.loadBoxes();
  }

  private async loadBoxes(): Promise<void> {
    try {
      const b = await this.api.boxes();
      this.boxes.set(b);
      this.loaded.set(true);
      this.failed.set(false);
      // ?box= → ตู้ที่เลือกไว้ล่าสุด (กลับจากหน้าลูก / มาจากแท็บล่าง) → ตู้แรก
      const wanted = this.route.snapshot.queryParamMap.get('box') ?? this.remembered.id();
      const initial = b.find((x) => x.id === wanted) ?? b[0];
      if (initial) await this.open(initial.id);
    } catch {
      this.loaded.set(true);
      this.failed.set(true);
    }
  }

  protected async open(id: string): Promise<void> {
    const seq = ++this.openSeq;
    try {
      const [detail, agencies] = await Promise.all([this.api.box(id), this.api.boxAgencies(id).catch(() => [])]);
      if (seq !== this.openSeq) return;
      this.box.set(detail);
      this.agencies.set(agencies);
      this.remembered.id.set(detail.id);
      this.failed.set(false);
    } catch {
      if (seq === this.openSeq) this.failed.set(true);
    }
  }

  /** เปลี่ยนตู้จากตัวเลือก — ปิดฟอร์มที่แก้ค้างของตู้เดิม กันกดบันทึกข้ามตู้ */
  protected async switchBox(id: string): Promise<void> {
    this.copiedFrom.set(null);
    this.editingAddr.set(false);
    this.sheet.set(null);
    this.renaming.set(false);
    this.editingArea.set(false);
    await this.open(id);
  }

  /** คัดลอกที่อยู่ + หมุดจากตู้อื่น (เจ้าของมีหลายตู้อยู่บ้านเดียวกัน) */
  protected copyAddrFrom(id: string): void {
    if (!id) return;
    const src = this.boxes().find((x) => x.id === id);
    if (!src) return;
    this.addr.set({ ...src.address });
    this.pin.set(src.location);
    this.copiedFrom.set(src.house_no || src.name || src.id);
  }

  protected windows(b: BoxDetail): string {
    return b.patrol.windows.map((w) => w.join('–')).join(' · ') || '—';
  }


  protected startRename(): void {
    this.draft.set(this.box()?.name ?? '');
    this.renaming.set(true);
  }

  /** ข้อความใต้ชื่อแพ็ก: ไม่มีวันหมดอายุ / ถึงวันที่ / ใกล้หมด / หมดแล้ว */
  protected planNote(p: PlanInfo): string {
    const date = p.ends_at ? fmtDate(p.ends_at, this.i18n.lang()) : '';
    if (p.status === 'expired') return this.i18n.t({ th: `หมดอายุเมื่อ ${date}`, en: `Expired on ${date}` });
    if (p.status === 'expiring') return this.i18n.t({ th: `ใกล้หมดอายุ · ถึง ${date}`, en: `Expiring soon · until ${date}` });
    return p.ends_at ? this.i18n.t({ th: `ใช้ได้ถึง ${date}`, en: `Valid until ${date}` }) : this.i18n.t({ th: 'ไม่มีวันหมดอายุ', en: 'No end date' });
  }

  private async loadRequests(): Promise<void> {
    this.zoneRequests.set(await this.api.zoneRequests().catch(() => []));
  }

  /** ยอมรับ / ปฏิเสธคำขอของหน่วยงาน (api.md §4.6) */
  protected async decide(id: string, accept: boolean): Promise<void> {
    if (this.deciding()) return;
    if (!accept) {
      const name = this.zoneRequests().find((r) => r.id === id)?.agency.name ?? '';
      const yes = await this.confirm.ask({
        title: { th: `ปฏิเสธคำขอของ ${name}?`, en: `Decline the request from ${name}?` },
        body: { th: 'บ้านของคุณจะไม่เข้าโซนนี้ เจ้าหน้าที่ของหน่วยงานนี้จะไม่มาตรวจตู้และไม่ได้รับ SOS ของบ้านนี้', en: 'Your house will not join this zone — its officers won’t check your mailbox or receive your SOS' },
        confirm: { th: 'ปฏิเสธ', en: 'Decline' },
        danger: true,
      });
      if (!yes) return;
    }
    this.deciding.set(id);
    try {
      await this.api.decideZoneRequest(id, accept);
      this.toast.show(accept ? { th: 'ยอมรับแล้ว', en: 'Accepted' } : { th: 'ปฏิเสธแล้ว', en: 'Declined' });
      const b = this.box();
      if (b && accept) await this.open(b.id);
    } catch (err) {
      this.toast.show(
        apiError(err).code === 'AGENCY_SUSPENDED'
          ? { th: 'หน่วยงานนี้ถูกระงับอยู่ ยังยอมรับไม่ได้', en: 'This agency is suspended — you can’t accept it yet' }
          : { th: 'ทำรายการไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t do that — check your connection and try again' },
      );
    } finally {
      this.deciding.set(null);
      await this.loadRequests();
    }
  }

  /** DELETE /boxes/:box_id/agencies/:agency_id — เลิกรับการดูแลจากหน่วยงาน (api.md §4.7) */
  protected async leave(b: BoxDetail, a: BoxAgency): Promise<void> {
    if (this.leaving()) return;
    const ok = await this.confirm.ask({
      title: { th: `เลิกรับการดูแลจาก “${a.name}”?`, en: `End coverage by “${a.name}”?` },
      body: a.last
        ? {
            th: 'นี่คือหน่วยงานสุดท้ายของบ้านนี้ — เลิกแล้วจะไม่มีใครรับ SOS และไม่มีใครมาตรวจ (กรณีฉุกเฉินโทร 191 / 1669) · อยากกลับมาใช้ หน่วยงานต้องส่งคำขอใหม่',
            en: 'This is the last agency for this house — nobody will receive your SOS or inspect it (in an emergency call 191 / 1669) · to resume, the agency must send a new request',
          }
        : {
            th: 'เจ้าหน้าที่ของหน่วยงานนี้จะไม่ได้ตรวจและไม่ได้รับ SOS ของบ้านนี้อีก · คำขอที่ค้างของหน่วยงานนี้ถูกยกเลิก · อยากกลับมาใช้ หน่วยงานต้องส่งคำขอใหม่',
            en: 'Its officers will no longer inspect this house or receive its SOS · its pending requests are cancelled · to resume, the agency must send a new request',
          },
      confirm: { th: 'เลิกรับการดูแล', en: 'End coverage' },
      danger: true,
    });
    if (!ok) return;
    this.leaving.set(a.id);
    try {
      await this.api.leaveAgency(b.id, a.id);
      this.toast.show({ th: 'เลิกรับการดูแลแล้ว', en: 'Coverage ended' });
    } catch (err) {
      this.toast.show(
        apiError(err).code === 'SOS_OPEN'
          ? { th: 'ตอนนี้มี SOS ที่ยังเปิดอยู่ — รอให้ปิดเรื่องก่อนจึงจะเลิกรับการดูแลได้', en: 'An SOS is still open — you can end coverage after it closes' }
          : { th: 'ทำรายการไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t do that — check your connection and try again' },
      );
    } finally {
      this.leaving.set(null);
      // โหลดตู้ที่กำลังดูอยู่ใหม่ (อาจสลับตู้ระหว่างรอ)
      const current = this.box();
      if (current) await this.open(current.id);
      await this.loadRequests();
    }
  }

  /** PATCH /me { profile } — รายละเอียดบ้าน/ข้อมูลส่วนตัว */
  protected async saveExtras(): Promise<void> {
    this.triedExtras.set(true);
    if (this.savingExtras()) return;
    if (!extrasValid(this.extras(), 'owner')) {
      this.toast.show({ th: 'กรอกประเภทบ้าน รหัสไปรษณีย์ และจำนวนผู้อยู่อาศัยให้ครบ', en: 'Fill in house type, postal code and number of residents' });
      return;
    }
    this.savingExtras.set(true);
    try {
      await firstValueFrom(this.http.patch('/api/v1/me', { profile: extrasPayload(this.extras(), 'owner') }));
      await this.session.refresh();
      this.toast.show({ th: 'บันทึกข้อมูลแล้ว', en: 'Saved' });
      this.sheet.set(null);
    } catch {
      this.toast.show({ th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t save — check your connection and try again' });
    } finally {
      this.savingExtras.set(false);
    }
  }

  protected addressText(b: BoxDetail): string {
    const a = b.address;
    return [a.line, a.subdistrict, a.district, a.province].filter((x) => x).join(' ');
  }

  protected startAddr(): void {
    const b = this.box();
    if (!b) return;
    // ตู้ใหม่ที่ยังไม่มีที่อยู่: เติมจากบ้านเลขที่เดียวกันให้ก่อน (กดครั้งเดียวจบ)
    const src = this.suggestSource();
    if (src) {
      this.addr.set({ ...src.address });
      this.pin.set(src.location);
      this.copiedFrom.set(src.house_no || src.name || src.id);
    } else {
      this.addr.set({ ...b.address });
      this.pin.set(b.location);
      this.copiedFrom.set(null);
    }
    this.editingAddr.set(true);
  }

  protected setAddr(key: keyof BoxAddress, v: string): void {
    this.addr.update((a) => ({ ...a, [key]: v }));
  }

  /** เลือกพื้นที่จาก dropdown (จังหวัด → เขต/อำเภอ → แขวง/ตำบล) */
  protected setPlace(c: PlaceChange): void {
    this.addr.update((a) => ({ ...a, province: c.province, district: c.district, subdistrict: c.subdistrict }));
  }

  /** PATCH /boxes/:box_id ที่อยู่ + หมุด */
  protected async saveAddr(): Promise<void> {
    const b = this.box();
    if (!b || this.savingAddr()) return;
    this.savingAddr.set(true);
    try {
      await this.api.setAddress(b.id, this.addr(), this.pin());
      this.editingAddr.set(false);
      this.copiedFrom.set(null);
      // อัปเดตรายการตู้ด้วย — ตู้ใบอื่นจะได้คัดลอกที่อยู่ใหม่นี้ได้ทันที
      const a = this.addr();
      this.boxes.update((list) =>
        list.map((x) =>
          x.id === b.id
            ? { ...x, address: { line: a.line.trim(), subdistrict: a.subdistrict.trim(), district: a.district.trim(), province: a.province.trim() }, location: this.pin() }
            : x,
        ),
      );
      await this.open(b.id);
      this.toast.show({ th: 'บันทึกที่อยู่แล้ว', en: 'Address saved' });
    } catch {
      this.toast.show({ th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t save — check your connection and try again' });
    } finally {
      this.savingAddr.set(false);
    }
  }

  protected startArea(): void {
    this.areaDraft.set(this.box()?.area ?? '');
    this.editingArea.set(true);
  }

  /** PATCH /boxes/:box_id { area } — เจ้าหน้าที่/หัวหน้าเห็นย่านนี้ตอนเพิ่มบ้านเข้าโซน */
  protected async saveArea(): Promise<void> {
    const b = this.box();
    if (!b) return;
    const area = this.areaDraft().trim();
    try {
      await this.api.setArea(b.id, area);
      this.editingArea.set(false);
      await this.open(b.id);
      this.toast.show({ th: 'บันทึกย่านแล้ว', en: 'Area saved' });
    } catch {
      this.toast.show({ th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t save — check your connection and try again' });
    }
  }

  /** PATCH /boxes/:box_id { name } */
  protected async rename(): Promise<void> {
    const b = this.box();
    if (!b || !this.draft().trim()) return;
    try {
      await this.api.rename(b.id, this.draft().trim());
      this.renaming.set(false);
      await this.open(b.id);
      this.boxes.update((list) => list.map((x) => (x.id === b.id ? { ...x, name: this.draft().trim() } : x)));
      this.toast.show({ th: 'เปลี่ยนชื่อตู้แล้ว', en: 'Renamed' });
    } catch {
      this.toast.show({ th: 'บันทึกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Couldn’t save — check your connection and try again' });
    }
  }

  /** POST /boxes/:box_id/unbind — เจ้าของปล่อยตู้เอง (ขายบ้าน/ย้ายออก) · ค่าเริ่มต้นสั่งตู้ลืม Wi-Fi ด้วย */
  protected async release(b: BoxDetail): Promise<void> {
    if (this.releasing()) return;
    const ok = await this.confirm.ask({
      title: { th: `ยกเลิกการผูก “${b.name}”?`, en: `Unlink “${b.name}”?` },
      body: {
        th: 'ตู้จะไม่ใช่ของคุณอีก · ข้อมูลบ้านและการอยู่ในโซนจะถูกล้าง · ตู้จะลืม Wi-Fi บ้านคุณ (ถ้าตู้ออนไลน์อยู่) · ประวัติเก่ายังอยู่ · จะผูกตู้นี้ใหม่ต้องติดต่อผู้ดูแลเพื่อขอ QR เปิดใช้ตู้ใบใหม่',
        en: 'The mailbox stops being yours · house details and zone coverage are cleared · the box forgets your Wi-Fi (if it is online) · history stays · to link it again you need a new activation QR from the admin',
      },
      confirm: { th: 'ยกเลิกการผูกตู้', en: 'Unlink mailbox' },
      danger: true,
    });
    if (!ok) return;
    this.releasing.set(true);
    try {
      await this.api.releaseBox(b.id);
      this.box.set(null);
      this.remembered.id.set(null);
      this.boxes.update((list) => list.filter((x) => x.id !== b.id));
      await this.session.refresh().catch(() => undefined);
      await this.loadBoxes();
      this.toast.show({ th: 'ยกเลิกการผูกตู้แล้ว', en: 'Mailbox unlinked' });
    } catch (err) {
      this.toast.show(
        apiError(err).code === 'SOS_OPEN'
          ? { th: 'ตอนนี้มี SOS ที่ยังเปิดอยู่ — ให้ปิดเรื่องก่อนจึงจะยกเลิกการผูกตู้ได้', en: 'An SOS is still open — close it before unlinking' }
          : { th: 'ยกเลิกการผูกไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Could not unlink — check your connection and try again' },
      );
    } finally {
      this.releasing.set(false);
    }
  }

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
  /**
   * เมนูตั้งค่า (A3/A4/C1): ชื่อไม่ซ้ำ · ไอคอน 1 ตัว = 1 ความหมาย
   * sub แสดงเฉพาะเมื่อชื่อเมนูยังไม่บอกสิ่งที่ได้ (เช่นค่าปัจจุบันของการแสดงผล)
   */
  protected readonly menu = computed<{ code: string; group: 'box' | 'care' | 'app'; icon: IconName; title: Tr; sub?: Tr; needsBox?: boolean; easyHide?: boolean }[]>(() => [
    { code: 'H13-b', group: 'box', icon: 'wifi', title: { th: 'เปลี่ยน Wi-Fi', en: 'Change Wi-Fi' }, needsBox: true },
    { code: 'H13-c', group: 'box', icon: 'wrench', title: { th: 'แจ้งช่าง', en: 'Request a technician' }, needsBox: true },
    { code: 'H16', group: 'care', icon: 'pin', title: { th: 'หน่วยงานใกล้บ้าน', en: 'Agencies near you' }, easyHide: true },
    { code: 'H13-d', group: 'app', icon: 'monitor', title: { th: 'แบบการใช้งาน', en: 'Display mode' }, sub: this.displaySummary() },
    { code: 'H14', group: 'app', icon: 'list', title: { th: 'แจ้งเตือนย้อนหลัง', en: 'Notification history' }, easyHide: true },
  ]);
  protected menuOf(g: 'box' | 'care' | 'app') {
    return this.menu().filter((m) => m.group === g);
  }
}

// ── H13-b · เปลี่ยน Wi-Fi บ้าน (สั่งจากเว็บ → ตู้ตัด Wi-Fi เดิมแล้วกลับเข้าโหมดตั้งค่า) ─────────────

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
import { bkkClock, fmtDate } from '../../core/time';

@Component({
  selector: 'app-owner-settings',
  imports: [RouterLink, PageHeader, Icon, AccountActions, PushStatus, MapPin, PlacePicker, ProfileExtras, BoxPicker, LoadError, MyDataLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header
      [caption]="box() ? i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) + (box()!.house_no ?? '') : i18n.t({ th: 'ยังไม่ได้ผูกตู้', en: 'No mailbox yet' })"
      [title]="i18n.t({ th: 'ตั้งค่า', en: 'Settings' })"
      [bell]="url('H14')"
    />
    <div class="stack grow">
      @if (failed()) {
        <app-load-error (retry)="retry()" />
      }
      <!-- 1) เรื่องที่ต้องทำก่อน -->
      <app-push-status class="easy-hide" [compact]="true" [dismissible]="true" />
      @for (r of zoneRequests(); track r.id) {
        <section class="card stack request" role="status">
          <strong>{{ i18n.t({ th: 'หน่วยงานขอดูแลบ้านของคุณ', en: 'An agency asks to cover your house' }) }}</strong>
          <span>{{ r.agency.name }} · {{ i18n.t({ th: 'โซน ', en: 'zone ' }) }}{{ r.zone_name }}</span>
          <span class="muted small">{{ r.box.name }} · {{ i18n.t({ th: 'บ้านเลขที่ ', en: 'house ' }) }}{{ r.box.house_no }}</span>
          <span class="muted small">{{ i18n.t({ th: 'ยอมรับแล้ว เจ้าหน้าที่ของหน่วยงานนี้จะมาตรวจตู้ในเวลาตรวจ และได้รับ SOS ของบ้านนี้', en: 'If you accept, this agency’s officers will check your mailbox during patrol hours and receive your SOS' }) }}</span>
          <div class="two">
            <button type="button" class="btn secondary" [disabled]="deciding() === r.id" (click)="decide(r.id, false)">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}</button>
            <button type="button" class="btn" [disabled]="deciding() === r.id" (click)="decide(r.id, true)">{{ i18n.t({ th: 'ยอมรับ', en: 'Accept' }) }}</button>
          </div>
        </section>
      }
      @if (loaded() && !failed() && !boxes().length) {
        <section class="card nobox" role="status">
          <strong>{{ i18n.t({ th: 'ยังไม่ได้ผูกตู้', en: 'No mailbox linked yet' }) }}</strong>
          <span class="muted small">{{ i18n.t({ th: 'โปรดผูกตู้ก่อน จึงจะตั้งค่าตู้ได้ — สแกน QR เปิดใช้ตู้ที่อยู่ด้านในตู้', en: 'Link your mailbox first to change its settings — scan the activation QR inside the box' }) }}</span>
          <a class="btn" [routerLink]="url('A07')" [queryParams]="{ from: 'H13' }">{{ i18n.t({ th: 'ผูกตู้', en: 'Link a mailbox' }) }}</a>
        </section>
      }
      @if (boxes().length > 1) {
        <app-box-picker [boxes]="boxes()" [value]="box()?.id ?? null" (pick)="switchBox($event)" />
      }

      @if (display.easyMode()) {
        <!-- SettingsEasy: เมนูสั้น 4 อย่าง -->
        <h2 class="group">{{ i18n.t({ th: 'เมนู', en: 'Menu' }) }}</h2>
        <!-- A3: แถวเด่นไม่เกิน 2 แถว — แจ้งเตือนที่ยังไม่เปิด และที่อยู่ที่ยังกรอกไม่ครบ -->
        <nav class="menu easy-menu">
          <a class="menu-row" [class.priority]="!pushOn()" routerLink="/settings/notifications">
            <app-icon class="mi" name="bell" [size]="22" />
            <span class="grow">
              <strong>{{ i18n.t({ th: 'การแจ้งเตือน', en: 'Notifications' }) }}</strong>
              @if (!pushOn()) {
                <span class="sub">{{ i18n.t({ th: 'ยังไม่เปิดบนเครื่องนี้ — แตะเพื่อเปิด', en: 'Off on this device — tap to turn on' }) }}</span>
              }
            </span>
            <span class="chip" [class.ok]="pushOn()" [class.warn]="!pushOn()">{{ pushOn() ? i18n.t({ th: 'เปิดอยู่', en: 'On' }) : i18n.t({ th: 'ยังไม่เปิด', en: 'Off' }) }}</span>
          </a>
          <app-my-data-link />
          <a class="menu-row" [routerLink]="url('H13-d')">
            <app-icon class="mi" name="monitor" [size]="22" />
            <span class="grow">
              <strong>{{ i18n.t({ th: 'แบบการใช้งาน', en: 'Display mode' }) }}</strong>
              <span class="sub">{{ i18n.t(displaySummary()) }}</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="20" />
          </a>
          <a class="menu-row" [routerLink]="url('H13-c')" [queryParams]="boxQuery()">
            <app-icon class="mi" name="wrench" [size]="22" />
            <span class="grow">
              <strong>{{ i18n.t({ th: 'ขอให้ช่างมาดู', en: 'Ask a technician' }) }}</strong>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="20" />
          </a>
          <button type="button" class="menu-row" [class.priority]="!addressReady()" (click)="openDetails()">
            <app-icon class="mi" name="pin" [size]="22" />
            <span class="grow">
              <strong>{{ i18n.t({ th: 'ที่อยู่บ้านและผู้อยู่อาศัย', en: 'Home address and residents' }) }}</strong>
              <span class="sub">{{ addressReady() ? i18n.t({ th: 'กรอกครบแล้ว', en: 'Complete' }) : i18n.t({ th: 'ยังกรอกไม่ครบ — แตะเพื่อเติม', en: 'Not complete — tap to finish' }) }}</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="20" />
          </button>
        </nav>
      }

      <!-- 2) ตู้ของฉัน -->
      @if (box(); as b) {
        <!-- 2) ตู้และบ้าน (พับเก็บ แตะเพื่อดู/แก้) -->
        <h2 class="group" id="owner-details">{{ i18n.t({ th: 'ตู้และบ้าน', en: 'Mailbox and home' }) }}</h2>
        <div class="folds">
          <details class="fold easy-hide">
            <summary>
              <span class="icon-bubble"><app-icon name="box" [size]="20" /></span>
              <span class="grow">
                <strong>{{ b.name || i18n.t({ th: 'ตู้ของฉัน', en: 'My mailbox' }) }}</strong>
                <span class="muted small block">{{ b.coverage.agency_names.join(', ') || i18n.t({ th: 'ยังไม่มีเจ้าหน้าที่ดูแล', en: 'No agency yet' }) }}</span>
              </span>
              <app-icon name="chevronRight" [size]="18" class="chev" />
            </summary>
            <div class="fold-body stack">
              <dl class="kv">
                <dt>{{ i18n.t({ th: 'ชื่อตู้', en: 'Name' }) }}</dt>
                <dd>
                  @if (renaming()) {
                    <input class="name-input" maxlength="50" [value]="draft()" (input)="draft.set($any($event.target).value)" />
                    <span class="rename-actions">
                      <button type="button" class="link" (click)="renaming.set(false)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                      <button type="button" class="link strong" [disabled]="!draft().trim()" (click)="rename()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
                    </span>
                  } @else {
                    {{ b.name }} <button type="button" class="link" (click)="startRename()">{{ i18n.t({ th: 'แก้ไข', en: 'Edit' }) }}</button>
                  }
                </dd>
                <dt>{{ i18n.t({ th: 'หมู่บ้าน / ย่าน', en: 'Village / area' }) }}</dt>
                <dd>
                  @if (editingArea()) {
                    <input class="name-input" maxlength="100" [value]="areaDraft()" (input)="areaDraft.set($any($event.target).value)" />
                    <span class="rename-actions">
                      <button type="button" class="link" (click)="editingArea.set(false)">{{ i18n.t({ th: 'ยกเลิก', en: 'Cancel' }) }}</button>
                      <button type="button" class="link strong" (click)="saveArea()">{{ i18n.t({ th: 'บันทึก', en: 'Save' }) }}</button>
                    </span>
                  } @else {
                    {{ b.area || '—' }} <button type="button" class="link" (click)="startArea()">{{ i18n.t({ th: 'แก้ไข', en: 'Edit' }) }}</button>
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
                    <span class="muted small block" [class.warn-text]="p.status === 'expiring' || p.status === 'expired'">{{ planNote(p) }}</span>
                  } @else {
                    —
                  }
                </dd>
              </dl>
              <a class="btn secondary" [routerLink]="url('A07')" [queryParams]="{ from: 'H13' }">{{ i18n.t({ th: '+ ผูกตู้เพิ่ม', en: '+ Link another mailbox' }) }}</a>
            </div>
          </details>

          <details class="fold" [open]="showAddr()" (toggle)="showAddr.set($any($event.target).open)">
            <summary>
              <span class="icon-bubble"><app-icon name="pin" [size]="20" /></span>
              <span class="grow">
                <strong>{{ i18n.t({ th: 'ที่อยู่บ้าน', en: 'Home address' }) }}</strong>
                <span class="muted small block">{{ addressText(b) || i18n.t({ th: 'ยังไม่ได้กรอกที่อยู่', en: 'No address yet' }) }}</span>
              </span>
              <app-icon name="chevronRight" [size]="18" class="chev" />
            </summary>
            <div class="fold-body stack">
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
                  <p class="copied small" role="status">
                    <app-icon name="check" [size]="16" />
                    {{ i18n.t({ th: 'คัดลอกจากบ้านเลขที่ ', en: 'Copied from house ' }) }}{{ c }}
                  </p>
                }
                <label class="field"><span>{{ i18n.t({ th: 'ที่อยู่ (ซอย / ถนน / หมู่)', en: 'Address (soi / road / moo)' }) }}</span>
                  <input maxlength="200" [value]="addr().line" (input)="setAddr('line', $any($event.target).value)" /></label>
                <app-place-picker [province]="addr().province" [district]="addr().district" [subdistrict]="addr().subdistrict" (changed)="setPlace($event)" />
                <app-map-pin [editable]="true" [(value)]="pin" />
                <div class="two">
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
            </div>
          </details>

          <details class="fold" [open]="showExtras()" (toggle)="showExtras.set($any($event.target).open)">
            <summary>
              <span class="icon-bubble"><app-icon name="user" [size]="20" /></span>
              <span class="grow">
                <strong>{{ i18n.t({ th: 'ข้อมูลผู้อยู่อาศัย', en: 'Resident details' }) }}</strong>
                <span class="muted small block">{{ extrasSummary() }}</span>
              </span>
              <app-icon name="chevronRight" [size]="18" class="chev" />
            </summary>
            <div class="fold-body stack">
              <app-profile-extras kind="owner" [(value)]="extras" [tried]="triedExtras()" />
              <button type="button" class="btn" [disabled]="savingExtras()" (click)="saveExtras()">{{ i18n.t({ th: 'บันทึกข้อมูล', en: 'Save details' }) }}</button>
            </div>
          </details>
        </div>
      }

      <!-- 4) เมนูตั้งค่า -->
      <h2 class="group easy-hide">{{ i18n.t({ th: 'ตั้งค่าและบริการ', en: 'Settings and services' }) }}</h2>
      <nav class="menu easy-hide">
        @for (m of menu(); track m.code) {
          @if (m.needsBox && loaded() && !boxes().length) {
            <div class="menu-row disabled" aria-disabled="true">
              <app-icon class="mi" [name]="m.icon" [size]="20" />
              <span class="grow">
                <strong>{{ i18n.t(m.title) }}</strong>
                <span class="sub">{{ i18n.t({ th: 'ผูกตู้ก่อนจึงจะใช้ได้', en: 'Link a mailbox first' }) }}</span>
              </span>
            </div>
          } @else {
          <a class="menu-row" [routerLink]="url(m.code)" [queryParams]="m.needsBox ? boxQuery() : null">
            <app-icon class="mi" [name]="m.icon" [size]="20" />
            <span class="grow">
              <strong>{{ i18n.t(m.title) }}</strong>
              @if (m.sub) {
                <span class="sub">{{ i18n.t(m.sub) }}</span>
              }
            </span>
            @if (m.badge) {
              <span class="chip ok">{{ i18n.t(m.badge) }}</span>
            } @else {
              <app-icon class="chev" name="chevronRight" [size]="18" />
            }
          </a>
          }
        }
        <a class="menu-row" [class.priority]="!pushOn()" routerLink="/settings/notifications">
          <app-icon class="mi" name="bell" [size]="20" />
          <span class="grow">
            <strong>{{ i18n.t({ th: 'ตั้งค่าการแจ้งเตือน', en: 'Notification settings' }) }}</strong>
            @if (!pushOn()) {
              <span class="sub">{{ i18n.t({ th: 'เครื่องนี้ยังไม่ได้เปิด — แตะเพื่อเปิด', en: 'Off on this device — tap to turn on' }) }}</span>
            }
          </span>
          <span class="chip" [class.ok]="pushOn()" [class.warn]="!pushOn()">{{ pushOn() ? i18n.t({ th: 'เปิด', en: 'On' }) : i18n.t({ th: 'ปิด', en: 'Off' }) }}</span>
          <app-icon class="chev" name="chevronRight" [size]="18" />
        </a>
        <app-my-data-link />
      </nav>

      <!-- 5) บัญชี -->
      <app-account-actions class="easy-hide" current="owner" from="H13" />

      <!-- หน่วยงานที่ดูแลบ้าน: ถอนความยินยอมได้เอง (ทุกโหมด) -->
      @if (box(); as b) {
        @if (agencies().length) {
          <h2 class="group">{{ i18n.t({ th: 'หน่วยงานที่ดูแลบ้าน', en: 'Agencies covering your house' }) }}</h2>
          <div class="menu">
            @for (a of agencies(); track a.id) {
              <div class="menu-row">
                <app-icon class="mi" name="shield" [size]="20" />
                <span class="grow">
                  <strong>{{ a.name }}</strong>
                  @if (a.suspended) {
                    <span class="sub">{{ i18n.t({ th: 'ถูกระงับชั่วคราว · ตอนนี้ไม่ได้ตรวจและไม่รับ SOS ของบ้านนี้ · ฉุกเฉินโทร 191 / 1669', en: 'Suspended · not inspecting or receiving SOS for this house now · in an emergency call 191 / 1669' }) }}</span>
                  } @else {
                    <span class="sub easy-hide">{{ i18n.t({ th: 'โซน ', en: 'Zone ' }) }}{{ a.zone_names.join(', ') }}</span>
                  }
                </span>
                <button type="button" class="btn-compact" [disabled]="leaving() !== null" (click)="leave(b, a)">
                  {{ i18n.t({ th: 'เลิกรับ', en: 'End' }) }}
                </button>
              </div>
            }
          </div>
        }
      }

      <!-- C2: การกระทำที่ย้อนกลับไม่ได้อยู่ท้ายหน้า แยกกลุ่มชัดเจน + ยังมีขั้นยืนยัน -->
      <div class="menu danger-menu">
        @if (box(); as b) {
          <button type="button" class="menu-row easy-hide" [disabled]="releasing()" (click)="release(b)">
            <app-icon class="mi" name="box" [size]="20" />
            <span class="grow">
              <strong>{{ i18n.t({ th: 'ยกเลิกการผูกตู้นี้', en: 'Unlink this mailbox' }) }}</strong>
              <span class="sub">{{ i18n.t({ th: 'ใช้เมื่อขายบ้านหรือย้ายออก · ต้องทำก่อนลบบัญชี', en: 'For when you sell or move out · needed before deleting your account' }) }}</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </button>
        }
        <button type="button" class="menu-row" (click)="signout()">
          <app-icon class="mi" name="signout" [size]="20" />
          <span class="grow"><strong>{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</strong></span>
        </button>
      </div>
    </div>
  `,
  styles: `
    .request {
      border: 2px solid var(--brand);
    }
    .sec {
      font-size: var(--fs-base);
    }
    .group {
      margin: 12px 4px 0;
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
      letter-spacing: 0.02em;
      color: var(--text-muted);
    }
    .folds {
      display: flex;
      flex-direction: column;
      border-radius: var(--radius);
      background: var(--surface);
      box-shadow: var(--shadow);
      overflow: hidden;
    }
    /* SettingsEasy: แถวใหญ่ กดง่าย (A3 — แถวเมนูธรรมดา ไม่มีกล่องไอคอน) */
    .easy-menu .menu-row {
      min-block-size: 72px;
      gap: 16px;
    }
    .easy-menu .menu-row strong {
      font-size: var(--fs-md);
    }
    .easy-menu .menu-row .chip {
      margin-inline-start: 4px;
    }
    .btn-compact {
      flex: none;
      min-block-size: 40px;
      padding: 0 16px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
      cursor: pointer;
    }
    .danger-menu .menu-row:first-child:not(:last-child) strong,
    .danger-menu .menu-row:first-child:not(:last-child) .mi {
      color: var(--sos);
    }
    .danger-menu .menu-row:last-child strong {
      color: var(--brand-text);
    }
    .btn-compact[disabled] {
      opacity: 0.5;
      cursor: not-allowed;
    }
    /* C2: กลุ่มการกระทำที่ย้อนกลับไม่ได้ — กรอบแดงอ่อน แยกจากปุ่มทั่วไป */
    /* แถวที่เป็นปุ่ม (เดิมใช้ <a href="#...">) — ให้หน้าตาเหมือนลิงก์แถวเดิม */
    .easy-menu button.row {
      inline-size: 100%;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: start;
      cursor: pointer;
    }
    /* เผื่อหัวข้อถูก header บังตอนเลื่อนด้วย scrollIntoView */
    #owner-details {
      scroll-margin-block-start: 16px;
    }
    .fold + .fold {
      border-block-start: 1px solid var(--line);
    }
    .fold summary {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      min-block-size: 56px;
      cursor: pointer;
      list-style: none;
    }
    .fold summary::-webkit-details-marker {
      display: none;
    }
    .fold .chev {
      transition: transform 0.15s;
    }
    .fold[open] .chev {
      transform: rotate(90deg);
    }
    .fold-body {
      padding: 4px 16px 16px;
    }
    .two {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .copied {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      color: var(--ok);
      font-weight: var(--fw-strong);
    }
    .nobox {
      display: flex;
      flex-direction: column;
      gap: 8px;
      border-color: var(--brand-text);
    }
    .row.disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .grow {
      flex: 1;
      min-inline-size: 0;
    }
    .block {
      display: block;
    }
    .name-input {
      inline-size: 100%;
      min-block-size: 44px;
      padding: 6px 10px;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--line);
      background: var(--surface);
      color: var(--text);
      font: inherit;
    }
    .rename-actions {
      display: flex;
      gap: 12px;
      margin-block-start: 4px;
    }
    .link {
      display: inline-flex;
      align-items: center;
      min-block-size: 44px;
      border: 0;
      background: none;
      padding: 6px;
      margin: -6px;
      font: inherit;
      color: var(--brand-text);
      cursor: pointer;
    }
    .link.strong {
      font-weight: var(--fw-strong);
    }
    .signout {
      margin-block-start: auto;
      color: var(--brand-text);
      box-shadow: inset 0 0 0 1.5px var(--line);
    }
  `,
})
export class OwnerSettings {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly display = inject(DisplaySettings);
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
  protected readonly showExtras = signal(false);
  protected readonly showAddr = signal(false);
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
    if (!extrasValid(f, 'owner')) return this.i18n.t({ th: 'ยังกรอกไม่ครบ — แตะ "แก้ไข" เพื่อเติม', en: 'Not complete yet — tap “Edit” to finish' });
    return this.i18n.t({ th: 'กรอกครบแล้ว', en: 'Complete' });
  });
  protected readonly triedExtras = signal(false);
  /** โหลดรายการตู้เสร็จแล้ว — ยังไม่มีตู้ = ตั้งค่าตู้ไม่ได้ ให้ผูกตู้ก่อน */
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  /** เครื่องนี้เปิดแจ้งเตือนแล้ว (ใช้ในเมนูโหมดง่าย) */
  protected readonly pushOn = computed(() => this.session.me()?.push.subscribed === true);
  /** C6: แปลสถานะตู้ (ไม่โชว์ค่าอังกฤษดิบ) */
  protected statusText(s: BoxDetail['status']): string {
    const map: Record<BoxDetail['status'], Tr> = {
      online: { th: 'ออนไลน์', en: 'Online' },
      offline: { th: 'ไม่ออนไลน์', en: 'Offline' },
      sleeping: { th: 'ตู้พัก', en: 'Box resting' },
      service_closed: { th: 'ปิดให้บริการ', en: 'Service closed' },
      unbound: { th: 'ยังไม่ผูกบ้าน', en: 'Not linked to a house' },
    };
    return this.i18n.t(map[s]);
  }

  /** C6: แปลสถานะคำสั่ง Wi-Fi */
  protected wifiStatusText(s: string): string {
    const map: Record<string, Tr> = {
      idle: { th: 'ไม่มีคำสั่ง', en: 'No command' },
      pending: { th: 'รอตู้รับคำสั่ง', en: 'Waiting for the box' },
      done: { th: 'ตู้รับคำสั่งแล้ว', en: 'Received by the box' },
      expired: { th: 'หมดอายุ', en: 'Expired' },
    };
    return this.i18n.t(map[s] ?? { th: 'ไม่ทราบสถานะ', en: 'Unknown state' });
  }

  /** ที่อยู่กรอกครบหรือยัง (ใช้ป้ายในเมนูโหมดง่าย) */
  protected readonly addressReady = computed(() => {
    const a = this.box()?.address;
    return !!a && !!(a.line && a.subdistrict && a.district && a.province);
  });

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
    this.showAddr.set(false);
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

  /** เวลาแบบมีวินาที (โหมดละเอียด) */
  protected exact(iso: string): string {
    return bkkClock(iso);
  }

  /**
   * โหมดง่าย: แตะ "ที่อยู่และข้อมูลของฉัน" แล้วเลื่อนไปส่วนข้อมูลในหน้าเดิม
   * ห้ามใช้ href="#owner-details" — Angular router ตีความเป็น path ว่าง (+fragment)
   * แล้ว route '' (homeRedirect) จะพาไปหน้าหลัก
   */
  protected openDetails(): void {
    this.showAddr.set(true);
    // ไม่ใช้ behavior:'smooth' — บาง WebView/เบราว์เซอร์ฝังตัวยกเลิก smooth scroll เงียบ ๆ
    document.getElementById('owner-details')?.scrollIntoView({ block: 'start' });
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
      this.showExtras.set(false);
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
  protected readonly menu = computed<{ code: string; icon: IconName; title: Tr; sub?: Tr; badge?: Tr; needsBox?: boolean }[]>(() => {
    return [
    { code: 'H16', icon: 'pin', title: { th: 'หน่วยงานใกล้บ้าน', en: 'Agencies near you' } },
    { code: 'H13-b', icon: 'wifi', title: { th: 'เปลี่ยน Wi-Fi บ้าน', en: 'Change home Wi-Fi' }, needsBox: true },
    { code: 'H13-c', icon: 'wrench', title: { th: 'แจ้งช่าง', en: 'Request a technician' }, needsBox: true },
    { code: 'H14', icon: 'list', title: { th: 'แจ้งเตือนย้อนหลัง', en: 'Notification history' } },
    { code: 'H13-d', icon: 'monitor', title: { th: 'การแสดงผล', en: 'Display' }, sub: { th: 'ธีม · ภาษา · ขนาดตัวอักษร', en: 'Theme · language · text size' } },
  ];
  });
}

// ── H13-b · เปลี่ยน Wi-Fi บ้าน (สั่งจากเว็บ → ตู้ตัด Wi-Fi เดิมแล้วกลับเข้าโหมดตั้งค่า) ─────────────

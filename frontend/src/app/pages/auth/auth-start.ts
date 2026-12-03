import { ChangeDetectionStrategy, Component, computed, inject, input, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PushBlockedError, PushNotifications, PushStuckError, STUCK_TEXT } from '../../core/push-notifications';
import { I18n, type Tr } from '../../core/i18n';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { bindPhone } from '../../core/phone-input';
import { normalizePhone, type DemoAccountRole } from '../../core/mock/auth-demo';
import { ROLE_HOME, Session } from '../../core/session';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { Brand } from '../../shared/brand';
import { Icon, type IconName } from '../../shared/icon';
import { PasswordField } from './auth-parts';

// เริ่มใช้งาน: A01 เปิดใน LINE → A02 ติดตั้ง (iPhone) → A03 แจ้งเตือน → A04 ล็อกอิน → A05 เลือกประเภทสมัคร
// จำลองบนหน้าจอเท่านั้น — ไม่ล็อกอินจริง ไม่สร้างบัญชีจริง

// ── A01 · เปิดใน LINE ───────────────────────────────────────

@Component({
  selector: 'app-auth-line',
  imports: [Brand, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-brand />
    <div class="stack grow">
      <div class="result">
        <span class="big-icon warn" aria-hidden="true"><app-icon name="info" [size]="32" /></span>
        <h1>{{ i18n.t({ th: 'โปรดเปิดในเบราว์เซอร์', en: 'Please open this in your browser' }) }}</h1>
        <p class="muted small">
          {{ i18n.t({ th: 'ถ้าเปิดใน LINE จะไม่ได้รับแจ้งเตือน', en: 'Inside LINE you will not get notifications' }) }}<br />
          {{ i18n.t({ th: 'กดปุ่มด้านล่างเพื่อเปิดใน Safari / Chrome', en: 'Tap below to open it in Safari / Chrome' }) }}
        </p>
      </div>
      <p class="info-box easy-hide">
        <strong>{{ i18n.t({ th: 'ถ้าปุ่มไม่ทำงาน', en: 'If the button does nothing' }) }}</strong><br />
        <span class="muted small">{{ i18n.t({ th: 'กดเมนู 3 จุดมุมขวาบน แล้วเลือก "เปิดในเบราว์เซอร์"', en: 'Tap the three-dot menu at the top right and choose “Open in browser”' }) }}</span>
      </p>
      
      <div class="stack push-end">
        <!-- LINE เปิดลิงก์ที่มี openExternalBrowser=1 ในเบราว์เซอร์หลักของเครื่อง -->
        <a class="btn" [href]="external">{{ i18n.t({ th: 'เปิดใน Safari / Chrome', en: 'Open in Safari / Chrome' }) }}</a>
        <button type="button" class="btn secondary" (click)="copy()">{{ i18n.t({ th: 'คัดลอกลิงก์', en: 'Copy link' }) }}</button>
      </div>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
    }
  `,
})
export class AuthLine {
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  /** ไม่ฮาร์ดโค้ดโดเมน — ใช้ origin ที่เปิดอยู่ */
  protected readonly external = `${location.origin}/?openExternalBrowser=1`;

  protected copy(): void {
    void navigator.clipboard?.writeText(`${location.origin}/`).catch(() => undefined);
    this.toast.show({ th: 'คัดลอกลิงก์แล้ว — วางใน Safari / Chrome', en: 'Link copied — paste it into Safari / Chrome' });
  }
}

// ── A02 · ติดตั้งเป็นแอป (iPhone) ─────────────────────────────

@Component({
  selector: 'app-auth-install',
  imports: [Brand, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-brand />
    <div class="stack grow">
      <div>
        <h1>{{ i18n.t({ th: 'ติดตั้งเป็นแอป', en: 'Install the app' }) }}</h1>
        <p class="muted small">{{ i18n.t({ th: 'ทำครั้งเดียว จากนั้นเปิดจากไอคอนได้ทันที', en: 'Do this once, then open it from the icon' }) }}</p>
      </div>
      <ol class="card how">
        <li><span><strong>{{ i18n.t({ th: 'กดปุ่มแชร์', en: 'Tap Share' }) }}</strong><small>{{ i18n.t({ th: 'อยู่ด้านล่างของ Safari', en: 'At the bottom of Safari' }) }}</small>
          <svg class="pic" viewBox="0 0 240 90" role="img" [attr.aria-label]="i18n.t({ th: 'ภาพ: แถบล่างของ Safari มีปุ่มแชร์อยู่ตรงกลาง', en: 'Picture: the Safari bottom bar with the Share button in the middle' })">
            <rect x="1" y="1" width="238" height="88" rx="14" class="screen" />
            <rect x="14" y="14" width="212" height="20" rx="10" class="bar" />
            <text x="120" y="28" text-anchor="middle" class="tiny">smmb · hub</text>
            <rect x="1" y="52" width="238" height="37" rx="14" class="dock" />
            <path d="M28 70l8-7v14zM66 63v14M62 70h8" class="ico" />
            <circle cx="120" cy="70" r="17" class="ring" />
            <path d="M120 78V62M113 68l7-7 7 7M113 71v8h14v-8" class="ico hi" />
            <rect x="170" y="63" width="14" height="14" rx="3" class="ico" />
            <path d="M205 63v14M198 70h14" class="ico" />
          </svg></span></li>
        <li><span><strong>{{ i18n.t({ th: 'เลือก "เพิ่มไปยังหน้าจอหลัก"', en: 'Choose “Add to Home Screen”' }) }}</strong><small>{{ i18n.t({ th: 'เลื่อนลงหาในเมนู', en: 'Scroll down the menu' }) }}</small>
          <svg class="pic" viewBox="0 0 240 120" role="img" [attr.aria-label]="i18n.t({ th: 'ภาพ: เมนูแชร์ มีแถว เพิ่มไปยังหน้าจอหลัก', en: 'Picture: the share menu with the Add to Home Screen row' })">
            <rect x="1" y="1" width="238" height="118" rx="14" class="screen" />
            <rect x="14" y="12" width="212" height="22" rx="8" class="row" />
            <text x="26" y="27" class="tiny">คัดลอก · Copy</text>
            <rect x="14" y="40" width="212" height="26" rx="8" class="row hiRow" />
            <rect x="22" y="45" width="16" height="16" rx="4" class="ico hi" />
            <path d="M30 49v8M26 53h8" class="ico hi" />
            <!-- B5: ข้อความยาวขึ้นบรรทัดใหม่ได้ในภาพ (เดิมถูกตัดเป็น "Add to Home Scr…") -->
            <text x="46" y="53" class="tiny strongT">เพิ่มไปยังหน้าจอหลัก</text>
            <text x="46" y="63" class="tiny strongT">Add to Home Screen</text>
            <rect x="14" y="72" width="212" height="22" rx="8" class="row" />
            <text x="26" y="87" class="tiny">ค้นหาในหน้า · Find on Page</text>
            <text x="120" y="111" text-anchor="middle" class="tiny muted">↓ เลื่อนลงหา · scroll down</text>
          </svg></span></li>
        <li><span><strong>{{ i18n.t({ th: 'เปิดแอปจากไอคอน Smart Mailbox', en: 'Open Smart Mailbox from its icon' }) }}</strong><small>{{ i18n.t({ th: 'ที่หน้าจอโฮมของมือถือ', en: 'On your home screen' }) }}</small>
          <svg class="pic" viewBox="0 0 240 90" role="img" [attr.aria-label]="i18n.t({ th: 'ภาพ: ไอคอน Smart Mailbox บนหน้าจอโฮม', en: 'Picture: the Smart Mailbox icon on the home screen' })">
            <rect x="1" y="1" width="238" height="88" rx="14" class="screen" />
            <!-- B5: ใช้ไอคอนแอปจริง (ไฟล์เดียวกับ manifest) ไม่ใช่รูปซองที่วาดขึ้นเอง -->
            <image href="icons/v2/icon-96x96.png" x="24" y="14" width="40" height="40" />
            <text x="44" y="68" text-anchor="middle" class="tiny strongT">Smart Mailbox</text>
            <rect x="100" y="14" width="40" height="40" rx="10" class="ghost" />
            <rect x="170" y="14" width="40" height="40" rx="10" class="ghost" />
          </svg></span></li>
      </ol>
      <p class="small muted">{{ i18n.t({ th: 'ใช้ Safari เท่านั้น · หลังติดตั้ง เปิดจากไอคอนแล้วเข้าสู่ระบบใหม่', en: 'Safari only · after installing, open from the icon and sign in again' }) }}</p>
      
      <a class="btn push-end" [routerLink]="url('A04')">{{ i18n.t({ th: 'ทำแล้ว ไปต่อ', en: 'Done, continue' }) }}</a>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
    }
    h1 {
      font-size: var(--fs-xl);
    }
    .android {
      background: var(--brand-lighter);
      color: var(--brand-text);
    }
    .pic {
      display: block;
      inline-size: 100%;
      max-inline-size: 260px;
      margin: 8px 0 4px;
      .screen {
        fill: var(--surface);
        stroke: var(--text-muted);
        stroke-width: 1.5;
      }
      .bar,
      .row {
        fill: var(--bg);
      }
      .dock {
        fill: var(--bg);
      }
      .hiRow {
        fill: var(--brand-lighter);
        stroke: var(--brand);
        stroke-width: 1.5;
      }
      .ico {
        fill: none;
        stroke: var(--text-muted);
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .hi {
        stroke: var(--brand);
      }
      .ring {
        fill: none;
        stroke: var(--brand);
        stroke-width: 2.5;
        stroke-dasharray: 4 4;
      }
      .tiny {
        font-size: var(--fs-xs);
        fill: var(--text);
      }
      .strongT {
        font-weight: var(--fw-strong);
      }
      .muted {
        fill: var(--text-muted);
      }
      .app {
        fill: var(--brand);
      }
      .mail {
        fill: var(--on-dark);
      }
      .mailline {
        fill: none;
        stroke: var(--brand);
        stroke-width: 1.5;
      }
      .ghost {
        fill: var(--bg);
        stroke: var(--text-muted);
        stroke-width: 1;
        stroke-dasharray: 3 3;
      }
    }
  `,
})
export class AuthInstall {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  /** ข้อมูลเครื่อง (แสดงเฉพาะโหมดละเอียด) */
  protected readonly ua = navigator.userAgent;
}

// ── A03 · เปิดแจ้งเตือน ─────────────────────────────────────

@Component({
  selector: 'app-auth-notifications',
  imports: [Icon, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack grow">
      <div class="result">
        <span class="big-icon info"><app-icon name="bell" [size]="32" /></span>
        <h1>{{ i18n.t({ th: 'เปิดการแจ้งเตือน', en: 'Turn on notifications' }) }}</h1>
        <p class="muted small">
          {{ i18n.t({ th: 'รู้ทันทีเมื่อเจ้าหน้าที่มาตรวจ', en: 'Know right away when an officer checks your box,' }) }}<br />
          {{ i18n.t({ th: 'มีของมาส่ง หรือมีเหตุ SOS', en: 'a parcel arrives, or there is an SOS' }) }}
        </p>
      </div>
      <p class="info-box">
        <span class="muted small easy-hide">{{ i18n.t({ th: 'อนุญาตบนเครื่องนี้ก่อน · ระบบจะผูกกับบัญชีหลังเข้าสู่ระบบ', en: 'Allow on this device · the subscription is linked to your account after sign-in' }) }}</span><br />
        <strong class="danger-text small">{{ i18n.t({ th: 'เจ้าหน้าที่ต้องเปิดไว้ จึงจะได้รับ SOS', en: 'Officers must turn this on or they will miss SOS alerts' }) }}</strong>
      </p>
      
      <div class="stack push-end">
        <button type="button" class="btn" (click)="allow()">{{ i18n.t({ th: 'อนุญาตแจ้งเตือน', en: 'Allow notifications' }) }}</button>
        <a class="btn secondary" [routerLink]="url('A04')">{{ i18n.t({ th: 'ข้ามไปก่อน', en: 'Skip for now' }) }}</a>
      </div>
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
    }
    .result {
      padding-block-start: 48px;
    }
  `,
})
export class AuthNotifications {
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly router = inject(Router);
  private readonly push = inject(PushNotifications);
  protected readonly url = screenUrl;
  /** สถานะสิทธิ์แจ้งเตือนของเบราว์เซอร์ (แสดงเฉพาะโหมดละเอียด) */
  protected readonly permission = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

  /**
   * ต้นแบบ: แค่แสดงผล · ของจริง: ขอสิทธิ์เบราว์เซอร์ตอนนี้ แล้วส่ง subscription ให้ server หลังล็อกอิน
   * (push ผูกกับ session — api.md §3) ผ่าน core/push-notifications.ts
   */
  protected async allow(): Promise<void> {
    try {
      await this.push.requestPermission();
      this.toast.show({ th: 'อนุญาตแจ้งเตือนแล้ว · เข้าสู่ระบบเพื่อผูกกับบัญชี', en: 'Permission granted · sign in to link notifications to your account' });
      await this.router.navigateByUrl(screenUrl('A04'));
    } catch (error) {
      const message = error instanceof PushBlockedError
        ? { th: 'เบราว์เซอร์นี้เปิดแจ้งเตือนไม่ได้ · เปิดจากเบราว์เซอร์ปกติและตรวจสิทธิ์การแจ้งเตือน', en: 'Notifications are blocked here · use a supported browser and check its notification permission' }
        : { th: 'เปิดแจ้งเตือนไม่สำเร็จ ลองอีกครั้ง', en: 'Could not enable notifications. Try again.' };
      this.toast.show(error instanceof PushStuckError ? STUCK_TEXT[error.step] : message);
    }
  }
}

// ── A04 · เข้าสู่ระบบ (+ A04-b รหัสผิด) ────────────────────────

const AS_ROLE: Record<string, Tr> = {
  owner: { th: 'เข้าสู่ระบบสำหรับเจ้าของบ้าน', en: 'Sign in as homeowner' },
  officer: { th: 'เข้าสู่ระบบสำหรับเจ้าหน้าที่', en: 'Sign in as officer' },
  head: { th: 'เข้าสู่ระบบสำหรับหัวหน้าหน่วยงาน', en: 'Sign in as agency head' },
  admin: { th: 'เข้าสู่ระบบสำหรับผู้ดูแลระบบ', en: 'Sign in as admin' },
  technician: { th: 'เข้าสู่ระบบสำหรับช่างติดตั้ง', en: 'Sign in as installer' },
};

const ROLE_CHOICE: Record<DemoAccountRole, { label: Tr; icon: IconName }> = {
  owner: { label: { th: 'เจ้าของบ้าน', en: 'Homeowner' }, icon: 'home' },
  officer: { label: { th: 'เจ้าหน้าที่', en: 'Officer' }, icon: 'shield' },
  head: { label: { th: 'หัวหน้าหน่วยงาน', en: 'Agency head' }, icon: 'user' },
  admin: { label: { th: 'แอดมิน', en: 'Admin' }, icon: 'settings' },
  technician: { label: { th: 'ช่างติดตั้ง', en: 'Installer' }, icon: 'wifi' },
};

@Component({
  selector: 'app-auth-signin',
  imports: [Brand, Icon, RouterLink, PasswordField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-brand [hero]="true" />
    @if (choose(); as roles) {
      <div class="stack">
        <h1>{{ i18n.t({ th: 'เข้าใช้งานเป็น', en: 'Continue as' }) }}</h1>
        <p class="muted small easy-hide">{{ i18n.t({ th: 'บัญชีนี้มีหลายบทบาท — เลือกที่จะใช้ตอนนี้', en: 'This account has several roles — pick one for now' }) }}</p>
        <nav class="list">
          @for (r of roles; track r) {
            <button type="button" class="row pick" (click)="enter(r)">
              <span class="icon-bubble"><app-icon [name]="roleChoice[r].icon" [size]="20" /></span>
              <strong class="grow">{{ i18n.t(roleChoice[r].label) }}</strong>
              <app-icon name="chevronRight" [size]="18" />
            </button>
          }
        </nav>
      </div>
    } @else {
      <form class="stack grow" (submit)="$event.preventDefault(); submit()">
        <h1>{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</h1>
        @if (asRole(); as r) {
          <p class="role-line">{{ i18n.t(r) }}</p>
        }
        
        @if (error(); as e) {
          <p class="card err" id="signin-error" role="alert" data-testid="signin-error">
            <strong>{{ i18n.t(e.title) }}</strong><br />
            <span class="small">{{ i18n.t(e.sub) }}</span>
          </p>
        }
        @if (session.me(); as me) {
          @if (!me.roles.length) {
            <p class="info-box small">{{ i18n.t({ th: 'เข้าสู่ระบบอยู่แล้วในชื่อ ', en: 'Signed in as ' }) }}{{ me.display_name }} — {{ i18n.t({ th: 'บัญชีนี้ยังไม่มีบทบาทที่ใช้งานได้', en: 'this account has no usable role yet' }) }}</p>
            <button type="button" class="link center" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบเพื่อใช้บัญชีอื่น', en: 'Sign out to use another account' }) }}</button>
          }
        }
        <label class="field" [class.invalid]="phoneMissing()">
          <span>{{ i18n.t({ th: 'เบอร์โทรศัพท์', en: 'Phone number' }) }}</span>
          <input type="tel" data-testid="signin-phone" inputmode="numeric" autocomplete="tel" enterkeyhint="next" placeholder="0__-___-____" [attr.aria-describedby]="error() ? 'signin-error' : null" [value]="phone()" (input)="phone.set(bindPhone($any($event.target))); phoneMissing.set(false)" />
        </label>
        <app-password-field [value]="password()" (valueChange)="password.set($event); passwordMissing.set(false)" [invalid]="passwordMissing() || (!!error() && !!errorInfo())" />
        <!-- B2: ปุ่มข้อความกดได้จริง เปิดคำอธิบายทุกโหมด (เดิมเป็นตัวแดงที่กดไม่ได้และถูกซ่อนในโหมดง่าย) -->
        <button type="button" class="forgot-link" [attr.aria-expanded]="forgotOpen()" (click)="forgotOpen.set(!forgotOpen())">
          {{ i18n.t({ th: 'ลืมรหัสผ่าน?', en: 'Forgot your password?' }) }}
        </button>
        @if (forgotOpen()) {
          <div class="info-box forgot-box" role="status">
            @if (showOfficerHelp()) {
              <p><strong>{{ i18n.t({ th: 'เจ้าหน้าที่', en: 'Officers' }) }}</strong> — {{ i18n.t({ th: 'ขอให้หัวหน้าหน่วยงานรีเซ็ตรหัสให้', en: 'ask your agency head to reset it' }) }}</p>
            }
            @if (showAdminHelp()) {
              <p>
                <strong>{{ i18n.t({ th: 'เจ้าของบ้าน / หัวหน้า / ช่าง / แอดมิน', en: 'Homeowners / heads / installers / admins' }) }}</strong> — {{ i18n.t({ th: 'ติดต่อผู้ดูแลระบบ', en: 'contact the system admin' }) }}
              </p>
              @if (support(); as contact) {
                @if (phoneHref(contact); as tel) {
                  <a class="btn secondary" [href]="tel">{{ i18n.t({ th: 'โทร ', en: 'Call ' }) }}{{ contact }}</a>
                } @else {
                  <p><strong>{{ contact }}</strong></p>
                }
              }
            }
            <p class="muted small">{{ i18n.t({ th: 'ระบบไม่มี OTP และผู้ใช้รีเซ็ตรหัสเองไม่ได้', en: 'There is no OTP, and users cannot reset the password themselves.' }) }}</p>
          </div>
        }

        <div class="stack auth-actions">
          <button type="submit" class="btn" data-testid="signin-submit" [disabled]="busy()">{{ errorInfo() ? i18n.t({ th: 'ลองอีกครั้ง', en: 'Try again' }) : i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</button>
          <p class="center no-account">
            {{ i18n.t({ th: 'ยังไม่มีบัญชี? ', en: 'No account? ' }) }}<a class="link" [routerLink]="url('A05')">{{ i18n.t({ th: 'สมัครสมาชิก', en: 'Sign up' }) }}</a>
          </p>
        </div>
      </form>
    }
  `,
  styles: `
    .grow {
      flex: 1;
    }
    .row .grow {
      min-inline-size: 0;
    }
    h1 {
      font-size: var(--fs-xl);
      margin-block-start: 8px;
    }
    .err {
      background: var(--danger-bg);
      color: var(--sos);
      box-shadow: none;
    }
    .link {
      display: inline-flex;
      align-items: center;
      min-block-size: 44px;
      color: var(--brand-text);
      font-weight: var(--fw-strong);
    }
    .no-account {
      font-size: var(--fs-base);
    }
    /* B2: ปุ่มข้อความ (ไม่ใช่ตัวแดงลอย) — พื้นที่แตะ 44px */
    .forgot-link {
      align-self: flex-start;
      min-block-size: 44px;
      padding: 4px 0;
      border: 0;
      background: none;
      color: var(--brand-text);
      font: inherit;
      font-weight: var(--fw-strong);
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
    .forgot-box {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    /* บทบาทที่กำลังเข้า: บรรทัดบริบทใต้หัวข้อ ไม่ใช่กล่องเตือน */
    .role-line {
      margin: -8px 0 0;
      color: var(--text-muted);
      font-size: var(--fs-base);
    }
    .forgot-box p {
      margin: 0;
      line-height: 1.5;
    }
    /* ปุ่มหลักอยู่ล่างจอ ใกล้นิ้ว (ผู้ใช้เลือก 2026-11-18) */
    .auth-actions {
      margin-block-start: auto;
    }
    /* แท็บเล็ต/จอคอม: ปุ่มต่อใต้ช่องสุดท้าย ไม่ปักล่างจอสูง ๆ */
    @media (min-width: 700px) {
      .auth-actions {
        margin-block-start: 24px;
      }
    }
    .pick {
      inline-size: 100%;
      border: 0;
      background: none;
      font: inherit;
      color: inherit;
      text-align: start;
      cursor: pointer;
    }
  `,
})
export class AuthSignin implements OnInit {
  protected readonly bindPhone = bindPhone;
  protected readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  protected readonly roleChoice = ROLE_CHOICE;
  /** ช่องทางติดต่อผู้ดูแล (api.md §3.1 — public) */
  protected readonly support = signal<string | null>(null);
  /** B2: คำอธิบาย "ลืมรหัสผ่าน" เปิด/ปิดได้ และแสดงทุกโหมด */
  protected readonly forgotOpen = signal(false);

  /** ?next=/officer/… — กลับไปหน้าที่ตั้งใจเปิดหลังล็อกอิน */
  readonly next = input<string>();
  /** ?as=officer — มาจากลิงก์เข้าตรงของบทบาท (/in/officer) */
  readonly as = input<string>();
  protected readonly asRole = computed(() => AS_ROLE[this.as() ?? ''] ?? null);
  /** ลืมรหัสผ่าน: มาจากลิงก์ของบทบาทไหนก็แสดงเฉพาะวิธีของบทบาทนั้น · ไม่รู้บทบาท = แสดงทั้งสองแบบ */
  protected readonly showOfficerHelp = computed(() => !this.asRole() || this.as() === 'officer');
  protected readonly showAdminHelp = computed(() => !this.asRole() || this.as() !== 'officer');
  /** ช่องทางติดต่อที่เป็นเบอร์โทร → ปุ่มโทรได้เลย · อย่างอื่นแสดงเป็นข้อความ */
  protected phoneHref(contact: string): string | null {
    const digits = contact.replace(/[^\d+]/g, '');
    return /^\+?\d{8,}$/.test(digits) && /^[\d\s+\-()]+$/.test(contact) ? `tel:${digits}` : null;
  }
  protected readonly phone = signal('');
  protected readonly password = signal('');
  /** กดเข้าสู่ระบบทั้งที่ช่องว่าง — ขึ้นแดงทุกช่องที่ขาด (ไม่ใช่เฉพาะช่องสุดท้าย) */
  protected readonly phoneMissing = signal(false);
  protected readonly passwordMissing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<{ title: Tr; sub: Tr } | null>(null);
  /** รหัส/สถานะจริงของ error — แสดงเฉพาะโหมดละเอียด (กฎข้อ 10: ผู้ใช้ทั่วไปเห็นข้อความ ไม่ใช่ code) */
  protected readonly errorInfo = signal<string | null>(null);  protected readonly choose = signal<DemoAccountRole[] | null>(null);

  protected ready(): boolean {
    return !!normalizePhone(this.phone()) && this.password().length > 0;
  }

  async ngOnInit(): Promise<void> {
    const r = await firstValueFrom(this.http.get<{ contact: string | null }>('/api/v1/support')).catch(() => null);
    this.support.set(r?.contact ?? null);
  }

  /** POST /auth/signin → ตัดสินจาก code ของ error เท่านั้น (กฎข้อ 10) */
  protected async submit(): Promise<void> {
    if (this.busy()) return;
    // ช่องยังไม่ครบ: บอกว่าขาดอะไร แทนปุ่มเทาที่กดไม่ได้ (ไม่ยิง API ไม่นับเข้าโควตาลองรหัส)
    if (!this.ready()) {
      this.revealError();
      this.phoneMissing.set(!normalizePhone(this.phone()));
      this.passwordMissing.set(this.password().length === 0);
      this.error.set({ title: { th: 'กรอกเบอร์โทรและรหัสผ่านก่อน', en: 'Enter your phone number and password first' }, sub: { th: 'เบอร์โทร 10 หลัก และรหัสผ่านของคุณ', en: 'A 10-digit phone number and your password' } });
      this.errorInfo.set(null);
      return;
    }
    this.busy.set(true);
    const r = await this.session.signin(normalizePhone(this.phone()) ?? this.phone(), this.password());
    this.busy.set(false);
    if (!r.ok) {
      this.revealError();
      // ล้างรหัสเฉพาะเมื่อรหัสผิดจริง — ถูกจำกัด/เน็ตหลุด ไม่ต้องให้พิมพ์ใหม่บนมือถือ
      if (r.code === 'INVALID_CREDENTIALS' || r.code === 'ACCOUNT_LOCKED') this.password.set('');
      this.error.set(this.errorText(r.code, r.status));
      this.errorInfo.set(r.code ? `${r.code} · HTTP ${r.status}` : `HTTP ${r.status}`);
      return;
    }
    this.error.set(null);
    this.errorInfo.set(null);
    const me = r.me;
    // ถูกรีเซ็ตรหัส → ต้องเปลี่ยนก่อน (403 PASSWORD_CHANGE_REQUIRED ทุก route)
    if (me.must_change_password) {
      void this.router.navigate([screenUrl('A14')], { queryParams: { forced: 1 }, replaceUrl: true });
      return;
    }
    if (me.terms_update_required) {
      void this.router.navigate([screenUrl('A13')], { queryParams: { update: 1 }, replaceUrl: true });
      return;
    }
    // คำขอเป็นเจ้าหน้าที่/หน่วยงานที่ยังรออยู่ และไม่มีบทบาทอื่นให้ใช้ → หน้ารอ
    if (!me.roles.length && me.agency_status === 'suspended') {
      void this.router.navigate([screenUrl('A11')], { queryParams: { state: 'suspended' }, replaceUrl: true });
      return;
    }
    if (!me.roles.length && (me.agency_status === 'pending' || me.agency_status === 'rejected')) {
      const rejected = me.agency_status === 'rejected';
      void this.router.navigate([screenUrl(me.agency?.is_head ? 'L02' : 'A11')], { queryParams: rejected ? { state: 'rejected' } : {}, replaceUrl: true });
      return;
    }
    const next = this.next();
    if (next && next.startsWith('/') && !next.startsWith('//')) {
      void this.router.navigateByUrl(next, { replaceUrl: true });
      return;
    }
    // หัวหน้าเป็นเจ้าหน้าที่อยู่แล้ว — ไม่ต้องให้เลือกระหว่างสองอย่างนี้
    const roles = (me.roles.includes('head') ? me.roles.filter((x) => x !== 'officer') : me.roles) as DemoAccountRole[];
    if (roles.length > 1) this.choose.set(roles);
    else if (roles.length === 1) this.enter(roles[0]);
    else this.error.set({ title: { th: 'บัญชีนี้ยังไม่มีบทบาทที่ใช้ได้', en: 'This account has no usable role yet' }, sub: { th: 'ติดต่อผู้ดูแลระบบ', en: 'Contact the admin' } });
  }

  private revealError(): void {
    // ให้ Angular วาดกล่อง error ก่อน แล้วเลื่อนมากลางจอ (แป้นพิมพ์มือถือมักบังกล่อง)
    setTimeout(() => document.getElementById('signin-error')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
  }

  private errorText(code: string | null, status: number): { title: Tr; sub: Tr } {
    switch (code) {
      case 'ACCOUNT_LOCKED':
        return { title: { th: 'กรอกผิดหลายครั้ง ระบบพักบัญชีไว้ 15 นาที', en: 'Too many tries — locked for 15 minutes' }, sub: { th: 'ลืมรหัสผ่าน? ให้หัวหน้าหรือผู้ดูแลระบบรีเซ็ตให้', en: 'Forgot it? Ask your head or the admin to reset it' } };
      case 'ACCOUNT_DISABLED':
        return { title: { th: 'บัญชีนี้ถูกปิด', en: 'This account is disabled' }, sub: { th: 'ติดต่อผู้ดูแลระบบ', en: 'Contact the admin' } };
      case 'RATE_LIMITED':
        return { title: { th: 'พยายามบ่อยเกินไป', en: 'Too many attempts' }, sub: { th: 'รอ 1 นาทีแล้วลองอีกครั้ง', en: 'Wait a minute and try again' } };
      case 'INVALID_CREDENTIALS':
        return { title: { th: 'เบอร์โทรศัพท์หรือรหัสผ่านไม่ถูกต้อง', en: 'Wrong phone number or password' }, sub: { th: 'ผิด 5 ครั้งจะถูกพักบัญชี 15 นาที', en: '5 wrong tries locks the account for 15 minutes' } };
      default:
        return status === 0
          ? { title: { th: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้', en: 'Can’t reach the server' }, sub: { th: 'ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Check your connection and retry' } }
          : { title: { th: 'เข้าสู่ระบบไม่สำเร็จ', en: 'Couldn’t sign in' }, sub: { th: 'ลองอีกครั้ง', en: 'Please try again' } };
    }
  }

  protected enter(role: DemoAccountRole): void {
    this.session.use(role);
    void this.router.navigateByUrl(ROLE_HOME[role], { replaceUrl: true });
  }

  /** บัญชีที่ล็อกอินค้างแต่ไม่มีบทบาท — ต้องออกได้ ไม่ให้ติดหน้าเข้าสู่ระบบ */
  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
}

// ── A05 · สมัครเป็น… ───────────────────────────────────────

@Component({
  selector: 'app-auth-choose',
  imports: [RouterLink, Icon, Brand],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-brand />
    <div class="stack grow">
      <div>
        <h1>{{ i18n.t({ th: 'สมัครเป็นใคร', en: 'Who is signing up' }) }}</h1>
        <p class="muted small">{{ i18n.t({ th: 'เลือกอย่างเดียวที่ตรงกับคุณ', en: 'Pick the one that fits you' }) }}</p>
      </div>
      <!-- A3/A5: แถวเมนูธรรมดาในลิสต์เดียว ไม่ใช่การ์ดซ้อนกันต่อรายการ -->
      <nav class="menu">
        @for (c of choices; track c.code) {
          <a class="menu-row" [routerLink]="url(c.code)">
            <app-icon class="mi" [name]="c.icon" [size]="20" />
            <span class="grow">
              <strong>{{ i18n.t(c.title) }}</strong>
              <span class="sub">{{ i18n.t(c.sub) }}</span>
            </span>
            <app-icon class="chev" name="chevronRight" [size]="18" />
          </a>
        }
      </nav>
      <p class="center push-end have-account">
        {{ i18n.t({ th: 'มีบัญชีแล้ว? ', en: 'Have an account? ' }) }}<a class="link" [routerLink]="url('A04')">{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</a>
      </p>
      
    </div>
  `,
  styles: `
    .grow {
      flex: 1;
    }
    h1 {
      font-size: var(--fs-xl);
      margin-block-start: 8px;
    }
    .link {
      display: inline-flex;
      align-items: center;
      min-block-size: 44px;
      color: var(--brand-text);
      font-weight: var(--fw-strong);
    }
    .have-account {
      font-size: var(--fs-base);
    }
  `,
})
export class AuthChoose {
  protected readonly i18n = inject(I18n);
  protected readonly url = screenUrl;
  protected readonly choices: { code: string; icon: IconName; title: Tr; sub: Tr }[] = [
    { code: 'A06', icon: 'home', title: { th: 'เจ้าของบ้าน', en: 'Homeowner' }, sub: { th: 'มีตู้ Smart Mailbox หน้าบ้าน', en: 'You have a Smart Mailbox at home' } },
    { code: 'A10', icon: 'shield', title: { th: 'เจ้าหน้าที่', en: 'Officer' }, sub: { th: 'มีรหัสกลุ่มจากหัวหน้า', en: 'You have a group code from your head' } },
    { code: 'L01', icon: 'user', title: { th: 'หัวหน้าหน่วยงาน', en: 'Agency head' }, sub: { th: 'ตำรวจ / รปภ. / อื่น ๆ', en: 'Police / guards / other' } },
  ];
}

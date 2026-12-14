import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { PushBlockedError, PushNotifications, PushStuckError, STUCK_TEXT } from '../../core/push-notifications';
import { bindPhone } from '../../core/phone-input';
import { AuthDemo, normalizePhone, PASSWORD_MIN, ROLE_HOME, type FormKey, type SignupForm } from '../../core/mock/auth-demo';
import { DemoSession, type DemoRole } from '../../core/mock/demo-session';
import { Toast } from '../../core/toast';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { StepProgress } from '../../shared/step-progress';
import { ContactCard } from '../../shared/contact-card';
import { EnablePush } from '../../shared/enable-push';
import { liveRefresh } from '../../core/live-refresh';
import { emptyExtras, extrasPayload, extrasValid, ProfileExtras } from '../../shared/profile-extras';
import { PasswordField, TermsCheck } from './auth-parts';
import { SIGNUP_ERROR } from './auth-owner';
import { TERMS, TERMS_VERSION, type TermsPart } from '../../core/terms';

// เจ้าหน้าที่: A10 สมัครด้วยรหัสกลุ่ม → A11 รอหัวหน้ายืนยัน (A11-b ถูกปฏิเสธ) → A12 ต้องเปิดแจ้งเตือนก่อน — ใช้ API จริง (api.md §2)

// ── A10 · สมัครเจ้าหน้าที่ ──────────────────────────────────

@Component({
  selector: 'app-auth-signup-officer',
  imports: [PageHeader, StepProgress, PasswordField, TermsCheck, RouterLink, ProfileExtras],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'ขั้น ' + step() + ' จาก 2', en: 'Step ' + step() + ' of 2' })" [title]="i18n.t({ th: 'สมัครเจ้าหน้าที่', en: 'Officer sign-up' })" [back]="step() === 1 ? url('A05') : undefined" />
    <app-step-progress [count]="2" [current]="step()" [label]="{ th: 'ขั้นตอนการสมัคร', en: 'Signup progress' }" />
    <form class="stack flex-1" (submit)="$event.preventDefault(); step() < 2 ? next() : submit()">
      @if (stepError(); as e) {
        <p class="card err" role="alert" id="signup-error">{{ i18n.t(e) }}</p>
      }
      @if (step() === 1) {
      <!-- B4: ช่องบังคับทั้ง 3 อยู่ใน .form-section เดียวกัน (เดิม 3 ช่องแรกอยู่นอกการ์ด) -->
      <section class="form-section">
      <label class="field" [class.invalid]="errorCode() === 'GROUP_CODE_INVALID'">
        <span>{{ i18n.t({ th: 'รหัสกลุ่มจากหัวหน้า', en: 'Group code from your head' }) }}</span>
        <input autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="next" [placeholder]="i18n.t({ th: 'เช่น PX7K-2MQ9', en: 'e.g. PX7K-2MQ9' })" [value]="f().group_code" (input)="set('group_code', $any($event.target).value)" />
        <small>{{ i18n.t({ th: 'ขอจากหัวหน้าหน่วยงานของคุณ', en: 'Ask your agency head for this' }) }}</small>
      </label>
      <label class="field" [class.invalid]="tried() && !f().name.trim()">
        <span>{{ i18n.t({ th: 'ชื่อ - นามสกุล (ยศ)', en: 'Full name (with rank)' }) }}</span>
        <input autocomplete="name" [value]="f().name" (input)="set('name', $any($event.target).value)" />
      </label>
      <label class="field" [class.invalid]="tried() && !f().position.trim()">
        <span>{{ i18n.t({ th: 'ตำแหน่ง / ยศ', en: 'Position / rank' }) }}</span>
        <input maxlength="100" [placeholder]="i18n.t({ th: 'เช่น ผบ.หมู่ / หัวหน้าเวร', en: 'e.g. Sergeant / shift lead' })" [value]="f().position" (input)="set('position', $any($event.target).value)" />
      </label>
      </section>
      <details class="opt form-section easy-hide" [class.invalid]="tried() && !emergencyOk()" [open]="optOpen() || hasOpt() || (tried() && !emergencyOk())" (toggle)="optOpen.set($any($event.target).open)">
        <summary class="form-title">
          <span>{{ i18n.t({ th: 'เลขประจำตัว และผู้ติดต่อฉุกเฉิน', en: 'Staff number and emergency contact' }) }}</span>
          <span class="opt-tag">{{ i18n.t({ th: 'ไม่บังคับ · เพิ่มทีหลังได้', en: 'optional · add later' }) }}</span>
        </summary>
        <div class="opt-body">
          <label class="field">
            <span>{{ i18n.t({ th: 'เลขประจำตัว (ไม่บังคับ)', en: 'Staff no. (optional)' }) }}</span>
            <input maxlength="50" autocomplete="off" [value]="f().staff_no" (input)="set('staff_no', $any($event.target).value)" />
          </label>
        <h2 class="form-title">{{ i18n.t({ th: 'ผู้ติดต่อฉุกเฉินของคุณ (ไม่บังคับ)', en: 'Your emergency contact (optional)' }) }}</h2>
        <div class="two-col [display:grid] [grid-template-columns:repeat(auto-fit,_minmax(min(100%,_10.5rem),_1fr))] gap-[12px] [align-items:end]">
          <label class="field">
            <span>{{ i18n.t({ th: 'ชื่อผู้ติดต่อ', en: 'Contact name' }) }}</span>
            <input maxlength="100" autocomplete="off" [value]="emName()" (input)="emName.set($any($event.target).value)" />
          </label>
          <label class="field">
            <span>{{ i18n.t({ th: 'เบอร์โทร', en: 'Phone' }) }}</span>
            <input type="tel" inputmode="numeric" autocomplete="off" placeholder="0__-___-____" [value]="emPhone()" (input)="emPhone.set(bindPhone($any($event.target)))" />
          </label>
        </div>
        <p class="form-hint">{{ i18n.t({ th: 'กรอกทั้งชื่อและเบอร์ หรือเว้นว่างทั้งคู่ · หัวหน้าหน่วยงานเห็นเพื่อใช้ตอนเกิดเหตุกับคุณ', en: 'Fill in both, or leave both empty · your agency head can see it for emergencies involving you' }) }}</p>
        </div>
      </details>
      <!-- B4: กลุ่มไม่บังคับพับไว้ท้ายขั้น ไม่ทำให้ขั้น 1 ยาว -->
      <details class="opt form-section easy-hide">
        <summary class="form-title">
          <span>{{ i18n.t({ th: 'ข้อมูลเพิ่มเติม', en: 'More details' }) }}</span>
          <span class="opt-tag">{{ i18n.t({ th: 'ไม่บังคับ · เพิ่มทีหลังได้', en: 'optional · add later' }) }}</span>
        </summary>
        <div class="opt-body"><app-profile-extras kind="officer" [(value)]="extras" [tried]="tried()" /></div>
      </details>
      <p class="small easy-only">{{ i18n.t({ th: 'หัวหน้าต้องอนุมัติก่อน จึงจะเริ่มตรวจได้', en: 'Your head must approve before you can start inspections' }) }}</p>
      
      }
      @if (step() === 2) {
      <label class="field" [class.invalid]="tried() && !phoneOk()">
        <span>{{ i18n.t({ th: 'เบอร์โทรศัพท์', en: 'Phone number' }) }}</span>
        <input type="tel" inputmode="numeric" autocomplete="tel" placeholder="0__-___-____" [value]="f().phone" (input)="set('phone', bindPhone($any($event.target)))" />
      </label>
      <app-password-field [isNew]="true" [value]="f().password" (valueChange)="set('password', $event)" [invalid]="tried() && f().password.length < min" />
      <p class="small easy-only">{{ i18n.t({ th: 'หลังสมัครต้องเปิดแจ้งเตือนก่อนใช้งาน เพื่อรับ SOS', en: 'After signing up, notifications must be on before you can work, so you get SOS alerts' }) }}</p>
      <app-terms-check from="A10" [checked]="f().terms" (checkedChange)="set('terms', $event)" [showError]="termsTried() && !f().terms" />
      
      }
      @if (errorCode(); as e) {
        <p class="danger-text small" role="alert">
          {{ i18n.t(errors[e]) }}
          @if (e === 'PHONE_TAKEN') {
            · <a class="text-inherit! font-strong!" [routerLink]="url('A04')">{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</a>
          }
        </p>
      }
      @if (step() < 2) {
        <button type="button" class="btn mt-auto min-[700px]:mt-6" (click)="next()">{{ i18n.t({ th: 'ถัดไป', en: 'Next' }) }}</button>
      } @else {
        <button type="submit" class="btn mt-auto min-[700px]:mt-6" [disabled]="busy()">{{ i18n.t({ th: 'ส่งคำขอสมัคร', en: 'Send request' }) }}</button>
        <button type="button" class="btn secondary" (click)="step.set(1)">{{ i18n.t({ th: 'ย้อนกลับ', en: 'Back' }) }}</button>
      }
    </form>
  `,
})
export class AuthSignupOfficer {
  protected readonly bindPhone = bindPhone;
  protected readonly optOpen = signal(false);
  protected readonly hasOpt = computed(() => !!(this.f().staff_no.trim() || this.emName().trim() || this.emPhone().trim()));
  protected readonly i18n = inject(I18n);
  private readonly demo = inject(AuthDemo);
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly busy = signal(false);
  protected readonly url = screenUrl;
  protected readonly min = PASSWORD_MIN;
  protected readonly errors = SIGNUP_ERROR;
  protected readonly f = this.demo.forms.officer;
  protected readonly tried = signal(false);
  /** กดส่งคำขอทั้งที่ยังไม่ติ๊กยอมรับ — ค่อยเตือน (ไม่ขึ้นแดงตั้งแต่เพิ่งพิมพ์เบอร์) */
  protected readonly termsTried = signal(false);
  /** 1 ข้อมูลและรหัสกลุ่ม · 2 เบอร์/รหัสผ่าน/ข้อตกลง (ตามแคนวาสดีไซน์) */
  protected readonly step = signal(1);
  protected readonly extras = signal(emptyExtras());
  protected readonly emName = signal('');
  protected readonly emPhone = signal('');
  protected readonly emergencyOk = computed(() => {
    const n = this.emName().trim();
    const p = this.emPhone().trim();
    return (!n && !p) || (!!n && !!normalizePhone(p));
  });
  /** สรุปว่าขั้นนี้ยังขาดอะไร — แสดงเป็นข้อความ ไม่ใช่แค่ขอบแดง (เหมือนฟอร์มเจ้าของบ้าน) */
  protected readonly stepError = computed<Tr | null>(() => {
    if (!this.tried()) return null;
    const f = this.f();
    const miss: Tr[] = [];
    if (this.step() === 1) {
      if (!f.group_code.trim()) miss.push({ th: 'รหัสกลุ่ม', en: 'group code' });
      if (!f.name.trim()) miss.push({ th: 'ชื่อ - นามสกุล', en: 'full name' });
      if (!f.position.trim()) miss.push({ th: 'ตำแหน่ง / ยศ', en: 'position / rank' });
      if (!this.emergencyOk()) miss.push({ th: 'ผู้ติดต่อฉุกเฉิน (ต้องมีทั้งชื่อและเบอร์ หรือเว้นว่างทั้งคู่)', en: 'emergency contact (name and phone, or neither)' });
    } else {
      if (!normalizePhone(f.phone)) miss.push({ th: 'เบอร์โทร 10 หลัก', en: 'a 10-digit phone number' });
      if (f.password.length < this.min) miss.push({ th: `รหัสผ่านอย่างน้อย ${this.min} ตัว`, en: `a password of at least ${this.min} characters` });
    }
    return miss.length ? { th: 'กรอกให้ครบ: ' + miss.map((m) => m.th).join(' · '), en: 'Please fill in: ' + miss.map((m) => m.en).join(', ') } : null;
  });
  protected readonly errorCode = signal<string | null>(null);
  protected readonly phoneOk = computed(() => !!normalizePhone(this.f().phone));
  protected readonly filled = computed(() => {
    const f = this.f();
    return !!(f.name.trim() && f.phone && f.password && f.group_code.trim());
  });

  protected set<K extends keyof SignupForm>(key: K, value: SignupForm[K]): void {
    this.f.update((f) => ({ ...f, [key]: value }));
    this.errorCode.set(null);
  }

  protected next(): void {
    this.tried.set(true);
    const f = this.f();
    if (!f.group_code.trim() || !f.name.trim() || !f.position.trim() || !this.emergencyOk() || !extrasValid(this.extras(), 'officer')) return;
    this.tried.set(false);
    this.step.set(2);
  }

  /** POST /auth/signup/officer { name, phone, password, group_code, terms_version } → ล็อกอินแล้ว แต่ยังไม่มีบทบาท officer จนกว่าหัวหน้ายืนยัน */
  protected async submit(): Promise<void> {
    this.tried.set(true);
    this.termsTried.set(true);
    const f = this.f();
    const phone = normalizePhone(f.phone);
    if (!f.terms) return;
    if (!f.name.trim() || !phone || f.password.length < this.min || !f.group_code.trim() || !f.position.trim() || !this.emergencyOk() || !extrasValid(this.extras(), 'officer')) {
      this.errorCode.set('INVALID');
      return;
    }
    this.busy.set(true);
    try {
      const terms = await firstValueFrom(this.http.get<{ version: string }>('/api/v1/terms/current'));
      await firstValueFrom(
        this.http.post('/api/v1/auth/signup/officer', {
          name: f.name.trim(),
          phone,
          password: f.password,
          group_code: f.group_code.replace(/[\s-]/g, '').toUpperCase(),
          position: f.position.trim(),
          staff_no: f.staff_no.trim() || undefined,
          ...(this.emName().trim() && normalizePhone(this.emPhone()) ? { emergency_name: this.emName().trim(), emergency_phone: normalizePhone(this.emPhone()) } : {}),
          ...(Object.keys(extrasPayload(this.extras(), 'officer')).length ? { profile: extrasPayload(this.extras(), 'officer') } : {}),
          terms_version: terms.version,
        }),
      );
      await this.session.refresh();
      this.f.set({ ...f, password: '' });
      void this.router.navigateByUrl(screenUrl('A11'), { replaceUrl: true });
    } catch (err) {
      const e = apiError(err);
      this.errorCode.set(e.code === 'PHONE_TAKEN' || e.code === 'GROUP_CODE_INVALID' ? e.code : e.status === 0 ? 'NETWORK' : (e.status ?? 0) >= 500 ? 'SERVER' : 'INVALID');
      if (e.code === 'GROUP_CODE_INVALID') this.step.set(1);
    } finally {
      this.busy.set(false);
    }
  }
}

// ── A11 · รอหัวหน้ายืนยัน (+ A11-b ถูกปฏิเสธ) ─────────────────────

@Component({
  selector: 'app-auth-waiting-head',
  imports: [ContactCard, EnablePush],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack flex-1">
      @if (state() === 'suspended') {
        <div class="result pt-10">
          <span class="big-icon danger" aria-hidden="true">!</span>
          <h1>{{ i18n.t({ th: 'หน่วยงานถูกระงับ', en: 'Agency suspended' }) }}</h1>
          <p class="muted small">
            {{ i18n.t({ th: 'ผู้ดูแลระบบระงับหน่วยงานนี้ชั่วคราว ตอนนี้ตรวจตู้และรับ SOS ไม่ได้', en: 'The admin has suspended this agency. You cannot inspect mailboxes or receive SOS for now.' }) }}
          </p>
        </div>
        <section class="card">
          <dl class="kv">
            <dt>{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}</dt><dd>{{ i18n.t(req().agency) }}</dd>
            @if (suspendReason(); as why) {
              <dt>{{ i18n.t({ th: 'เหตุผล', en: 'Reason' }) }}</dt><dd>{{ why }}</dd>
            }
          </dl>
        </section>
        <app-contact-card [label]="{ th: 'ติดต่อผู้ดูแลระบบ', en: 'Contact the admin' }" [contact]="support()" />

        <div class="stack push-end">
          <button type="button" class="btn" (click)="check()">{{ i18n.t({ th: 'ตรวจสถานะอีกครั้ง', en: 'Check again' }) }}</button>
          @if (otherHome(); as h) {
            <button type="button" class="btn secondary" (click)="leave(h)">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</button>
          } @else {
            <button type="button" class="btn secondary" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
          }
        </div>
      } @else if (state() === 'rejected') {
        <div class="result pt-10">
          <span class="big-icon danger" aria-hidden="true">✕</span>
          <h1>{{ i18n.t({ th: 'คำขอถูกปฏิเสธ', en: 'Request declined' }) }}</h1>
          <p class="muted small">
            {{ i18n.t({ th: 'หัวหน้าไม่ได้ยืนยันคำขอนี้', en: 'Your head did not approve this request.' }) }}<br />
            {{ i18n.t({ th: 'ตรวจสอบรหัสกลุ่มกับหัวหน้าอีกครั้ง', en: 'Check the group code with them' }) }}
          </p>
        </div>
        <app-contact-card [label]="{ th: 'ติดต่อหน่วยงาน · ' + req().agency.th, en: 'Contact the agency · ' + req().agency.en }" [contact]="req().contact" />
        
        <div class="stack push-end">
          @if (otherHome(); as h) {
            <button type="button" class="btn secondary" (click)="leave(h)">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</button>
          } @else {
            <button type="button" class="btn secondary" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
          }
        </div>
      } @else {
        <div class="result pt-10">
          <span class="big-icon info tracking-[0.1em]" aria-hidden="true">•••</span>
          <h1>{{ i18n.t({ th: 'รอหัวหน้ายืนยัน', en: 'Waiting for your head' }) }}</h1>
          <p class="muted small">
            {{ i18n.t({ th: 'ส่งคำขอเข้าหน่วยงานแล้ว', en: 'Your request has been sent.' }) }}<br />
            {{ i18n.t({ th: 'หัวหน้าจะได้รับแจ้งเตือน', en: 'Your head will be notified' }) }}
          </p>
          <p class="small">
            {{ pushOn()
              ? i18n.t({ th: 'เมื่อหัวหน้ายืนยัน เครื่องนี้จะได้รับแจ้งเตือน', en: 'This device will be notified once your head approves' })
              : i18n.t({ th: 'ยังไม่ได้เปิดแจ้งเตือน — กลับมาเปิดแอปเพื่อดูผล', en: 'Notifications are off — open the app again to see the result' }) }}
          </p>
        </div>
        <section class="card easy-hide">
          <dl class="kv">
            <dt>{{ i18n.t({ th: 'หน่วยงาน', en: 'Agency' }) }}</dt><dd>{{ i18n.t(req().agency) }}</dd>
          </dl>
        </section>
        <app-contact-card class="easy-hide" [label]="{ th: 'รอนานเกินไป? ติดต่อหน่วยงาน', en: 'Waiting too long? Contact the agency' }" [contact]="req().contact" />
        
        <div class="stack push-end">
          <app-enable-push [(active)]="pushOn" [label]="{ th: 'เปิดแจ้งเตือนเพื่อรู้ผลทันที', en: 'Turn on notifications to hear right away' }" />
          <button type="button" [class]="pushOn() ? 'btn' : 'btn secondary'" (click)="check()">{{ i18n.t({ th: 'ตรวจสถานะอีกครั้ง', en: 'Check again' }) }}</button>
          @if (otherHome(); as h) {
            <button type="button" class="btn secondary" (click)="leave(h)">{{ i18n.t({ th: 'กลับหน้าหลัก', en: 'Back to home' }) }}</button>
          } @else {
            <button type="button" class="btn secondary" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
          }
        </div>
      }
    </div>
  `,
})
export class AuthWaitingHead implements OnInit {
  private readonly http = inject(HttpClient);
  /** เหตุผลที่ถูกระงับ — เห็นเฉพาะหัวหน้า (GET /agency) */
  protected readonly suspendReason = signal('');
  /** ช่องทางติดต่อผู้ดูแลระบบ (GET /support) */
  protected readonly support = signal('');
  protected readonly i18n = inject(I18n);
  private readonly demo = inject(AuthDemo);
  private readonly session = inject(DemoSession);
  private readonly realSession = inject(Session);
  private readonly toast = inject(Toast);
  private readonly router = inject(Router);
  /** ข้อมูลบัญชีจริง (สถานะคำขอ) — แสดงเฉพาะโหมดละเอียด */
  protected readonly me = this.realSession.me;
  /** บัญชีมีบทบาทอื่นอยู่แล้ว (เช่น เจ้าของบ้านที่ขอเข้าหน่วยงาน) → กลับไปใช้ต่อได้ระหว่างรอ */
  protected readonly otherHome = computed(() => this.session.roles().find((r) => r !== 'officer' && r !== 'head') ?? null);
  /** ?state=rejected = A11-b */
  readonly state = input<string>();
  protected readonly pushOn = signal(false);
  /** เช็กสถานะเอง: กลับเข้าแอป / มี push เข้า / ทุก 30 วิ ขณะเปิดค้าง */
  private readonly auto = liveRefresh(() => (this.state() === 'rejected' ? undefined : this.check(true)), 30_000);
  /** Me.agency (ชื่อ + contact ที่หน่วยงานกรอกตอนสมัคร) */
  protected readonly req = computed(() => {
    const a = this.realSession.me()?.agency;
    return { agency: { th: a?.name ?? '-', en: a?.name ?? '-' }, contact: a?.contact ?? '' };
  });

  async ngOnInit(): Promise<void> {
    if (this.state() !== 'suspended') return;
    // Me ที่ค้างอยู่อาจยังมีบทบาทเจ้าหน้าที่ → โหลดใหม่
    const me = await this.realSession.refresh();
    if (me?.agency?.is_head) {
      const a = await firstValueFrom(this.http.get<{ suspend_reason: string | null }>('/api/v1/agency')).catch(() => null);
      this.suspendReason.set(a?.suspend_reason ?? '');
    }
    const s = await firstValueFrom(this.http.get<{ contact: string | null }>('/api/v1/support')).catch(() => null);
    this.support.set(s?.contact ?? '');
  }

  /** GET /me → agency_status: active → ใช้งาน (หรือหน้าเปิดแจ้งเตือน) · rejected → A11-b */
  protected async check(silent = false): Promise<void> {
    const me = await this.realSession.refresh();
    // เช็กอัตโนมัติ: ถามไม่สำเร็จ (เน็ตหลุด) → อยู่หน้าเดิมเงียบ ๆ
    if (!me && silent) return;
    if (!me) {
      void this.router.navigateByUrl(screenUrl('A04'));
    } else if (me.agency_status === 'active' && (me.roles.includes('officer') || me.roles.includes('head'))) {
      this.toast.show(this.state() === 'suspended' ? { th: 'หน่วยงานเปิดใช้งานแล้ว', en: 'Your agency is active again' } : { th: 'หัวหน้ายืนยันแล้ว', en: 'Approved by your head' });
      // ต้องเปิดแจ้งเตือนก่อนไหม — server ตัดสิน (403 PUSH_REQUIRED → A12 ผ่าน apiInterceptor)
      void this.router.navigateByUrl(me.roles.includes('head') ? ROLE_HOME.head : ROLE_HOME.officer, { replaceUrl: true });
    } else if (me.agency_status === 'suspended') {
      if (this.state() === 'suspended') {
        if (!silent) this.toast.show({ th: 'หน่วยงานยังถูกระงับอยู่', en: 'The agency is still suspended' });
      } else void this.router.navigate([screenUrl('A11')], { queryParams: { state: 'suspended' }, replaceUrl: true });
    } else if (me.agency_status === 'rejected') {
      void this.router.navigate([screenUrl('A11')], { queryParams: { state: 'rejected' }, replaceUrl: true });
    } else if (!silent) {
      this.toast.show({ th: 'ยังรอหัวหน้ายืนยันอยู่', en: 'Still waiting for your head' });
    }
  }

  protected leave(role: DemoRole): void {
    this.session.role.set(role);
    void this.router.navigateByUrl(ROLE_HOME[role]);
  }

  /** ออกจากระบบจริง (ลบ session ที่ server + cookie) */
  protected signout(): void {
    void this.realSession.signout().then(() => this.router.navigateByUrl(screenUrl('A04'), { replaceUrl: true }));
  }
}

// ── A12 · ต้องเปิดแจ้งเตือนก่อน (เจ้าหน้าที่ — PUSH_REQUIRED) ────────

@Component({
  selector: 'app-auth-push-required',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stack flex-1">
      <div class="result pt-10">
        <span class="big-icon warn"><app-icon name="bell" [size]="34" /></span>
        <h1>{{ i18n.t({ th: 'ต้องเปิดแจ้งเตือนก่อน', en: 'Turn on notifications first' }) }}</h1>
        <p class="muted small">
          {{ i18n.t({ th: 'หากไม่เปิด จะไม่ได้รับ SOS จากบ้านในโซน', en: 'Otherwise you will miss SOS alerts from your zone.' }) }}<br />
          {{ i18n.t({ th: 'ยังใช้งานต่อไม่ได้จนกว่าจะเปิด', en: 'You cannot continue until it is on' }) }}
        </p>
      </div>
      @if (help()) {
        <div class="info-box flex flex-col gap-1">
          <strong>iPhone</strong>
          <p class="small muted">{{ i18n.t({ th: 'ต้องติดตั้งเป็นแอปก่อน (แชร์ → เพิ่มไปยังหน้าจอหลัก) แล้วเปิดจากไอคอน · ถ้าเคยกดไม่อนุญาต: ตั้งค่า → การแจ้งเตือน → Smart Mailbox', en: 'Install it first (Share → Add to Home Screen) and open it from the icon · if you blocked it: Settings → Notifications → Smart Mailbox' }) }}</p>
          <strong>Android</strong>
          <p class="small muted">{{ i18n.t({ th: 'แตะรูปกุญแจข้างช่องที่อยู่เว็บ → การแจ้งเตือน → อนุญาต', en: 'Tap the lock next to the address bar → Notifications → Allow' }) }}</p>
        </div>
      }
      <div class="stack push-end">
        <button type="button" class="btn" (click)="enable()">{{ i18n.t({ th: 'เปิดแจ้งเตือน', en: 'Turn on notifications' }) }}</button>
        <button type="button" class="btn secondary" [attr.aria-expanded]="help()" (click)="help.set(!help())">{{ i18n.t({ th: 'ดูวิธีเปิดในตั้งค่า', en: 'How to allow it in settings' }) }}</button>
        <button type="button" class="btn secondary" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
      </div>
      
    </div>
  `,
})
export class AuthPushRequired {
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly session = inject(DemoSession);
  private readonly router = inject(Router);
  protected readonly help = signal(false);
  /** สิทธิ์แจ้งเตือนของเบราว์เซอร์ (แสดงเฉพาะโหมดละเอียด) */
  protected readonly permission = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

  private readonly push = inject(PushNotifications);
  private readonly realSession = inject(Session);

  protected signout(): void {
    void this.realSession.signout().then(() => this.router.navigateByUrl('/auth/signin', { replaceUrl: true }));
  }

  /** PushNotifications.enable() — สำเร็จแล้ว route ของเจ้าหน้าที่หยุดตอบ 403 PUSH_REQUIRED */
  protected async enable(): Promise<void> {
    try {
      await this.push.enable();
      await this.realSession.refresh();
      this.toast.show({ th: 'เปิดแจ้งเตือนแล้ว', en: 'Notifications on' });
      const home = this.realSession.me()?.roles.includes('head') ? '/agency' : '/officer';
      void this.router.navigateByUrl(home, { replaceUrl: true });
    } catch (err) {
      this.help.set(true);
      this.toast.show(
        err instanceof PushStuckError
          ? STUCK_TEXT[err.step]
          : err instanceof PushBlockedError && err.reason === 'unsupported'
          ? { th: 'เบราว์เซอร์นี้เปิดแจ้งเตือนไม่ได้', en: 'This browser can’t do notifications' }
          : { th: 'เปิดแจ้งเตือนไม่ได้ ดูวิธีด้านบน', en: 'Couldn’t turn on notifications — see the steps above' },
      );
    }
  }
}

// ── A13 · ข้อตกลงการใช้งาน ───────────────────────────────────

@Component({
  selector: 'app-auth-terms',
  imports: [PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header caption="Smart Mailbox" [title]="view().title" [back]="update() ? undefined : backUrl()" />
    <div class="stack flex-1">
      <p class="muted small easy-hide">{{ view().intro }}</p>
      @for (sec of view().sections; track sec.title; let first = $first; let i = $index) {
        <section class="card {{ first ? 'shadow-[inset_0_0_0_2px_var(--sos)]!' : '' }}" [class.easy-hide]="i > 1">
          <h2 class="text-base! mb-1.5! {{ first ? 'text-sos!' : '' }}">{{ sec.title }}</h2>
          <ul class="m-0! ps-5 flex flex-col gap-1 text-base">
            @for (item of sec.items; track $index) {
              <li>{{ item }}</li>
            }
          </ul>
        </section>
      }
      <p class="muted small">{{ i18n.t({ th: 'ฉบับ ', en: 'Version ' }) }}<span class="mono">{{ shownVersion() }}</span></p>
      
      @if (failed()) {
        <p class="danger-text small" role="alert">{{ i18n.t({ th: 'ยอมรับไม่สำเร็จ — ลองอีกครั้ง หรือออกจากระบบ', en: 'Could not accept — try again, or sign out' }) }}</p>
      }
      <p class="muted small easy-only">{{ i18n.t({ th: 'โหมดง่ายแสดงเฉพาะสาระสำคัญ — อ่านฉบับเต็มได้ในโหมดปกติ', en: 'Easy mode shows the key points only — read the full text in normal mode' }) }}</p>
      <button type="button" class="btn push-end" [disabled]="busy()" (click)="accept()">{{ busy() ? i18n.t({ th: 'กำลังบันทึก…', en: 'Saving…' }) : i18n.t({ th: 'ยอมรับ', en: 'Accept' }) }}</button>
      @if (update()) {
        <button type="button" class="btn secondary" (click)="signout()">{{ i18n.t({ th: 'ออกจากระบบ', en: 'Sign out' }) }}</button>
      }
    </div>
  `,
})
export class AuthTerms implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly demo = inject(AuthDemo);
  private readonly router = inject(Router);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  /** ?scope=tour — ข้อตกลงของแพ็กเกจจุดตรวจ (ดึงจาก API) */
  readonly scope = input<string>();
  /** ?from=A06|A10|L01|A15|A16 — กลับไปฟอร์มเดิมพร้อมติ๊กยอมรับให้ */
  readonly from = input<string>();
  readonly returnTo = input<string>();
  private readonly tourTerms = signal<{ version: string; th: TermsPart; en: TermsPart } | null>(null);
  protected readonly isTour = computed(() => this.scope() === 'tour');
  protected readonly view = computed<TermsPart>(() =>
    this.isTour() ? (this.tourTerms()?.[this.i18n.lang()] ?? { title: 'Guard tour', intro: '', sections: [] }) : TERMS[this.i18n.lang()],
  );
  protected readonly shownVersion = computed(() => (this.isTour() ? (this.tourTerms()?.version ?? '') : TERMS_VERSION));
  protected readonly backUrl = computed(() => {
    if (this.isTour()) return screenUrl('P00');
    const code = this.formOf(this.from()) ? this.from()! : 'A04';
    const target = screenUrl(code);
    const returnTo = this.returnTo();
    if (returnTo && (code === 'A15' || code === 'A16')) {
      try {
        screenUrl(returnTo);
        return `${target}?from=${encodeURIComponent(returnTo)}`;
      } catch {
        return target;
      }
    }
    return target;
  });
  /** ของจริง: GET /api/v1/terms/current (body_md มีทั้งไทยและอังกฤษ คั่นด้วย <!-- en -->) */
  protected readonly t = computed(() => TERMS[this.i18n.lang()]);
  /** ตัดสัญลักษณ์ ⚠️ นำหน้าตอนแสดงผลเท่านั้น (ข้อความข้อตกลงและเวอร์ชันไม่เปลี่ยน → ไม่ต้องให้ใครยอมรับใหม่) */
  protected readonly intro = computed(() => this.t().intro.replace(/^[⚠️\s]+/u, ''));
  protected readonly version = TERMS_VERSION;

  private formOf(code: string | undefined): FormKey | null {
    const map: Record<string, FormKey> = { A06: 'owner', A10: 'officer', L01: 'agency', A15: 'addOwner', A16: 'join' };
    return code ? (map[code] ?? null) : null;
  }

  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  /** ?update=1 — ข้อตกลงเปลี่ยน ต้องยอมรับก่อนใช้งานต่อ */
  readonly update = input<string>();

  async ngOnInit(): Promise<void> {
    if (!this.isTour()) return;
    try {
      const t = await firstValueFrom(this.http.get<{ version: string; body_md: string }>('/api/v1/terms/current?scope=tour'));
      const [th, en] = t.body_md.split('<!-- en -->').map((x) => x.trim());
      this.tourTerms.set({ version: t.version, th: parseTermsPart(th), en: parseTermsPart(en || th) });
    } catch {
      this.failed.set(true);
    }
  }

  /** ยอมรับตอนสมัคร = ส่ง terms_version ไปกับ signup · ข้อตกลงเปลี่ยน = POST /me/terms */
  protected async accept(): Promise<void> {
    if (this.busy()) return;
    if (this.update()) {
      this.busy.set(true);
      this.failed.set(false);
      try {
        const scope = this.isTour() ? '?scope=tour' : '';
        const terms = await firstValueFrom(this.http.get<{ version: string }>(`/api/v1/terms/current${scope}`));
        await firstValueFrom(this.http.post('/api/v1/me/terms', { terms_version: terms.version }));
        await this.session.refresh();
        void this.router.navigateByUrl(this.isTour() ? (this.returnTo() || '/site') : (this.returnTo() || '/'), { replaceUrl: true });
      } catch {
        this.failed.set(true);
      } finally {
        this.busy.set(false);
      }
      return;
    }
    const form = this.formOf(this.from());
    if (form) this.demo.forms[form].update((f) => ({ ...f, terms: true }));
    void this.router.navigateByUrl(this.backUrl(), { replaceUrl: true });
  }

  protected signout(): void {
    void this.session.signout().then(() => this.router.navigateByUrl('/auth/signin', { replaceUrl: true }));
  }
}

/** แปลง body_md ของข้อตกลงเป็นหัวข้อ/รายการ (รูปแบบเดียวกับ docs/scripts/gen-terms.mjs) */
function parseTermsPart(part: string): TermsPart {
  const lines = part.split('\\n').map((l) => l.trim()).filter(Boolean);
  const title = (lines.shift() ?? '').replace(/^#\\s+/, '');
  const intro = lines[0]?.startsWith('##') ? '' : (lines.shift() ?? '');
  const sections: { title: string; items: string[] }[] = [];
  for (const l of lines) {
    if (l.startsWith('## ')) sections.push({ title: l.slice(3), items: [] });
    else if (l.startsWith('- ')) sections.at(-1)?.items.push(l.slice(2));
  }
  return { title, intro, sections };
}


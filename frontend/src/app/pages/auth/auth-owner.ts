import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, type OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { bindPhone } from '../../core/phone-input';
import { AuthDemo, normalizePhone, PASSWORD_MIN, type SignupForm } from '../../core/mock/auth-demo';
import { Session } from '../../core/session';
import { QrScanner } from '../../shared/qr-scanner';
import { screenUrl } from '../../screens/registry';
import { Icon } from '../../shared/icon';
import { PageHeader } from '../../shared/page-header';
import { StepProgress } from '../../shared/step-progress';
import { Steps, type Step } from '../../shared/steps';
import { ContactCard } from '../../shared/contact-card';
import { EnablePush } from '../../shared/enable-push';
import { PasswordField, TermsCheck } from './auth-parts';
import { addressStepValid, detailsStepValid, emptyHouseProfile, houseProfilePayload, houseProfileValid } from '../../shared/house-fields';
import { SignupAddressStep, SignupDetailsStep, SignupHouseReview } from '../../shared/signup-owner-steps';
import { TERMS_VERSION } from '../../core/terms';

// เจ้าของบ้าน: A06 สมัคร → A07 สแกน QR เปิดใช้ตู้ → A08 ตั้งชื่อตู้ → A09 เสร็จ (api.md §2, §4.1) — ใช้ API จริง

/** api.md §4.2 */
interface BoxSummary {
  id: string;
  name: string;
  house_no: string;
  status: string;
}

export const SIGNUP_ERROR: Record<string, Tr> = {
  PHONE_TAKEN: { th: 'เบอร์นี้มีบัญชีแล้ว — เข้าสู่ระบบแล้วเพิ่มบทบาทแทน', en: 'This number already has an account — sign in and add the role instead' },
  GROUP_CODE_INVALID: { th: 'รหัสกลุ่มไม่ถูกต้อง — ตรวจสอบกับหัวหน้าอีกครั้ง', en: 'Group code not found — check it with your head' },
  INVALID: { th: 'กรอกข้อมูลให้ครบและถูกต้อง', en: 'Please complete the form correctly' },
  NETWORK: { th: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ — ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง', en: 'Could not reach the server — check your internet and try again' },
  SERVER: { th: 'เซิร์ฟเวอร์ขัดข้อง — ลองอีกครั้งภายหลัง', en: 'The server is having trouble — try again later' },
};

// ── A06 · สมัครเจ้าของบ้าน (+ A06-b ไม่ยอมรับข้อตกลง) ──────────────

@Component({
  selector: 'app-auth-signup-owner',
  imports: [RouterLink, PageHeader, StepProgress, PasswordField, TermsCheck, SignupAddressStep, SignupDetailsStep, SignupHouseReview],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'ขั้น ' + step() + ' จาก 4 · ', en: 'Step ' + step() + ' of 4 · ' }) + i18n.t(stepNames[step() - 1])" [title]="i18n.t({ th: 'สมัครเจ้าของบ้าน', en: 'Homeowner sign-up' })" [back]="step() === 1 ? url('A05') : undefined" />
    <app-step-progress [count]="4" [current]="step()" [label]="{ th: 'ขั้นตอนการสมัคร', en: 'Signup progress' }" />
    <form class="stack grow" (submit)="$event.preventDefault(); step() < 4 ? next() : submit()">
      @if (stepError(); as e) {
        <p class="card err" role="alert" id="signup-error">{{ i18n.t(e) }}</p>
      }
      @if (step() === 1) {
      <section class="form-section">
        <h2 class="form-title">{{ i18n.t({ th: 'ข้อมูลบัญชี', en: 'Your account' }) }}</h2>
      <label class="field" [class.invalid]="tried() && !f().name.trim()">
        <span>{{ i18n.t({ th: 'ชื่อ - นามสกุล', en: 'Full name' }) }}</span>
        <input autocomplete="name" [value]="f().name" (input)="set('name', $any($event.target).value)" />
      </label>
      <label class="field" [class.invalid]="tried() && !phoneOk()">
        <span>{{ i18n.t({ th: 'เบอร์โทรศัพท์', en: 'Phone number' }) }}</span>
        <input type="tel" inputmode="numeric" autocomplete="tel" placeholder="0__-___-____" [value]="f().phone" (input)="set('phone', bindPhone($any($event.target)))" />
        <small class="easy-hide">{{ i18n.t({ th: 'ใช้เข้าสู่ระบบ · เจ้าหน้าที่เห็นเฉพาะตอนคุณกด SOS', en: 'Used to sign in · officers see it only during your SOS' }) }}</small>
      </label>
      <app-password-field [isNew]="true" [value]="f().password" (valueChange)="set('password', $event)" [invalid]="tried() && f().password.length < min" />
      <!-- B3: โหมดง่ายเหลือคำใบ้รหัสผ่านบรรทัดเดียวจาก PasswordField — ที่นี่ไม่พูดซ้ำ -->

      
      </section>
      }
      @if (step() === 2) {
      <app-signup-address-step [houseNo]="f().house_no" (houseNoChange)="set('house_no', $event)" [(house)]="house" [tried]="tried()" />
      }
      @if (step() === 3) {
      <app-signup-details-step [(house)]="house" [area]="f().area" (areaChange)="set('area', $event)" [tried]="tried()" />
      }
      @if (step() === 4) {
      <section class="form-section review">
        <h2 class="form-title">{{ i18n.t({ th: 'ตรวจข้อมูลก่อนสมัคร', en: 'Review before you sign up' }) }}</h2>
        <app-signup-house-review [houseNo]="f().house_no" [house]="house()">
          <dt>{{ i18n.t({ th: 'ชื่อ', en: 'Name' }) }}</dt><dd>{{ f().name }}</dd>
          <dt>{{ i18n.t({ th: 'เบอร์โทร', en: 'Phone' }) }}</dt><dd>{{ f().phone }}</dd>
        </app-signup-house-review>
        <div class="two">
          <button type="button" class="btn secondary" (click)="step.set(1)">{{ i18n.t({ th: 'แก้ข้อมูลบัญชี', en: 'Edit account' }) }}</button>
          <button type="button" class="btn secondary" (click)="step.set(2)">{{ i18n.t({ th: 'แก้ข้อมูลบ้าน', en: 'Edit house' }) }}</button>
        </div>
      </section>
      <app-terms-check from="A06" [checked]="f().terms" (checkedChange)="set('terms', $event)" [showError]="termsTried() && !f().terms" />
      }

      @if (error(); as e) {
        <p class="danger-text small" role="alert">
          {{ i18n.t(e) }}
          @if (errorCode(); as code) {
            
          }
          @if (errorCode() === 'PHONE_TAKEN') {
            · <a [routerLink]="url('A04')">{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</a>
          }
        </p>
      }
      @if (step() < 4) {
        <button type="button" class="btn form-actions" (click)="next()">{{ i18n.t({ th: 'ถัดไป', en: 'Next' }) }}</button>
      } @else {
        <button type="submit" class="btn form-actions" [disabled]="busy()">{{ i18n.t({ th: 'สมัครและไปผูกตู้', en: 'Sign up and add my mailbox' }) }}</button>
      }
      @if (step() > 1) {
        <button type="button" class="btn secondary" (click)="step.set(step() - 1)">{{ i18n.t({ th: 'ย้อนกลับ', en: 'Back' }) }}</button>
      }
    </form>
  `,
  styles: `
    /* ปุ่มแก้ข้อมูลในขั้นตรวจก่อนสมัคร — เดิมซ้อนติดกัน */
    .two {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .grow {
      flex: 1;
    }
    /* ปุ่มหลักอยู่ล่างจอ ใกล้นิ้ว (ผู้ใช้เลือก 2026-11-18 · ตรงกับฟอร์มสมัครหน่วยงาน) — เนื้อหายาวเกินจอ = ต่อท้ายช่องสุดท้ายตามปกติ */
    .form-actions {
      margin-block-start: auto;
    }
    /* แท็บเล็ต/จอคอม: จอสูงมาก ปุ่มปักล่างจะห่างช่องกรอกเกินไป → ต่อใต้ช่องสุดท้าย */
    @media (min-width: 700px) {
      .form-actions {
        margin-block-start: 24px;
      }
    }
    a {
      color: inherit;
      font-weight: var(--fw-strong);
    }
  `,
})
export class AuthSignupOwner implements OnInit {
  protected readonly bindPhone = bindPhone;
  protected readonly i18n = inject(I18n);
  private readonly demo = inject(AuthDemo);
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly busy = signal(false);
  protected readonly url = screenUrl;
  protected readonly min = PASSWORD_MIN;
  protected readonly version = TERMS_VERSION;
  /** ?state=no-terms = A06-b (กรอกครบแต่ยังไม่ติ๊กยอมรับ) */
  readonly state = input<string>();
  protected readonly f = this.demo.forms.owner;
  protected readonly tried = signal(false);
  /** กดสมัครทั้งที่ยังไม่ติ๊กยอมรับ — ค่อยเตือน (ไม่ขึ้นแดงตั้งแต่เพิ่งมาถึงขั้นนี้) */
  protected readonly termsTried = signal(false);
  /** ขั้นของฟอร์ม 1 บัญชี · 2 บ้าน · 3 ข้อตกลง (ตามแคนวาสดีไซน์) — จำไว้ใน AuthDemo เพื่อกลับจากข้อตกลงแล้วไม่เริ่มใหม่ */
  protected readonly step = this.demo.ownerStep;
  protected readonly stepNames: Tr[] = [
    { th: 'บัญชี', en: 'Account' },
    { th: 'ที่อยู่บ้าน', en: 'Address' },
    { th: 'รายละเอียดบ้าน', en: 'House details' },
    { th: 'ตรวจและยืนยัน', en: 'Review' },
  ];
  /** ที่อยู่ + หมุด + ผู้ติดต่อฉุกเฉิน (✅ 2026-11-04) — เก็บร่างใน AuthDemo */
  protected readonly house = signal(this.demo.ownerHouseForm() ?? emptyHouseProfile());
  /** สรุปว่าขั้นนี้ยังขาดอะไร — แสดงเป็นข้อความ ไม่ใช่แค่ขอบแดง */
  protected readonly stepError = computed<Tr | null>(() => {
    if (!this.tried()) return null;
    const f = this.f();
    if (this.step() === 1) {
      const miss: Tr[] = [];
      if (!f.name.trim()) miss.push({ th: 'ชื่อ - นามสกุล', en: 'full name' });
      if (!normalizePhone(f.phone)) miss.push({ th: 'เบอร์โทร 10 หลัก', en: 'a 10-digit phone number' });
      if (f.password.length < this.min) miss.push({ th: `รหัสผ่านอย่างน้อย ${this.min} ตัว`, en: `a password of at least ${this.min} characters` });
      if (miss.length) return { th: 'กรอกให้ครบ: ' + miss.map((m) => m.th).join(' · '), en: 'Please fill in: ' + miss.map((m) => m.en).join(', ') };
    }
    if (this.step() === 2) {
      if (!f.house_no.trim()) return { th: 'กรอกบ้านเลขที่', en: 'Enter the house number' };
      if (!addressStepValid(f.house_no, this.house())) return { th: 'กรอกที่อยู่ แขวง/ตำบล เขต/อำเภอ จังหวัด และรหัสไปรษณีย์ 5 หลักให้ครบ', en: 'Fill in the address, subdistrict, district, province and a 5-digit postal code' };
    }
    if (this.step() === 3) {
      if (!detailsStepValid(this.house())) return { th: 'เลือกประเภทบ้านและใส่จำนวนผู้อยู่อาศัย · ผู้ติดต่อฉุกเฉินต้องกรอกทั้งชื่อและเบอร์ (หรือเว้นว่างทั้งคู่) · อีเมลต้องถูกรูปแบบ', en: 'Pick the house type and the number of residents · an emergency contact needs both name and phone (or neither) · check the email format' };
    }
    return null;
  });
  protected readonly errorCode = signal<string | null>(null);
  protected readonly error = computed(() => (this.errorCode() ? SIGNUP_ERROR[this.errorCode()!] : null));
  protected readonly phoneOk = computed(() => !!normalizePhone(this.f().phone));
  protected readonly filled = computed(() => {
    const f = this.f();
    return !!(f.name.trim() && f.phone && f.password && f.house_no.trim());
  });

  constructor() {
    // เก็บร่างข้อมูลบ้านไว้ให้กลับจากหน้าข้อตกลงได้
    effect(() => this.demo.ownerHouseForm.set(this.house()));
  }

  ngOnInit(): void {
    // A06-b: กลับมาขั้น 3 (ข้อตกลง) ได้เฉพาะเมื่อมีร่างจริงอยู่แล้ว — ห้ามเติมข้อมูลตัวอย่างแทนผู้ใช้
    if (this.state() === 'no-terms' && this.filled()) this.step.set(4);
  }

  protected set<K extends keyof SignupForm>(key: K, value: SignupForm[K]): void {
    this.f.update((f) => ({ ...f, [key]: value }));
    this.errorCode.set(null);
  }

  protected next(): void {
    this.tried.set(true);
    if (this.stepError()) {
      setTimeout(() => document.getElementById('signup-error')?.scrollIntoView({ block: 'center' }), 0);
      return;
    }
    this.tried.set(false);
    this.step.update((n) => n + 1);
  }

  /** POST /auth/signup/owner { name, phone, password, house_no, terms_version } → ได้ cookie = ล็อกอินแล้ว */
  protected async submit(): Promise<void> {
    this.tried.set(true);
    this.termsTried.set(true);
    const f = this.f();
    const phone = normalizePhone(f.phone);
    if (!f.terms || !f.name.trim() || !phone || f.password.length < this.min || !f.house_no.trim() || !houseProfileValid(this.house())) {
      if (f.terms) this.errorCode.set('INVALID');
      return;
    }
    this.busy.set(true);
    try {
      const terms = await firstValueFrom(this.http.get<{ version: string }>('/api/v1/terms/current'));
      await firstValueFrom(
        this.http.post('/api/v1/auth/signup/owner', { name: f.name.trim(), phone, password: f.password, house_no: f.house_no.trim(), area: f.area.trim() || undefined, ...houseProfilePayload(this.house()), terms_version: terms.version }),
      );
      await this.session.refresh();
      this.session.use('owner');
      this.f.set({ ...f, password: '' });
      this.house.set(emptyHouseProfile());
      this.demo.ownerHouseForm.set(null);
      this.demo.ownerStep.set(1);
      void this.router.navigate([screenUrl('A07')], { queryParams: { from: 'A06' }, replaceUrl: true });
    } catch (err) {
      const e = apiError(err);
      this.errorCode.set(e.code === 'PHONE_TAKEN' ? 'PHONE_TAKEN' : e.status === 0 ? 'NETWORK' : (e.status ?? 0) >= 500 ? 'SERVER' : 'INVALID');
    } finally {
      this.busy.set(false);
    }
  }
}

// ── A07 · ผูกตู้กับบัญชี (+ A07-b QR ไม่ถูกต้อง · A07-c ตู้มีเจ้าของแล้ว) ──

const ACTIVATE_STEPS: Step[] = [
  { title: { th: 'เปิดฝาตู้', en: 'Open the box lid' }, sub: { th: 'QR เปิดใช้ตู้ อยู่ด้านในตู้', en: 'The activation QR is inside the box' } },
  { title: { th: 'สแกน QR เปิดใช้ตู้', en: 'Scan the activation QR' }, sub: { th: 'ใช้ได้ครั้งเดียว', en: 'Works only once' } },
  { title: { th: 'ตั้งชื่อตู้', en: 'Name your mailbox' }, sub: { th: 'เช่น ตู้หน้าบ้าน', en: 'e.g. Front gate' } },
];

@Component({
  selector: 'app-auth-activate',
  imports: [PageHeader, Steps, Icon, ContactCard, RouterLink, QrScanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @switch (view()) {
      @case ('invalid') {
        <div class="stack grow">
          <div class="result">
            <span class="big-icon warn" aria-hidden="true">!</span>
            <h1>{{ i18n.t({ th: 'QR ไม่ถูกต้อง', en: 'Not the right QR' }) }}</h1>
            <p class="muted small">
              {{ i18n.t({ th: 'ต้องใช้ QR เปิดใช้ตู้ ที่อยู่ด้านในตู้', en: 'Use the activation QR inside the box,' }) }}<br />
              {{ i18n.t({ th: 'ไม่ใช่ QR ที่ติดหน้าตู้', en: 'not the QR on the front' }) }}
            </p>
          </div>
          <p class="info-box muted">{{ i18n.t({ th: 'ระบบบันทึกการลองครั้งนี้ไว้แล้ว', en: 'This attempt has been logged' }) }}</p>
          <div class="stack push-end">
            <button type="button" class="btn" (click)="retry()">{{ i18n.t({ th: 'สแกนใหม่', en: 'Scan again' }) }}</button>
            <button type="button" class="btn secondary" (click)="retry(true)">{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR แทน', en: 'Type the code instead' }) }}</button>
            <a class="later" [routerLink]="backUrl()">{{ i18n.t({ th: 'ไว้ทีหลัง', en: 'Not now' }) }}</a>
          </div>
        </div>
      }
      @case ('taken') {
        <div class="stack grow">
          <div class="result">
            <span class="big-icon danger" aria-hidden="true">✕</span>
            <h1>{{ i18n.t({ th: 'ตู้นี้ถูกผูกแล้ว', en: 'This mailbox is already bound' }) }}</h1>
            <p class="muted small">
              {{ i18n.t({ th: 'ตู้นี้มีเจ้าของอยู่แล้ว', en: 'It already has an owner.' }) }}<br />
              {{ i18n.t({ th: 'โปรดติดต่อผู้ดูแลระบบ พร้อมรหัสใต้ QR', en: 'Contact the admin with the code under the QR' }) }}
            </p>
          </div>
          <app-contact-card [label]="{ th: 'ติดต่อผู้ดูแลระบบ', en: 'Contact the admin' }" [contact]="support()" />
          <div class="stack push-end">
            <button type="button" class="btn secondary" (click)="retry()">{{ i18n.t({ th: 'สแกนใหม่', en: 'Scan again' }) }}</button>
          </div>
        </div>
      }
      @default {
        <app-page-header [caption]="i18n.t({ th: 'ผูกตู้', en: 'Link a mailbox' })" [title]="i18n.t({ th: 'ผูกตู้กับบัญชี', en: 'Add your mailbox' })" [back]="backUrl()" />
        <div class="stack grow">
          <app-steps [steps]="steps" [current]="1" />
          @if (needSignin()) {
            <p class="info-box">
              {{ i18n.t({ th: 'เข้าสู่ระบบหรือสมัครเจ้าของบ้านก่อน แล้วระบบจะพากลับมาผูกตู้นี้', en: 'Sign in or sign up first — we’ll bring you back to bind this box' }) }}<br />
              <a [routerLink]="url('A04')" [queryParams]="{ next: here() }">{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</a> ·
              <a [routerLink]="url('A06')">{{ i18n.t({ th: 'สมัครเจ้าของบ้าน', en: 'Sign up' }) }}</a>
            </p>
          } @else if (qr()) {
            <p class="info-box ok-text"><strong>{{ i18n.t({ th: 'เปิดจากลิงก์ QR เปิดใช้ตู้แล้ว — กดผูกตู้ได้ทันที', en: 'Opened from the activation QR link — tap to bind' }) }}</strong></p>
            
          } @else if (scanning()) {
            <app-qr-scanner (scanned)="send({ qr_text: $event.text })" (failed)="scanning.set(false); typing.set(true)" />
          }
          @if (message(); as m) {
            <p class="danger-text small" role="alert">{{ i18n.t(m) }}</p>
          }
          @if (typing()) {
            <label class="field">
              <span>{{ i18n.t({ th: 'รหัสใต้ QR เปิดใช้ตู้', en: 'Code under the activation QR' }) }}</span>
              <input autocomplete="off" autocapitalize="characters" spellcheck="false" [placeholder]="i18n.t({ th: 'เช่น K7M2-QX9A', en: 'e.g. K7M2-QX9A' })" [value]="code()" (input)="code.set($any($event.target).value)" />
            </label>
          }
          <div class="stack push-end">
            @if (typing()) {
              <button type="button" class="btn" [disabled]="code().replace('-', '').length < 8 || busy() || needSignin()" (click)="byCode()">{{ i18n.t({ th: 'ผูกตู้', en: 'Bind mailbox' }) }}</button>
              <button type="button" class="btn secondary" (click)="typing.set(false)">{{ i18n.t({ th: 'กลับไปสแกน', en: 'Back to scanning' }) }}</button>
            } @else {
              <button type="button" class="btn" [disabled]="busy() || needSignin() || scanning()" (click)="scan()">
                <app-icon name="scan" [size]="22" />
                {{ qr() ? i18n.t({ th: 'ผูกตู้นี้กับบัญชี', en: 'Bind this mailbox' }) : i18n.t({ th: 'สแกน QR เปิดใช้ตู้', en: 'Scan the activation QR' }) }}
              </button>
              <button type="button" class="btn secondary" (click)="typing.set(true)">{{ i18n.t({ th: 'พิมพ์รหัสใต้ QR', en: 'Type the code under the QR' }) }}</button>
            }
          </div>
        </div>
      }
    }
  `,
  styles: `
    .grow {
      flex: 1;
    }
    app-qr-scanner {
      inline-size: min(100%, 300px);
      align-self: center;
    }
    .later {
      align-self: center;
      padding: 10px 16px;
      color: var(--text-muted);
      font-weight: 600;
    }
  `,
})
export class AuthActivate implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  protected readonly steps = ACTIVATE_STEPS;
  readonly from = input<string>();
  protected readonly backUrl = computed(() => {
    const from = this.from();
    // เพิ่งสมัครเสร็จ (มาจาก A06) = ล็อกอินแล้ว — ย้อนกลับต้องไปหน้าหลัก ไม่ใช่ฟอร์มสมัครซ้ำ
    if (from === 'A06' && this.session.me()) return screenUrl('H03');
    if (from) {
      try {
        return screenUrl(from);
      } catch {
        // Ignore invalid return codes and choose a destination from the session.
      }
    }
    const me = this.session.me();
    if (!me) return screenUrl('A06');
    if (me.roles.includes('head')) return screenUrl('L04');
    if (me.roles.includes('officer')) return screenUrl('O13');
    return screenUrl('H13');
  });
  /** ?state=invalid|taken = A07-b / A07-c · ?qr= มาจากลิงก์ /a/<token> (กล้องมือถือธรรมดาเปิดลิงก์มา) */
  readonly state = input<string>();
  readonly qr = input<string>();
  protected readonly view = computed(() => (this.state() === 'invalid' || this.state() === 'taken' ? this.state() : 'scan'));
  protected readonly typing = signal(false);
  protected readonly scanning = signal(false);
  protected readonly busy = signal(false);
  protected readonly needSignin = signal(false);
  protected readonly message = signal<Tr | null>(null);
  protected readonly failCode = signal<string | null>(null);
  protected readonly code = signal('');
  protected readonly support = signal<string | null>(null);
  protected readonly here = computed(() => screenUrl('A07') + (this.qr() ? `?qr=${encodeURIComponent(this.qr()!)}` : ''));

  async ngOnInit(): Promise<void> {
    const me = await this.session.ensure();
    this.needSignin.set(!me);
    if (this.view() === 'taken') {
      const r = await firstValueFrom(this.http.get<{ contact: string | null }>('/api/v1/support')).catch(() => null);
      this.support.set(r?.contact ?? null);
    }
  }

  /** มาจากลิงก์ → ผูกเลย · ไม่งั้นเปิดกล้อง */
  protected scan(): void {
    const token = this.qr();
    if (token) void this.send({ qr_text: new URL(`a/${token}`, document.baseURI).href });
    else this.scanning.set(true);
  }

  protected byCode(): void {
    void this.send({ code: this.code() });
  }

  /** POST /boxes/activate { qr_text } | { code } → A08 · ตัดสินจาก code ของ error */
  protected async send(body: { qr_text: string } | { code: string }): Promise<void> {
    this.scanning.set(false);
    this.busy.set(true);
    this.message.set(null);
    this.failCode.set(null);
    try {
      const r = await firstValueFrom(this.http.post<{ box: BoxSummary }>('/api/v1/boxes/activate', body));
      this.session.use('owner');
      void this.router.navigate([screenUrl('A08')], { queryParams: { box: r.box.id, from: this.from() }, replaceUrl: true });
    } catch (err) {
      const e = apiError(err);
      this.failCode.set(e.code ? `${e.code} · HTTP ${e.status}` : `HTTP ${e.status}`);
      if (e.code === 'QR_INVALID' && 'code' in body) {
        // พิมพ์รหัสผิด (มักพิมพ์ตก/ใช้รหัสหน้าตู้) — อยู่หน้าเดิม รหัสที่พิมพ์ไว้ไม่หาย แก้แล้วกดใหม่ได้เลย
        this.message.set({ th: 'รหัสไม่ถูกต้อง — ใช้รหัสใต้ QR เปิดใช้ตู้ที่อยู่ด้านในตู้ (ไม่ใช่รหัสหน้าตู้) แล้วตรวจตัวอักษรอีกครั้ง', en: 'Wrong code — use the code under the activation QR inside the box (not the one on the front) and check each character' });
      } else if (e.code === 'BOX_ALREADY_OWNED' || e.code === 'QR_INVALID') {
        void this.router.navigate([screenUrl('A07')], { queryParams: { state: e.code === 'BOX_ALREADY_OWNED' ? 'taken' : 'invalid', from: this.from() }, replaceUrl: true });
      } else if (e.code === 'CODE_ATTEMPTS_EXCEEDED') {
        this.message.set({ th: 'พิมพ์ผิดหลายครั้ง รอสักครู่แล้วลองอีกครั้ง', en: 'Too many wrong codes — wait a moment and retry' });
      } else if (e.status === 404 || e.status === 401) {
        // ยังไม่มีบทบาทเจ้าของบ้าน / ยังไม่ล็อกอิน
        this.message.set({ th: 'บัญชีนี้ยังไม่ใช่เจ้าของบ้าน — เพิ่มบทบาทเจ้าของบ้านก่อน', en: 'This account isn’t a homeowner yet — add the homeowner role first' });
      } else {
        this.message.set({ th: 'ผูกตู้ไม่สำเร็จ — ตรวจอินเทอร์เน็ตแล้วกดลองอีกครั้ง ถ้ายังไม่ได้ให้แจ้งช่าง', en: 'Couldn’t link the box — check your connection and retry; if it keeps failing, ask a technician' });
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected retry(typing = false): void {
    this.typing.set(typing);
    this.message.set(null);
    void this.router.navigate([screenUrl('A07')], { queryParams: { from: this.from() }, replaceUrl: true });
  }
}

// ── A08 · ตั้งชื่อตู้ ───────────────────────────────────────

@Component({
  selector: 'app-auth-name-box',
  imports: [PageHeader, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [caption]="i18n.t({ th: 'ผูกตู้', en: 'Link a mailbox' })" [title]="i18n.t({ th: 'ตั้งชื่อตู้', en: 'Name your mailbox' })" [back]="backUrl()" />
    <form class="stack grow" (submit)="$event.preventDefault(); save()">
      <p class="ok-text found"><app-icon name="check" [size]="18" /> {{ i18n.t({ th: 'พบตู้ ', en: 'Found mailbox ' }) }}{{ boxId() }}{{ i18n.t({ th: ' แล้ว', en: '' }) }}</p>
      <label class="field" [class.invalid]="!valid()">
        <span>{{ i18n.t({ th: 'ชื่อตู้', en: 'Mailbox name' }) }}</span>
        <input maxlength="40" [value]="name()" (input)="name.set($any($event.target).value)" />
        <small class="easy-hide">{{ i18n.t({ th: 'ไม่เกิน 40 ตัว', en: 'Up to 40 characters' }) }}</small>
      </label>
      
      <div class="segmented chips" role="group" [attr.aria-label]="i18n.t({ th: 'ชื่อแนะนำ', en: 'Suggestions' })">
        @for (s of suggestions; track s.th) {
          <button type="button" [attr.aria-pressed]="name() === i18n.t(s)" (click)="name.set(i18n.t(s))">{{ i18n.t(s) }}</button>
        }
      </div>
      @if (failed()) {
        <p class="danger-text small" role="alert">{{ i18n.t({ th: 'บันทึกไม่สำเร็จ ลองอีกครั้ง', en: 'Couldn’t save — try again' }) }}</p>
      }
      <button type="submit" class="btn push-end" [disabled]="!valid()">{{ i18n.t({ th: 'บันทึกชื่อตู้', en: 'Save name' }) }}</button>
    </form>
  `,
  styles: `
    .grow {
      flex: 1;
    }
    .found {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: var(--fw-strong);
    }
    .segmented {
      flex-wrap: wrap;
    }
  `,
})
export class AuthNameBox {
  protected readonly i18n = inject(I18n);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly url = screenUrl;
  readonly from = input<string>();
  protected readonly backUrl = computed(() => {
    const from = this.from();
    return from ? `${screenUrl('A07')}?from=${encodeURIComponent(from)}` : screenUrl('A07');
  });
  /** ?box=BX-00042 */
  readonly box = input<string>('');
  protected readonly boxId = computed(() => this.box());
  protected readonly name = signal('');
  protected readonly failed = signal(false);
  protected readonly valid = computed(() => {
    const n = this.name().trim();
    return n.length >= 1 && n.length <= 40;
  });
  protected readonly suggestions: Tr[] = [
    { th: 'ตู้หน้าบ้าน', en: 'Front gate' },
    { th: 'ตู้ประตูหลัง', en: 'Back door' },
    { th: 'บ้านแม่', en: "Mum's house" },
  ];

  /** PATCH /boxes/:box_id { name } */
  protected async save(): Promise<void> {
    if (!this.valid()) return;
    this.failed.set(false);
    try {
      await firstValueFrom(this.http.patch(`/api/v1/boxes/${encodeURIComponent(this.box())}`, { name: this.name().trim() }));
      void this.router.navigate([screenUrl('A09')], { queryParams: { box: this.box() }, replaceUrl: true });
    } catch {
      this.failed.set(true);
    }
  }
}

// ── A09 · ตู้เป็นของคุณแล้ว ──────────────────────────────────

@Component({
  selector: 'app-auth-owner-done',
  imports: [Icon, RouterLink, EnablePush, ContactCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pad done" role="status">
      <div class="result">
        <span class="big-icon white"><app-icon name="check" [size]="36" /></span>
        <h1>{{ i18n.t({ th: 'ตู้เป็นของคุณแล้ว', en: 'The mailbox is yours' }) }}</h1>
        <p>{{ boxInfo()?.name }} · {{ i18n.t({ th: 'บ้านเลขที่ ', en: 'House ' }) }}{{ boxInfo()?.house_no }}</p>
      </div>
      <section class="summary">
        <strong>{{ i18n.t({ th: 'อีก 2 อย่างก่อนบ้านจะได้รับการดูแล', en: '2 more steps before your house is looked after' }) }}</strong>
        <ol>
          <li>
            <span class="small">{{ i18n.t({ th: 'เปิดแจ้งเตือน จะได้รู้เมื่อมีคำขอและเมื่อเจ้าหน้าที่มาตรวจ', en: 'Turn on notifications to hear about requests and visits' }) }}</span>
            <app-enable-push buttonClass="btn on-color" />
          </li>
          <li>
            <span class="small">{{ i18n.t({ th: 'เมื่อหน่วยงานส่งคำขอดูแลบ้าน ต้องกด "ยอมรับ" ที่หน้าหลัก ก่อนหน้านั้นจะยังไม่มีเจ้าหน้าที่ดูแลและรับ SOS', en: 'When an agency asks to look after your house, tap “Accept” on the home screen. Until then no officer covers it or receives your SOS' }) }}</span>
            <a class="btn outline-light" [routerLink]="url('H16')">{{ i18n.t({ th: 'ดูหน่วยงานใกล้บ้าน', en: 'See agencies near you' }) }}</a>
          </li>
        </ol>
      </section>
      <app-contact-card [label]="{ th: 'ติดต่อผู้ดูแลระบบ', en: 'Contact the admin' }" [contact]="support()" />
      <button type="button" class="btn outline-light push-end" (click)="home()">{{ i18n.t({ th: 'ไปหน้าหลัก', en: 'Go to home' }) }}</button>
    </div>
  `,
  styles: `
    .done {
      background: var(--success-bg);
      color: var(--success-fg);
    }
    .result h1 {
      font-size: var(--fs-xl);
    }
    .summary {
      background: rgb(255 255 255 / 15%);
      border-radius: var(--radius-sm);
      padding: 12px 14px;
    }
    .on-color {
      color: var(--success-text) !important;
    }
    ol {
      display: flex;
      flex-direction: column;
      gap: 14px;
      margin: 10px 0 0;
      padding-inline-start: 20px;
    }
    li > * {
      margin-block-end: 8px;
    }
    li > span {
      display: block;
    }
    li > a {
      display: flex;
    }
  `,
})
export class AuthOwnerDone implements OnInit {
  protected readonly url = screenUrl;
  /** ช่องทางติดต่อผู้ดูแลระบบ (GET /support) */
  protected readonly support = signal('');
  protected readonly i18n = inject(I18n);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  readonly box = input<string>('');
  protected readonly boxInfo = signal<BoxSummary | null>(null);

  async ngOnInit(): Promise<void> {
    const boxes = await firstValueFrom(this.http.get<BoxSummary[]>('/api/v1/boxes')).catch(() => []);
    this.boxInfo.set(boxes.find((b) => b.id === this.box()) ?? boxes[0] ?? null);
    const s = await firstValueFrom(this.http.get<{ contact: string | null }>('/api/v1/support')).catch(() => null);
    this.support.set(s?.contact ?? '');
  }

  protected home(): void {
    void this.router.navigateByUrl('/home');
  }
}

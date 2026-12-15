import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { TourApi } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';

/** A17 · สมัครเจ้าของสถานที่ (สมัครเอง → รอแอดมินอนุมัติ) */
@Component({
  selector: 'app-join-site',
  host: { class: 'auth-flow' },
  imports: [PageHeader, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="i18n.t({ th: 'สมัครเจ้าของสถานที่', en: 'Sign up as a site owner' })" back="/auth/signin" />
    <div class="stack flex-1">
      @if (session.me()?.roles?.includes('site_owner')) {
        <div class="card"><p>{{ i18n.t({ th: 'บัญชีนี้เป็นเจ้าของสถานที่อยู่แล้ว', en: 'This account is already a site owner' }) }}</p><a class="btn mt-2" routerLink="/site">{{ i18n.t({ th: 'ไปหน้าสถานที่', en: 'Go to sites' }) }}</a></div>
      } @else if (session.me()) {
        <p class="muted small">{{ i18n.t({ th: 'บัญชีนี้ยังไม่มีแพ็กเกจ — ส่งคำขอเพื่อให้แอดมินอนุมัติ', en: 'This account does not have the package yet — send a request for admin approval' }) }}</p>
        <label class="field"><span>{{ i18n.t({ th: 'ชื่อสถานที่ (ไม่บังคับ)', en: 'Site name (optional)' }) }}</span><input maxlength="80" [value]="siteName()" (input)="siteName.set($any($event.target).value)" /></label>
        <label class="row"><input type="checkbox" [checked]="accepted()" (change)="accepted.set($any($event.target).checked)" /> <span>{{ i18n.t({ th: 'ยอมรับข้อตกลงแพ็กเกจ', en: 'I accept the guard-tour terms' }) }}</span></label>
        <button class="btn push-end" [disabled]="!accepted() || busy()" (click)="requestRole()">{{ i18n.t({ th: 'ส่งคำขอ', en: 'Send request' }) }}</button>
        @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
      } @else {
        <form class="stack flex-1" (submit)="$event.preventDefault(); submit()">
          <label class="field"><span>{{ i18n.t({ th: 'ชื่อ - นามสกุล', en: 'Full name' }) }}</span><input maxlength="80" [value]="name()" (input)="name.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'เบอร์โทร', en: 'Phone' }) }}</span><input type="tel" inputmode="tel" maxlength="20" [value]="phone()" (input)="phone.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'รหัสผ่าน (อย่างน้อย 8 ตัว)', en: 'Password (at least 8 characters)' }) }}</span><input type="password" autocomplete="new-password" [value]="password()" (input)="password.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'ชื่อสถานที่ (ไม่บังคับ)', en: 'Site name (optional)' }) }}</span><input maxlength="80" [value]="siteName()" (input)="siteName.set($any($event.target).value)" /></label>
          <label class="row"><input type="checkbox" [checked]="accepted()" (change)="accepted.set($any($event.target).checked)" />
            <span>{{ i18n.t({ th: 'ยอมรับข้อตกลงแพ็กเกจ', en: 'I accept the guard-tour terms' }) }}</span>
          </label>
          @if (termsVersion()) {
            <a class="small easy-hide" [routerLink]="['/auth/terms']" [queryParams]="{ scope: 'tour' }">{{ i18n.t({ th: 'อ่านข้อตกลง', en: 'Read the terms' }) }}</a>
          }
          @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
          <button class="btn push-end" type="submit" [disabled]="busy() || !accepted() || !name().trim() || !phone().trim() || password().length < 8">
            {{ busy() ? '…' : i18n.t({ th: 'สมัคร', en: 'Sign up' }) }}
          </button>
          <a class="auth-inline-link small" routerLink="/auth/signin">{{ i18n.t({ th: 'มีบัญชีแล้ว — เข้าสู่ระบบ', en: 'Already have an account — sign in' }) }}</a>
        </form>
      }
    </div>
  `,
})
export class JoinSite implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly password = signal('');
  protected readonly siteName = signal('');
  protected readonly accepted = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<Tr | null>(null);
  protected readonly termsVersion = signal('');

  async ngOnInit(): Promise<void> {
    await this.session.ensure();
    this.termsVersion.set(await this.api.terms('tour').then((t) => t.version).catch(() => ''));
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.signupOwner({
        name: this.name().trim(),
        phone: this.phone().trim(),
        password: this.password(),
        site_name: this.siteName().trim() || undefined,
        terms_version: this.termsVersion(),
      });
      const login = await this.session.signin(this.phone().trim(), this.password());
      // บัญชีใหม่ยังไม่เคยยอมรับข้อตกลงกลาง → พาไปอ่าน/ยอมรับก่อน แล้วกลับมาหน้ารออนุมัติ
      if (login.ok && 'me' in login && login.me.terms_update_required) {
        await this.router.navigate(['/auth/terms'], { queryParams: { update: 1, returnTo: '/site/pending' } });
        return;
      }
      await this.router.navigate(['/site/pending']);
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'PHONE_EXISTS'
          ? { th: 'เบอร์นี้มีบัญชีอยู่แล้ว — เข้าสู่ระบบก่อนแล้วขอกับทางหน้าตั้งค่า', en: 'This phone already has an account — sign in first, then request from settings' }
          : e.code === 'TERMS_NOT_ACCEPTED'
            ? { th: 'ข้อตกลงเปลี่ยนแล้ว — โหลดหน้าใหม่', en: 'The terms changed — reload the page' }
            : { th: 'สมัครไม่สำเร็จ (ตรวจเบอร์/รหัสผ่าน)', en: 'Could not sign up (check phone/password)' },
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async requestRole(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.api.requestOwnerRole({ site_name: this.siteName().trim() || undefined, terms_version: this.termsVersion() });
      await this.router.navigate(['/site/pending']);
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'REQUEST_PENDING'
          ? { th: 'มีคำขอรออยู่แล้ว', en: 'A request is already waiting' }
          : { th: 'ส่งคำขอไม่สำเร็จ', en: 'Could not send the request' },
      );
    } finally {
      this.busy.set(false);
    }
  }
}

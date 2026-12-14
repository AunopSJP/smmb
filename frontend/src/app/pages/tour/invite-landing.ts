import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { TourApi, type TourInviteInfo } from '../../core/tour-api';
import { PageHeader } from '../../shared/page-header';

/** ลิงก์คำชวนยาม /g/<token> — เปิดได้ก่อนล็อกอิน (เห็นแค่ชื่อเจ้าของ + เบอร์ปิดบางส่วน) */
@Component({
  selector: 'app-invite-landing',
  imports: [PageHeader, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page' },
  template: `
    <app-page-header [title]="i18n.t({ th: 'คำชวนเป็นยาม', en: 'Guard invite' })" />
    <div class="stack">
      @if (loading()) {
        <p class="muted">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
      } @else if (error(); as e) {
        <p class="danger-text" role="alert">{{ i18n.t(e) }}</p>
        <a class="btn" routerLink="/auth/signin">{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</a>
      } @else if (info(); as i) {
        <div class="card">
          <strong class="text-lg">{{ i18n.t({ th: 'คำชวนจาก', en: 'Invitation from' }) }} {{ i.owner_name }}</strong>
          <p class="muted small mt-1">{{ i18n.t({ th: 'ยาม', en: 'Guard' }) }}: {{ i.guard_name }} · {{ i.phone_masked }}</p>
          @if (i.site_count) { <p class="muted small">{{ i.site_count }} {{ i18n.t({ th: 'สถานที่ในสังกัด', en: 'sites' }) }}</p> }
          <p class="muted small">{{ i18n.t({ th: 'หมดอายุ', en: 'Expires' }) }} {{ i.expires_at.slice(0, 10) }}</p>
        </div>

        @if (i.status !== 'pending') {
          <p class="danger-text">{{ i18n.t({ th: 'ลิงก์นี้ใช้ไม่ได้แล้ว — ขอเจ้าของสถานที่ส่งใหม่', en: 'This link is no longer valid — ask the owner for a new one' }) }}</p>
        } @else if (session.me()) {
          <label class="row"><input type="checkbox" [checked]="accepted()" (change)="accepted.set($any($event.target).checked)" /> <span>{{ i18n.t({ th: 'ยอมรับข้อตกลงแพ็กเกจ', en: 'I accept the guard-tour terms' }) }}</span></label>
          <button class="btn" [disabled]="busy() || !accepted()" (click)="accept()">{{ i18n.t({ th: 'รับคำชวน', en: 'Accept' }) }}</button>
          <button class="btn secondary" [disabled]="busy()" (click)="decline()">{{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}</button>
        } @else {
          <p class="muted small easy-hide">{{ i18n.t({ th: 'มีบัญชีแล้ว? เข้าสู่ระบบก่อนแล้วกลับมาที่ลิงก์นี้', en: 'Already have an account? Sign in, then return to this link' }) }}</p>
          <a class="btn secondary" [routerLink]="['/auth/signin']" [queryParams]="{ next: '/g/' + token() }">{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</a>
          <h2 class="text-base mt-2">{{ i18n.t({ th: 'ยังไม่มีบัญชี — สมัครเป็นยาม', en: 'No account yet — sign up as a guard' }) }}</h2>
          <label class="field"><span>{{ i18n.t({ th: 'ชื่อ', en: 'Name' }) }}</span><input maxlength="80" [value]="name()" (input)="name.set($any($event.target).value)" /></label>
          <label class="field"><span>{{ i18n.t({ th: 'ตั้งรหัสผ่าน (อย่างน้อย 8 ตัว)', en: 'Set a password (at least 8 characters)' }) }}</span><input type="password" autocomplete="new-password" [value]="password()" (input)="password.set($any($event.target).value)" /></label>
          <label class="row"><input type="checkbox" [checked]="accepted()" (change)="accepted.set($any($event.target).checked)" /> <span>{{ i18n.t({ th: 'ยอมรับข้อตกลงแพ็กเกจ', en: 'I accept the guard-tour terms' }) }}</span></label>
          @if (error2(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
          <button class="btn" [disabled]="busy() || !accepted() || !name().trim() || password().length < 8" (click)="signup()">{{ busy() ? '…' : i18n.t({ th: 'สมัครและรับคำชวน', en: 'Sign up and accept' }) }}</button>
        }
      }
    </div>
  `,
})
export class InviteLanding implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly api = inject(TourApi);
  private readonly router = inject(Router);
  protected readonly session = inject(Session);
  readonly token = input<string>();
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly info = signal<TourInviteInfo | null>(null);
  protected readonly error = signal<Tr | null>(null);
  protected readonly error2 = signal<Tr | null>(null);
  protected readonly accepted = signal(false);
  protected readonly name = signal('');
  protected readonly password = signal('');

  async ngOnInit(): Promise<void> {
    await this.session.ensure();
    try {
      this.info.set(await this.api.inviteInfo(this.token() ?? ''));
    } catch {
      this.error.set({ th: 'ไม่พบคำชวนนี้', en: 'Invite not found' });
    } finally {
      this.loading.set(false);
    }
  }

  protected async accept(): Promise<void> {
    this.busy.set(true);
    try {
      const t = await this.api.terms('tour');
      await this.api.acceptInvite({ token: this.token() }, t.version);
      await this.session.refresh();
      await this.router.navigate(['/guard']);
    } catch (err) {
      const e = apiError(err);
      this.error.set(
        e.code === 'PHONE_MISMATCH'
          ? { th: 'คำชวนนี้เป็นของเบอร์อื่น — เข้าสู่ระบบด้วยเบอร์ที่ได้รับเชิญ', en: 'This invite belongs to another phone — sign in with the invited number' }
          : { th: 'รับคำชวนไม่สำเร็จ', en: 'Could not accept the invite' },
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async decline(): Promise<void> {
    await this.api.declineInvite({ token: this.token() });
    await this.router.navigate(['/']);
  }

  protected async signup(): Promise<void> {
    this.busy.set(true);
    this.error2.set(null);
    try {
      const t = await this.api.terms('tour');
      const out = await this.api.inviteSignup(this.token() ?? '', {
        name: this.name().trim(),
        password: this.password(),
        terms_version: t.version,
      });
      const me = await this.session.signin(out.phone, this.password()).catch(() => null);
      if (!me) await this.router.navigate(['/auth/signin'], { queryParams: { next: '/guard' } });
      else if (me.ok && 'me' in me && me.me.terms_update_required) {
        // บัญชีใหม่ยังไม่เคยยอมรับข้อตกลงกลาง → อ่าน/ยอมรับก่อน แล้วกลับมาหน้ายาม
        await this.router.navigate(['/auth/terms'], { queryParams: { update: 1, returnTo: '/guard' } });
      } else await this.router.navigate(['/guard']);
    } catch (err) {
      const e = apiError(err);
      this.error2.set(
        e.code === 'PHONE_EXISTS'
          ? { th: 'เบอร์นี้มีบัญชีแล้ว — เข้าสู่ระบบก่อน', en: 'This phone already has an account — sign in first' }
          : { th: 'สมัครไม่สำเร็จ', en: 'Could not sign up' },
      );
    } finally {
      this.busy.set(false);
    }
  }
}

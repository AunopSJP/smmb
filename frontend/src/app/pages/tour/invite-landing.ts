import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { apiError } from '../../core/api';
import { I18n, type Tr } from '../../core/i18n';
import { Session } from '../../core/session';
import { fmtMonthDay } from '../../core/time';
import { TourApi, type TourInviteInfo } from '../../core/tour-api';
import { Icon } from '../../shared/icon';

/** ลิงก์คำชวนยาม /g/<token> — เปิดได้ก่อนล็อกอิน (เห็นแค่ชื่อเจ้าของ + เบอร์ปิดบางส่วน) */
@Component({
  selector: 'app-invite-landing',
  imports: [RouterLink, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'guard-page g-invite-landing' },
  template: `
    <div class="g-full plain g-center g-invite-shell">
      @if (loading()) {
        <p class="muted" role="status">{{ i18n.t({ th: 'กำลังโหลด…', en: 'Loading…' }) }}</p>
      } @else if (loadError(); as e) {
        <span class="big-ico warn" aria-hidden="true"><app-icon name="alert" [size]="36" /></span>
        <h1>{{ i18n.t(e) }}</h1>
        <p class="muted">{{ i18n.t({ th: 'ตรวจสอบลิงก์อีกครั้ง หรือเข้าสู่ระบบด้วยบัญชีเดิม', en: 'Check the link again, or sign in with your existing account' }) }}</p>
        <div class="g-grow"></div>
        <div class="g-actions">
          <a class="btn big-btn" routerLink="/auth/signin">{{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}</a>
        </div>
      } @else if (info(); as i) {
        <span class="big-ico" aria-hidden="true"><app-icon name="users" [size]="36" /></span>
        <h1>{{ i18n.t({ th: 'คุณได้รับเชิญเป็นยาม', en: 'You are invited to be a guard' }) }}</h1>
        <div class="group ios-group g-invite-info">
          <div class="row">
            <span class="grow">
              {{ i18n.t({ th: 'เจ้าของ', en: 'Owner' }) }}
              <span class="sub">{{ i.owner_name }}</span>
            </span>
          </div>
          <div class="row">
            <span class="grow">
              {{ i18n.t({ th: 'ผู้ได้รับเชิญ', en: 'Invited guard' }) }}
              <span class="sub">{{ i.guard_name }} · {{ i.phone_masked }}</span>
            </span>
          </div>
          @if (i.site_count) {
            <div class="row">
              <span class="grow">
                {{ i18n.t({ th: 'สถานที่', en: 'Sites' }) }}
                <span class="sub">{{ i.site_count }} {{ i18n.t({ th: 'แห่งในสังกัด', en: 'in the owner’s account' }) }}</span>
              </span>
            </div>
          }
          <div class="row">
            <span class="grow">
              {{ i18n.t({ th: 'หมดอายุ', en: 'Expires' }) }}
              <span class="sub">{{ expiry(i.expires_at) }}</span>
            </span>
          </div>
        </div>
        <p class="g-privacy">
          {{ i18n.t({ th: 'เจ้าของเห็นชื่อและเบอร์ของคุณ · ไม่เห็นพิกัดของคุณ', en: 'The owner sees your name and phone number · not your location' }) }}
        </p>

        @if (i.status !== 'pending') {
          <div class="notice bad" role="alert">
            <app-icon name="alert" [size]="18" />
            <span>{{ i18n.t({ th: 'ลิงก์นี้ใช้ไม่ได้แล้ว — ขอเจ้าของสถานที่ส่งใหม่', en: 'This link is no longer valid — ask the owner for a new one' }) }}</span>
          </div>
        } @else if (session.me()) {
          <div class="g-grow"></div>
          <div class="g-actions">
            <label class="g-check">
              <input type="checkbox" [checked]="accepted()" (change)="accepted.set($any($event.target).checked)" />
              <span>{{ i18n.t({ th: 'ยอมรับข้อตกลงแพ็กเกจ', en: 'I accept the guard-tour terms' }) }}</span>
            </label>
            @if (error(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
            <button type="button" class="btn big-btn" [disabled]="busy() || !accepted()" (click)="accept()" data-testid="invite-accept">
              {{ busy() ? '…' : i18n.t({ th: 'รับคำชวน', en: 'Accept' }) }}
            </button>
            <button type="button" class="btn big-btn g-link-btn" [disabled]="busy()" (click)="decline()" data-testid="invite-decline">
              {{ i18n.t({ th: 'ปฏิเสธ', en: 'Decline' }) }}
            </button>
          </div>
        } @else if (!started()) {
          <div class="g-grow"></div>
          <div class="g-actions">
            <button type="button" class="btn big-btn" (click)="started.set(true)" data-testid="invite-start">
              {{ i18n.t({ th: 'สมัคร / เข้าสู่ระบบเพื่อรับ', en: 'Sign up or sign in to accept' }) }}
            </button>
          </div>
        } @else {
          <div class="g-invite-auth">
            <p class="m-foot easy-hide">
              {{ i18n.t({ th: 'มีบัญชีแล้ว? เข้าสู่ระบบก่อนแล้วกลับมาที่ลิงก์นี้', en: 'Already have an account? Sign in, then return to this link' }) }}
            </p>
            <a class="btn big-btn secondary" [routerLink]="['/auth/signin']" [queryParams]="{ next: '/g/' + token() }" data-testid="invite-signin">
              {{ i18n.t({ th: 'เข้าสู่ระบบ', en: 'Sign in' }) }}
            </a>
            <h2 class="g-subhead">{{ i18n.t({ th: 'ยังไม่มีบัญชี — สมัครเป็นยาม', en: 'No account yet — sign up as a guard' }) }}</h2>
            <label class="field">
              <span>{{ i18n.t({ th: 'ชื่อ', en: 'Name' }) }}</span>
              <input maxlength="80" autocomplete="name" [value]="name()" (input)="name.set($any($event.target).value)" data-testid="invite-name" />
            </label>
            <label class="field">
              <span>{{ i18n.t({ th: 'ตั้งรหัสผ่าน (อย่างน้อย 8 ตัว)', en: 'Set a password (at least 8 characters)' }) }}</span>
              <input type="password" autocomplete="new-password" [value]="password()" (input)="password.set($any($event.target).value)" data-testid="invite-password" />
            </label>
            <label class="g-check">
              <input type="checkbox" [checked]="accepted()" (change)="accepted.set($any($event.target).checked)" />
              <span>{{ i18n.t({ th: 'ยอมรับข้อตกลงแพ็กเกจ', en: 'I accept the guard-tour terms' }) }}</span>
            </label>
            @if (error2(); as e) { <p class="danger-text small" role="alert">{{ i18n.t(e) }}</p> }
            <div class="g-grow"></div>
            <button
              type="button"
              class="btn big-btn"
              [disabled]="busy() || !accepted() || !name().trim() || password().length < 8"
              (click)="signup()"
              data-testid="invite-signup"
            >
              {{ busy() ? '…' : i18n.t({ th: 'สมัครและรับคำชวน', en: 'Sign up and accept' }) }}
            </button>
          </div>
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
  protected readonly loadError = signal<Tr | null>(null);
  protected readonly error = signal<Tr | null>(null);
  protected readonly error2 = signal<Tr | null>(null);
  protected readonly started = signal(false);
  protected readonly accepted = signal(false);
  protected readonly name = signal('');
  protected readonly password = signal('');

  async ngOnInit(): Promise<void> {
    await this.session.ensure();
    try {
      this.info.set(await this.api.inviteInfo(this.token() ?? ''));
    } catch {
      this.loadError.set({ th: 'ไม่พบคำชวนนี้', en: 'Invite not found' });
    } finally {
      this.loading.set(false);
    }
  }

  protected expiry(iso: string): string {
    return fmtMonthDay(iso, this.i18n.lang());
  }

  protected async accept(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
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

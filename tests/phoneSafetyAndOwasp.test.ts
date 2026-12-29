import { describe, expect, it } from 'vitest';
import {
  CRITICAL_SYSTEM_ALLOWLIST,
  DEFAULT_CONFIG,
  RedirectCircuitBreaker,
  assertCanGuardOrHide,
  createInitialRuntimeState,
  evaluateSocialAccess,
  inspectShortFormNode,
  isCriticalOrOtpNotification,
  isCriticalSystemPackage,
  isDefaultSensitiveFinancialPackage,
  truncateDigestText,
  validateDeepLinkParams,
  validateDeepLinkUrl,
} from '../src/engine';

describe('Phone-Safety invariants & OWASP M4/M6 controls', () => {
  it('blocks guarding or hiding every critical system package', () => {
    for (const pkg of CRITICAL_SYSTEM_ALLOWLIST) {
      expect(isCriticalSystemPackage(pkg)).toBe(true);
      expect(() => assertCanGuardOrHide(pkg, 'guard')).toThrow(/Phone-Safety/);
      expect(() => assertCanGuardOrHide(pkg, 'hide')).toThrow(/Phone-Safety/);
    }
  });

  it('enforces anti-loop RedirectCircuitBreaker (3 / 5s -> 10s pause)', () => {
    const cb = new RedirectCircuitBreaker(3, 5000, 10_000);
    expect(cb.allowRedirect(1000)).toBe(true);
    expect(cb.allowRedirect(2000)).toBe(true);
    expect(cb.allowRedirect(3000)).toBe(true);
    expect(cb.allowRedirect(4000)).toBe(false); // trips circuit breaker
    expect(cb.isPaused(9000)).toBe(true);
    expect(cb.allowRedirect(14_001)).toBe(true); // resumes after 10s pause
  });

  it('preserves calls, alarms, system, ongoing, and OTP/2FA notifications', () => {
    expect(
      isCriticalOrOtpNotification({ packageName: 'com.facebook.katana', category: 'call' })
    ).toBe(true);
    expect(
      isCriticalOrOtpNotification({ packageName: 'com.instagram.android', category: 'alarm' })
    ).toBe(true);
    expect(
      isCriticalOrOtpNotification({ packageName: 'com.instagram.android', isOngoing: true })
    ).toBe(true);
    expect(
      isCriticalOrOtpNotification({
        packageName: 'com.instagram.android',
        title: 'Security',
        text: 'Your verification code is 482913',
      })
    ).toBe(true);
    expect(
      isCriticalOrOtpNotification({
        packageName: 'com.facebook.katana',
        title: 'تحقق',
        text: 'رمز التحقق الخاص بك 9182',
      })
    ).toBe(true);
    expect(
      isCriticalOrOtpNotification({
        packageName: 'com.instagram.android',
        title: 'Omar',
        text: 'Check out this funny video!',
      })
    ).toBe(false);

    expect(truncateDigestText('a'.repeat(400)).length).toBeLessThanOrEqual(240);
  });

  it('ignores password fields and allows long-form YouTube in Shorts detector', () => {
    expect(
      inspectShortFormNode(
        {
          packageName: 'com.google.android.youtube',
          isPassword: true,
          viewIds: ['com.google.android.youtube:id/reel_player_page_container'],
        },
        true
      )
    ).toBe('IGNORE');

    expect(
      inspectShortFormNode(
        {
          packageName: 'com.google.android.youtube',
          viewIds: ['com.google.android.youtube:id/reel_player_page_container'],
        },
        true
      )
    ).toBe('BLOCK_SHORT_FORM');

    expect(
      inspectShortFormNode(
        {
          packageName: 'com.google.android.youtube',
          viewIds: ['com.google.android.youtube:id/player_fragment_container'],
        },
        true
      )
    ).toBe('ALLOW_LONG_FORM');
  });

  it('permanently exempts InstaPay and sensitive financial apps from guarding and limits', () => {
    expect(isDefaultSensitiveFinancialPackage('com.egyptianbanks.instapay')).toBe(true);
    expect(isDefaultSensitiveFinancialPackage('com.example.mobilebanking')).toBe(true);
    expect(isDefaultSensitiveFinancialPackage('com.instagram.android')).toBe(false);
    expect(() => assertCanGuardOrHide('com.egyptianbanks.instapay', 'guard')).toThrow(/Phone-Safety/);

    const now = Date.now();
    const decision = evaluateSocialAccess({
      packageName: 'com.egyptianbanks.instapay',
      runtime: createInitialRuntimeState(DEFAULT_CONFIG, now),
      config: {
        ...DEFAULT_CONFIG,
        guardedPackages: [...DEFAULT_CONFIG.guardedPackages, 'com.egyptianbanks.instapay'],
      },
      nowWallMs: now,
      nowMonoMs: now,
      isVacationActive: false,
      isExceptionActiveForPkg: false,
    });
    expect(decision.allowed).toBe(true);
    expect(decision.action).toBe('ALLOW_UNRESTRICTED');
  });

  it('validates deep links strictly against injection and spoofing (OWASP M4)', () => {
    expect(validateDeepLinkUrl('dumbphone://gate?pkg=com.instagram.android&mode=overtime')).toEqual({
      route: 'gate',
      pkg: 'com.instagram.android',
      mode: 'overtime',
    });
    expect(validateDeepLinkUrl('dumbphone://lock?pkg=com.facebook.katana&reason=cooldown')).toEqual({
      route: 'lock',
      pkg: 'com.facebook.katana',
      reason: 'cooldown',
    });
    expect(validateDeepLinkUrl('dumbphone://unlock?pkg=com.whatsapp')).toEqual({
      route: 'unlock',
      pkg: 'com.whatsapp',
    });

    // Reject attacks / malformed inputs
    expect(validateDeepLinkUrl('dumbphone://unlock?pkg=../../etc/passwd')).toBeNull();
    expect(validateDeepLinkUrl('dumbphone://gate?pkg=../../etc/passwd')).toBeNull();
    expect(validateDeepLinkUrl('dumbphone://gate?pkg=<script>alert(1)</script>')).toBeNull();
    expect(validateDeepLinkUrl('dumbphone://gate?pkg=com.instagram.android&mode=admin')).toBeNull();
    expect(validateDeepLinkUrl('javascript:alert(1)')).toBeNull();
    expect(validateDeepLinkParams('lock', { pkg: 'x', reason: 'bypass' })).toBeNull();
  });
});

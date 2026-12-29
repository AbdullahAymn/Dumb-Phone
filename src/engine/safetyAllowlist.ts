import {
  CRITICAL_SYSTEM_ALLOWLIST,
  DEFAULT_SENSITIVE_PACKAGES,
  DIGEST_MAX_PREVIEW_CHARS,
  REDIRECT_CIRCUIT_MAX,
  REDIRECT_CIRCUIT_PAUSE_MS,
  REDIRECT_CIRCUIT_WINDOW_MS,
} from './constants';
import type { NotificationSnapshot } from './types';

const ALLOWLIST_SET = new Set<string>(CRITICAL_SYSTEM_ALLOWLIST);
const SENSITIVE_SET = new Set<string>(DEFAULT_SENSITIVE_PACKAGES);

const PRESERVED_CATEGORIES = new Set<string>(['call', 'alarm', 'sys', 'system', 'msg_urgent']);

const OTP_KEYWORD_PATTERN =
  /\b(?:otp|verification|verify|passcode|security code|one[- ]time|2fa|two[- ]factor|login code|auth code|code is)\b|(?:كود|تحقق|رمز)/i;

const OTP_DIGIT_PATTERN = /\b\d{4,8}\b/;

export function isCriticalSystemPackage(packageName: string): boolean {
  return ALLOWLIST_SET.has(packageName.trim().toLowerCase());
}

export function isDefaultSensitiveFinancialPackage(packageName: string): boolean {
  const clean = packageName.trim().toLowerCase();
  if (!clean) return false;
  if (SENSITIVE_SET.has(clean)) return true;
  return (
    clean.includes('instapay') ||
    clean.includes('mobilebanking') ||
    clean.includes('.mwallet') ||
    clean.includes('.smartwallet')
  );
}

export function assertCanGuardOrHide(packageName: string, action: 'guard' | 'hide'): void {
  if (isCriticalSystemPackage(packageName)) {
    throw new Error(
      `Phone-Safety invariant violated: cannot ${action} protected system package "${packageName}".`
    );
  }
  if (action === 'guard' && isDefaultSensitiveFinancialPackage(packageName)) {
    throw new Error(
      `Phone-Safety invariant violated: cannot guard sensitive banking/payment app "${packageName}".`
    );
  }
}

export function sanitizeGuardedPackages(packages: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const pkg of packages) {
    const clean = pkg.trim();
    if (
      !clean ||
      isCriticalSystemPackage(clean) ||
      isDefaultSensitiveFinancialPackage(clean) ||
      seen.has(clean)
    ) {
      continue;
    }
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function isCriticalOrOtpNotification(notification: NotificationSnapshot): boolean {
  if (notification.isOngoing) return true;
  if (notification.category && PRESERVED_CATEGORIES.has(notification.category.toLowerCase())) {
    return true;
  }
  const combined = `${notification.title ?? ''} ${notification.text ?? ''}`;
  if (OTP_KEYWORD_PATTERN.test(combined) && OTP_DIGIT_PATTERN.test(combined)) {
    return true;
  }
  return false;
}

export function truncateDigestText(text: string): string {
  const clean = text.replace(/[\r\n\t]+/g, ' ').trim();
  if (clean.length <= DIGEST_MAX_PREVIEW_CHARS) return clean;
  return `${clean.slice(0, DIGEST_MAX_PREVIEW_CHARS - 1)}…`;
}

/**
 * Anti-Loop Redirect Circuit Breaker.
 * Caps automated HARD_CLOSE redirects to avoid OEM window-event loops/freezes.
 */
export class RedirectCircuitBreaker {
  private timestamps: number[] = [];
  private pausedUntilMs = 0;

  constructor(
    private readonly maxRedirects: number = REDIRECT_CIRCUIT_MAX,
    private readonly windowMs: number = REDIRECT_CIRCUIT_WINDOW_MS,
    private readonly pauseMs: number = REDIRECT_CIRCUIT_PAUSE_MS
  ) {}

  allowRedirect(nowMs: number): boolean {
    if (nowMs < this.pausedUntilMs) {
      return false;
    }
    this.timestamps = this.timestamps.filter((t) => nowMs - t < this.windowMs);
    if (this.timestamps.length >= this.maxRedirects) {
      this.pausedUntilMs = nowMs + this.pauseMs;
      this.timestamps = [];
      return false;
    }
    this.timestamps.push(nowMs);
    return true;
  }

  isPaused(nowMs: number): boolean {
    return nowMs < this.pausedUntilMs;
  }

  remainingPauseMs(nowMs: number): number {
    return Math.max(0, this.pausedUntilMs - nowMs);
  }

  reset(): void {
    this.timestamps = [];
    this.pausedUntilMs = 0;
  }
}

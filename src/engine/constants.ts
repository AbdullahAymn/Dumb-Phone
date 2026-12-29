import type { GuardRulesConfig } from './types';

export const SELF_PACKAGE_NAME = 'com.abdullahaymn.dumbphone';

export const DAY_RESET_HOUR = 4;
export const DAILY_SCREEN_WARNING_MINUTES = 150; // 2h 30m

export const BASE_QUOTA_SECONDS = 900; // 15m shared daily pool
export const OVERTIME_BURST_SECONDS = 180; // +3m micro-burst
export const MAX_OVERTIME_BURSTS = 3; // +9m max/day default
export const COOLDOWN_SECONDS = 1200; // 20m mandatory hard lock

export const BASE_GATE_SECONDS = 5;
export const OVERTIME_GATE_SECONDS = 10;

export const EXCEPTION_DURATION_SECONDS = 900; // 15m active time
export const EXCEPTION_MAX_WINDOW_SECONDS = 1800; // within 30m max window
export const EXCEPTION_LOCKOUT_SECONDS = 259_200; // 72h (3 full days)

export const MIN_VACATION_LEAD_HOURS = 48; // 2 days minimum lead time
export const MIN_VACATION_HOURS = 1;
export const MAX_VACATION_HOURS = 168; // 7 days max (multi-day breaks supported)
export const VACATION_GAP_DAYS = 7;
export const MAX_VACATION_FUTURE_DAYS = 90;

export const RELAXATION_DELAY_MS = 24 * 60 * 60 * 1000; // 24 hours

export const MAX_FAVORITES = 12;
export const MIN_FAVORITES = 5;

export const DIGEST_MAX_ITEMS = 200;
export const DIGEST_MAX_PREVIEW_CHARS = 240;
export const DIGEST_RETENTION_DAYS = 7;

export const REDIRECT_CIRCUIT_MAX = 3;
export const REDIRECT_CIRCUIT_WINDOW_MS = 5_000;
export const REDIRECT_CIRCUIT_PAUSE_MS = 10_000;

export const CLOCK_REBOOT_MAX_JUMP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Immutable Critical System Allowlist ("No Hurt for the Phone").
 * These packages may NEVER be guarded, blocked, restricted, or hidden.
 */
export const CRITICAL_SYSTEM_ALLOWLIST: readonly string[] = Object.freeze([
  SELF_PACKAGE_NAME,
  'com.android.dialer',
  'com.google.android.dialer',
  'com.samsung.android.dialer',
  'com.android.incallui',
  'com.android.phone',
  'com.android.server.telecom',
  'com.android.emergency',
  'com.android.settings',
  'com.google.android.permissioncontroller',
  'com.android.permissioncontroller',
  'com.google.android.packageinstaller',
  'com.android.packageinstaller',
  'com.android.systemui',
]);

export const DEFAULT_SOCIAL_PACKAGES: readonly string[] = Object.freeze([
  'com.instagram.android',
  'com.twitter.android',
  'com.facebook.katana',
  'com.facebook.lite',
  'com.zhiliaoapp.musically',
  'com.ss.android.ugc.trill',
  'com.snapchat.android',
  'com.instagram.barcelona',
  'com.reddit.frontpage',
  'com.pinterest',
]);

export const DEFAULT_SENSITIVE_PACKAGES: readonly string[] = Object.freeze([
  'com.egyptianbanks.instapay',
  'com.fawry.myfawry',
  'com.emeint.android.mwallet',
  'com.vodafone.ana',
  'com.nbe.alahlymobile',
  'com.nbe.ahlynet',
  'com.banquemisr.bm.mobilebanking',
  'com.banquemisr.bmwallet',
  'com.cib.cibmobilebanking',
  'eg.com.cib.smartwallet',
  'com.qnb.alahli',
  'com.valu.consumer',
  'com.telda.app',
  'com.klivvr.consumer',
  'com.alexbank.mobilebanking',
  'com.etisalat.ewallet',
  'com.orange.cash',
  'com.te.wewallet',
  'com.google.android.apps.walletnfcrel',
  'com.paypal.android.p2pmobile',
  'com.revolut.revolut',
  'com.wise.android',
]);

export const SHORTS_DETECTION_RULES: Record<
  string,
  { viewIds: readonly string[]; contentDescHints: readonly string[]; allowLongFormHints: readonly string[] }
> = Object.freeze({
  'com.google.android.youtube': {
    viewIds: [
      'com.google.android.youtube:id/reel_player_page_container',
      'com.google.android.youtube:id/reel_recycler',
      'com.google.android.youtube:id/shorts_player_container',
    ],
    contentDescHints: ['shorts player', 'close shorts'],
    allowLongFormHints: ['player_fragment_container', 'watch_panel'],
  },
  'com.instagram.android': {
    viewIds: [
      'com.instagram.android:id/clips_viewer_view_pager',
      'com.instagram.android:id/clips_video_container',
    ],
    contentDescHints: ['reels viewer'],
    allowLongFormHints: ['direct_inbox'],
  },
  'com.facebook.katana': {
    viewIds: [
      'com.facebook.katana:id/fb_shorts_viewer',
      'com.facebook.katana:id/reels_viewer_container',
    ],
    contentDescHints: ['reels player'],
    allowLongFormHints: ['messenger'],
  },
});

export const DEFAULT_CONFIG: GuardRulesConfig = {
  dayResetHour: DAY_RESET_HOUR,
  dailyScreenWarningMinutes: DAILY_SCREEN_WARNING_MINUTES,
  baseQuotaSeconds: BASE_QUOTA_SECONDS,
  overtimeBurstSeconds: OVERTIME_BURST_SECONDS,
  maxOvertimeBursts: MAX_OVERTIME_BURSTS,
  overtimeUncapped: false,
  cooldownSeconds: COOLDOWN_SECONDS,
  baseGateSeconds: BASE_GATE_SECONDS,
  overtimeGateSeconds: OVERTIME_GATE_SECONDS,
  exceptionDurationSeconds: EXCEPTION_DURATION_SECONDS,
  exceptionMaxWindowSeconds: EXCEPTION_MAX_WINDOW_SECONDS,
  exceptionLockoutSeconds: EXCEPTION_LOCKOUT_SECONDS,
  minVacationLeadHours: MIN_VACATION_LEAD_HOURS,
  maxVacationHours: MAX_VACATION_HOURS,
  vacationGapDays: VACATION_GAP_DAYS,
  relaxationDelayMs: RELAXATION_DELAY_MS,
  shortsBlockerEnabled: true,
  notificationShieldEnabled: true,
  autoLaunchOnUniqueMatch: true,
  pauseOnDailyLimitExceeded: true,
  theme: 'oled',
  guardedPackages: [...DEFAULT_SOCIAL_PACKAGES],
  hiddenPackages: [],
  favoritePackages: [],
  lockedPackages: [],
  bankingSafeMode: true,
  sensitivePackages: [...DEFAULT_SENSITIVE_PACKAGES],
  hasSeenOnboarding: false,
  setupBannerDismissed: false,
  renamedApps: {},
};

export type ThemeMode = 'oled' | 'eink';

export type GuardQuotaState =
  | 'QUOTA_AVAILABLE'
  | 'ACTIVE_BASE_SESSION'
  | 'MANDATORY_COOLDOWN'
  | 'OVERTIME_READY'
  | 'ACTIVE_OVERTIME_BURST'
  | 'DAILY_EXHAUSTED';

export type ActiveSessionKind = 'base' | 'overtime' | 'exception';

export type IntentReason = 'message' | 'work' | 'boredom';

export type GateMode = 'base' | 'overtime';

export type LockReason = 'cooldown' | 'exhausted' | 'gate';

export interface InstalledApp {
  packageName: string;
  label: string;
  componentName?: string;
  profileTag?: 'personal' | 'work';
  isSystem?: boolean;
}

export interface ClockAnchor {
  wallTimeMs: number;
  elapsedRealtimeMs: number;
  bootCount: number;
  cumulativeElapsedMs: number;
}

export interface MonotonicRead {
  effectiveCumulativeMs: number;
  tamperSuspected: boolean;
  reason?: 'NEGATIVE_WALL_DELTA' | 'EXCESSIVE_FORWARD_JUMP';
}

export interface GuardRulesConfig {
  dayResetHour: number;
  dailyScreenWarningMinutes: number;
  baseQuotaSeconds: number;
  overtimeBurstSeconds: number;
  maxOvertimeBursts: number; // 0 or negative not allowed; use overtimeUncapped flag
  overtimeUncapped: boolean;
  cooldownSeconds: number;
  baseGateSeconds: number;
  overtimeGateSeconds: number;
  exceptionDurationSeconds: number;
  exceptionMaxWindowSeconds: number;
  exceptionLockoutSeconds: number;
  minVacationLeadHours: number;
  maxVacationHours: number;
  vacationGapDays: number;
  relaxationDelayMs: number;
  shortsBlockerEnabled: boolean;
  notificationShieldEnabled: boolean;
  autoLaunchOnUniqueMatch: boolean;
  pauseOnDailyLimitExceeded: boolean;
  theme: ThemeMode;
  guardedPackages: string[];
  hiddenPackages: string[];
  favoritePackages: string[];
  lockedPackages: string[];
  bankingSafeMode: boolean;
  sensitivePackages: string[];
  hasSeenOnboarding: boolean;
  setupBannerDismissed: boolean;
  renamedApps: Record<string, string>;
}

export interface ActiveSession {
  kind: ActiveSessionKind;
  packageName: string;
  remainingSeconds: number;
  startedAtMonoMs: number;
}

export interface ExceptionRecord {
  packageName: string;
  activatedAtMonoMs: number;
  expiresAtWindowMonoMs: number;
  remainingActiveSeconds: number;
  reason: string;
}

export interface VacationBreak {
  id: string;
  bookedAtMonoMs: number;
  startWallTimeMs: number;
  endWallTimeMs: number;
  durationHours: number;
  cancelled: boolean;
}

export interface PendingRelaxation {
  key: string;
  label: string;
  oldValueJson: string;
  newValueJson: string;
  requestedAtMonoMs: number;
  activatesAtMonoMs: number;
}

export interface QuotaRuntimeState {
  dayKey: string;
  baseQuotaRemainingSeconds: number;
  overtimeBurstsUsedToday: number;
  cooldownUntilMonoMs: number | null;
  activeSession: ActiveSession | null;
  lastHardCloseAtWallMs: number | null;
  lastHardClosePackage: string | null;
}

export interface DigestNotification {
  id: string;
  packageName: string;
  appLabel: string;
  title: string;
  text: string;
  postedAtWallMs: number;
}

export interface NotificationSnapshot {
  packageName: string;
  category?: string;
  isOngoing?: boolean;
  title?: string;
  text?: string;
}

export interface AccessibilityNodeSnapshot {
  packageName: string;
  isPassword?: boolean;
  viewIds?: string[];
  contentDescriptions?: string[];
}

export interface GuardPersistedSnapshot {
  config: GuardRulesConfig;
  runtime: QuotaRuntimeState;
  exceptions: Record<string, ExceptionRecord>;
  upcomingVacation: VacationBreak | null;
  lastCompletedVacationEndWallMs: number | null;
  pendingRelaxations: PendingRelaxation[];
  clockAnchor: ClockAnchor;
  clockTamperSuspected: boolean;
  integrityTag?: string;
}

export interface PermissionStatus {
  isDefaultHome: boolean;
  usageStatsGranted: boolean;
  accessibilityEnabled: boolean;
  overlayGranted: boolean;
  notificationListenerGranted: boolean;
  batteryOptimizationIgnored: boolean;
  developerOptionsEnabled?: boolean;
  usbDebuggingEnabled?: boolean;
}

export interface ValidatedDeepLink {
  route: 'gate' | 'lock' | 'unlock';
  pkg: string;
  mode?: GateMode;
  reason?: LockReason;
}

export interface BiometricAuthResult {
  authenticated: boolean;
  error?: string | null;
}

export interface AppUsageEntry {
  packageName: string;
  label: string;
  usedSeconds: number;
}

export interface DockIconsInfo {
  phoneIconUri: string | null;
  cameraIconUri: string | null;
  phoneLabel: string;
  cameraLabel: string;
}

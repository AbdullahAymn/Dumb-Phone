import { formatDurationShort, formatMMSS, getEffectiveDayKey } from './dayBoundary';
import { isExceptionActiveForPackage } from './exceptionEngine';
import { isCriticalSystemPackage, isDefaultSensitiveFinancialPackage } from './safetyAllowlist';
import { isVacationActiveNow } from './vacationEngine';
import type {
  AppUsageEntry,
  ExceptionRecord,
  GuardQuotaState,
  GuardRulesConfig,
  IntentReason,
  QuotaRuntimeState,
  VacationBreak,
} from './types';

export function createInitialRuntimeState(
  config: GuardRulesConfig,
  nowWallMs: number
): QuotaRuntimeState {
  return {
    dayKey: getEffectiveDayKey(nowWallMs, config.dayResetHour),
    baseQuotaRemainingSeconds: config.baseQuotaSeconds,
    overtimeBurstsUsedToday: 0,
    cooldownUntilMonoMs: null,
    activeSession: null,
    lastHardCloseAtWallMs: null,
    lastHardClosePackage: null,
  };
}

/**
 * Rolls over daily base quota and overtime burst count at 04:00 AM local time.
 * Carry-over rule: an active mandatory cooldown completes normally even across 04:00 AM.
 */
export function ensureCurrentDay(
  runtime: QuotaRuntimeState,
  config: GuardRulesConfig,
  nowWallMs: number,
  nowMonoMs: number
): QuotaRuntimeState {
  const effectiveDay = getEffectiveDayKey(nowWallMs, config.dayResetHour);
  const clearedCooldown =
    runtime.cooldownUntilMonoMs !== null && nowMonoMs >= runtime.cooldownUntilMonoMs
      ? null
      : runtime.cooldownUntilMonoMs;

  if (runtime.dayKey === effectiveDay) {
    return clearedCooldown === runtime.cooldownUntilMonoMs
      ? runtime
      : { ...runtime, cooldownUntilMonoMs: clearedCooldown };
  }

  return {
    ...runtime,
    dayKey: effectiveDay,
    baseQuotaRemainingSeconds: config.baseQuotaSeconds,
    overtimeBurstsUsedToday: 0,
    cooldownUntilMonoMs: clearedCooldown,
    activeSession:
      runtime.activeSession?.kind === 'exception' ? runtime.activeSession : null,
  };
}

export function getCooldownRemainingSeconds(
  runtime: QuotaRuntimeState,
  nowMonoMs: number
): number {
  if (runtime.cooldownUntilMonoMs === null) return 0;
  return Math.max(0, Math.ceil((runtime.cooldownUntilMonoMs - nowMonoMs) / 1000));
}

export function getOvertimeGateDelaySeconds(
  runtime: QuotaRuntimeState,
  config: GuardRulesConfig
): number {
  if (!config.overtimeUncapped) {
    return config.overtimeGateSeconds;
  }
  const escalated = config.overtimeGateSeconds + runtime.overtimeBurstsUsedToday * 10;
  return Math.min(30, escalated);
}

export function getGuardQuotaState(
  runtime: QuotaRuntimeState,
  config: GuardRulesConfig,
  nowMonoMs: number
): GuardQuotaState {
  if (runtime.activeSession?.kind === 'base') {
    return 'ACTIVE_BASE_SESSION';
  }
  if (runtime.activeSession?.kind === 'overtime') {
    return 'ACTIVE_OVERTIME_BURST';
  }
  if (runtime.cooldownUntilMonoMs !== null && nowMonoMs < runtime.cooldownUntilMonoMs) {
    return 'MANDATORY_COOLDOWN';
  }
  if (runtime.baseQuotaRemainingSeconds > 0) {
    return 'QUOTA_AVAILABLE';
  }
  if (config.overtimeUncapped || runtime.overtimeBurstsUsedToday < config.maxOvertimeBursts) {
    return 'OVERTIME_READY';
  }
  return 'DAILY_EXHAUSTED';
}

export interface SocialAccessDecision {
  allowed: boolean;
  action: 'ALLOW_UNRESTRICTED' | 'SHOW_GATE_BASE' | 'SHOW_GATE_OVERTIME' | 'ALLOW_ACTIVE' | 'SHOW_LOCK_COOLDOWN' | 'SHOW_LOCK_EXHAUSTED';
  gateSeconds?: number;
  cooldownRemainingSeconds?: number;
}

export function evaluateSocialAccess(params: {
  packageName: string;
  runtime: QuotaRuntimeState;
  config: GuardRulesConfig;
  nowWallMs: number;
  nowMonoMs: number;
  isVacationActive: boolean;
  isExceptionActiveForPkg: boolean;
}): SocialAccessDecision {
  const { packageName, config, nowWallMs, nowMonoMs, isVacationActive, isExceptionActiveForPkg } =
    params;

  if (
    isCriticalSystemPackage(packageName) ||
    isDefaultSensitiveFinancialPackage(packageName) ||
    config.sensitivePackages?.includes(packageName)
  ) {
    return { allowed: true, action: 'ALLOW_UNRESTRICTED' };
  }
  if (!config.guardedPackages.includes(packageName)) {
    return { allowed: true, action: 'ALLOW_UNRESTRICTED' };
  }
  if (isVacationActive || isExceptionActiveForPkg) {
    return { allowed: true, action: 'ALLOW_UNRESTRICTED' };
  }

  const runtime = ensureCurrentDay(params.runtime, config, nowWallMs, nowMonoMs);
  if (runtime.activeSession && runtime.activeSession.remainingSeconds > 0) {
    return { allowed: true, action: 'ALLOW_ACTIVE' };
  }

  const state = getGuardQuotaState(runtime, config, nowMonoMs);
  if (state === 'MANDATORY_COOLDOWN') {
    return {
      allowed: false,
      action: 'SHOW_LOCK_COOLDOWN',
      cooldownRemainingSeconds: getCooldownRemainingSeconds(runtime, nowMonoMs),
    };
  }
  if (state === 'QUOTA_AVAILABLE') {
    return {
      allowed: false,
      action: 'SHOW_GATE_BASE',
      gateSeconds: config.baseGateSeconds,
    };
  }
  if (state === 'OVERTIME_READY') {
    return {
      allowed: false,
      action: 'SHOW_GATE_OVERTIME',
      gateSeconds: getOvertimeGateDelaySeconds(runtime, config),
    };
  }
  return { allowed: false, action: 'SHOW_LOCK_EXHAUSTED' };
}

export function completeGateAndStartSession(params: {
  packageName: string;
  intent: IntentReason;
  mode: 'base' | 'overtime';
  runtime: QuotaRuntimeState;
  config: GuardRulesConfig;
  nowWallMs: number;
  nowMonoMs: number;
  bypassBoredom?: boolean;
}): { opened: boolean; runtime: QuotaRuntimeState; reason?: string } {
  const { packageName, intent, mode, config, nowWallMs, nowMonoMs, bypassBoredom } = params;
  const runtime = ensureCurrentDay(params.runtime, config, nowWallMs, nowMonoMs);

  if (intent === 'boredom' && !bypassBoredom) {
    return { opened: false, runtime, reason: 'BOREDOM_CANCELLED' };
  }

  const state = getGuardQuotaState(runtime, config, nowMonoMs);
  if (state === 'MANDATORY_COOLDOWN') {
    return { opened: false, runtime, reason: 'COOLDOWN_ACTIVE' };
  }

  if (mode === 'base') {
    if (runtime.baseQuotaRemainingSeconds <= 0) {
      return { opened: false, runtime, reason: 'BASE_QUOTA_EMPTY' };
    }
    return {
      opened: true,
      runtime: {
        ...runtime,
        activeSession: {
          kind: 'base',
          packageName,
          remainingSeconds: runtime.baseQuotaRemainingSeconds,
          startedAtMonoMs: nowMonoMs,
        },
      },
    };
  }

  if (!config.overtimeUncapped && runtime.overtimeBurstsUsedToday >= config.maxOvertimeBursts) {
    return { opened: false, runtime, reason: 'DAILY_EXHAUSTED' };
  }

  return {
    opened: true,
    runtime: {
      ...runtime,
      overtimeBurstsUsedToday: runtime.overtimeBurstsUsedToday + 1,
      activeSession: {
        kind: 'overtime',
        packageName,
        remainingSeconds: config.overtimeBurstSeconds,
        startedAtMonoMs: nowMonoMs,
      },
    },
  };
}

export function pauseActiveSession(runtime: QuotaRuntimeState): QuotaRuntimeState {
  if (!runtime.activeSession) return runtime;
  if (runtime.activeSession.kind === 'base') {
    return {
      ...runtime,
      baseQuotaRemainingSeconds: Math.max(0, runtime.activeSession.remainingSeconds),
      activeSession: null,
    };
  }
  return { ...runtime, activeSession: null };
}

export function triggerHardClose(
  runtime: QuotaRuntimeState,
  config: GuardRulesConfig,
  packageName: string,
  nowWallMs: number,
  nowMonoMs: number
): QuotaRuntimeState {
  const wasBase = runtime.activeSession?.kind === 'base';
  return {
    ...runtime,
    baseQuotaRemainingSeconds: wasBase ? 0 : runtime.baseQuotaRemainingSeconds,
    activeSession: null,
    cooldownUntilMonoMs: nowMonoMs + config.cooldownSeconds * 1000,
    lastHardCloseAtWallMs: nowWallMs,
    lastHardClosePackage: packageName,
  };
}

export function tickActiveSession(params: {
  runtime: QuotaRuntimeState;
  config: GuardRulesConfig;
  elapsedSeconds: number;
  isScreenInteractive: boolean;
  isKeyguardLocked: boolean;
  foregroundPackage: string;
  nowWallMs: number;
  nowMonoMs: number;
}): { runtime: QuotaRuntimeState; hardClosed: boolean } {
  const {
    config,
    elapsedSeconds,
    isScreenInteractive,
    isKeyguardLocked,
    foregroundPackage,
    nowWallMs,
    nowMonoMs,
  } = params;

  const runtime = params.runtime;
  if (!runtime.activeSession || elapsedSeconds <= 0) {
    return { runtime, hardClosed: false };
  }

  // Phone-safety & fair-accounting invariant: only tick when screen is unlocked and guarded app is visible.
  if (
    !isScreenInteractive ||
    isKeyguardLocked ||
    !config.guardedPackages.includes(foregroundPackage)
  ) {
    return { runtime, hardClosed: false };
  }

  const nextRemaining = Math.max(0, runtime.activeSession.remainingSeconds - elapsedSeconds);
  if (nextRemaining === 0) {
    return {
      runtime: triggerHardClose(runtime, config, foregroundPackage, nowWallMs, nowMonoMs),
      hardClosed: true,
    };
  }

  return {
    runtime: {
      ...runtime,
      baseQuotaRemainingSeconds:
        runtime.activeSession.kind === 'base'
          ? nextRemaining
          : runtime.baseQuotaRemainingSeconds,
      activeSession: {
        ...runtime.activeSession,
        remainingSeconds: nextRemaining,
      },
    },
    hardClosed: false,
  };
}

export interface AppRemainingSummary {
  isGuarded: boolean;
  isLocked: boolean;
  usedTodaySeconds: number;
  remainingText: string;
  tone: 'normal' | 'amber' | 'critical';
}

export function getAppRemainingSummary(params: {
  packageName: string;
  runtime: QuotaRuntimeState;
  config: GuardRulesConfig;
  exceptions: Record<string, ExceptionRecord>;
  upcomingVacation: VacationBreak | null;
  appUsageToday: readonly AppUsageEntry[];
  screenTimeMinutes: number;
  nowWallMs: number;
  nowMonoMs: number;
}): AppRemainingSummary {
  const {
    packageName,
    config,
    exceptions,
    upcomingVacation,
    appUsageToday,
    screenTimeMinutes,
    nowWallMs,
    nowMonoMs,
  } = params;

  const usageEntry = appUsageToday.find((a) => a.packageName === packageName);
  const usedTodaySeconds = usageEntry?.usedSeconds ?? 0;
  const isGuarded = config.guardedPackages.includes(packageName);

  if (isGuarded) {
    if (isVacationActiveNow(upcomingVacation, nowWallMs)) {
      return {
        isGuarded: true,
        isLocked: false,
        usedTodaySeconds,
        remainingText: 'Break active',
        tone: 'normal',
      };
    }

    const excRemaining = isExceptionActiveForPackage(exceptions, packageName, nowMonoMs)
      ? (exceptions[packageName]?.remainingActiveSeconds ?? 0)
      : 0;
    if (excRemaining > 0) {
      return {
        isGuarded: true,
        isLocked: false,
        usedTodaySeconds,
        remainingText: `${formatMMSS(excRemaining)} exc left`,
        tone: excRemaining <= 60 ? 'critical' : 'amber',
      };
    }

    const runtime = ensureCurrentDay(params.runtime, config, nowWallMs, nowMonoMs);
    const cooldownLeft = getCooldownRemainingSeconds(runtime, nowMonoMs);
    if (cooldownLeft > 0) {
      return {
        isGuarded: true,
        isLocked: true,
        usedTodaySeconds,
        remainingText: `Locked · ${formatMMSS(cooldownLeft)}`,
        tone: 'critical',
      };
    }

    if (runtime.activeSession && runtime.activeSession.remainingSeconds > 0) {
      const rem = runtime.activeSession.remainingSeconds;
      return {
        isGuarded: true,
        isLocked: false,
        usedTodaySeconds,
        remainingText: `${formatMMSS(rem)} left`,
        tone: rem <= 60 ? 'critical' : rem <= 180 ? 'amber' : 'normal',
      };
    }

    if (runtime.baseQuotaRemainingSeconds > 0) {
      const rem = runtime.baseQuotaRemainingSeconds;
      return {
        isGuarded: true,
        isLocked: false,
        usedTodaySeconds,
        remainingText: `${formatMMSS(rem)} left`,
        tone: rem <= 60 ? 'critical' : rem <= 180 ? 'amber' : 'normal',
      };
    }

    if (config.overtimeUncapped || runtime.overtimeBurstsUsedToday < config.maxOvertimeBursts) {
      const burstsLabel = config.overtimeUncapped
        ? '∞'
        : `×${Math.max(0, config.maxOvertimeBursts - runtime.overtimeBurstsUsedToday)}`;
      return {
        isGuarded: true,
        isLocked: false,
        usedTodaySeconds,
        remainingText: `00:00 · +3m ${burstsLabel}`,
        tone: 'amber',
      };
    }

    return {
      isGuarded: true,
      isLocked: true,
      usedTodaySeconds,
      remainingText: '00:00 left',
      tone: 'critical',
    };
  }

  const totalFromList = appUsageToday.reduce((sum, a) => sum + a.usedSeconds, 0);
  const totalScreenSeconds = totalFromList > 0 ? totalFromList : screenTimeMinutes * 60;
  const dailyGoalSeconds = config.dailyScreenWarningMinutes * 60;

  if (dailyGoalSeconds > 0 && totalScreenSeconds > dailyGoalSeconds) {
    const overMinutes = Math.ceil((totalScreenSeconds - dailyGoalSeconds) / 60);
    return {
      isGuarded: false,
      isLocked: false,
      usedTodaySeconds,
      remainingText: `+${overMinutes}m over`,
      tone: 'critical',
    };
  }

  const leftSeconds = Math.max(0, dailyGoalSeconds - totalScreenSeconds);
  const leftLabel = formatDurationShort(leftSeconds);
  const usedLabel = formatDurationShort(usedTodaySeconds);
  const tone =
    dailyGoalSeconds > 0 && totalScreenSeconds / dailyGoalSeconds >= 0.8 ? 'amber' : 'normal';

  return {
    isGuarded: false,
    isLocked: false,
    usedTodaySeconds,
    remainingText: usedTodaySeconds >= 60 ? `${usedLabel} used · ${leftLabel} left` : `${leftLabel} left`,
    tone,
  };
}

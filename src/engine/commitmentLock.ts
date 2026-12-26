import { sha256Hex } from './sha256';
import { isCriticalSystemPackage, sanitizeGuardedPackages } from './safetyAllowlist';
import type { GuardPersistedSnapshot, GuardRulesConfig, PendingRelaxation } from './types';

export type RuleChangeDirection = 'TIGHTEN' | 'RELAX' | 'NEUTRAL';

type MutableRuleKey =
  | 'baseQuotaSeconds'
  | 'cooldownSeconds'
  | 'maxOvertimeBursts'
  | 'overtimeUncapped'
  | 'exceptionLockoutSeconds'
  | 'minVacationLeadHours'
  | 'maxVacationHours'
  | 'vacationGapDays'
  | 'dailyScreenWarningMinutes'
  | 'shortsBlockerEnabled'
  | 'notificationShieldEnabled'
  | 'guardedPackages';

const RULE_LABELS: Record<MutableRuleKey, string> = {
  baseQuotaSeconds: 'Daily social quota',
  cooldownSeconds: 'Mandatory cooldown',
  maxOvertimeBursts: 'Max +3m overtime bursts',
  overtimeUncapped: 'Uncapped overtime bursts',
  exceptionLockoutSeconds: 'Exception lockout',
  minVacationLeadHours: 'Vacation lead time',
  maxVacationHours: 'Max vacation duration',
  vacationGapDays: 'Gap between vacations',
  dailyScreenWarningMinutes: 'Daily screen-time warning',
  shortsBlockerEnabled: 'Shorts/Reels blocker',
  notificationShieldEnabled: 'Notification shield',
  guardedPackages: 'Guarded social apps',
};

export function classifyRuleChange<K extends MutableRuleKey>(
  key: K,
  oldValue: GuardRulesConfig[K],
  newValue: GuardRulesConfig[K]
): RuleChangeDirection {
  if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return 'NEUTRAL';

  switch (key) {
    case 'baseQuotaSeconds':
    case 'maxOvertimeBursts':
    case 'maxVacationHours':
    case 'dailyScreenWarningMinutes':
      return Number(newValue) > Number(oldValue) ? 'RELAX' : 'TIGHTEN';

    case 'cooldownSeconds':
    case 'exceptionLockoutSeconds':
    case 'minVacationLeadHours':
    case 'vacationGapDays':
      return Number(newValue) < Number(oldValue) ? 'RELAX' : 'TIGHTEN';

    case 'overtimeUncapped':
      return newValue === true ? 'RELAX' : 'TIGHTEN';

    case 'shortsBlockerEnabled':
    case 'notificationShieldEnabled':
      return newValue === false ? 'RELAX' : 'TIGHTEN';

    case 'guardedPackages': {
      const oldSet = new Set(oldValue as string[]);
      const newSet = new Set(sanitizeGuardedPackages(newValue as string[]));
      for (const pkg of oldSet) {
        if (!newSet.has(pkg)) return 'RELAX'; // removing any guarded app is a relaxation
      }
      return 'TIGHTEN';
    }

    default: {
      const _exhaustive: never = key;
      return _exhaustive;
    }
  }
}

export function applyOrQueueRuleChange<K extends MutableRuleKey>(params: {
  config: GuardRulesConfig;
  pendingRelaxations: PendingRelaxation[];
  key: K;
  newValue: GuardRulesConfig[K];
  nowMonoMs: number;
}): {
  direction: RuleChangeDirection;
  appliedImmediately: boolean;
  config: GuardRulesConfig;
  pendingRelaxations: PendingRelaxation[];
} {
  const { config, pendingRelaxations, key, nowMonoMs } = params;

  let sanitizedValue = params.newValue;
  if (key === 'guardedPackages') {
    const requested = params.newValue as string[];
    for (const p of requested) {
      if (isCriticalSystemPackage(p)) {
        throw new Error(`Phone-Safety invariant violated: cannot guard "${p}".`);
      }
    }
    sanitizedValue = sanitizeGuardedPackages(requested) as GuardRulesConfig[K];
  }

  const direction = classifyRuleChange(key, config[key], sanitizedValue);
  if (direction === 'NEUTRAL') {
    return { direction, appliedImmediately: false, config, pendingRelaxations };
  }

  if (direction === 'TIGHTEN') {
    return {
      direction,
      appliedImmediately: true,
      config: { ...config, [key]: sanitizedValue },
      pendingRelaxations: pendingRelaxations.filter((item) => item.key !== key),
    };
  }

  // RELAX -> 24h pending queue (one entry per key; editing resets the 24h clock)
  const pendingEntry: PendingRelaxation = {
    key,
    label: RULE_LABELS[key],
    oldValueJson: JSON.stringify(config[key]),
    newValueJson: JSON.stringify(sanitizedValue),
    requestedAtMonoMs: nowMonoMs,
    activatesAtMonoMs: nowMonoMs + config.relaxationDelayMs,
  };

  return {
    direction,
    appliedImmediately: false,
    config,
    pendingRelaxations: [...pendingRelaxations.filter((item) => item.key !== key), pendingEntry],
  };
}

export function promoteMatureRelaxations(
  config: GuardRulesConfig,
  pendingRelaxations: PendingRelaxation[],
  nowMonoMs: number
): { config: GuardRulesConfig; pendingRelaxations: PendingRelaxation[]; promotedCount: number } {
  let nextConfig = { ...config };
  const remaining: PendingRelaxation[] = [];
  let promotedCount = 0;

  for (const item of pendingRelaxations) {
    if (nowMonoMs >= item.activatesAtMonoMs) {
      const parsed = JSON.parse(item.newValueJson);
      if (item.key === 'guardedPackages' && Array.isArray(parsed)) {
        nextConfig = { ...nextConfig, guardedPackages: sanitizeGuardedPackages(parsed) };
      } else {
        nextConfig = { ...nextConfig, [item.key]: parsed };
      }
      promotedCount += 1;
    } else {
      remaining.push(item);
    }
  }

  return { config: nextConfig, pendingRelaxations: remaining, promotedCount };
}

export function cancelPendingRelaxation(
  pendingRelaxations: PendingRelaxation[],
  key: string
): PendingRelaxation[] {
  return pendingRelaxations.filter((item) => item.key !== key);
}

/**
 * Computes a deterministic SHA-256 integrity tag over critical state fields
 * so external modification of serialized storage can be detected.
 */
export function computeStateIntegrityTag(snapshot: Omit<GuardPersistedSnapshot, 'integrityTag'>): string {
  const canonical = JSON.stringify({
    v: 1,
    baseQuota: snapshot.config.baseQuotaSeconds,
    cooldown: snapshot.config.cooldownSeconds,
    guarded: [...snapshot.config.guardedPackages].sort(),
    dayKey: snapshot.runtime.dayKey,
    cooldownUntil: snapshot.runtime.cooldownUntilMonoMs,
    bursts: snapshot.runtime.overtimeBurstsUsedToday,
    exceptions: Object.keys(snapshot.exceptions)
      .sort()
      .map((k) => [k, snapshot.exceptions[k]?.activatedAtMonoMs]),
    vacation: snapshot.upcomingVacation
      ? [
          snapshot.upcomingVacation.id,
          snapshot.upcomingVacation.startWallTimeMs,
          snapshot.upcomingVacation.endWallTimeMs,
          snapshot.upcomingVacation.cancelled,
        ]
      : null,
    pending: snapshot.pendingRelaxations.map((p) => [p.key, p.activatesAtMonoMs]).sort(),
  });
  return sha256Hex(canonical);
}

export function verifyStateIntegrityTag(snapshot: GuardPersistedSnapshot): boolean {
  if (!snapshot.integrityTag) return false;
  const { integrityTag, ...rest } = snapshot;
  return computeStateIntegrityTag(rest) === integrityTag;
}

import { assertCanGuardOrHide } from './safetyAllowlist';
import type { ExceptionRecord, GuardRulesConfig } from './types';

export function getExceptionLockoutRemainingSeconds(
  record: ExceptionRecord | undefined,
  config: GuardRulesConfig,
  nowMonoMs: number
): number {
  if (!record) return 0;
  const unlockAtMonoMs = record.activatedAtMonoMs + config.exceptionLockoutSeconds * 1000;
  return Math.max(0, Math.ceil((unlockAtMonoMs - nowMonoMs) / 1000));
}

export function isExceptionEligible(
  exceptions: Record<string, ExceptionRecord>,
  packageName: string,
  config: GuardRulesConfig,
  nowMonoMs: number
): boolean {
  return getExceptionLockoutRemainingSeconds(exceptions[packageName], config, nowMonoMs) === 0;
}

export function isExceptionActiveForPackage(
  exceptions: Record<string, ExceptionRecord>,
  packageName: string,
  nowMonoMs: number
): boolean {
  const record = exceptions[packageName];
  if (!record) return false;
  return record.remainingActiveSeconds > 0 && nowMonoMs < record.expiresAtWindowMonoMs;
}

export function activateEmergencyException(params: {
  exceptions: Record<string, ExceptionRecord>;
  packageName: string;
  reason: string;
  config: GuardRulesConfig;
  nowMonoMs: number;
}): { ok: true; exceptions: Record<string, ExceptionRecord>; record: ExceptionRecord } | { ok: false; error: string } {
  const { exceptions, packageName, reason, config, nowMonoMs } = params;
  assertCanGuardOrHide(packageName, 'guard');

  const trimmedReason = reason.trim();
  if (trimmedReason.length < 3) {
    return { ok: false, error: 'Please provide an urgent reason before unlocking.' };
  }

  const remainingLock = getExceptionLockoutRemainingSeconds(
    exceptions[packageName],
    config,
    nowMonoMs
  );
  if (remainingLock > 0) {
    return { ok: false, error: `Exception locked for this app (${remainingLock}s remaining).` };
  }

  const record: ExceptionRecord = {
    packageName,
    activatedAtMonoMs: nowMonoMs,
    expiresAtWindowMonoMs: nowMonoMs + config.exceptionMaxWindowSeconds * 1000,
    remainingActiveSeconds: config.exceptionDurationSeconds,
    reason: trimmedReason.slice(0, 120),
  };

  return {
    ok: true,
    record,
    exceptions: {
      ...exceptions,
      [packageName]: record,
    },
  };
}

export function tickEmergencyException(params: {
  exceptions: Record<string, ExceptionRecord>;
  packageName: string;
  elapsedSeconds: number;
  nowMonoMs: number;
}): { exceptions: Record<string, ExceptionRecord>; expired: boolean } {
  const { exceptions, packageName, elapsedSeconds, nowMonoMs } = params;
  const record = exceptions[packageName];
  if (!record) return { exceptions, expired: false };

  if (nowMonoMs >= record.expiresAtWindowMonoMs) {
    if (record.remainingActiveSeconds === 0) {
      return { exceptions, expired: false };
    }
    return {
      expired: true,
      exceptions: {
        ...exceptions,
        [packageName]: { ...record, remainingActiveSeconds: 0 },
      },
    };
  }

  const nextRemaining = Math.max(0, record.remainingActiveSeconds - Math.max(0, elapsedSeconds));
  return {
    expired: record.remainingActiveSeconds > 0 && nextRemaining === 0,
    exceptions: {
      ...exceptions,
      [packageName]: { ...record, remainingActiveSeconds: nextRemaining },
    },
  };
}

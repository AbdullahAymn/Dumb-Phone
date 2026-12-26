import { MAX_VACATION_FUTURE_DAYS, MIN_VACATION_HOURS } from './constants';
import type { GuardRulesConfig, VacationBreak } from './types';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export interface VacationValidationResult {
  valid: boolean;
  error?: string;
}

export function validateVacationBooking(params: {
  nowWallMs: number;
  startWallTimeMs: number;
  durationHours: number;
  config: GuardRulesConfig;
  existingUpcoming: VacationBreak | null;
  lastCompletedEndWallMs: number | null;
}): VacationValidationResult {
  const {
    nowWallMs,
    startWallTimeMs,
    durationHours,
    config,
    existingUpcoming,
    lastCompletedEndWallMs,
  } = params;

  if (existingUpcoming && !existingUpcoming.cancelled && existingUpcoming.endWallTimeMs > nowWallMs) {
    return {
      valid: false,
      error: 'Only one upcoming or active scheduled break is allowed at a time.',
    };
  }

  const minLeadMs = config.minVacationLeadHours * HOUR_MS;
  if (startWallTimeMs < nowWallMs + minLeadMs) {
    return {
      valid: false,
      error: `Break must be scheduled at least ${config.minVacationLeadHours}h in advance.`,
    };
  }

  if (startWallTimeMs > nowWallMs + MAX_VACATION_FUTURE_DAYS * DAY_MS) {
    return {
      valid: false,
      error: `Break cannot be scheduled more than ${MAX_VACATION_FUTURE_DAYS} days ahead.`,
    };
  }

  if (durationHours < MIN_VACATION_HOURS || durationHours > config.maxVacationHours) {
    return {
      valid: false,
      error: `Duration must be between ${MIN_VACATION_HOURS}h and ${config.maxVacationHours}h (${Math.round(config.maxVacationHours / 24)} days).`,
    };
  }

  if (lastCompletedEndWallMs !== null) {
    const minNextStartMs = lastCompletedEndWallMs + config.vacationGapDays * DAY_MS;
    if (startWallTimeMs < minNextStartStart(minNextStartMs)) {
      return {
        valid: false,
        error: `A ${config.vacationGapDays}-day gap is required after your previous break ended.`,
      };
    }
  }

  return { valid: true };
}

function minNextStartStart(ts: number): number {
  return ts;
}

export function scheduleVacationBreak(params: {
  id: string;
  nowWallMs: number;
  nowMonoMs: number;
  startWallTimeMs: number;
  durationHours: number;
  config: GuardRulesConfig;
  existingUpcoming: VacationBreak | null;
  lastCompletedEndWallMs: number | null;
}): { ok: true; vacation: VacationBreak } | { ok: false; error: string } {
  const check = validateVacationBooking(params);
  if (!check.valid) {
    return { ok: false, error: check.error ?? 'Invalid break booking.' };
  }

  return {
    ok: true,
    vacation: {
      id: params.id,
      bookedAtMonoMs: params.nowMonoMs,
      startWallTimeMs: params.startWallTimeMs,
      endWallTimeMs: params.startWallTimeMs + params.durationHours * HOUR_MS,
      durationHours: params.durationHours,
      cancelled: false,
    },
  };
}

export function isVacationActiveNow(
  vacation: VacationBreak | null,
  nowWallMs: number
): boolean {
  if (!vacation || vacation.cancelled) return false;
  return nowWallMs >= vacation.startWallTimeMs && nowWallMs < vacation.endWallTimeMs;
}

/**
 * Asymmetric mutation rules:
 * - Shorten duration: allowed immediately (0s delay).
 * - Push start time later: allowed immediately.
 * - Cancel: allowed immediately.
 * - Move start earlier / extend duration: ALWAYS rejected.
 */
export function mutateVacationBreak(params: {
  vacation: VacationBreak;
  newStartWallTimeMs?: number;
  newDurationHours?: number;
}): { ok: true; vacation: VacationBreak } | { ok: false; error: string } {
  const { vacation, newStartWallTimeMs, newDurationHours } = params;
  if (vacation.cancelled) {
    return { ok: false, error: 'Cannot modify a cancelled break.' };
  }

  const nextStart = newStartWallTimeMs ?? vacation.startWallTimeMs;
  const nextDuration = newDurationHours ?? vacation.durationHours;

  if (nextStart < vacation.startWallTimeMs) {
    return {
      ok: false,
      error: 'Cannot pull a scheduled break earlier. Cancel and book a new 48h+ break instead.',
    };
  }
  if (nextDuration > vacation.durationHours) {
    return {
      ok: false,
      error: 'Cannot extend an existing break. Cancel and book a new break satisfying 48h lead time.',
    };
  }
  if (nextDuration < MIN_VACATION_HOURS) {
    return { ok: false, error: `Minimum break duration is ${MIN_VACATION_HOURS}h.` };
  }

  return {
    ok: true,
    vacation: {
      ...vacation,
      startWallTimeMs: nextStart,
      durationHours: nextDuration,
      endWallTimeMs: nextStart + nextDuration * HOUR_MS,
    },
  };
}

export function cancelVacationBreak(vacation: VacationBreak): VacationBreak {
  return { ...vacation, cancelled: true };
}

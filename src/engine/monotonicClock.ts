import { CLOCK_REBOOT_MAX_JUMP_MS } from './constants';
import type { ClockAnchor, MonotonicRead } from './types';

export function createClockAnchor(
  wallTimeMs: number,
  elapsedRealtimeMs: number,
  bootCount: number,
  cumulativeElapsedMs: number = elapsedRealtimeMs
): ClockAnchor {
  return {
    wallTimeMs,
    elapsedRealtimeMs,
    bootCount,
    cumulativeElapsedMs: Math.max(0, cumulativeElapsedMs),
  };
}

/**
 * Evaluates authoritative monotonic elapsed time immune to manual wall-clock jumps.
 * - Same boot: uses elapsedRealtime delta ONLY (completely ignores wall-clock changes).
 * - Reboot: checks wall delta against sanity bounds; flags CLOCK_TAMPER_SUSPECTED if negative
 *   or anomalously jumped forward beyond CLOCK_REBOOT_MAX_JUMP_MS.
 */
export function readMonotonicClock(
  anchor: ClockAnchor,
  nowWallTimeMs: number,
  nowElapsedRealtimeMs: number,
  currentBootCount: number
): MonotonicRead {
  if (currentBootCount === anchor.bootCount && nowElapsedRealtimeMs >= anchor.elapsedRealtimeMs) {
    const delta = nowElapsedRealtimeMs - anchor.elapsedRealtimeMs;
    return {
      effectiveCumulativeMs: anchor.cumulativeElapsedMs + delta,
      tamperSuspected: false,
    };
  }

  // Reboot occurred (or elapsedRealtime reset)
  const wallDelta = nowWallTimeMs - anchor.wallTimeMs;
  if (wallDelta < 0) {
    return {
      effectiveCumulativeMs: anchor.cumulativeElapsedMs,
      tamperSuspected: true,
      reason: 'NEGATIVE_WALL_DELTA',
    };
  }
  if (wallDelta > CLOCK_REBOOT_MAX_JUMP_MS) {
    return {
      effectiveCumulativeMs: anchor.cumulativeElapsedMs,
      tamperSuspected: true,
      reason: 'EXCESSIVE_FORWARD_JUMP',
    };
  }

  return {
    effectiveCumulativeMs: anchor.cumulativeElapsedMs + wallDelta,
    tamperSuspected: false,
  };
}

export function advanceClockAnchor(
  anchor: ClockAnchor,
  nowWallTimeMs: number,
  nowElapsedRealtimeMs: number,
  currentBootCount: number
): { anchor: ClockAnchor; tamperSuspected: boolean } {
  const read = readMonotonicClock(anchor, nowWallTimeMs, nowElapsedRealtimeMs, currentBootCount);
  if (read.tamperSuspected) {
    return { anchor, tamperSuspected: true };
  }
  return {
    anchor: {
      wallTimeMs: nowWallTimeMs,
      elapsedRealtimeMs: nowElapsedRealtimeMs,
      bootCount: currentBootCount,
      cumulativeElapsedMs: read.effectiveCumulativeMs,
    },
    tamperSuspected: false,
  };
}

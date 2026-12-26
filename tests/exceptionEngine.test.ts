import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  activateEmergencyException,
  getExceptionLockoutRemainingSeconds,
  isExceptionActiveForPackage,
  isExceptionEligible,
  tickEmergencyException,
} from '../src/engine';

const IG = 'com.instagram.android';
const FB = 'com.facebook.katana';
const T0 = 10_000_000;

describe('exceptionEngine (72h per-app emergency pass)', () => {
  it('unlocks only the selected app for 15m and locks that app for 72h', () => {
    const res = activateEmergencyException({
      exceptions: {},
      packageName: IG,
      reason: 'Work urgent message',
      config: DEFAULT_CONFIG,
      nowMonoMs: T0,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(isExceptionActiveForPackage(res.exceptions, IG, T0 + 1000)).toBe(true);
    expect(isExceptionActiveForPackage(res.exceptions, FB, T0 + 1000)).toBe(false);
    expect(isExceptionEligible(res.exceptions, IG, DEFAULT_CONFIG, T0 + 1000)).toBe(false);
    expect(isExceptionEligible(res.exceptions, FB, DEFAULT_CONFIG, T0 + 1000)).toBe(true);

    // Rejects second unlock on IG at 71h 59m
    const lockAt71h = getExceptionLockoutRemainingSeconds(
      res.exceptions[IG],
      DEFAULT_CONFIG,
      T0 + 259_140_000
    );
    expect(lockAt71h).toBe(60);

    // Allows IG again after full 72h (259,200s)
    expect(isExceptionEligible(res.exceptions, IG, DEFAULT_CONFIG, T0 + 259_200_000)).toBe(true);
  });

  it('requires a reason and enforces the 30m max window cap', () => {
    const noReason = activateEmergencyException({
      exceptions: {},
      packageName: IG,
      reason: ' ',
      config: DEFAULT_CONFIG,
      nowMonoMs: T0,
    });
    expect(noReason.ok).toBe(false);

    const active = activateEmergencyException({
      exceptions: {},
      packageName: IG,
      reason: 'Family',
      config: DEFAULT_CONFIG,
      nowMonoMs: T0,
    });
    expect(active.ok).toBe(true);
    if (!active.ok) return;

    const expired = tickEmergencyException({
      exceptions: active.exceptions,
      packageName: IG,
      elapsedSeconds: 10,
      nowMonoMs: T0 + 1_800_000, // 30m max window passed
    });
    expect(expired.expired).toBe(true);
    expect(isExceptionActiveForPackage(expired.exceptions, IG, T0 + 1_800_000)).toBe(false);
  });

  it('refuses critical system apps', () => {
    expect(() =>
      activateEmergencyException({
        exceptions: {},
        packageName: 'com.android.dialer',
        reason: 'test',
        config: DEFAULT_CONFIG,
        nowMonoMs: T0,
      })
    ).toThrow(/Phone-Safety/);
  });
});

import { describe, expect, it } from 'vitest';
import {
  formatDurationShort,
  formatMMSS,
  getEffectiveDayKey,
  getEffectiveDayStartMs,
  getNextDayResetMs,
} from '../src/engine/dayBoundary';

describe('dayBoundary (04:00 AM reset)', () => {
  it('shifts times before 04:00 AM to previous calendar day', () => {
    const lateNight = new Date(2026, 11, 26, 2, 30, 0).getTime();
    const earlyMorning = new Date(2026, 11, 26, 3, 59, 59).getTime();
    const resetTime = new Date(2026, 11, 26, 4, 0, 0).getTime();

    expect(getEffectiveDayKey(lateNight, 4)).toBe('2026-12-25');
    expect(getEffectiveDayKey(earlyMorning, 4)).toBe('2026-12-25');
    expect(getEffectiveDayKey(resetTime, 4)).toBe('2026-12-26');
  });

  it('prevents midnight double-quota binge by keeping 23:50 and 00:10 on same key', () => {
    const beforeMidnight = new Date(2026, 11, 26, 23, 50, 0).getTime();
    const afterMidnight = new Date(2026, 11, 27, 0, 10, 0).getTime();
    expect(getEffectiveDayKey(beforeMidnight, 4)).toBe(getEffectiveDayKey(afterMidnight, 4));
  });

  it('computes start and next reset boundaries accurately', () => {
    const atNoon = new Date(2026, 11, 26, 12, 0, 0).getTime();
    const start = new Date(getEffectiveDayStartMs(atNoon, 4));
    const next = new Date(getNextDayResetMs(atNoon, 4));
    expect(start.getDate()).toBe(26);
    expect(start.getHours()).toBe(4);
    expect(next.getDate()).toBe(27);
    expect(next.getHours()).toBe(4);
  });

  it('formats durations cleanly', () => {
    expect(formatMMSS(161)).toBe('02:41');
    expect(formatMMSS(-5)).toBe('00:00');
    expect(formatDurationShort(259_200)).toBe('3d 0h');
    expect(formatDurationShort(5400)).toBe('1h 30m');
    expect(formatDurationShort(120)).toBe('2m');
  });
});

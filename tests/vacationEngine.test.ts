import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  cancelVacationBreak,
  isVacationActiveNow,
  mutateVacationBreak,
  scheduleVacationBreak,
} from '../src/engine';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = new Date(2026, 11, 26, 10, 0, 0).getTime();

describe('vacationEngine (48h+ lead time, multi-day max 7 days / 168h)', () => {
  it('blocks breaks with <48h lead time and durations > 7 days (168h)', () => {
    const tooSoon = scheduleVacationBreak({
      id: 'v1',
      nowWallMs: NOW,
      nowMonoMs: NOW,
      startWallTimeMs: NOW + 47 * HOUR,
      durationHours: 24,
      config: DEFAULT_CONFIG,
      existingUpcoming: null,
      lastCompletedEndWallMs: null,
    });
    expect(tooSoon.ok).toBe(false);

    const tooLong = scheduleVacationBreak({
      id: 'v2',
      nowWallMs: NOW,
      nowMonoMs: NOW,
      startWallTimeMs: NOW + 48 * HOUR,
      durationHours: 169, // > 7 days
      config: DEFAULT_CONFIG,
      existingUpcoming: null,
      lastCompletedEndWallMs: null,
    });
    expect(tooLong.ok).toBe(false);
  });

  it('allows multi-day breaks up to exactly 7 days (168h) and enforces 7-day gap', () => {
    const booked = scheduleVacationBreak({
      id: 'v-7d',
      nowWallMs: NOW,
      nowMonoMs: NOW,
      startWallTimeMs: NOW + 48 * HOUR,
      durationHours: 168,
      config: DEFAULT_CONFIG,
      existingUpcoming: null,
      lastCompletedEndWallMs: null,
    });
    expect(booked.ok).toBe(true);
    if (!booked.ok) return;

    expect(isVacationActiveNow(booked.vacation, NOW + 47 * HOUR)).toBe(false);
    expect(isVacationActiveNow(booked.vacation, NOW + 48 * HOUR)).toBe(true);
    expect(isVacationActiveNow(booked.vacation, NOW + 48 * HOUR + 167 * HOUR)).toBe(true);
    expect(isVacationActiveNow(booked.vacation, NOW + 48 * HOUR + 168 * HOUR)).toBe(false);

    // Next break 6 days after end -> rejected
    const tooClose = scheduleVacationBreak({
      id: 'v-next',
      nowWallMs: booked.vacation.endWallTimeMs,
      nowMonoMs: booked.vacation.endWallTimeMs,
      startWallTimeMs: booked.vacation.endWallTimeMs + 6 * DAY,
      durationHours: 24,
      config: DEFAULT_CONFIG,
      existingUpcoming: null,
      lastCompletedEndWallMs: booked.vacation.endWallTimeMs,
    });
    expect(tooClose.ok).toBe(false);

    // 7 days after end -> allowed
    const validGap = scheduleVacationBreak({
      id: 'v-next-ok',
      nowWallMs: booked.vacation.endWallTimeMs,
      nowMonoMs: booked.vacation.endWallTimeMs,
      startWallTimeMs: booked.vacation.endWallTimeMs + 7 * DAY,
      durationHours: 72,
      config: DEFAULT_CONFIG,
      existingUpcoming: null,
      lastCompletedEndWallMs: booked.vacation.endWallTimeMs,
    });
    expect(validGap.ok).toBe(true);
  });

  it('supports instant shorten/push-later/cancel, rejects move-earlier and extend', () => {
    const booked = scheduleVacationBreak({
      id: 'v-mut',
      nowWallMs: NOW,
      nowMonoMs: NOW,
      startWallTimeMs: NOW + 72 * HOUR,
      durationHours: 72,
      config: DEFAULT_CONFIG,
      existingUpcoming: null,
      lastCompletedEndWallMs: null,
    });
    expect(booked.ok).toBe(true);
    if (!booked.ok) return;

    const moveEarlier = mutateVacationBreak({
      vacation: booked.vacation,
      newStartWallTimeMs: booked.vacation.startWallTimeMs - HOUR,
    });
    expect(moveEarlier.ok).toBe(false);

    const extend = mutateVacationBreak({
      vacation: booked.vacation,
      newDurationHours: 96,
    });
    expect(extend.ok).toBe(false);

    const shortened = mutateVacationBreak({
      vacation: booked.vacation,
      newDurationHours: 48,
      newStartWallTimeMs: booked.vacation.startWallTimeMs + HOUR,
    });
    expect(shortened.ok).toBe(true);
    if (!shortened.ok) return;
    expect(shortened.vacation.durationHours).toBe(48);

    const cancelled = cancelVacationBreak(shortened.vacation);
    expect(isVacationActiveNow(cancelled, cancelled.startWallTimeMs + HOUR)).toBe(false);
  });
});

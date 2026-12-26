import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  completeGateAndStartSession,
  createInitialRuntimeState,
  ensureCurrentDay,
  evaluateSocialAccess,
  getGuardQuotaState,
  getOvertimeGateDelaySeconds,
  pauseActiveSession,
  tickActiveSession,
} from '../src/engine';

const IG = 'com.instagram.android';
const FB = 'com.facebook.katana';
const T0_WALL = new Date(2026, 11, 26, 10, 0, 0).getTime();
const T0_MONO = 1_000_000;

describe('quotaStateMachine', () => {
  it('shares 15m base quota across guarded apps and enforces boredom flip', () => {
    const runtime = createInitialRuntimeState(DEFAULT_CONFIG, T0_WALL);
    const gate = evaluateSocialAccess({
      packageName: IG,
      runtime,
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
      isVacationActive: false,
      isExceptionActiveForPkg: false,
    });
    expect(gate.action).toBe('SHOW_GATE_BASE');
    expect(gate.gateSeconds).toBe(5);

    const boredomBlocked = completeGateAndStartSession({
      packageName: IG,
      intent: 'boredom',
      mode: 'base',
      runtime,
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(boredomBlocked.opened).toBe(false);
    expect(boredomBlocked.reason).toBe('BOREDOM_CANCELLED');

    const started = completeGateAndStartSession({
      packageName: IG,
      intent: 'message',
      mode: 'base',
      runtime,
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(started.opened).toBe(true);
    expect(started.runtime.activeSession?.remainingSeconds).toBe(900);

    // Pause when screen off (no wasted seconds)
    const ignoredTick = tickActiveSession({
      runtime: started.runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 300,
      isScreenInteractive: false,
      isKeyguardLocked: false,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 300_000,
      nowMonoMs: T0_MONO + 300_000,
    });
    expect(ignoredTick.runtime.activeSession?.remainingSeconds).toBe(900);

    // Drain 500s on IG, pause, verify FB sees remaining 400s
    const mid = tickActiveSession({
      runtime: started.runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 500,
      isScreenInteractive: true,
      isKeyguardLocked: false,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 500_000,
      nowMonoMs: T0_MONO + 500_000,
    });
    const paused = pauseActiveSession(mid.runtime);
    expect(paused.baseQuotaRemainingSeconds).toBe(400);

    const fbStart = completeGateAndStartSession({
      packageName: FB,
      intent: 'work',
      mode: 'base',
      runtime: paused,
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL + 510_000,
      nowMonoMs: T0_MONO + 510_000,
    });
    expect(fbStart.runtime.activeSession?.remainingSeconds).toBe(400);
  });

  it('triggers HARD_CLOSE -> 20m cooldown -> +3m overtime -> fresh 20m cooldown -> exhausted', () => {
    let runtime = completeGateAndStartSession({
      packageName: IG,
      intent: 'work',
      mode: 'base',
      runtime: createInitialRuntimeState(DEFAULT_CONFIG, T0_WALL),
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    }).runtime;

    const drained = tickActiveSession({
      runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 900,
      isScreenInteractive: true,
      isKeyguardLocked: false,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 900_000,
      nowMonoMs: T0_MONO + 900_000,
    });
    expect(drained.hardClosed).toBe(true);
    runtime = drained.runtime;
    expect(getGuardQuotaState(runtime, DEFAULT_CONFIG, T0_MONO + 900_000)).toBe('MANDATORY_COOLDOWN');

    // Sibling app FB also locked during cooldown
    const fbLock = evaluateSocialAccess({
      packageName: FB,
      runtime,
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL + 1_000_000,
      nowMonoMs: T0_MONO + 1_000_000,
      isVacationActive: false,
      isExceptionActiveForPkg: false,
    });
    expect(fbLock.action).toBe('SHOW_LOCK_COOLDOWN');

    // Advance 20m -> overtime bursts #1, #2, #3
    let cursor = T0_MONO + 900_000;
    for (let burst = 1; burst <= 3; burst += 1) {
      cursor += 1_200_000; // 20m cooldown elapsed
      expect(getGuardQuotaState(runtime, DEFAULT_CONFIG, cursor)).toBe('OVERTIME_READY');

      const ot = completeGateAndStartSession({
        packageName: IG,
        intent: 'message',
        mode: 'overtime',
        runtime,
        config: DEFAULT_CONFIG,
        nowWallMs: T0_WALL + (cursor - T0_MONO),
        nowMonoMs: cursor,
      });
      expect(ot.opened).toBe(true);
      expect(ot.runtime.activeSession?.remainingSeconds).toBe(180);

      cursor += 180_000;
      const done = tickActiveSession({
        runtime: ot.runtime,
        config: DEFAULT_CONFIG,
        elapsedSeconds: 180,
        isScreenInteractive: true,
        isKeyguardLocked: false,
        foregroundPackage: IG,
        nowWallMs: T0_WALL + (cursor - T0_MONO),
        nowMonoMs: cursor,
      });
      expect(done.hardClosed).toBe(true);
      runtime = done.runtime;
      expect(getGuardQuotaState(runtime, DEFAULT_CONFIG, cursor)).toBe('MANDATORY_COOLDOWN');
    }

    // After 3rd burst's 20m cooldown -> DAILY_EXHAUSTED
    cursor += 1_200_000;
    expect(getGuardQuotaState(runtime, DEFAULT_CONFIG, cursor)).toBe('DAILY_EXHAUSTED');

    // Carry-over rule: cooldown still active across 04:00 AM completes normally
    const pre4am = new Date(2026, 11, 27, 3, 55, 0).getTime();
    const post4am = new Date(2026, 11, 27, 4, 5, 0).getTime();
    const carryRuntime = {
      ...createInitialRuntimeState(DEFAULT_CONFIG, pre4am),
      cooldownUntilMonoMs: T0_MONO + 1_200_000,
    };
    const rolled = ensureCurrentDay(carryRuntime, DEFAULT_CONFIG, post4am, T0_MONO + 600_000);
    expect(rolled.cooldownUntilMonoMs).toBe(T0_MONO + 1_200_000);
    expect(rolled.baseQuotaRemainingSeconds).toBe(900);
  });

  it('escalates overtime gate delay 10s -> 20s -> 30s in uncapped mode', () => {
    const uncapped = { ...DEFAULT_CONFIG, overtimeUncapped: true };
    const base = createInitialRuntimeState(uncapped, T0_WALL);
    expect(getOvertimeGateDelaySeconds({ ...base, overtimeBurstsUsedToday: 0 }, uncapped)).toBe(10);
    expect(getOvertimeGateDelaySeconds({ ...base, overtimeBurstsUsedToday: 1 }, uncapped)).toBe(20);
    expect(getOvertimeGateDelaySeconds({ ...base, overtimeBurstsUsedToday: 2 }, uncapped)).toBe(30);
    expect(getOvertimeGateDelaySeconds({ ...base, overtimeBurstsUsedToday: 9 }, uncapped)).toBe(30);
  });
});

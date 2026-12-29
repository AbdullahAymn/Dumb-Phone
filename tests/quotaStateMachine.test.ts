import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  completeGateAndStartSession,
  createInitialRuntimeState,
  ensureCurrentDay,
  evaluateSocialAccess,
  getAppRemainingSummary,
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

  it('formats per-app remaining time summaries for guarded, cooldown, exception, exhausted, and non-guarded apps', () => {
    const baseRuntime = createInitialRuntimeState(DEFAULT_CONFIG, T0_WALL);

    const guardedBase = getAppRemainingSummary({
      packageName: IG,
      runtime: { ...baseRuntime, baseQuotaRemainingSeconds: 615 },
      config: DEFAULT_CONFIG,
      exceptions: {},
      upcomingVacation: null,
      appUsageToday: [{ packageName: IG, label: 'Instagram', usedSeconds: 285 }],
      screenTimeMinutes: 30,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(guardedBase.isGuarded).toBe(true);
    expect(guardedBase.remainingText).toBe('10:15 left');
    expect(guardedBase.usedTodaySeconds).toBe(285);

    const excSummary = getAppRemainingSummary({
      packageName: IG,
      runtime: { ...baseRuntime, cooldownUntilMonoMs: T0_MONO + 600_000 },
      config: DEFAULT_CONFIG,
      exceptions: {
        [IG]: {
          packageName: IG,
          activatedAtMonoMs: T0_MONO,
          expiresAtWindowMonoMs: T0_MONO + 1_800_000,
          remainingActiveSeconds: 860,
          reason: 'Work urgent',
        },
      },
      upcomingVacation: null,
      appUsageToday: [],
      screenTimeMinutes: 30,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(excSummary.remainingText).toBe('14:20 exc left');
    expect(excSummary.tone).toBe('amber');

    const cooldownSummary = getAppRemainingSummary({
      packageName: IG,
      runtime: { ...baseRuntime, cooldownUntilMonoMs: T0_MONO + 600_000 },
      config: DEFAULT_CONFIG,
      exceptions: {},
      upcomingVacation: null,
      appUsageToday: [],
      screenTimeMinutes: 30,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(cooldownSummary.isLocked).toBe(true);
    expect(cooldownSummary.remainingText).toBe('Locked · 10:00');
    expect(cooldownSummary.tone).toBe('critical');

    const exhaustedSummary = getAppRemainingSummary({
      packageName: IG,
      runtime: {
        ...baseRuntime,
        baseQuotaRemainingSeconds: 0,
        overtimeBurstsUsedToday: DEFAULT_CONFIG.maxOvertimeBursts,
      },
      config: DEFAULT_CONFIG,
      exceptions: {},
      upcomingVacation: null,
      appUsageToday: [],
      screenTimeMinutes: 30,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(exhaustedSummary.remainingText).toBe('00:00 left');
    expect(exhaustedSummary.tone).toBe('critical');

    const nonGuardedSummary = getAppRemainingSummary({
      packageName: 'com.whatsapp',
      runtime: baseRuntime,
      config: DEFAULT_CONFIG,
      exceptions: {},
      upcomingVacation: null,
      appUsageToday: [{ packageName: 'com.whatsapp', label: 'WhatsApp', usedSeconds: 1800 }],
      screenTimeMinutes: 30,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(nonGuardedSummary.isGuarded).toBe(false);
    expect(nonGuardedSummary.isLocked).toBe(false);
    expect(nonGuardedSummary.tone).toBe('normal');
    expect(nonGuardedSummary.remainingText).toBe('30m used');
  });

  it('keeps non-guarded Home Screen work apps unrestricted during cooldown, exhaustion, and over daily limit', () => {
    const exhaustedRuntime = {
      ...createInitialRuntimeState(DEFAULT_CONFIG, T0_WALL),
      baseQuotaRemainingSeconds: 0,
      overtimeBurstsUsedToday: DEFAULT_CONFIG.maxOvertimeBursts,
      cooldownUntilMonoMs: T0_MONO + 900_000,
    };

    const access = evaluateSocialAccess({
      packageName: 'com.microsoft.teams',
      runtime: exhaustedRuntime,
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
      isVacationActive: false,
      isExceptionActiveForPkg: false,
    });
    expect(access.allowed).toBe(true);
    expect(access.action).toBe('ALLOW_UNRESTRICTED');

    const summaryUsed = getAppRemainingSummary({
      packageName: 'com.microsoft.teams',
      runtime: exhaustedRuntime,
      config: DEFAULT_CONFIG,
      exceptions: {},
      upcomingVacation: null,
      appUsageToday: [{ packageName: 'com.microsoft.teams', label: 'Teams', usedSeconds: 720 }],
      screenTimeMinutes: DEFAULT_CONFIG.dailyScreenWarningMinutes + 45,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(summaryUsed.isGuarded).toBe(false);
    expect(summaryUsed.isLocked).toBe(false);
    expect(summaryUsed.tone).toBe('normal');
    expect(summaryUsed.remainingText).toBe('12m used');

    const summaryUnused = getAppRemainingSummary({
      packageName: 'com.slack',
      runtime: exhaustedRuntime,
      config: DEFAULT_CONFIG,
      exceptions: {},
      upcomingVacation: null,
      appUsageToday: [],
      screenTimeMinutes: DEFAULT_CONFIG.dailyScreenWarningMinutes + 45,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(summaryUnused.isLocked).toBe(false);
    expect(summaryUnused.tone).toBe('normal');
    expect(summaryUnused.remainingText).toBe('Open');
  });

  it('pauses while phone/keyguard is locked and resumes counting on unlock directly into the same social app', () => {
    const started = completeGateAndStartSession({
      packageName: IG,
      intent: 'message',
      mode: 'base',
      runtime: createInitialRuntimeState(DEFAULT_CONFIG, T0_WALL),
      config: DEFAULT_CONFIG,
      nowWallMs: T0_WALL,
      nowMonoMs: T0_MONO,
    });
    expect(started.opened).toBe(true);

    // 1. User uses Instagram for 120s -> 780s remaining
    const usedBeforeLock = tickActiveSession({
      runtime: started.runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 120,
      isScreenInteractive: true,
      isKeyguardLocked: false,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 120_000,
      nowMonoMs: T0_MONO + 120_000,
    });
    expect(usedBeforeLock.hardClosed).toBe(false);
    expect(usedBeforeLock.runtime.activeSession?.remainingSeconds).toBe(780);

    // 2. Screen turns off / keyguard locks for 600s -> 0s deducted
    const whileScreenOff = tickActiveSession({
      runtime: usedBeforeLock.runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 600,
      isScreenInteractive: false,
      isKeyguardLocked: true,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 720_000,
      nowMonoMs: T0_MONO + 720_000,
    });
    expect(whileScreenOff.runtime.activeSession?.remainingSeconds).toBe(780);

    // 3. Screen wakes with keyguard still locked for 5s -> still 0s deducted
    const whileKeyguardLocked = tickActiveSession({
      runtime: whileScreenOff.runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 5,
      isScreenInteractive: true,
      isKeyguardLocked: true,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 725_000,
      nowMonoMs: T0_MONO + 725_000,
    });
    expect(whileKeyguardLocked.runtime.activeSession?.remainingSeconds).toBe(780);

    // 4. User unlocks directly back onto Instagram -> resumes from 780s and drains cleanly to cooldown
    const resumed = tickActiveSession({
      runtime: whileKeyguardLocked.runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 180,
      isScreenInteractive: true,
      isKeyguardLocked: false,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 905_000,
      nowMonoMs: T0_MONO + 905_000,
    });
    expect(resumed.hardClosed).toBe(false);
    expect(resumed.runtime.activeSession?.remainingSeconds).toBe(600);

    const finished = tickActiveSession({
      runtime: resumed.runtime,
      config: DEFAULT_CONFIG,
      elapsedSeconds: 600,
      isScreenInteractive: true,
      isKeyguardLocked: false,
      foregroundPackage: IG,
      nowWallMs: T0_WALL + 1_505_000,
      nowMonoMs: T0_MONO + 1_505_000,
    });
    expect(finished.hardClosed).toBe(true);
    expect(
      getGuardQuotaState(finished.runtime, DEFAULT_CONFIG, T0_MONO + 1_505_000)
    ).toBe('MANDATORY_COOLDOWN');
  });
});

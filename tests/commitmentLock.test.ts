import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  applyOrQueueRuleChange,
  cancelPendingRelaxation,
  computeStateIntegrityTag,
  createClockAnchor,
  createInitialRuntimeState,
  promoteMatureRelaxations,
  sha256Hex,
  verifyStateIntegrityTag,
} from '../src/engine';

const T0 = 5_000_000;

describe('commitmentLock & SHA-256 parity', () => {
  it('matches Node crypto SHA-256 byte-for-byte', () => {
    const sample = 'dumb-phone-integrity-check-v1:12345';
    const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
    expect(sha256Hex(sample)).toBe(expected);
  });

  it('applies stricter edits in 0s and queues looser edits for 24h', () => {
    const tightened = applyOrQueueRuleChange({
      config: DEFAULT_CONFIG,
      pendingRelaxations: [],
      key: 'baseQuotaSeconds',
      newValue: 600,
      nowMonoMs: T0,
    });
    expect(tightened.direction).toBe('TIGHTEN');
    expect(tightened.appliedImmediately).toBe(true);
    expect(tightened.config.baseQuotaSeconds).toBe(600);

    const relaxed = applyOrQueueRuleChange({
      config: tightened.config,
      pendingRelaxations: [],
      key: 'baseQuotaSeconds',
      newValue: 1800,
      nowMonoMs: T0,
    });
    expect(relaxed.direction).toBe('RELAX');
    expect(relaxed.appliedImmediately).toBe(false);
    expect(relaxed.config.baseQuotaSeconds).toBe(600); // unchanged until 24h
    expect(relaxed.pendingRelaxations).toHaveLength(1);

    // Still pending at 23h 59m
    const before = promoteMatureRelaxations(
      relaxed.config,
      relaxed.pendingRelaxations,
      T0 + DEFAULT_CONFIG.relaxationDelayMs - 1000
    );
    expect(before.promotedCount).toBe(0);
    expect(before.config.baseQuotaSeconds).toBe(600);

    // Promotes at 24h
    const after = promoteMatureRelaxations(
      relaxed.config,
      relaxed.pendingRelaxations,
      T0 + DEFAULT_CONFIG.relaxationDelayMs
    );
    expect(after.promotedCount).toBe(1);
    expect(after.config.baseQuotaSeconds).toBe(1800);

    // Cancel works in 1 step
    expect(cancelPendingRelaxation(relaxed.pendingRelaxations, 'baseQuotaSeconds')).toHaveLength(0);
  });

  it('detects tampering via integrity tag', () => {
    const base = {
      config: DEFAULT_CONFIG,
      runtime: createInitialRuntimeState(DEFAULT_CONFIG, T0),
      exceptions: {},
      upcomingVacation: null,
      lastCompletedVacationEndWallMs: null,
      pendingRelaxations: [],
      clockAnchor: createClockAnchor(T0, T0, 1, T0),
      clockTamperSuspected: false,
    };
    const signed = { ...base, integrityTag: computeStateIntegrityTag(base) };
    expect(verifyStateIntegrityTag(signed)).toBe(true);

    const tampered = { ...signed, config: { ...signed.config, baseQuotaSeconds: 99999 } };
    expect(verifyStateIntegrityTag(tampered)).toBe(false);

    // Background runtime countdown/cooldown mutations must keep config integrity tag valid
    const runtimeUpdated = {
      ...signed,
      runtime: {
        ...signed.runtime,
        baseQuotaRemainingSeconds: 412,
        cooldownUntilMonoMs: T0 + 1_200_000,
        overtimeBurstsUsedToday: 1,
      },
    };
    expect(verifyStateIntegrityTag(runtimeUpdated)).toBe(true);
  });

  it('toggles notificationShieldEnabled ON and OFF immediately (no 24h wait)', () => {
    const off = applyOrQueueRuleChange({
      config: DEFAULT_CONFIG,
      pendingRelaxations: [],
      key: 'notificationShieldEnabled',
      newValue: false,
      nowMonoMs: T0,
    });
    expect(off.appliedImmediately).toBe(true);
    expect(off.config.notificationShieldEnabled).toBe(false);
    expect(off.pendingRelaxations).toHaveLength(0);

    const on = applyOrQueueRuleChange({
      config: off.config,
      pendingRelaxations: [],
      key: 'notificationShieldEnabled',
      newValue: true,
      nowMonoMs: T0 + 1000,
    });
    expect(on.appliedImmediately).toBe(true);
    expect(on.config.notificationShieldEnabled).toBe(true);
    expect(on.pendingRelaxations).toHaveLength(0);
  });
});

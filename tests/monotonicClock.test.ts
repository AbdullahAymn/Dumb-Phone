import { describe, expect, it } from 'vitest';
import { advanceClockAnchor, createClockAnchor, readMonotonicClock } from '../src/engine';

describe('monotonicClock (anti-tamper protection)', () => {
  it('ignores manual forward wall-clock jumps within the same boot', () => {
    const anchor = createClockAnchor(1_000_000, 50_000, 10, 50_000);
    // User sets phone clock +3 days ahead, only 5s actually elapsed since boot
    const read = readMonotonicClock(anchor, 1_000_000 + 3 * 86_400_000, 55_000, 10);
    expect(read.tamperSuspected).toBe(false);
    expect(read.effectiveCumulativeMs).toBe(55_000);
  });

  it('flags negative or excessive forward jumps across reboot', () => {
    const anchor = createClockAnchor(10_000_000, 50_000, 10, 50_000);
    const back = readMonotonicClock(anchor, 9_000_000, 1_000, 11);
    expect(back.tamperSuspected).toBe(true);
    expect(back.reason).toBe('NEGATIVE_WALL_DELTA');

    const forward = readMonotonicClock(anchor, 10_000_000 + 8 * 86_400_000, 1_000, 11);
    expect(forward.tamperSuspected).toBe(true);
    expect(forward.reason).toBe('EXCESSIVE_FORWARD_JUMP');

    // Valid reboot (+10 minutes)
    const valid = advanceClockAnchor(anchor, 10_600_000, 5_000, 11);
    expect(valid.tamperSuspected).toBe(false);
    expect(valid.anchor.cumulativeElapsedMs).toBe(650_000);
    expect(valid.anchor.bootCount).toBe(11);
  });
});

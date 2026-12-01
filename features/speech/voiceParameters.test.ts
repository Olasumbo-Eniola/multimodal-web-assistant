import { describe, expect, it } from 'vitest';
import {
  multiplierToRatePercent,
  pitchPercentToUtterancePitch,
  ratePercentToMultiplier,
  volumePercentToUtteranceVolume,
} from './voiceParameters';

describe('rate mapping', () => {
  it('maps 0 / 50 / 100 percent to 0.25x / 1x / 4x', () => {
    expect(ratePercentToMultiplier(0)).toBeCloseTo(0.25);
    expect(ratePercentToMultiplier(50)).toBeCloseTo(1);
    expect(ratePercentToMultiplier(100)).toBeCloseTo(4);
  });

  it('round-trips between percent and multiplier', () => {
    for (const percent of [0, 15, 50, 85, 100]) {
      expect(multiplierToRatePercent(ratePercentToMultiplier(percent))).toBeCloseTo(
        percent,
      );
    }
  });
});

describe('pitch and volume mapping', () => {
  it('maps pitch 50 to the natural pitch of 1', () => {
    expect(pitchPercentToUtterancePitch(50)).toBe(1);
    expect(pitchPercentToUtterancePitch(100)).toBe(2);
  });

  it('maps volume percent to 0–1', () => {
    expect(volumePercentToUtteranceVolume(0)).toBe(0);
    expect(volumePercentToUtteranceVolume(100)).toBe(1);
  });
});

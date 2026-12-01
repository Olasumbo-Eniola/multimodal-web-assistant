import { describe, expect, it } from 'vitest';
import {
  adjustSetting,
  clampSetting,
  NUMERIC_SETTINGS,
  sanitizeSettingsPatch,
} from './schema';

describe('clampSetting', () => {
  it('keeps values inside the setting range', () => {
    expect(clampSetting('speechRate', 150)).toBe(100);
    expect(clampSetting('speechRate', -20)).toBe(0);
  });

  it('snaps values to the control step', () => {
    expect(clampSetting('speechRate', 52)).toBe(50);
    expect(clampSetting('speechRate', 53)).toBe(55);
    expect(clampSetting('sentencePauseMs', 349)).toBe(300);
  });

  it('falls back to the default for non-finite values', () => {
    expect(clampSetting('speechVolume', Number.NaN)).toBe(
      NUMERIC_SETTINGS.speechVolume.defaultValue,
    );
    expect(clampSetting('speechVolume', Infinity)).toBe(
      NUMERIC_SETTINGS.speechVolume.defaultValue,
    );
  });
});

describe('adjustSetting', () => {
  it('moves by the conversational adjustment step', () => {
    expect(adjustSetting('speechRate', 50, 'increase')).toBe(60);
    expect(adjustSetting('speechRate', 50, 'decrease')).toBe(40);
  });

  it('never leaves the range', () => {
    expect(adjustSetting('speechVolume', 100, 'increase')).toBe(100);
    expect(adjustSetting('speechVolume', 0, 'decrease')).toBe(0);
  });

  it('resets to the default', () => {
    expect(adjustSetting('sentencePauseMs', 1800, 'reset')).toBe(
      NUMERIC_SETTINGS.sentencePauseMs.defaultValue,
    );
  });
});

describe('sanitizeSettingsPatch', () => {
  it('clamps numeric values and leaves other keys untouched', () => {
    expect(
      sanitizeSettingsPatch({
        autoReadResponses: true,
        speechPitch: 999,
        voiceURI: 'voice-1',
      }),
    ).toEqual({ autoReadResponses: true, speechPitch: 100, voiceURI: 'voice-1' });
  });

  it('does not add keys that were not in the patch', () => {
    expect(sanitizeSettingsPatch({})).toEqual({});
  });
});

import type {
  AssistantSettings,
  AssistantSettingsPatch,
  NumericSettingKey,
  SettingAdjustmentDirection,
  SpeechSettings,
} from './types';

/**
 * Single source of truth for every numeric setting. Validation of stored
 * values, the settings page controls, and conversational adjustments all read
 * from here, so a range only ever needs changing in one place.
 */
export interface NumericSettingDefinition {
  key: NumericSettingKey;
  label: string;
  min: number;
  max: number;
  /** Step used by the on-page control (arrow keys). */
  step: number;
  /** Step used by conversational commands such as "speak faster". */
  adjustmentStep: number;
  defaultValue: number;
  /** Short visible value, e.g. "50%". */
  formatValue: (value: number) => string;
  /** Spoken value for `aria-valuetext` and confirmations, e.g. "50 percent". */
  formatValueText: (value: number) => string;
  minLabel?: string;
  maxLabel?: string;
}

const formatPercent = (value: number) => `${value}%`;
const formatPercentText = (value: number) => `${value} percent`;

export const NUMERIC_SETTINGS: Record<NumericSettingKey, NumericSettingDefinition> =
  {
    speechRate: {
      key: 'speechRate',
      label: 'Rate',
      min: 0,
      max: 100,
      step: 5,
      adjustmentStep: 10,
      defaultValue: 50,
      formatValue: formatPercent,
      formatValueText: formatPercentText,
      minLabel: 'Slower',
      maxLabel: 'Faster',
    },
    speechPitch: {
      key: 'speechPitch',
      label: 'Pitch',
      min: 0,
      max: 100,
      step: 5,
      adjustmentStep: 10,
      defaultValue: 50,
      formatValue: formatPercent,
      formatValueText: formatPercentText,
      minLabel: 'Lower',
      maxLabel: 'Higher',
    },
    speechVolume: {
      key: 'speechVolume',
      label: 'Speech volume',
      min: 0,
      max: 100,
      step: 5,
      adjustmentStep: 10,
      defaultValue: 100,
      formatValue: formatPercent,
      formatValueText: formatPercentText,
      minLabel: 'Quieter',
      maxLabel: 'Louder',
    },
    sentencePauseMs: {
      key: 'sentencePauseMs',
      label: 'Sentence pause',
      min: 0,
      max: 2000,
      step: 100,
      adjustmentStep: 200,
      defaultValue: 300,
      formatValue: (value) => `${value} ms`,
      formatValueText: (value) => `${value} milliseconds`,
    },
  };

const NUMERIC_SETTING_KEYS = Object.keys(NUMERIC_SETTINGS) as NumericSettingKey[];

/** Snap a value to the setting's step and keep it inside its range. */
export function clampSetting(key: NumericSettingKey, value: number): number {
  const { defaultValue, max, min, step } = NUMERIC_SETTINGS[key];

  if (!Number.isFinite(value)) return defaultValue;

  const snapped = Math.round((value - min) / step) * step + min;

  return Math.min(max, Math.max(min, snapped));
}

export function adjustSetting(
  key: NumericSettingKey,
  currentValue: number,
  direction: SettingAdjustmentDirection,
): number {
  const { adjustmentStep, defaultValue } = NUMERIC_SETTINGS[key];

  if (direction === 'reset') return defaultValue;

  const delta = direction === 'increase' ? adjustmentStep : -adjustmentStep;

  return clampSetting(key, currentValue + delta);
}

/** Clamp any numeric values in a patch before it reaches settings state. */
export function sanitizeSettingsPatch(
  patch: AssistantSettingsPatch,
): AssistantSettingsPatch {
  const sanitized = { ...patch };

  for (const key of NUMERIC_SETTING_KEYS) {
    const value = sanitized[key];

    if (value !== undefined) sanitized[key] = clampSetting(key, value);
  }

  return sanitized;
}

/** Values restored by "Reset voice settings". Auto-read is a separate choice. */
export const DEFAULT_VOICE_SETTINGS = {
  sentencePauseMs: NUMERIC_SETTINGS.sentencePauseMs.defaultValue,
  speechPitch: NUMERIC_SETTINGS.speechPitch.defaultValue,
  speechRate: NUMERIC_SETTINGS.speechRate.defaultValue,
  speechVolume: NUMERIC_SETTINGS.speechVolume.defaultValue,
  voiceURI: null,
} satisfies Omit<SpeechSettings, 'autoReadResponses'>;

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  ...DEFAULT_VOICE_SETTINGS,
  autoReadResponses: false,
  languageMode: 'match-input',
  verboseImageDescriptions: false,
};

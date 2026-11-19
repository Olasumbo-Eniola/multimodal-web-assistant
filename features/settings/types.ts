export type LanguageMode = 'match-input' | 'english';

/**
 * Speech values use the same 0–100 percentage scale as Apple VoiceOver.
 * They are converted to Web Speech API values only at the speech boundary
 * (see `features/speech/voiceParameters.ts`), so stored settings stay
 * independent of the speech engine.
 */
export interface SpeechSettings {
  autoReadResponses: boolean;
  /** Pause inserted between sentences, in milliseconds. */
  sentencePauseMs: number;
  /** 0–100. 50 is the voice's natural pitch. */
  speechPitch: number;
  /** 0–100. 50 is the voice's natural rate. */
  speechRate: number;
  /** 0–100. */
  speechVolume: number;
  /** `SpeechSynthesisVoice.voiceURI`, or null for the system default. */
  voiceURI: string | null;
}

export interface AssistantSettings extends SpeechSettings {
  languageMode: LanguageMode;
  verboseImageDescriptions: boolean;
}

export type AssistantSettingsPatch = Partial<AssistantSettings>;

export type NumericSettingKey =
  | 'sentencePauseMs'
  | 'speechPitch'
  | 'speechRate'
  | 'speechVolume';

export type SettingAdjustmentDirection = 'decrease' | 'increase' | 'reset';

/**
 * A relative change requested through conversation ("speak faster").
 * The interpreter only describes the intent; the settings module decides the
 * resulting value so it is always clamped to the schema range.
 */
export interface SettingsAdjustment {
  direction: SettingAdjustmentDirection;
  key: NumericSettingKey;
}

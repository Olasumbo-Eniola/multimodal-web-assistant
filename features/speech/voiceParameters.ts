import type { SpeechSettings } from '../settings/types';

/**
 * Converts VoiceOver-style 0–100 settings into Web Speech API values.
 *
 * Rate is mapped exponentially so each slider step feels like the same amount
 * of change, as it does in VoiceOver: 0 → 0.25×, 50 → 1× (natural rate),
 * 100 → 4×. Many voices stop getting faster somewhere above 2–4×, so 4× is
 * used as the practical maximum instead of the API's 10×.
 */
const MAX_RATE_MULTIPLIER = 4;

export function ratePercentToMultiplier(percent: number): number {
  return MAX_RATE_MULTIPLIER ** ((percent - 50) / 50);
}

export function multiplierToRatePercent(multiplier: number): number {
  return 50 + (50 * Math.log(multiplier)) / Math.log(MAX_RATE_MULTIPLIER);
}

/** 0–100 → 0–2, where 50 is the voice's natural pitch (1). */
export function pitchPercentToUtterancePitch(percent: number): number {
  return percent / 50;
}

/** 0–100 → 0–1. */
export function volumePercentToUtteranceVolume(percent: number): number {
  return percent / 100;
}

export function applyVoiceParameters(
  utterance: SpeechSynthesisUtterance,
  settings: SpeechSettings,
  voices: readonly SpeechSynthesisVoice[],
): void {
  const voice = voices.find(
    (candidate) => candidate.voiceURI === settings.voiceURI,
  );

  if (voice) {
    utterance.voice = voice;
    utterance.lang = voice.lang;
  }

  utterance.rate = ratePercentToMultiplier(settings.speechRate);
  utterance.pitch = pitchPercentToUtterancePitch(settings.speechPitch);
  utterance.volume = volumePercentToUtteranceVolume(settings.speechVolume);
}

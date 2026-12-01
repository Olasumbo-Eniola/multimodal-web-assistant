import type {
  AssistantSettingsPatch,
  SettingsAdjustment,
} from '@/features/settings/types';

export interface SettingsCommand {
  message: string;
  settingsAdjustment?: SettingsAdjustment;
  settingsPatch?: AssistantSettingsPatch;
}

/**
 * Local keyword matcher for settings commands. It only describes the
 * requested change; the settings module computes and clamps the new value.
 */
export function interpretSettingsCommand(input: string): SettingsCommand | null {
  const text = input.toLowerCase();

  if (/\b(stop|don't|do not|turn off)\b.*\b(read|speak)\b/.test(text)) {
    return {
      message: 'I will stop reading responses aloud.',
      settingsPatch: { autoReadResponses: false },
    };
  }

  if (/\b(read|speak)\b.*\b(response|answer|aloud)\b/.test(text)) {
    return {
      message: 'I will read responses aloud.',
      settingsPatch: { autoReadResponses: true },
    };
  }

  if (/\b(normal|default|reset)\b.*\b(speech|speed|rate)\b/.test(text)) {
    return {
      message: 'Speech rate reset.',
      settingsAdjustment: { key: 'speechRate', direction: 'reset' },
    };
  }

  if (/\b(slower|slow down)\b/.test(text)) {
    return {
      message: 'Speaking slower.',
      settingsAdjustment: { key: 'speechRate', direction: 'decrease' },
    };
  }

  if (/\b(faster|speed up)\b/.test(text)) {
    return {
      message: 'Speaking faster.',
      settingsAdjustment: { key: 'speechRate', direction: 'increase' },
    };
  }

  if (/\b(higher|raise)\b.*\bpitch\b/.test(text)) {
    return {
      message: 'Raising the pitch.',
      settingsAdjustment: { key: 'speechPitch', direction: 'increase' },
    };
  }

  if (/\b(lower|deeper)\b.*\b(pitch|voice)\b/.test(text)) {
    return {
      message: 'Lowering the pitch.',
      settingsAdjustment: { key: 'speechPitch', direction: 'decrease' },
    };
  }

  if (/\b(louder|volume up)\b/.test(text)) {
    return {
      message: 'Increasing the speech volume.',
      settingsAdjustment: { key: 'speechVolume', direction: 'increase' },
    };
  }

  if (/\b(quieter|softer|volume down)\b/.test(text)) {
    return {
      message: 'Decreasing the speech volume.',
      settingsAdjustment: { key: 'speechVolume', direction: 'decrease' },
    };
  }

  if (/\b(longer)\b.*\bpause/.test(text)) {
    return {
      message: 'Lengthening the pause between sentences.',
      settingsAdjustment: { key: 'sentencePauseMs', direction: 'increase' },
    };
  }

  if (/\b(shorter)\b.*\bpause/.test(text)) {
    return {
      message: 'Shortening the pause between sentences.',
      settingsAdjustment: { key: 'sentencePauseMs', direction: 'decrease' },
    };
  }

  if (/\b(respond|answer|speak)\b.*\bin english\b/.test(text)) {
    return {
      message: 'I will respond in English.',
      settingsPatch: { languageMode: 'english' },
    };
  }

  if (/\b(match|use)\b.*\b(my|input)\b.*\blanguage\b/.test(text)) {
    return {
      message: 'I will respond in the language you use.',
      settingsPatch: { languageMode: 'match-input' },
    };
  }

  return null;
}

export function interpretUiCommand(
  input: string,
): { message: string; uiCommand: 'open-settings' | 'close-settings' } | null {
  if (/\b(open|show)\b.*\bsettings\b/i.test(input)) {
    return { message: 'Opening assistant settings.', uiCommand: 'open-settings' };
  }

  if (/\b(close|hide|leave)\b.*\bsettings\b/i.test(input)) {
    return { message: 'Closing assistant settings.', uiCommand: 'close-settings' };
  }

  return null;
}

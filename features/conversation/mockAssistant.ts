import type {
  AssistantTurn,
  ProposedActionKind,
} from './types';
import type {
  AssistantSettingsPatch,
  SettingsAdjustment,
} from '../settings/types';

const ACTION_PATTERN = /\b(click|press|select|open|go to|navigate|fill|enter|focus)\b/i;

interface MockSettingsCommand {
  message: string;
  settingsAdjustment?: SettingsAdjustment;
  settingsPatch?: AssistantSettingsPatch;
}

/**
 * Temporary keyword matcher standing in for Gemini. It only describes the
 * requested change; the settings module computes and clamps the new value.
 */
function interpretSettingsCommand(input: string): MockSettingsCommand | null {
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

function inferActionKind(input: string): ProposedActionKind {
  const normalizedInput = input.toLowerCase();

  if (/\b(fill|enter)\b/.test(normalizedInput)) return 'fill';
  if (/\b(go to|navigate|open)\b/.test(normalizedInput)) return 'navigate';
  if (/\bfocus\b/.test(normalizedInput)) return 'focus';

  return 'click';
}

function formatActionKind(kind: ProposedActionKind): string {
  return `${kind.charAt(0).toUpperCase()}${kind.slice(1)}`;
}

export async function requestMockAssistantTurn(
  input: string,
): Promise<AssistantTurn> {
  await new Promise((resolve) => window.setTimeout(resolve, 650));

  if (/\b(open|show)\b.*\bsettings\b/i.test(input)) {
    return {
      message: 'Opening assistant settings.',
      uiCommand: 'open-settings',
    };
  }

  if (/\b(close|hide|leave)\b.*\bsettings\b/i.test(input)) {
    return {
      message: 'Closing assistant settings.',
      uiCommand: 'close-settings',
    };
  }

  const settingsCommand = interpretSettingsCommand(input);

  if (settingsCommand) return settingsCommand;

  if (ACTION_PATTERN.test(input)) {
    const kind = inferActionKind(input);

    return {
      message:
        'I interpreted that as a request to interact with the webpage. Please review the proposed action before anything happens.',
      proposedAction: {
        id: crypto.randomUUID(),
        kind,
        summary: `${formatActionKind(kind)} a webpage control`,
        targetDescription: 'The control described in your request',
      },
    };
  }

  return {
    message:
      'This is a mock response from the accessible interface. Page understanding and Gemini will be connected in a later milestone.',
  };
}

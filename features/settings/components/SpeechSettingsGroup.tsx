import { useEffect, useRef, useState } from 'react';

import { speakWithPauses } from '../../speech/speakWithPauses';
import { useSpeechVoices } from '../../speech/useSpeechVoices';
import { NUMERIC_SETTINGS } from '../schema';
import type { AssistantSettings, AssistantSettingsPatch } from '../types';
import { RangeSetting } from './RangeSetting';
import { StepperSetting } from './StepperSetting';
import { VoiceSelect } from './VoiceSelect';

const PREVIEW_TEXT =
  'This is how the assistant will sound. Each sentence is followed by your chosen pause.';

interface SpeechSettingsGroupProps {
  onResetVoiceSettings: () => void;
  onSettingsChange: (patch: AssistantSettingsPatch) => void;
  settings: AssistantSettings;
}

export function SpeechSettingsGroup({
  onResetVoiceSettings,
  onSettingsChange,
  settings,
}: SpeechSettingsGroupProps) {
  const voices = useSpeechVoices();
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const stopPreviewRef = useRef<(() => void) | null>(null);
  const isSpeechAvailable = typeof window.speechSynthesis !== 'undefined';

  // Stop any preview when leaving the settings page.
  useEffect(() => () => stopPreviewRef.current?.(), []);

  const togglePreview = () => {
    if (isPreviewing) {
      stopPreviewRef.current?.();
      return;
    }

    setStatusMessage('');
    setIsPreviewing(true);
    stopPreviewRef.current = speakWithPauses({
      settings,
      text: PREVIEW_TEXT,
      voices,
      onDone: () => {
        stopPreviewRef.current = null;
        setIsPreviewing(false);
      },
    });
  };

  const resetVoice = () => {
    stopPreviewRef.current?.();
    onResetVoiceSettings();
    setStatusMessage('Voice settings were reset to their defaults.');
  };

  return (
    <fieldset className="settings-group">
      <legend>Speech</legend>

      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={settings.autoReadResponses}
          onChange={(event) =>
            onSettingsChange({ autoReadResponses: event.target.checked })
          }
        />
        <span>
          <strong>Read assistant responses aloud</strong>
          <small>
            This will take effect when speech playback is connected.
          </small>
        </span>
      </label>

      <VoiceSelect
        voices={voices}
        voiceURI={settings.voiceURI}
        onChange={(voiceURI) => onSettingsChange({ voiceURI })}
      />

      {(['speechRate', 'speechPitch', 'speechVolume'] as const).map((key) => (
        <RangeSetting
          key={key}
          definition={NUMERIC_SETTINGS[key]}
          value={settings[key]}
          onChange={(value) => onSettingsChange({ [key]: value })}
        />
      ))}

      <StepperSetting
        definition={NUMERIC_SETTINGS.sentencePauseMs}
        unitLabel="milliseconds"
        value={settings.sentencePauseMs}
        onChange={(sentencePauseMs) => onSettingsChange({ sentencePauseMs })}
      />

      <div className="button-group">
        <button
          className="button button--secondary"
          type="button"
          disabled={!isSpeechAvailable}
          onClick={togglePreview}
        >
          {isPreviewing ? 'Stop preview' : 'Preview voice'}
        </button>
        <button
          className="button button--secondary button--danger"
          type="button"
          onClick={resetVoice}
        >
          Reset voice settings
        </button>
      </div>
      <p className="settings-status" role="status">
        {statusMessage}
      </p>
    </fieldset>
  );
}

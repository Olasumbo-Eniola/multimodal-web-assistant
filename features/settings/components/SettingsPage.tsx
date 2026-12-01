import { useEffect, useRef } from 'react';

import { MicrophoneButton } from '../../conversation/components/MicrophoneButton';
import type {
  AssistantSettings,
  AssistantSettingsPatch,
} from '../types';
import { SpeechSettingsGroup } from './SpeechSettingsGroup';
import { AiSettingsGroup } from './AiSettingsGroup';
import type { AiSettings } from '../../ai/types';

interface SettingsPageProps {
  aiSettings: AiSettings;
  aiSettingsError: string | null;
  onAiSettingsChange: (patch: Partial<AiSettings>) => void;
  isLoaded: boolean;
  onClose: () => void;
  onPersistenceChange: (shouldPersist: boolean) => Promise<void>;
  onResetVoiceSettings: () => void;
  onSettingsChange: (patch: AssistantSettingsPatch) => void;
  persistenceError: string | null;
  persistAcrossSessions: boolean;
  settings: AssistantSettings;
}

export function SettingsPage({
  aiSettings,
  aiSettingsError,
  onAiSettingsChange,
  isLoaded,
  onClose,
  onPersistenceChange,
  onResetVoiceSettings,
  onSettingsChange,
  persistenceError,
  persistAcrossSessions,
  settings,
}: SettingsPageProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="settings-page">
      <header className="settings-page-header">
        <button className="back-button" type="button" onClick={onClose}>
          <span aria-hidden="true">←</span> Back to conversation
        </button>
        <h1 ref={headingRef} tabIndex={-1}>
          Assistant settings
        </h1>
        <p>
          Changes apply to this session unless you choose to remember them.
          These same controls can also be changed through conversation.
        </p>
      </header>

      <main className="settings-page-content">
        <fieldset className="settings-group">
          <legend>Conversation</legend>
          <label className="settings-field" htmlFor="language-mode">
            <span>Response language</span>
            <select
              id="language-mode"
              value={settings.languageMode}
              onChange={(event) =>
                onSettingsChange({
                  languageMode: event.target
                    .value as AssistantSettings['languageMode'],
                })
              }
            >
              <option value="match-input">Match my input language</option>
              <option value="english">Always use English</option>
            </select>
          </label>

          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={settings.verboseImageDescriptions}
              onChange={(event) =>
                onSettingsChange({
                  verboseImageDescriptions: event.target.checked,
                })
              }
            />
            <span>
              <strong>Use detailed image descriptions</strong>
              <small>Include more visual context when describing images.</small>
            </span>
          </label>
        </fieldset>

        <AiSettingsGroup settings={aiSettings} error={aiSettingsError} onChange={onAiSettingsChange} />

        <SpeechSettingsGroup
          settings={settings}
          onResetVoiceSettings={onResetVoiceSettings}
          onSettingsChange={onSettingsChange}
        />

        <fieldset className="settings-group settings-group--persistence">
          <legend>Saving</legend>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={persistAcrossSessions}
              disabled={!isLoaded}
              aria-describedby="persistence-description"
              onChange={(event) =>
                void onPersistenceChange(event.target.checked)
              }
            />
            <span>
              <strong>Remember these settings for future sessions</strong>
              <small id="persistence-description">
                When off, settings are reset when this side-panel session ends.
              </small>
            </span>
          </label>
          {persistenceError && (
            <p className="settings-error" role="alert">
              {persistenceError}
            </p>
          )}
        </fieldset>
      </main>

      <footer className="settings-voice-footer">
        <MicrophoneButton
          className="settings-microphone-button"
          descriptionId="settings-voice-input-description"
        />
        <p id="settings-voice-input-description">
          Voice conversation remains available while settings are open. Voice
          input will be connected in a later milestone.
        </p>
      </footer>
    </div>
  );
}

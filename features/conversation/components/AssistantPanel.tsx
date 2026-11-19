import { useCallback, useRef, useState } from 'react';

import { useAssistantSettings } from '../../settings/useAssistantSettings';
import { useConversation } from '../useConversation';
import { ActionConfirmation } from './ActionConfirmation';
import { AssistantHeader } from './AssistantHeader';
import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';
import { SettingsPage } from '../../settings/components/SettingsPage';

export function AssistantPanel() {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const {
    adjustSetting,
    isLoaded: areSettingsLoaded,
    persistenceError,
    persistAcrossSessions,
    resetVoiceSettings,
    settings,
    updatePersistence,
    updateSettings,
  } = useAssistantSettings();

  const closeSettings = useCallback(() => {
    setIsSettingsOpen(false);
    window.requestAnimationFrame(() => settingsButtonRef.current?.focus());
  }, []);

  const handleUiCommand = useCallback(
    (command: 'close-settings' | 'open-settings') => {
      if (command === 'open-settings') {
        setIsSettingsOpen(true);
      } else {
        closeSettings();
      }
    },
    [closeSettings],
  );

  const {
    announcement,
    isBusy,
    messages,
    proposedAction,
    resolveAction,
    sendMessage,
    status,
  } = useConversation({
    onSettingsAdjust: adjustSetting,
    onSettingsChange: updateSettings,
    onUiCommand: handleUiCommand,
    settingsArePersistent: persistAcrossSessions,
  });

  return (
    <div className="assistant-panel">
      <div
        className="chat-interface"
        aria-hidden={isSettingsOpen}
        inert={isSettingsOpen}
      >
        <a className="skip-link" href="#assistant-message">
          Skip to message input
        </a>
        <AssistantHeader
          status={status}
          isSettingsOpen={isSettingsOpen}
          settingsButtonRef={settingsButtonRef}
          onSettingsToggle={() => setIsSettingsOpen(true)}
        />
        <main className="panel-content">
          <MessageList messages={messages} isBusy={isBusy} />
          {proposedAction && (
            <ActionConfirmation
              action={proposedAction}
              onConfirm={() => resolveAction(true)}
              onCancel={() => resolveAction(false)}
            />
          )}
        </main>
        <div>
          <MessageComposer isBusy={isBusy} onSend={sendMessage} />
        </div>
      </div>
      {isSettingsOpen && (
        <SettingsPage
          isLoaded={areSettingsLoaded}
          persistenceError={persistenceError}
          settings={settings}
          persistAcrossSessions={persistAcrossSessions}
          onClose={closeSettings}
          onResetVoiceSettings={resetVoiceSettings}
          onSettingsChange={updateSettings}
          onPersistenceChange={updatePersistence}
        />
      )}
      <output className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </output>
    </div>
  );
}

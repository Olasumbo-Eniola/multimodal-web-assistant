import { useCallback, useRef, useState } from 'react';

import { useAssistantSettings } from '../../settings/useAssistantSettings';
import { useConversation } from '../useConversation';
import { ActionConfirmation } from './ActionConfirmation';
import { ConsentPrompt } from './ConsentPrompt';
import { useAiSettings } from '@/features/ai/settings/useAiSettings';
import { AssistantHeader } from './AssistantHeader';
import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';
import { SettingsPage } from '../../settings/components/SettingsPage';
import { PageConnectionStatus } from '../../page-connection/components/PageConnectionStatus';
import { usePageConnection } from '../../page-connection/usePageConnection';
import { usePageModel, type PageEvent } from '../../page-model/usePageModel';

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

  const { aiSettings, aiSettingsError, updateAiSettings } = useAiSettings();

  const {
    connection,
    hasAllSitesAccess,
    pdfTabId,
    reconnect,
    requestAllSitesAccess,
  } = usePageConnection();

  // The conversation reacts to page events, but is created after the page
  // model it reads from, so events are forwarded through a ref.
  const pageEventHandlerRef = useRef<(event: PageEvent) => void>(() => undefined);
  const { allowSite, askAI, checkElement, getSnapshot } = usePageModel({
    connection,
    onPageEvent: useCallback((event: PageEvent) => pageEventHandlerRef.current(event), []),
  });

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
    clearConversation,
    consentRequest,
    handlePageEvent,
    isBusy,
    messages,
    proposedAction,
    resolveAction,
    sendMessage,
    status,
  } = useConversation({
    allowSite,
    askAI,
    checkElement,
    getSnapshot,
    onSettingsAdjust: adjustSetting,
    onSettingsChange: updateSettings,
    onUiCommand: handleUiCommand,
    settingsArePersistent: persistAcrossSessions,
  });

  pageEventHandlerRef.current = handlePageEvent;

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
          connectionStatus={
            <PageConnectionStatus
              connection={connection}
              hasAllSitesAccess={hasAllSitesAccess}
              pdfTabId={pdfTabId}
              onReconnect={() => void reconnect()}
              onRequestAllSitesAccess={requestAllSitesAccess}
            />
          }
          status={status}
          isSettingsOpen={isSettingsOpen}
          settingsButtonRef={settingsButtonRef}
          onSettingsToggle={() => setIsSettingsOpen(true)}
        />
        <main className="panel-content">
          <MessageList messages={messages} isBusy={isBusy} />
          {consentRequest && (
            <ConsentPrompt
              origin={consentRequest.origin}
              disabled={isBusy}
              onAnswer={(answer) => void sendMessage(answer)}
            />
          )}
          {proposedAction && (
            <ActionConfirmation
              action={proposedAction}
              onConfirm={() => void resolveAction(true)}
              onCancel={() => void resolveAction(false)}
            />
          )}
        </main>
        <div>
          <MessageComposer
            isBusy={isBusy}
            onSend={sendMessage}
            onClear={clearConversation}
          />
        </div>
      </div>
      {isSettingsOpen && (
        <SettingsPage
          aiSettings={aiSettings}
          aiSettingsError={aiSettingsError}
          onAiSettingsChange={(patch) => void updateAiSettings(patch)}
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

import { useCallback, useRef, useState } from 'react';

import { requestMockAssistantTurn } from './mockAssistant';
import { NUMERIC_SETTINGS } from '../settings/schema';
import type {
  AssistantSettingsPatch,
  SettingsAdjustment,
} from '../settings/types';
import type {
  ConversationMessage,
  ConversationStatus,
  ProposedAction,
} from './types';

const INITIAL_MESSAGE: ConversationMessage = {
  id: 'welcome-message',
  role: 'assistant',
  content:
    'Hello. I can help you understand and interact with the current webpage.',
};

function createMessage(
  role: ConversationMessage['role'],
  content: string,
): ConversationMessage {
  return {
    id: crypto.randomUUID(),
    role,
    content,
  };
}

interface UseConversationOptions {
  /** Applies a relative settings change and returns the resulting value. */
  onSettingsAdjust: (adjustment: SettingsAdjustment) => number;
  onSettingsChange: (patch: AssistantSettingsPatch) => void;
  onUiCommand: (command: 'close-settings' | 'open-settings') => void;
  settingsArePersistent: boolean;
}

export function useConversation({
  onSettingsAdjust,
  onSettingsChange,
  onUiCommand,
  settingsArePersistent,
}: UseConversationOptions) {
  const [messages, setMessages] = useState<ConversationMessage[]>([
    INITIAL_MESSAGE,
  ]);
  const [status, setStatus] = useState<ConversationStatus>('idle');
  const [announcement, setAnnouncement] = useState(INITIAL_MESSAGE.content);
  const [proposedAction, setProposedAction] =
    useState<ProposedAction | null>(null);
  const requestIdRef = useRef(0);

  const addAssistantMessage = useCallback((content: string, liveText = content) => {
    setMessages((currentMessages) => [
      ...currentMessages,
      createMessage('assistant', content),
    ]);
    setAnnouncement(liveText);
  }, []);

  const sendMessage = useCallback(
    async (content: string) => {
      const normalizedContent = content.trim();

      if (!normalizedContent || status === 'thinking') return false;

      const requestId = ++requestIdRef.current;

      setMessages((currentMessages) => [
        ...currentMessages,
        createMessage('user', normalizedContent),
      ]);
      setProposedAction(null);
      setStatus('thinking');
      setAnnouncement('Assistant is preparing a response.');

      try {
        const turn = await requestMockAssistantTurn(normalizedContent);

        if (requestId !== requestIdRef.current) return false;

        if (turn.settingsPatch) onSettingsChange(turn.settingsPatch);
        if (turn.uiCommand) onUiCommand(turn.uiCommand);

        let adjustmentResult = '';

        if (turn.settingsAdjustment) {
          const definition = NUMERIC_SETTINGS[turn.settingsAdjustment.key];
          const value = onSettingsAdjust(turn.settingsAdjustment);

          adjustmentResult = ` ${definition.label} is now ${definition.formatValueText(value)}.`;
        }

        const changedSettings = Boolean(
          turn.settingsPatch || turn.settingsAdjustment,
        );
        const settingsScope = changedSettings
          ? settingsArePersistent
            ? ' This change will be remembered for future sessions.'
            : ' This change applies to this session only.'
          : '';
        const assistantMessage = `${turn.message}${adjustmentResult}${settingsScope}`;
        const actionAnnouncement = turn.proposedAction
          ? `${assistantMessage} Proposed action: ${turn.proposedAction.summary}. Target: ${turn.proposedAction.targetDescription}.`
          : assistantMessage;

        addAssistantMessage(assistantMessage, actionAnnouncement);
        setProposedAction(turn.proposedAction ?? null);
        setStatus(turn.proposedAction ? 'awaiting-confirmation' : 'idle');
        return true;
      } catch {
        const errorMessage =
          'The assistant could not prepare a response. Please try again.';

        addAssistantMessage(errorMessage);
        setStatus('error');
        return false;
      }
    },
    [
      addAssistantMessage,
      onSettingsAdjust,
      onSettingsChange,
      onUiCommand,
      settingsArePersistent,
      status,
    ],
  );

  const resolveAction = useCallback(
    (confirmed: boolean) => {
      if (!proposedAction) return;

      const resultMessage = confirmed
        ? 'Confirmation received. Browser actions are not connected yet, so the webpage was not changed.'
        : 'The proposed action was cancelled. The webpage was not changed.';

      setProposedAction(null);
      setStatus('idle');
      addAssistantMessage(resultMessage);
    },
    [addAssistantMessage, proposedAction],
  );

  return {
    announcement,
    isBusy: status === 'thinking',
    messages,
    proposedAction,
    resolveAction,
    sendMessage,
    status,
  };
}

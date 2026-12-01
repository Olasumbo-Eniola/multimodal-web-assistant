import { useCallback, useRef, useState } from 'react';

import type { Result } from '@/shared/messaging/protocol';
import type { ElementCheckResult } from '@/shared/messaging/protocol';
import type { PageEvent } from '../page-model/usePageModel';
import type { PageSnapshot } from '../page-model/types';
import { NUMERIC_SETTINGS } from '../settings/schema';
import type {
  AssistantSettingsPatch,
  SettingsAdjustment,
} from '../settings/types';
import {
  handleInput,
  INITIAL_SESSION,
  type ControllerContext,
  type SessionState,
} from './controller/controller';
import type {
  ConversationMessage,
  ConversationStatus,
  ProposedAction,
} from './types';

const INITIAL_MESSAGE: ConversationMessage = {
  id: 'welcome-message',
  role: 'assistant',
  content:
    'Hello. I can help you understand the current webpage. Try “What is on this page?”, or type “help”.',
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
  getSnapshot: () => Promise<Result<PageSnapshot>>;
  askAI?: ControllerContext['askAI'];
  allowSite?: ControllerContext['allowSite'];
  checkElement: (elementId: string) => Promise<Result<ElementCheckResult>>;
  /** Applies a relative settings change and returns the resulting value. */
  onSettingsAdjust: (adjustment: SettingsAdjustment) => number;
  onSettingsChange: (patch: AssistantSettingsPatch) => void;
  onUiCommand: (command: 'close-settings' | 'open-settings') => void;
  settingsArePersistent: boolean;
}

/**
 * Conversation UI state plus the in-memory session context. Nothing here is
 * written to storage: closing the panel or clearing the conversation forgets
 * it.
 */
export function useConversation({
  getSnapshot,
  askAI,
  allowSite,
  checkElement,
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
  const [consentRequest, setConsentRequest] = useState<{ origin: string } | null>(null);
  const sessionRef = useRef<SessionState>(INITIAL_SESSION);
  const requestIdRef = useRef(0);

  const addAssistantMessage = useCallback((content: string, liveText = content) => {
    setMessages((currentMessages) => [
      ...currentMessages,
      createMessage('assistant', content),
    ]);
    setAnnouncement(liveText);
  }, []);

  /** Drops in-flight work and pending approvals. */
  const cancelPending = useCallback(() => {
    requestIdRef.current += 1;
    sessionRef.current = {
      ...sessionRef.current,
      pendingChoice: null,
      offer: null,
      pendingConsent: null,
    };
    setProposedAction(null);
    setConsentRequest(null);
    setStatus('idle');
  }, []);

  const clearConversation = useCallback(() => {
    cancelPending();
    sessionRef.current = INITIAL_SESSION;
    setMessages([INITIAL_MESSAGE]);
    setAnnouncement('Conversation cleared.');
  }, [cancelPending]);

  const sendMessage = useCallback(
    async (content: string) => {
      const normalizedContent = content.trim();

      if (!normalizedContent || status === 'thinking') return false;

      const requestId = ++requestIdRef.current;

      setMessages((currentMessages) => [
        ...currentMessages,
        createMessage('user', normalizedContent),
      ]);
      setStatus('thinking');
      setAnnouncement('Assistant is preparing a response.');

      try {
        setConsentRequest(null);
        const { turn, state } = await handleInput(normalizedContent, sessionRef.current, {
          getSnapshot,
          hasPendingAction: proposedAction !== null,
          askAI,
          allowSite,
        });

        // Superseded by a newer request, a cancel, or a page change.
        if (requestId !== requestIdRef.current) return true;

        if (turn.clearConversation) {
          clearConversation();
          return true;
        }

        sessionRef.current = state;

        if (turn.cancelPending) setProposedAction(null);
        setConsentRequest(turn.consentRequest ?? null);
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

        if (turn.proposedAction) setProposedAction(turn.proposedAction);
        else if (!turn.cancelPending && proposedAction) {
          // A new request replaces an unanswered proposal.
          setProposedAction(null);
        }

        setStatus(turn.proposedAction ? 'awaiting-confirmation' : 'idle');
        return true;
      } catch {
        if (requestId !== requestIdRef.current) return true;

        addAssistantMessage('The assistant could not prepare a response. Please try again.');
        setStatus('error');
        return false;
      }
    },
    [
      addAssistantMessage,
      allowSite,
      askAI,
      clearConversation,
      getSnapshot,
      onSettingsAdjust,
      onSettingsChange,
      onUiCommand,
      proposedAction,
      settingsArePersistent,
      status,
    ],
  );

  const resolveAction = useCallback(
    async (confirmed: boolean) => {
      const action = proposedAction;
      if (!action) return;

      setProposedAction(null);
      setStatus('idle');

      if (!confirmed) {
        addAssistantMessage('Cancelled. Nothing was changed on the page.');
        return;
      }

      // Never act on an element that changed since the user was told about it.
      if (action.targetId) {
        const check = await checkElement(action.targetId);

        if (!check.ok) {
          addAssistantMessage(check.error.message);
          return;
        }

        if (check.data.status === 'removed') {
          addAssistantMessage(
            'That item is no longer on the page, so I did nothing. Ask me to find it again.',
          );
          return;
        }

        if (check.data.status === 'changed') {
          addAssistantMessage(
            `That item has changed: it is now “${check.data.name || 'unlabelled'}”. I did nothing. Please choose again.`,
          );
          return;
        }
      }

      addAssistantMessage(
        'The target is still on the page, but browser actions aren’t connected yet (they are coming in the next feature group), so nothing was changed.',
      );
    },
    [addAssistantMessage, checkElement, proposedAction],
  );

  /** Reacts to the page changing under the conversation. */
  const handlePageEvent = useCallback(
    (event: PageEvent) => {
      if (event.type === 'navigated') {
        const hadContext =
          sessionRef.current.listed !== null ||
          sessionRef.current.selectedId !== null ||
          proposedAction !== null;

        const { declinedOrigins, lastAnswer } = sessionRef.current;
        cancelPending();
        // A "no" to cloud AI holds for the site for the whole session.
        sessionRef.current = { ...INITIAL_SESSION, lastAnswer, declinedOrigins };

        if (hadContext) {
          addAssistantMessage(
            `You are now on ${event.title || 'a different page'}. I cleared my references to the previous page and any pending action.`,
          );
        }
        return;
      }

      const { change } = event;
      const notes: string[] = [];

      if (change.reasons.includes('dialog-opened')) notes.push('A dialog opened on the page.');
      if (change.reasons.includes('dialog-closed')) notes.push('A dialog closed.');
      notes.push(...change.announcements);

      if (notes.length > 0) addAssistantMessage(`Page update: ${notes.join(' ')}`);
    },
    [addAssistantMessage, cancelPending, proposedAction],
  );

  return {
    announcement,
    clearConversation,
    consentRequest,
    handlePageEvent,
    isBusy: status === 'thinking',
    messages,
    proposedAction,
    resolveAction,
    sendMessage,
    status,
  };
}

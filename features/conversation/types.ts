import type {
  AssistantSettingsPatch,
  SettingsAdjustment,
} from '../settings/types';

export type MessageRole = 'assistant' | 'user';

export type ConversationStatus =
  | 'idle'
  | 'thinking'
  | 'speaking'
  | 'awaiting-confirmation'
  | 'error';

export interface ConversationMessage {
  id: string;
  role: MessageRole;
  content: string;
}

export type ProposedActionKind = 'click' | 'fill' | 'focus' | 'navigate';

export interface ProposedAction {
  id: string;
  kind: ProposedActionKind;
  /** Snapshot element id; re-checked against the live page before acting. */
  targetId?: string;
  targetDescription: string;
  summary: string;
}

export interface AssistantTurn {
  message: string;
  proposedAction?: ProposedAction;
  settingsAdjustment?: SettingsAdjustment;
  settingsPatch?: AssistantSettingsPatch;
  uiCommand?: 'close-settings' | 'open-settings';
  /** Clears any pending action (cancel / stop). */
  cancelPending?: boolean;
  /** Clears the whole conversation and session context. */
  clearConversation?: boolean;
  /** Asks the user whether this site's content may be sent to the cloud. */
  consentRequest?: { origin: string };
}

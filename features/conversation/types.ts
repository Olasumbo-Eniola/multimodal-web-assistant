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
  targetDescription: string;
  summary: string;
}

export interface AssistantTurn {
  message: string;
  proposedAction?: ProposedAction;
  settingsAdjustment?: SettingsAdjustment;
  settingsPatch?: AssistantSettingsPatch;
  uiCommand?: 'close-settings' | 'open-settings';
}

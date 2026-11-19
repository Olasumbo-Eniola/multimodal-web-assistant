import type { Ref } from 'react';

import type { ConversationStatus } from '../types';
import { IconButton } from './IconButton';
import { SettingsIcon } from './Icons';

const STATUS_LABELS: Record<ConversationStatus, string> = {
  idle: 'Ready',
  thinking: 'Preparing a response',
  speaking: 'Speaking',
  'awaiting-confirmation': 'Waiting for confirmation',
  error: 'Needs attention',
};

interface AssistantHeaderProps {
  isSettingsOpen: boolean;
  onSettingsToggle: () => void;
  settingsButtonRef: Ref<HTMLButtonElement>;
  status: ConversationStatus;
}

export function AssistantHeader({
  isSettingsOpen,
  onSettingsToggle,
  settingsButtonRef,
  status,
}: AssistantHeaderProps) {
  return (
    <header className="assistant-header">
      <div className="header-main-row">
        <div>
          <p className="eyebrow">Current webpage</p>
          <h1>Web Access Assistant</h1>
        </div>
        <IconButton
          ref={settingsButtonRef}
          className="settings-button"
          label={
            isSettingsOpen
              ? 'Close assistant settings'
              : 'Open assistant settings'
          }
          aria-controls="assistant-settings"
          aria-expanded={isSettingsOpen}
          onClick={onSettingsToggle}
        >
          <SettingsIcon />
        </IconButton>
      </div>
      <p className="connection-status">
        <span className="status-dot" aria-hidden="true" />
        Page connection unavailable
      </p>
      <p className="status-text">
        Status: <span>{STATUS_LABELS[status]}</span>
      </p>
    </header>
  );
}

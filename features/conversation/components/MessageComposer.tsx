import { type FormEvent, type KeyboardEvent, useState } from 'react';

import { MicrophoneButton } from './MicrophoneButton';

interface MessageComposerProps {
  isBusy: boolean;
  onSend: (content: string) => Promise<boolean>;
  onClear: () => void;
}

export function MessageComposer({ isBusy, onSend, onClear }: MessageComposerProps) {
  const [message, setMessage] = useState('');

  async function submitMessage(event?: FormEvent) {
    event?.preventDefault();

    if (!message.trim() || isBusy) return;

    const wasSent = await onSend(message);

    if (wasSent) setMessage('');
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void submitMessage();
    }
  }

  return (
    <form className="message-composer" onSubmit={submitMessage}>
      <label htmlFor="assistant-message">Enter message:</label>
      <div className="composer-input-row">
        <MicrophoneButton
          className="microphone-button"
          descriptionId="voice-input-description"
        />
        <textarea
          id="assistant-message"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={handleKeyDown}
          aria-describedby="composer-hint voice-input-description"
          placeholder="For example: What is the main topic?"
          rows={3}
          disabled={isBusy}
        />
      </div>
      <p id="composer-hint" className="composer-hint">
        Press Control+Enter or Command+Enter to send. Enter starts a new line.
      </p>
      <p className="composer-hint">Voice input is not connected yet.</p>
      <span id="voice-input-description" className="sr-only">
        Voice input will be available in a later milestone.
      </span>
      <div className="composer-actions">
        <button
          className="button button--primary"
          type="submit"
          disabled={isBusy || !message.trim()}
        >
          {isBusy ? 'Sending…' : 'Send message'}
        </button>
        <button className="button button--secondary" type="button" onClick={onClear}>
          Clear conversation
        </button>
      </div>
    </form>
  );
}

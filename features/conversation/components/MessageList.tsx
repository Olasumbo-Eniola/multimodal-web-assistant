import { useEffect, useRef } from 'react';

import type { ConversationMessage } from '../types';

interface MessageListProps {
  isBusy: boolean;
  messages: ConversationMessage[];
}

export function MessageList({ isBusy, messages }: MessageListProps) {
  const endOfConversationRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endOfConversationRef.current?.scrollIntoView({ block: 'nearest' });
  }, [isBusy, messages]);

  return (
    <section
      className="conversation"
      aria-labelledby="conversation-heading"
      aria-busy={isBusy}
    >
      <h2 id="conversation-heading" className="sr-only">
        Conversation
      </h2>
      <ol className="message-list" aria-label="Conversation history">
        {messages.map((message) => (
          <li
            key={message.id}
            className={`message message--${message.role}`}
          >
            <p className="message-author">
              {message.role === 'assistant' ? 'Assistant' : 'You'}
            </p>
            <p className="message-content">{message.content}</p>
          </li>
        ))}
      </ol>
      {isBusy && (
        <p className="thinking-indicator" aria-hidden="true">
          Preparing a response…
        </p>
      )}
      <div ref={endOfConversationRef} />
    </section>
  );
}

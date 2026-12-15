import { describe, expect, it, vi } from 'vitest';
import { isPanelReconnectEvent } from '@/shared/messaging/protocol';
import { handleToolbarButton } from './toolbarButton';

describe('handleToolbarButton', () => {
  it('opens the panel straight away, then tells an open panel to reconnect', () => {
    const calls: string[] = [];
    const deps = {
      openPanel: vi.fn(async () => void calls.push('open')),
      notifyPanel: vi.fn(async (message: unknown) => {
        calls.push(isPanelReconnectEvent(message) ? `reconnect ${message.windowId}` : 'other');
      }),
    };

    handleToolbarButton(7, deps);

    expect(deps.openPanel).toHaveBeenCalledWith(7);
    expect(calls).toEqual(['open', 'reconnect 7']);
  });

  it('ignores having no open panel to notify', async () => {
    const deps = {
      openPanel: vi.fn(async () => undefined),
      notifyPanel: vi.fn(async () => {
        throw new Error('Could not establish connection. Receiving end does not exist.');
      }),
    };

    expect(() => handleToolbarButton(1, deps)).not.toThrow();
    await Promise.resolve();
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { PageInfo } from '@/shared/messaging/protocol';
import { connectToPage, type PageConnectionDeps } from './connectToPage';

const page: PageInfo = {
  title: 'Example',
  url: 'https://example.com/',
  origin: 'https://example.com',
  lang: 'en',
  readyState: 'complete',
};

const notRunning = () =>
  Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));

function makeDeps(overrides: Partial<PageConnectionDeps> = {}): PageConnectionDeps {
  return {
    getTab: vi.fn(async () => ({ id: 1, url: 'https://example.com/' })),
    sendToAgent: vi.fn(async () => ({ ok: true, data: page })),
    injectAgent: vi.fn(async () => undefined),
    timeoutMs: 50,
    ...overrides,
  };
}

describe('connectToPage', () => {
  it('reuses a running agent without injecting again', async () => {
    const deps = makeDeps();

    await expect(connectToPage(1, deps)).resolves.toEqual({ ok: true, data: page });
    expect(deps.injectAgent).not.toHaveBeenCalled();
  });

  it('injects the agent when it is not running, then connects', async () => {
    const sendToAgent = vi
      .fn<PageConnectionDeps['sendToAgent']>()
      .mockImplementationOnce(notRunning)
      .mockResolvedValueOnce({ ok: true, data: page });
    const deps = makeDeps({ sendToAgent });

    await expect(connectToPage(1, deps)).resolves.toEqual({ ok: true, data: page });
    expect(deps.injectAgent).toHaveBeenCalledWith(1);
  });

  it('refuses browser pages without trying to inject', async () => {
    const deps = makeDeps({
      getTab: async () => ({ id: 1, url: 'chrome://settings' }),
    });

    const result = await connectToPage(1, deps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('unsupported-page');
    expect(deps.sendToAgent).not.toHaveBeenCalled();
    expect(deps.injectAgent).not.toHaveBeenCalled();
  });

  it('reports a closed tab', async () => {
    const deps = makeDeps({
      getTab: () => Promise.reject(new Error('No tab with id: 1.')),
    });

    const result = await connectToPage(1, deps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('tab-closed');
  });

  it('reports missing site access when injection is refused', async () => {
    const deps = makeDeps({
      getTab: async () => ({ id: 1 }), // URL hidden: no host access
      sendToAgent: notRunning,
      injectAgent: () =>
        Promise.reject(
          new Error(
            'Cannot access contents of the page. Extension manifest must request permission to access the respective host.',
          ),
        ),
    });

    const result = await connectToPage(1, deps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('no-page-access');
  });

  it('times out when the page never answers', async () => {
    const deps = makeDeps({
      sendToAgent: () => new Promise(() => undefined),
    });

    const result = await connectToPage(1, deps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('timeout');
  });

  it('rejects a malformed reply from the page', async () => {
    const deps = makeDeps({
      sendToAgent: async () => ({ ok: true, data: { title: 42 } }),
    });

    const result = await connectToPage(1, deps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('invalid-message');
  });

  it('asks the user to reload a discarded tab', async () => {
    const deps = makeDeps({
      getTab: async () => ({ id: 1, url: 'https://example.com/', discarded: true }),
    });

    const result = await connectToPage(1, deps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('page-unavailable');
  });

  it('never calls a known ordinary website a browser page', async () => {
    const logError = vi.fn();
    const deps = makeDeps({
      getTab: async () => ({ id: 1, url: 'https://www.airbnb.com/rooms/1' }),
      sendToAgent: notRunning,
      injectAgent: () => Promise.reject(new Error('Cannot access a chrome:// URL')),
      logError,
    });

    const result = await connectToPage(1, deps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('no-page-access');
    expect(logError).toHaveBeenCalledWith('inject', expect.any(Error));
  });
});

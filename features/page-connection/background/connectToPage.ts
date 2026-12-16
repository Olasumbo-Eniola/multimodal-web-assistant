import {
  agentPingRequest,
  fail,
  isPageInfo,
  parseResult,
  type AgentRequest,
  type PageInfo,
  type Result,
} from '@/shared/messaging/protocol';
import {
  classifyTabUrl,
  describeBrowserError,
  NO_PAGE_ACCESS_MESSAGE,
  type UrlSupport,
} from '../pageAccess';

export const AGENT_REPLY_TIMEOUT_MS = 3000;

/** Browser calls the connection flow needs; injected so it can be tested. */
export interface PageConnectionDeps {
  /** Resolves the tab, or throws if it no longer exists. */
  getTab: (tabId: number) => Promise<{ id?: number; url?: string; discarded?: boolean }>;
  /** Sends a message to the tab's main frame and resolves with the raw reply. */
  sendToAgent: (tabId: number, request: AgentRequest) => Promise<unknown>;
  /** Injects the page agent into the tab's main frame. */
  injectAgent: (tabId: number) => Promise<void>;
  /** Receives raw browser errors for local debugging (never sent anywhere). */
  logError?: (stage: string, error: unknown) => void;
  timeoutMs?: number;
}

class TimeoutError extends Error {}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError('timeout')), ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Explains an injection/messaging failure. A tab whose URL is already known to
 * be an ordinary website is never reported as a browser page, whatever the
 * error text says.
 */
function explainFailure(
  error: unknown,
  support: UrlSupport,
  stage: string,
  deps: PageConnectionDeps,
): Result<never> {
  deps.logError?.(stage, error);

  const described = describeBrowserError(error);

  if (described.code === 'unsupported-page' && support.kind !== 'unknown') {
    return fail('no-page-access', NO_PAGE_ACCESS_MESSAGE);
  }

  return { ok: false, error: described };
}

async function ping(
  tabId: number,
  deps: PageConnectionDeps,
): Promise<Result<PageInfo>> {
  const reply = await withTimeout(
    deps.sendToAgent(tabId, agentPingRequest()),
    deps.timeoutMs ?? AGENT_REPLY_TIMEOUT_MS,
  );

  return parseResult(reply, isPageInfo);
}

/**
 * Makes sure the page agent is running in the tab and returns basic page
 * identity. Injects the agent only when it is not already answering.
 */
export async function connectToPage(
  tabId: number,
  deps: PageConnectionDeps,
): Promise<Result<PageInfo>> {
  let tab: Awaited<ReturnType<PageConnectionDeps['getTab']>>;

  try {
    tab = await deps.getTab(tabId);
  } catch (error) {
    deps.logError?.('get-tab', error);
    return { ok: false, error: describeBrowserError(error) };
  }

  if (tab.discarded) {
    return fail(
      'page-unavailable',
      'This tab is asleep to save memory. Reload it, then try again.',
    );
  }

  const support = classifyTabUrl(tab.url);

  if (support.kind === 'unsupported') return { ok: false, error: support.error };

  // 1. The agent may already be running from an earlier connection.
  try {
    return await ping(tabId, deps);
  } catch {
    // Not running yet (or stale after an extension reload): inject below.
  }

  // 2. Inject, then ask again.
  try {
    await deps.injectAgent(tabId);
  } catch (error) {
    return explainFailure(error, support, 'inject', deps);
  }

  try {
    return await ping(tabId, deps);
  } catch (error) {
    if (error instanceof TimeoutError) {
      return fail(
        'timeout',
        'The page took too long to respond. It may still be loading. Try again in a moment.',
      );
    }

    return explainFailure(error, support, 'ping', deps);
  }
}

export const SNAPSHOT_TIMEOUT_MS = 8000;

/**
 * Sends a request to the page agent, injecting the agent first if it is not
 * running (for example after the page navigated). Replies are validated.
 */
export async function relayToAgent<T>(
  tabId: number,
  request: AgentRequest,
  isData: (value: unknown) => value is T,
  deps: PageConnectionDeps,
  timeoutMs = SNAPSHOT_TIMEOUT_MS,
): Promise<Result<T>> {
  const send = async () =>
    parseResult(await withTimeout(deps.sendToAgent(tabId, request), timeoutMs), isData);

  try {
    return await send();
  } catch (error) {
    if (error instanceof TimeoutError) {
      return fail('timeout', 'The page took too long to respond. Try again in a moment.');
    }
  }

  const connected = await connectToPage(tabId, deps);
  if (!connected.ok) return connected;

  try {
    return await send();
  } catch (error) {
    if (error instanceof TimeoutError) {
      return fail('timeout', 'The page took too long to respond. Try again in a moment.');
    }

    deps.logError?.('relay', error);
    return { ok: false, error: describeBrowserError(error) };
  }
}

/** Real browser implementation of the dependencies (main frame only). */
export const browserPageConnectionDeps: PageConnectionDeps = {
  getTab: (tabId) => browser.tabs.get(tabId),
  sendToAgent: (tabId, request) =>
    browser.tabs.sendMessage(tabId, request, { frameId: 0 }),
  injectAgent: async (tabId) => {
    await browser.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ['/page-agent.js'],
    });
  },
  // Visible only in this extension's service worker console.
  logError: (stage, error) => {
    console.warn(`[page-connection] ${stage} failed:`, error);
  },
};

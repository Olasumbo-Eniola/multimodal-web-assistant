import { useCallback, useEffect, useRef } from 'react';

import {
  aiAllowSiteRequest,
  aiConverseRequest,
  fail,
  isAllowSiteReply,
  isConverseReply,
  isElementCheckResult,
  pageCheckElementRequest,
  pageSnapshotRequest,
  parseResult,
  type ElementCheckResult,
  type Result,
} from '@/shared/messaging/protocol';
import type { PageConnection } from '../page-connection/usePageConnection';
import type { PageChange } from './agent/pageObserver';
import type { PageSnapshot } from './types';
import type { CloudGrant, ConversationTurn, ConverseAnswer } from '../ai/types';
import { isPageChangedEvent, isPageSnapshot } from './validate';

export type PageEvent =
  /** The user is now on a different page (full load or single-page-app route). */
  | { type: 'navigated'; title: string; url: string }
  /** Something on the same page changed; may carry announcements. */
  | { type: 'changed'; change: PageChange };

/** Fragment-only changes (in-page anchors) are not a new page. */
export function pageKey(tabId: number, url: string): string {
  const hashIndex = url.indexOf('#');
  return `${tabId} ${hashIndex === -1 ? url : url.slice(0, hashIndex)}`;
}

async function send<T>(message: unknown, isData: (value: unknown) => value is T): Promise<Result<T>> {
  try {
    return parseResult(await browser.runtime.sendMessage(message), isData);
  } catch {
    return fail(
      'unknown',
      'The assistant’s background service did not respond. Close and reopen the panel to try again.',
    );
  }
}

interface UsePageModelOptions {
  connection: PageConnection;
  onPageEvent: (event: PageEvent) => void;
}

/**
 * Holds the current page snapshot in memory for the side panel. The snapshot
 * is fetched lazily and refetched only after the page reports a change.
 */
export function usePageModel({ connection, onPageEvent }: UsePageModelOptions) {
  const tabId = connection.status === 'connected' ? connection.tabId : null;
  const url = connection.status === 'connected' ? connection.page.url : null;
  const title = connection.status === 'connected' ? connection.page.title : '';

  const cacheRef = useRef<{ snapshot: PageSnapshot; stale: boolean } | null>(null);
  const keyRef = useRef<string | null>(null);
  const onPageEventRef = useRef(onPageEvent);
  onPageEventRef.current = onPageEvent;

  // A new page from a full load or tab switch.
  useEffect(() => {
    if (tabId === null || url === null) return;

    const key = pageKey(tabId, url);
    const previous = keyRef.current;

    if (key === previous) return;

    keyRef.current = key;
    cacheRef.current = null;

    if (previous !== null) onPageEventRef.current({ type: 'navigated', title, url });
  }, [tabId, url, title]);

  // Change notices from the page agent in the connected tab.
  useEffect(() => {
    if (tabId === null) return;

    const listener = (
      message: unknown,
      sender: { tab?: { id?: number }; frameId?: number; id?: string },
    ) => {
      if (!isPageChangedEvent(message)) return;
      if (sender.id !== browser.runtime.id || sender.tab?.id !== tabId || sender.frameId !== 0) {
        return;
      }

      const { change } = message;

      if (cacheRef.current) cacheRef.current.stale = true;

      const key = pageKey(tabId, change.url);

      if (change.reasons.includes('url') && key !== keyRef.current) {
        keyRef.current = key;
        cacheRef.current = null;
        onPageEventRef.current({ type: 'navigated', title: change.title, url: change.url });
        return;
      }

      onPageEventRef.current({ type: 'changed', change });
    };

    browser.runtime.onMessage.addListener(listener);
    return () => browser.runtime.onMessage.removeListener(listener);
  }, [tabId]);

  const getSnapshot = useCallback(async (): Promise<Result<PageSnapshot>> => {
    if (tabId === null) {
      return connection.status === 'unavailable'
        ? { ok: false, error: connection.error }
        : fail('page-unavailable', 'The assistant is still connecting to the page.');
    }

    const cached = cacheRef.current;
    if (cached && !cached.stale) return { ok: true, data: cached.snapshot };

    const requestedFor = keyRef.current;
    const result = await send(pageSnapshotRequest(tabId), isPageSnapshot);

    // Ignore a reply for a page the user has since left.
    if (result.ok && keyRef.current === requestedFor) {
      cacheRef.current = { snapshot: result.data, stale: false };
    }

    return result;
  }, [connection, tabId]);

  const checkElement = useCallback(
    async (elementId: string): Promise<Result<ElementCheckResult>> => {
      if (tabId === null) return fail('page-unavailable', 'The assistant is not connected to a page.');

      return send(pageCheckElementRequest(tabId, elementId), isElementCheckResult);
    },
    [tabId],
  );

  /** Asks Gemini via the background worker, which enforces consent and private mode. */
  const askAI = useCallback(
    async (
      input: string,
      history: ConversationTurn[],
      grant: CloudGrant,
    ): Promise<Result<{ answer: ConverseAnswer; revision: number }>> => {
      if (tabId === null) return fail('page-unavailable', 'The assistant is not connected to a page.');
      return send(aiConverseRequest(tabId, input, history, grant), isConverseReply);
    },
    [tabId],
  );

  const allowSite = useCallback(async (): Promise<Result<{ origin: string }>> => {
    if (tabId === null) return fail('page-unavailable', 'The assistant is not connected to a page.');
    return send(aiAllowSiteRequest(tabId), isAllowSiteReply);
  }, [tabId]);

  return { allowSite, askAI, checkElement, getSnapshot };
}

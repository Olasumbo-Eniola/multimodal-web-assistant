import { useCallback, useEffect, useRef, useState } from 'react';

import { webTabUrl } from '@/features/pdf/source/readPdfSource';
import {
  fail,
  isPageInfo,
  isPanelReconnectEvent,
  pageConnectRequest,
  parseResult,
  type MessageError,
  type PageInfo,
  type Result,
} from '@/shared/messaging/protocol';

export type PageConnection =
  | { status: 'checking' }
  | { status: 'connected'; page: PageInfo; tabId: number }
  | { status: 'unavailable'; error: MessageError };

const ALL_SITES = { origins: ['<all_urls>'] };

async function requestConnection(tabId: number): Promise<Result<PageInfo>> {
  try {
    const reply: unknown = await browser.runtime.sendMessage(
      pageConnectRequest(tabId),
    );

    return parseResult(reply, isPageInfo);
  } catch {
    return fail(
      'unknown',
      'The assistant’s background service did not respond. Close and reopen the panel to try again.',
    );
  }
}

/**
 * Tracks the active tab in the side panel's window and keeps a connection to
 * its page agent. Reconnects when the user switches tabs, a page finishes
 * loading, or site access changes.
 */
export function usePageConnection() {
  const [connection, setConnection] = useState<PageConnection>({
    status: 'checking',
  });
  const [hasAllSitesAccess, setHasAllSitesAccess] = useState(false);
  const [pdfTabId, setPdfTabId] = useState<number | null>(null);
  const windowIdRef = useRef<number | null>(null);
  const activeTabIdRef = useRef<number | null>(null);
  const requestIdRef = useRef(0);

  const connect = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const isCurrent = () => requestId === requestIdRef.current;

    setConnection({ status: 'checking' });
    setPdfTabId(null);

    try {
      if (windowIdRef.current === null) {
        const currentWindow = await browser.windows.getCurrent();
        windowIdRef.current = currentWindow.id ?? null;
      }

      const [tab] = await browser.tabs.query({
        active: true,
        windowId: windowIdRef.current ?? undefined,
      });

      if (!isCurrent()) return;

      if (tab?.id === undefined) {
        activeTabIdRef.current = null;
        setConnection({
          status: 'unavailable',
          error: {
            code: 'no-active-tab',
            message: 'No webpage is open in this window. Open a webpage to continue.',
          },
        });
        return;
      }

      activeTabIdRef.current = tab.id;
      const url = webTabUrl(tab.url);
      if (url && /\.pdf$/i.test(url.pathname)) setPdfTabId(tab.id);

      const result = await requestConnection(tab.id);

      if (!isCurrent()) return;

      // A PDF served from a URL without a .pdf suffix may still be open in
      // the built-in viewer, where the normal page agent cannot connect.
      if (!result.ok && (url || tab.url === undefined)) setPdfTabId(tab.id);

      setConnection(
        result.ok
          ? { status: 'connected', page: result.data, tabId: tab.id }
          : { status: 'unavailable', error: result.error },
      );
    } catch {
      if (!isCurrent()) return;

      setConnection({
        status: 'unavailable',
        error: {
          code: 'unknown',
          message: 'The assistant could not find the current tab. Please try again.',
        },
      });
    }
  }, []);

  const refreshAccess = useCallback(async () => {
    try {
      setHasAllSitesAccess(await browser.permissions.contains(ALL_SITES));
    } catch {
      setHasAllSitesAccess(false);
    }
  }, []);

  /**
   * Must be called directly from a click handler: the browser only shows the
   * permission prompt in response to a user gesture.
   */
  const requestAllSitesAccess = useCallback(() => {
    browser.permissions
      .request(ALL_SITES)
      .then((granted) => {
        setHasAllSitesAccess(granted);
        if (granted) void connect();
      })
      .catch(() => undefined);
  }, [connect]);

  useEffect(() => {
    void connect();
    void refreshAccess();

    const onActivated = ({ windowId }: { tabId: number; windowId: number }) => {
      if (windowId === windowIdRef.current) void connect();
    };

    const onUpdated = (tabId: number, changeInfo: { status?: string }) => {
      if (tabId === activeTabIdRef.current && changeInfo.status === 'complete') {
        void connect();
      }
    };

    const onRemoved = (tabId: number) => {
      if (tabId === activeTabIdRef.current) void connect();
    };

    const onPermissionsChanged = () => {
      void refreshAccess();
      void connect();
    };

    const onMessage = (message: unknown, sender: { id?: string }) => {
      if (
        sender.id === browser.runtime.id &&
        isPanelReconnectEvent(message) &&
        message.windowId === windowIdRef.current
      ) {
        void connect();
      }
    };

    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.tabs.onRemoved.addListener(onRemoved);
    browser.permissions.onAdded.addListener(onPermissionsChanged);
    browser.permissions.onRemoved.addListener(onPermissionsChanged);
    browser.runtime.onMessage.addListener(onMessage);

    return () => {
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.tabs.onRemoved.removeListener(onRemoved);
      browser.permissions.onAdded.removeListener(onPermissionsChanged);
      browser.permissions.onRemoved.removeListener(onPermissionsChanged);
      browser.runtime.onMessage.removeListener(onMessage);
    };
  }, [connect, refreshAccess]);

  return {
    connection,
    hasAllSitesAccess,
    pdfTabId,
    reconnect: connect,
    requestAllSitesAccess,
  };
}

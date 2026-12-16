import {
  fail,
  isAgentRequest,
  ok,
  pageChangedEvent,
  type AgentRequest,
  type ElementCheckResult,
  type PageInfo,
  type Result,
} from '@/shared/messaging/protocol';
import { createPageObserver, type PageChange, type PageObserver } from '@/features/page-model/agent/pageObserver';
import { ElementRegistry } from '@/features/page-model/extract/elementRegistry';
import { extractSnapshot } from '@/features/page-model/extract/extractSnapshot';
import { getAccessibleName, getRole } from '@/features/page-model/extract/semantics';

/**
 * Runs inside the webpage (isolated world). It is injected on demand by the
 * background worker, never declared for all sites in the manifest, and it
 * only answers validated requests. The one message it sends unprompted is a
 * debounced "page changed" notice, and only after the panel has asked for a
 * snapshot.
 */

export function readPageInfo(doc: Document = document): PageInfo {
  const url = doc.location?.href ?? '';
  let origin = '';

  try {
    origin = new URL(url).origin;
  } catch {
    origin = '';
  }

  return {
    title: doc.title.trim(),
    url,
    origin,
    lang: doc.documentElement.getAttribute('lang')?.trim() || null,
    readyState: doc.readyState,
  };
}

/** Recomputes the role/name fingerprint the same way the extractor records it. */
function describeElement(element: Element): { role: string; name: string } {
  const role = element.tagName === 'FORM' ? 'form' : getRole(element);
  const nameRole = role === 'generic' ? 'button' : role;

  return { role, name: getAccessibleName(element, nameRole).name };
}

export interface PageAgentState {
  registry: ElementRegistry;
  observer: PageObserver | null;
  notify: (change: PageChange) => void;
}

export function createAgentState(notify: PageAgentState['notify']): PageAgentState {
  return { registry: new ElementRegistry(), observer: null, notify };
}

export function handleAgentMessage(
  message: unknown,
  state: PageAgentState,
  doc: Document = document,
): Result<unknown> | undefined {
  // Not ours: let other listeners (if any) handle it.
  if (!isAgentRequest(message)) return undefined;

  const request: AgentRequest = message;

  switch (request.type) {
    case 'agent/ping':
      return ok(readPageInfo(doc));

    case 'agent/snapshot': {
      // Start watching only once the user is actually using the assistant here.
      state.observer ??= createPageObserver({ doc, onChange: state.notify });

      return ok(extractSnapshot(doc, state.registry, readPageInfo(doc), state.observer.revision));
    }

    case 'agent/check-element': {
      const check = state.registry.check(request.elementId, describeElement);
      const result: ElementCheckResult =
        check.status === 'changed'
          ? { status: 'changed', role: check.role, name: check.name }
          : { status: check.status };

      return ok(result);
    }

    default:
      return fail('invalid-message', 'The page received an unknown request.');
  }
}

interface AgentMarker {
  isAlive: () => boolean;
}

const MARKER_KEY = '__webAccessAssistantAgent';

/**
 * Registers the message listener once per page. If the extension was reloaded
 * the old agent's runtime is gone; in that case a fresh listener is installed.
 */
export function startPageAgent(): void {
  const scope = globalThis as typeof globalThis & { [MARKER_KEY]?: AgentMarker };
  const existing = scope[MARKER_KEY];

  if (existing?.isAlive()) return;

  const isAlive = () => {
    try {
      return Boolean(browser.runtime?.id);
    } catch {
      return false;
    }
  };

  const state = createAgentState((change) => {
    if (!isAlive()) {
      state.observer?.stop();
      return;
    }

    // Rejects when no panel is open to listen; that is fine.
    browser.runtime.sendMessage(pageChangedEvent(change)).catch(() => undefined);
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Only the extension itself (background worker) may ask.
    if (sender.id !== browser.runtime.id) return false;

    const response = handleAgentMessage(message, state);

    if (response === undefined) return false;

    sendResponse(response);
    return false;
  });

  scope[MARKER_KEY] = { isAlive };
}

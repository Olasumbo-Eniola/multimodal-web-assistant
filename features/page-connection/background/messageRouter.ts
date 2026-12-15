import {
  agentCheckElementRequest,
  agentSnapshotRequest,
  fail,
  isElementCheckResult,
  isPanelRequest,
  type PanelRequest,
  type Result,
} from '@/shared/messaging/protocol';
import { isPageSnapshot } from '@/features/page-model/validate';
import { allowSite, converse } from '@/features/ai/background/converse';
import { captureVisibleScreen } from '@/features/ai/background/screen';
import { describeImage } from '@/features/ai/background/describeImage';
import { readAiSettings, writeAiSettings } from '@/features/ai/settings/aiSettingsStore';
import {
  AGENT_REPLY_TIMEOUT_MS,
  browserPageConnectionDeps,
  connectToPage,
  relayToAgent,
  type PageConnectionDeps,
} from './connectToPage';

export async function handlePanelRequest(
  request: PanelRequest,
  deps: PageConnectionDeps = browserPageConnectionDeps,
): Promise<Result<unknown>> {
  const getSnapshot = (tabId: number) => relayToAgent(tabId, agentSnapshotRequest(), isPageSnapshot, deps);

  switch (request.type) {
    case 'page/connect':
      return connectToPage(request.tabId, deps);
    case 'page/snapshot':
      return getSnapshot(request.tabId);
    case 'page/check-element':
      return relayToAgent(
        request.tabId,
        agentCheckElementRequest(request.elementId),
        isElementCheckResult,
        deps,
        AGENT_REPLY_TIMEOUT_MS,
      );
    case 'ai/converse':
      return converse(request, {
        readSettings: readAiSettings,
        getSnapshot,
        captureScreen: captureVisibleScreen,
        fetch: (...args) => fetch(...args),
      });
    case 'ai/allow-site':
      return allowSite(request.tabId, {
        getSnapshot,
        allow: async (origin) => {
          const settings = await readAiSettings();
          await writeAiSettings({ allowedOrigins: [...settings.allowedOrigins, origin] });
        },
      });
    case 'ai/describe-image':
      return describeImage(request, { readSettings: readAiSettings, fetch: (...args) => fetch(...args) });
    default:
      return fail('invalid-message', 'The assistant received an unknown request.');
  }
}

/**
 * Background entry point for side panel requests. Only messages from this
 * extension's own pages (not content scripts or other extensions) that pass
 * validation are handled.
 */
export function registerPanelMessageRouter(): void {
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!isPanelRequest(message)) return false;

    const fromReader = message.type === 'ai/describe-image'
      && sender.url?.split(/[?#]/, 1)[0] === browser.runtime.getURL('/pdf-reader.html');
    const fromOwnPage = sender.id === browser.runtime.id && (sender.tab === undefined || fromReader);

    if (!fromOwnPage) {
      sendResponse(fail('invalid-message', 'Request rejected.'));
      return false;
    }

    handlePanelRequest(message).then(sendResponse, () =>
      sendResponse(
        fail('unknown', 'Something went wrong in the assistant. Please try again.'),
      ),
    );

    // Keep the channel open for the async reply.
    return true;
  });
}

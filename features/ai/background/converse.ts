import { fail, isRecord, ok, type Result } from '@/shared/messaging/protocol';
import type { PageSnapshot } from '@/features/page-model/types';
import { buildConverseRequest } from '../sanitise';
import { isConverseAnswer, type AiSettings, type CloudGrant, type ConversationTurn, type ConverseAnswer } from '../types';

/**
 * The only path from the extension to the cloud. Private mode, the cloud
 * switch and per-site consent are checked here, in the background worker, so
 * no panel bug can send page content without permission. The page content is
 * taken from the page agent here and sanitised before it leaves.
 */

export const PROXY_TIMEOUT_MS = 25_000;

export interface ConverseDeps {
  readSettings: () => Promise<AiSettings>;
  getSnapshot: (tabId: number) => Promise<Result<PageSnapshot>>;
  fetch: typeof fetch;
  timeoutMs?: number;
}

export interface ConverseInput {
  tabId: number;
  input: string;
  conversation: ConversationTurn[];
  grant: CloudGrant;
}

export interface ConverseResult {
  answer: ConverseAnswer;
  /** Snapshot revision the answer is based on (ids refer to it). */
  revision: number;
}

export const CLOUD_OFF_MESSAGE = 'Cloud AI is off, so I answered on this device.';
export const PRIVATE_MODE_MESSAGE = 'Private mode is on, so I answered on this device.';
export const UNAVAILABLE_MESSAGE = 'I couldn’t reach the AI service, so this is a basic answer from this device.';

export async function converse(request: ConverseInput, deps: ConverseDeps): Promise<Result<ConverseResult>> {
  const settings = await deps.readSettings();

  if (settings.privateMode) return fail('cloud-disabled', PRIVATE_MODE_MESSAGE);
  if (!settings.cloudEnabled) return fail('cloud-disabled', CLOUD_OFF_MESSAGE);

  const snapshot = await deps.getSnapshot(request.tabId);
  if (!snapshot.ok) return snapshot;

  // The origin comes from the page agent, not from the panel.
  const origin = snapshot.data.page.origin;
  if (request.grant !== 'once' && !settings.allowedOrigins.includes(origin)) {
    return fail('consent-required', origin);
  }

  const body = buildConverseRequest(snapshot.data, request.input, request.conversation);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? PROXY_TIMEOUT_MS);

  try {
    const response = await deps.fetch(`${settings.proxyUrl}/v1/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      credentials: 'omit',
    });

    if (!response.ok) return fail('ai-unavailable', UNAVAILABLE_MESSAGE);

    const json: unknown = await response.json();
    if (!isRecord(json) || json.task !== 'converse' || !isConverseAnswer(json.result)) {
      return fail('ai-unavailable', UNAVAILABLE_MESSAGE);
    }

    return ok({ answer: json.result, revision: snapshot.data.revision });
  } catch {
    return fail('ai-unavailable', UNAVAILABLE_MESSAGE);
  } finally {
    clearTimeout(timer);
  }
}

/** Origin of the page in a tab, from the page agent (for "always allow on this site"). */
export async function allowSite(
  tabId: number,
  deps: Pick<ConverseDeps, 'getSnapshot'> & { allow: (origin: string) => Promise<void> },
): Promise<Result<{ origin: string }>> {
  const snapshot = await deps.getSnapshot(tabId);
  if (!snapshot.ok) return snapshot;

  const origin = snapshot.data.page.origin;
  if (!/^https?:\/\//.test(origin)) return fail('unsupported-page', 'This page can’t use cloud AI.');

  await deps.allow(origin);
  return ok({ origin });
}

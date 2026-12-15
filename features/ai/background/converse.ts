import { fail, ok, type Result } from '@/shared/messaging/protocol';
import type { PageSnapshot } from '@/features/page-model/types';
import { buildConverseRequest } from '../sanitise';
import {
  isConverseAnswer,
  type AiSettings,
  type CloudGrant,
  type ConversationTurn,
  type ConverseAnswer,
  type ConverseRequestBody,
  type ScreenImage,
} from '../types';
import { screenIsSafeToCapture, screenReason } from './screen';
import { postAssist } from './proxy';

/**
 * The only path from the extension to the cloud. Private mode, the cloud
 * switch and per-site consent are checked here, in the background worker, so
 * no panel bug can send page content without permission. The page content is
 * taken from the page agent here and sanitised before it leaves.
 */

export interface ConverseDeps {
  readSettings: () => Promise<AiSettings>;
  getSnapshot: (tabId: number) => Promise<Result<PageSnapshot>>;
  /** Picture of the visible tab, or null when it can't be taken. */
  captureScreen: (tabId: number) => Promise<ScreenImage | null>;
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
  /** Whether a picture of the screen was sent with the question. */
  usedScreen: boolean;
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
  const canLook = settings.screenCapture && screenIsSafeToCapture(snapshot.data);
  const look = () => (canLook ? deps.captureScreen(request.tabId) : Promise.resolve(null));

  // Asked to look, or described something by how it looks: send the picture now.
  let screen = screenReason(request.input) ? await look() : null;
  let answer = await ask({ ...body, ...(screen ? { screen } : {}) }, settings, deps);

  // Gemini found the text wasn't enough (unlabelled items, pictures): look and ask again.
  if (answer.ok && answer.data.needsScreen && !screen) {
    screen = await look();
    if (screen) {
      const second = await ask({ ...body, screen }, settings, deps);
      // Keep the text-only answer if the second call fails.
      if (second.ok) answer = second;
      else screen = null;
    }
  }

  if (!answer.ok) return answer;
  return ok({ answer: answer.data, revision: snapshot.data.revision, usedScreen: Boolean(screen) });
}

async function ask(
  body: ConverseRequestBody,
  settings: AiSettings,
  deps: ConverseDeps,
): Promise<Result<ConverseAnswer>> {
  return postAssist(settings.proxyUrl, body, isConverseAnswer, UNAVAILABLE_MESSAGE, deps);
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

/**
 * Typed, validated messages between the side panel, the background service
 * worker and the page agent (content script).
 *
 *   side panel ──PanelRequest──▶ background ──AgentRequest──▶ page agent
 *              ◀──Result<T>─────            ◀──Result<T>─────
 *
 * Every message carries `channel` so unrelated runtime messages are ignored,
 * and every receiver validates the shape before acting on it. Senders never
 * trust a reply either: replies are validated with the same guards.
 */

import type { PageChange } from '@/features/page-model/agent/pageObserver';
import type { PageSnapshot } from '@/features/page-model/types';
import type { CloudGrant, ConversationTurn, ConverseAnswer } from '@/features/ai/types';
import { isConverseAnswer } from '@/features/ai/types';
import { isImageDescriptionInput, type ImageDescription, type ImageDescriptionInput } from '@/features/ai/imageDescription';
import { isRecord, type UnknownRecord } from '@/shared/guards';

export const MESSAGE_CHANNEL = 'web-access-assistant';

// ---------------------------------------------------------------------------
// Errors and results
// ---------------------------------------------------------------------------

export type MessageErrorCode =
  /** No tab is active in the panel's window. */
  | 'no-active-tab'
  /** The tab was closed or replaced while the request was in flight. */
  | 'tab-closed'
  /** Browser-internal or store pages that extensions are not allowed to read. */
  | 'unsupported-page'
  /** The extension has not been given access to this site yet. */
  | 'no-page-access'
  /** The page (or its main frame) is not ready or cannot receive messages. */
  | 'page-unavailable'
  /** The page did not answer in time. */
  | 'timeout'
  /** A message or reply failed validation. */
  | 'invalid-message'
  /** Cloud AI needs the user's OK for this site; the message is the origin. */
  | 'consent-required'
  /** Private mode is on or cloud AI is switched off. */
  | 'cloud-disabled'
  /** The AI proxy failed, timed out or returned something invalid. */
  | 'ai-unavailable'
  | 'unknown';

export interface MessageError {
  code: MessageErrorCode;
  /** Short, readable text that can be shown or spoken to the user as-is. */
  message: string;
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: MessageError };

export function ok<T>(data: T): Result<T> {
  return { ok: true, data };
}

export function fail<T = never>(code: MessageErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

// ---------------------------------------------------------------------------
// Payloads
// ---------------------------------------------------------------------------

/** Minimal page identity. Contains no page content beyond the title. */
export interface PageInfo {
  title: string;
  url: string;
  origin: string;
  /** Value of `<html lang>`, or null when the page does not declare one. */
  lang: string | null;
  readyState: DocumentReadyState;
}

/** Whether an element the user was told about is still the same element. */
export type ElementCheckResult =
  | { status: 'present' }
  | { status: 'changed'; role: string; name: string }
  | { status: 'removed' };

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

type Channel = { channel: typeof MESSAGE_CHANNEL };

/** Side panel → background. */
export type PanelRequest = Channel &
  (
    | { type: 'page/connect'; tabId: number }
    | { type: 'page/snapshot'; tabId: number }
    | { type: 'page/check-element'; tabId: number; elementId: string }
    | {
        type: 'ai/converse';
        tabId: number;
        input: string;
        conversation: ConversationTurn[];
        grant: CloudGrant;
      }
    | { type: 'ai/allow-site'; tabId: number }
    | ({ type: 'ai/describe-image'; grant: 'once' } & ImageDescriptionInput)
  );

/** Background → page agent. */
export type AgentRequest = Channel &
  (
    | { type: 'agent/ping' }
    | { type: 'agent/snapshot' }
    | { type: 'agent/check-element'; elementId: string }
  );

/** Page agent → extension pages (broadcast; not a request). */
export type AgentEvent = Channel & { type: 'agent/page-changed'; change: PageChange };

/** Background → side panel, after the toolbar button or shortcut gave access to the current tab. */
export type PanelEvent = Channel & { type: 'panel/reconnect'; windowId: number };

export interface ResponseMap {
  'page/connect': PageInfo;
  'page/snapshot': PageSnapshot;
  'page/check-element': ElementCheckResult;
  'ai/converse': { answer: ConverseAnswer; revision: number };
  'ai/allow-site': { origin: string };
  'ai/describe-image': ImageDescription;
  'agent/ping': PageInfo;
  'agent/snapshot': PageSnapshot;
  'agent/check-element': ElementCheckResult;
}

export type ResponseFor<R extends { type: keyof ResponseMap }> = Result<
  ResponseMap[R['type']]
>;

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function isOnChannel(value: unknown): value is UnknownRecord {
  return isRecord(value) && value.channel === MESSAGE_CHANNEL;
}

function isTabId(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function isElementId(value: unknown): value is string {
  return typeof value === 'string' && /^e\d{1,9}$/.test(value);
}

export function isPanelRequest(value: unknown): value is PanelRequest {
  if (!isOnChannel(value)) return false;

  switch (value.type) {
    case 'page/connect':
    case 'page/snapshot':
      return isTabId(value.tabId);
    case 'page/check-element':
      return isTabId(value.tabId) && isElementId(value.elementId);
    case 'ai/converse':
      return (
        isTabId(value.tabId) &&
        typeof value.input === 'string' &&
        value.input.trim().length > 0 &&
        value.input.length <= 2000 &&
        (value.grant === 'once' || value.grant === 'none') &&
        Array.isArray(value.conversation) &&
        value.conversation.length <= 20 &&
        value.conversation.every(
          (turn) =>
            isRecord(turn) &&
            (turn.role === 'user' || turn.role === 'assistant') &&
            typeof turn.text === 'string',
        )
      );
    case 'ai/allow-site':
      return isTabId(value.tabId);
    case 'ai/describe-image':
      return value.grant === 'once' && isImageDescriptionInput(value);
    default:
      return false;
  }
}

export function isConverseReply(value: unknown): value is { answer: ConverseAnswer; revision: number } {
  return isRecord(value) && isConverseAnswer(value.answer) && typeof value.revision === 'number';
}

export function isAllowSiteReply(value: unknown): value is { origin: string } {
  return isRecord(value) && typeof value.origin === 'string';
}

export function isAgentRequest(value: unknown): value is AgentRequest {
  if (!isOnChannel(value)) return false;

  switch (value.type) {
    case 'agent/ping':
    case 'agent/snapshot':
      return true;
    case 'agent/check-element':
      return isElementId(value.elementId);
    default:
      return false;
  }
}

export function isElementCheckResult(value: unknown): value is ElementCheckResult {
  if (!isRecord(value)) return false;

  switch (value.status) {
    case 'present':
    case 'removed':
      return true;
    case 'changed':
      return typeof value.role === 'string' && typeof value.name === 'string';
    default:
      return false;
  }
}

const READY_STATES: readonly string[] = ['loading', 'interactive', 'complete'];

export function isPageInfo(value: unknown): value is PageInfo {
  return (
    isRecord(value) &&
    typeof value.title === 'string' &&
    typeof value.url === 'string' &&
    typeof value.origin === 'string' &&
    (value.lang === null || typeof value.lang === 'string') &&
    typeof value.readyState === 'string' &&
    READY_STATES.includes(value.readyState)
  );
}

const ERROR_CODES: readonly MessageErrorCode[] = [
  'no-active-tab',
  'tab-closed',
  'unsupported-page',
  'no-page-access',
  'page-unavailable',
  'timeout',
  'invalid-message',
  'consent-required',
  'cloud-disabled',
  'ai-unavailable',
  'unknown',
];

function isMessageError(value: unknown): value is MessageError {
  return (
    isRecord(value) &&
    typeof value.message === 'string' &&
    ERROR_CODES.includes(value.code as MessageErrorCode)
  );
}

/**
 * Validates a reply. A reply that fails validation becomes an
 * `invalid-message` error rather than being passed on.
 */
export function parseResult<T>(
  value: unknown,
  isData: (data: unknown) => data is T,
): Result<T> {
  if (isRecord(value)) {
    if (value.ok === true && isData(value.data)) return ok(value.data);
    if (value.ok === false && isMessageError(value.error)) {
      return { ok: false, error: value.error };
    }
  }

  return fail('invalid-message', 'The assistant received an unexpected reply.');
}

// ---------------------------------------------------------------------------
// Constructors
// ---------------------------------------------------------------------------

export function pageConnectRequest(tabId: number): PanelRequest {
  return { channel: MESSAGE_CHANNEL, type: 'page/connect', tabId };
}

export function pageSnapshotRequest(tabId: number): PanelRequest {
  return { channel: MESSAGE_CHANNEL, type: 'page/snapshot', tabId };
}

export function pageCheckElementRequest(tabId: number, elementId: string): PanelRequest {
  return { channel: MESSAGE_CHANNEL, type: 'page/check-element', tabId, elementId };
}

export function aiConverseRequest(
  tabId: number,
  input: string,
  conversation: ConversationTurn[],
  grant: CloudGrant,
): PanelRequest {
  return { channel: MESSAGE_CHANNEL, type: 'ai/converse', tabId, input, conversation, grant };
}

export function aiAllowSiteRequest(tabId: number): PanelRequest {
  return { channel: MESSAGE_CHANNEL, type: 'ai/allow-site', tabId };
}

export function imageDescriptionRequest(input: ImageDescriptionInput): PanelRequest {
  return { ...input, channel: MESSAGE_CHANNEL, type: 'ai/describe-image', grant: 'once' };
}

export function agentPingRequest(): AgentRequest {
  return { channel: MESSAGE_CHANNEL, type: 'agent/ping' };
}

export function agentSnapshotRequest(): AgentRequest {
  return { channel: MESSAGE_CHANNEL, type: 'agent/snapshot' };
}

export function agentCheckElementRequest(elementId: string): AgentRequest {
  return { channel: MESSAGE_CHANNEL, type: 'agent/check-element', elementId };
}

export function pageChangedEvent(change: PageChange): AgentEvent {
  return { channel: MESSAGE_CHANNEL, type: 'agent/page-changed', change };
}

export function panelReconnectEvent(windowId: number): PanelEvent {
  return { channel: MESSAGE_CHANNEL, type: 'panel/reconnect', windowId };
}

export function isPanelReconnectEvent(value: unknown): value is PanelEvent {
  return isOnChannel(value) && value.type === 'panel/reconnect' && isTabId(value.windowId);
}

export { isOnChannel, isRecord };

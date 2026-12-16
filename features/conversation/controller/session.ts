import type { Result } from '@/shared/messaging/protocol';
import type { PageSnapshot } from '@/features/page-model/types';
import type { CloudGrant, ConversationTurn, ConverseAnswer } from '@/features/ai/types';
import type { AssistantTurn, ProposedActionKind } from '../types';
import type { ListedResults } from './intents/references';

/**
 * Session state and the small building blocks every reply uses. State lives
 * in memory and is passed in and out explicitly, so it is easy to test and to
 * clear.
 */

export interface OfferOption {
  action: ProposedActionKind;
  targetId: string;
  /** How the option is phrased in the question, e.g. "scroll there". */
  phrase: string;
}

export interface ActionOffer {
  options: OfferOption[];
}

export type PendingChoice =
  | { type: 'action'; action: ProposedActionKind }
  | { type: 'describe' }
  | { type: 'offer'; query: string };

export interface SessionState {
  /** The numbered list shown most recently ("the second one" refers to it). */
  listed: ListedResults | null;
  /** The element discussed most recently ("it", "that one"). */
  selectedId: string | null;
  lastAnswer: string | null;
  /** Waiting for the user to pick from a list before acting. */
  pendingChoice: PendingChoice | null;
  /** Actions just offered for one item ("scroll there, focus on it, or open it?"). */
  offer: ActionOffer | null;
  /** Recent turns, sent to the AI so follow-ups make sense. */
  history: ConversationTurn[];
  /** Waiting for "allow once / always / no" before sending a request to the cloud. */
  pendingConsent: { input: string; origin: string } | null;
  /** Sites the user said "no" to this session: answered locally without asking again. */
  declinedOrigins: string[];
}

export const INITIAL_SESSION: SessionState = {
  listed: null,
  selectedId: null,
  lastAnswer: null,
  pendingChoice: null,
  offer: null,
  history: [],
  pendingConsent: null,
  declinedOrigins: [],
};

export interface ControllerContext {
  getSnapshot: () => Promise<Result<PageSnapshot>>;
  hasPendingAction: boolean;
  /** Sends the request to Gemini through the background worker. Absent = local only. */
  askAI?: (input: string, history: ConversationTurn[], grant: CloudGrant) => Promise<Result<{ answer: ConverseAnswer }>>;
  /** Stores "always allow on this site" in the background worker. */
  allowSite?: () => Promise<Result<{ origin: string }>>;
}

export interface ControllerResult {
  turn: AssistantTurn;
  state: SessionState;
}

/** A plain reply; remembers it for "repeat". */
export function reply(message: string, state: SessionState, extra: Partial<AssistantTurn> = {}): ControllerResult {
  return { turn: { message, ...extra }, state: { ...state, lastAnswer: message } };
}

/** Same turn with different words (e.g. a note added to a fallback answer). */
export function withMessage(result: ControllerResult, message: string): ControllerResult {
  return { turn: { ...result.turn, message }, state: { ...result.state, lastAnswer: message } };
}

/** Forgets pending choices and offers: a new request replaces them. */
export function clearPending(state: SessionState): SessionState {
  return { ...state, pendingChoice: null, offer: null };
}

/** Runs `run` with the current snapshot, or replies with the reason there isn't one. */
export async function withSnapshot(
  ctx: ControllerContext,
  state: SessionState,
  run: (snapshot: PageSnapshot) => ControllerResult | Promise<ControllerResult>,
): Promise<ControllerResult> {
  const result = await ctx.getSnapshot();
  if (!result.ok) return reply(result.error.message, state);
  return run(result.data);
}

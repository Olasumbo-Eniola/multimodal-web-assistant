import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { byId, elementsFor } from '@/features/page-model/queries';
import type { CloudGrant, ConverseAnswer } from '@/features/ai/types';
import { normaliseName } from '@/shared/text/text';
import type { Intent } from '../intents/intents';
import { parseReference, pluralKind, resolveReference } from '../intents/references';
import { offerQuestion, standardPhrase } from '../local/actions';
import {
  reply,
  withMessage,
  type ControllerContext,
  type ControllerResult,
  type OfferOption,
  type SessionState,
} from '../session';

/**
 * The Gemini route: free-form conversation goes to Gemini (through the
 * background worker, which enforces consent and private mode). Its reply is
 * checked against the page before it is used, and the local answer is the
 * fallback.
 */

/** Fixed commands stay local; everything conversational goes to the AI. */
const LOCAL_INTENTS = new Set<Intent['type']>(['cancel', 'repeat', 'more', 'clear', 'help', 'speech-control', 'list']);
const MAX_OFFERS = 3;

const CONSENT_MESSAGE =
  'To answer that, I’d send your question and this page’s text to Google Gemini, and sometimes a picture of what’s on screen. Form entries are never sent, and no picture is taken while a password or card number is filled in. Allow once, always allow on this site, or no?';
const UNAVAILABLE_NOTE = '(I couldn’t reach the AI service, so that was a basic answer.)';

export async function routesToAI(intent: Intent, state: SessionState, ctx: ControllerContext): Promise<boolean> {
  if (LOCAL_INTENTS.has(intent.type)) return false;

  // "Go to Contact" / "the second one": act locally when it names something exactly.
  if (intent.type === 'navigation' || intent.type === 'describe') {
    if (!intent.target) return intent.type === 'describe';
    const snapshot = await ctx.getSnapshot();
    if (!snapshot.ok) return false;
    return resolveReference(parseReference(intent.target), snapshot.data, state).status === 'not-found';
  }

  return true;
}

/** Keeps only offers that target a real item with an action that fits it, one per action. */
function validOffers(answer: ConverseAnswer, snapshot: PageSnapshot): OfferOption[] {
  const elements = byId(snapshot);
  const seen = new Set<string>();
  const options: OfferOption[] = [];

  for (const offer of answer.offers) {
    const element = elements.get(offer.targetId);
    if (!element) continue;
    if (offer.action === 'click' && element.kind !== 'link' && element.kind !== 'button') continue;
    // "Scroll there" twice to different items would be confusing.
    if (seen.has(offer.action)) continue;
    seen.add(offer.action);
    options.push({ action: offer.action, targetId: offer.targetId, phrase: standardPhrase(offer.action, element) });
    if (options.length === MAX_OFFERS) break;
  }

  return options;
}

/**
 * What a screen reader user needs to reach an item on their own, from the page
 * itself rather than the model: its exact name (for the elements list or page
 * search) and its type and level (e.g. press 2 for level 2 headings). No
 * position counts: they rarely match the screen reader's own count.
 * The name is left out when the reply already quotes it exactly.
 */
export function locationHint(element: SnapshotElement, replyText: string): string {
  const what =
    element.kind === 'heading'
      ? `a level ${element.level ?? '?'} heading`
      : element.kind === 'field'
        ? 'a form field'
        : `a ${pluralKind(element.kind).replace(/s$/, '')}`;
  const named = element.name && normaliseName(replyText).includes(normaliseName(element.name));
  const subject = named || !element.name ? 'It’s' : `“${element.name}” is`;

  return `${subject} ${what}.`;
}

/** The item the answer points at: a cited heading first, else the first offered item, else any cited item. */
function anchorElement(answer: ConverseAnswer, options: OfferOption[], snapshot: PageSnapshot): SnapshotElement | undefined {
  const cited = elementsFor(snapshot, answer.citations);
  const offered = elementsFor(snapshot, options.map((o) => o.targetId));

  // An offered link with the same name as a cited heading is the same place; point at the heading.
  return (
    cited.find((e) => e.kind === 'heading') ??
    offered.find((e) => e.kind === 'heading') ??
    offered[0] ??
    cited.find((e) => e.kind !== 'landmark')
  );
}

/** Turns a validated Gemini answer into the reply, offers and session state. */
function fromAnswer(answer: ConverseAnswer, snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const text = answer.text.trim();
  const offered = validOffers(answer, snapshot);
  // Location help only when the answer points somewhere (offers are only given for finding things).
  const anchor = offered.length ? anchorElement(answer, offered, snapshot) : undefined;
  // "Scroll there" and "move focus to it" go to the item the message names; "open it" keeps its link.
  const options = offered.map((o) => (anchor && o.action !== 'click' ? { ...o, targetId: anchor.id } : o));
  const message = options.length ? `${text}${anchor ? ` ${locationHint(anchor, text)}` : ''} ${offerQuestion(options)}` : text;
  const cited = anchor?.id ?? answer.citations.find((id) => byId(snapshot).has(id));

  return {
    turn: { message },
    state: {
      ...state,
      offer: options.length ? { options } : null,
      selectedId: cited ?? options[0]?.targetId ?? state.selectedId,
      lastAnswer: message,
    },
  };
}

export async function aiTurn(
  input: string,
  state: SessionState,
  ctx: ControllerContext,
  grant: CloudGrant,
  fallback: () => Promise<ControllerResult>,
): Promise<ControllerResult> {
  const snapshot = await ctx.getSnapshot();
  if (!snapshot.ok) return reply(snapshot.error.message, state);
  if (!ctx.askAI || state.declinedOrigins.includes(snapshot.data.page.origin)) return fallback();

  const result = await ctx.askAI(input, state.history, grant);
  if (result.ok) return fromAnswer(result.data.answer, snapshot.data, state);

  switch (result.error.code) {
    case 'consent-required': {
      const origin = result.error.message;
      return reply(CONSENT_MESSAGE, { ...state, pendingConsent: { input, origin } }, { consentRequest: { origin } });
    }
    case 'cloud-disabled':
      return fallback();
    case 'ai-unavailable': {
      const local = await fallback();
      return withMessage(local, `${local.turn.message}\n${UNAVAILABLE_NOTE}`);
    }
    default:
      return reply(result.error.message, state);
  }
}

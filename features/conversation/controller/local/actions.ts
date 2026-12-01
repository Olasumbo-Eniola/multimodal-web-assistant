import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { naturalList } from '@/shared/text/lists';
import { normaliseInput } from '@/shared/text/text';
import type { ProposedAction, ProposedActionKind } from '../../types';
import { reply, type ActionOffer, type ControllerResult, type OfferOption, type SessionState } from '../session';
import { shortDescription } from '../text/describe';

/**
 * Offering and proposing actions on page items. Nothing here acts on the page:
 * a proposed action is shown for the user to confirm.
 */

/** Same wording every time, so offers are predictable by ear. */
export function standardPhrase(action: ProposedActionKind, element: SnapshotElement): string {
  if (action === 'navigate') return 'scroll there';
  if (action === 'focus') return 'move focus to it';
  return element.kind === 'button' ? 'press it' : 'open it';
}

export function offerQuestion(options: readonly OfferOption[]): string {
  return `Do you want me to ${naturalList(options.map((o) => o.phrase), 'or')}?`;
}

function actionFor(action: ProposedActionKind, element: SnapshotElement): ProposedAction {
  const verb =
    action === 'click'
      ? element.kind === 'link'
        ? 'Follow link'
        : 'Activate'
      : action === 'focus'
        ? 'Move focus to'
        : 'Go to';

  return {
    id: crypto.randomUUID(),
    kind: action,
    targetId: element.id,
    summary: `${verb} ${element.name ? `“${element.name}”` : 'this item'}`,
    targetDescription: shortDescription(element),
  };
}

export function proposeAction(action: ProposedActionKind, element: SnapshotElement, state: SessionState) {
  return reply(
    `I found ${shortDescription(element)}. Please confirm before I do anything on the page.`,
    { ...state, selectedId: element.id, pendingChoice: null },
    { proposedAction: actionFor(action, element) },
  );
}

/** Reply to "scroll there" / "open it" / "yes" after an offer; null when the input is something else. */
export function answerOffer(input: string, offer: ActionOffer, snapshot: PageSnapshot, state: SessionState): ControllerResult | null {
  const text = normaliseInput(input);
  const cleared = { ...state, offer: null };
  const choices = naturalList(offer.options.map((o) => o.phrase), 'or');

  if (/^(no|nope|no thanks|not now|nah)\b/.test(text)) return reply('Okay.', cleared);

  const pick = (action: ProposedActionKind) => offer.options.find((o) => o.action === action);
  let option: OfferOption | undefined;

  if (/\b(scroll|go there|take me|show me|jump)\b/.test(text)) option = pick('navigate');
  else if (/\bfocus\b/.test(text)) option = pick('focus');
  else if (/\b(open|click|follow|press|activate|visit)\b/.test(text)) option = pick('click');
  else if (/^(yes|yeah|yep|sure|ok(ay)?|please|do it|go ahead)\b/.test(text)) {
    if (offer.options.length !== 1) return reply(`Should I ${choices}?`, state);
    option = offer.options[0];
  } else {
    return null;
  }

  if (!option) return reply(`I can ${choices}. Which would you like?`, state);

  const element = snapshot.elements.find((e) => e.id === option.targetId);
  if (!element) {
    return reply('That item is no longer on the page; it may have changed. Ask me again and I’ll look for it.', cleared);
  }

  return proposeAction(option.action, element, cleared);
}

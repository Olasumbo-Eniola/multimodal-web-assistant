import type { Intent } from '../intents/intents';
import { parseReference, resolveReference } from '../intents/references';
import {
  clearPending,
  INITIAL_SESSION,
  reply,
  withSnapshot,
  type ControllerContext,
  type ControllerResult,
  type SessionState,
} from '../session';
import { proposeAction } from './actions';
import { describeElement, formOverview, handleResolution, listImages, listKind, showList } from './lists';
import { locate } from './locate';
import { identify, overview, summary, topic } from './pageInfo';
import { search } from './search';

/**
 * Answers an intent on this device, from the page snapshot only. Used for
 * fixed commands, and as the fallback when cloud AI is off or unreachable.
 */

const HELP_TEXT = [
  'Here are some things you can ask:',
  '“What is on this page?” for an overview, or “what is this page about?”.',
  '“List the headings”, “list links”, “list buttons”, “list form fields” or “list images”.',
  '“Tell me about the second one” after a list, or “what is the Apply link?”.',
  '“Find fees” to search the page.',
  '“Read entry requirements” to hear the text under a heading.',
  '“Go to the contact section”: I’ll show the action for you to confirm.',
  '“Repeat”, “more”, “cancel”, and “clear conversation”.',
  'Speech and settings: “speak faster”, “open settings”.',
].join('\n');

export async function localTurn(intent: Intent, state: SessionState, ctx: ControllerContext): Promise<ControllerResult> {
  const cleared = clearPending(state);
  const onPage = (run: Parameters<typeof withSnapshot>[2]) => withSnapshot(ctx, cleared, run);

  switch (intent.type) {
    case 'cancel':
      return reply(
        ctx.hasPendingAction || state.pendingChoice ? 'Cancelled. Nothing was changed on the page.' : 'There is nothing to cancel.',
        cleared,
        { cancelPending: true },
      );

    case 'repeat':
      return { turn: { message: state.lastAnswer ?? 'I haven’t said anything yet.' }, state };

    case 'more': {
      const listed = state.listed;
      if (!listed || listed.shown >= listed.ids.length) return reply('There is nothing more to show.', cleared);
      return withSnapshot(ctx, state, (snapshot) => showList(snapshot, listed, `More ${listed.label}:`, state));
    }

    case 'clear':
      return { turn: { message: 'Conversation cleared.', clearConversation: true }, state: INITIAL_SESSION };

    case 'help':
      return reply(HELP_TEXT, cleared);

    case 'speech-control':
      return reply(
        'The assistant doesn’t read responses aloud yet, so there is nothing to pause or resume. Your screen reader works as usual.',
        cleared,
      );

    case 'identify':
      return onPage((snapshot) => identify(snapshot, cleared));

    case 'overview':
      return onPage((snapshot) => overview(snapshot, cleared));

    case 'locate':
      return onPage((snapshot) => locate(intent.query, snapshot, cleared));

    case 'topic':
      return onPage((snapshot) => topic(snapshot, cleared));

    case 'summary':
      return onPage((snapshot) => summary(intent.target, snapshot, cleared));

    case 'list':
      return onPage((snapshot) => listKind(intent.kind, snapshot, cleared));

    case 'form':
      return onPage((snapshot) => formOverview(snapshot, cleared));

    case 'navigation':
      if (!intent.target) return reply('Where would you like to go? Name a heading, link, button or field.', cleared);
      return onPage((snapshot) =>
        handleResolution(
          resolveReference(parseReference(intent.target), snapshot, cleared),
          snapshot,
          cleared,
          (element) => proposeAction(intent.action, element, cleared),
          { type: 'action', action: intent.action },
        ),
      );

    case 'image':
      return onPage((snapshot) => {
        const reference = parseReference(intent.target);
        const specific = reference.ordinal !== undefined || reference.pronoun || reference.name;
        if (!specific) return listImages(snapshot, cleared);

        return handleResolution(
          resolveReference({ ...reference, kind: 'image' }, snapshot, cleared),
          snapshot,
          cleared,
          (element) => describeElement(element, snapshot, cleared),
          { type: 'describe' },
        );
      });

    case 'find':
      return onPage((snapshot) => search(intent.query, snapshot, cleared, false));

    case 'describe':
      return onPage((snapshot) => {
        const reference = parseReference(intent.target);
        const resolution = resolveReference(reference, snapshot, cleared);

        // "What is the main topic?" names nothing on the page: search instead.
        if (resolution.status === 'not-found' && reference.ordinal === undefined && !reference.pronoun) {
          return search(intent.target, snapshot, cleared, true);
        }

        return handleResolution(
          resolution,
          snapshot,
          cleared,
          (element) => describeElement(element, snapshot, cleared),
          { type: 'describe' },
        );
      });

    case 'question':
      return onPage((snapshot) => search(intent.text, snapshot, cleared, true));
  }
}

import type { ConversationTurn } from '@/features/ai/types';
import { answerConsent } from './ai/consent';
import { aiTurn, routesToAI } from './ai/aiTurn';
import { classifyIntent } from './intents/intents';
import { isBareReference, parseReference, resolveReference } from './intents/references';
import { interpretSettingsCommand, interpretUiCommand } from './intents/settingsCommands';
import { answerOffer, proposeAction } from './local/actions';
import { describeElement, handleResolution } from './local/lists';
import { localTurn } from './local/localTurn';
import { offerFor } from './local/locate';
import {
  clearPending,
  reply,
  withSnapshot,
  type ControllerContext,
  type ControllerResult,
  type SessionState,
} from './session';

/**
 * The dialogue controller: turns one user input into one assistant turn.
 *
 * Order: settings/UI commands → answer to a pending question (consent, an
 * offered action, "which one?") → classify → fixed commands locally,
 * everything else through Gemini with the local answer as fallback.
 */

export {
  INITIAL_SESSION,
  type ActionOffer,
  type ControllerContext,
  type ControllerResult,
  type OfferOption,
  type SessionState,
} from './session';

const HISTORY_TURNS = 6;
/** A reply this short to "which one?" is treated as a choice, not a new request. */
const CHOICE_MAX_WORDS = 4;

async function respond(input: string, state: SessionState, ctx: ControllerContext): Promise<ControllerResult> {
  const uiCommand = interpretUiCommand(input);
  if (uiCommand) return reply(uiCommand.message, state, { uiCommand: uiCommand.uiCommand });

  const settings = interpretSettingsCommand(input);
  if (settings) {
    return reply(settings.message, state, {
      settingsAdjustment: settings.settingsAdjustment,
      settingsPatch: settings.settingsPatch,
    });
  }

  if (state.pendingConsent) {
    const consented = await answerConsent(input, state.pendingConsent, state, ctx, respond);
    if (consented) return consented;
    state = { ...state, pendingConsent: null };
  }

  if (state.offer) {
    const offer = state.offer;
    const snapshot = await ctx.getSnapshot();
    const answered = snapshot.ok ? answerOffer(input, offer, snapshot.data, state) : null;
    if (answered) return answered;
  }

  const intent = classifyIntent(input);

  // Answering "which one do you mean?" with "2", "the second one" or a short name.
  // Commands like "cancel" still win because they classify as something else.
  const pending = state.pendingChoice;
  const isChoiceAnswer =
    pending !== null &&
    state.listed !== null &&
    (intent.type === 'describe' || intent.type === 'question') &&
    (isBareReference(input) || input.trim().split(/\s+/).length <= CHOICE_MAX_WORDS);

  if (isChoiceAnswer && pending) {
    return withSnapshot(ctx, state, (snapshot) =>
      handleResolution(
        resolveReference(parseReference(input), snapshot, state),
        snapshot,
        state,
        (element) =>
          pending.type === 'action'
            ? proposeAction(pending.action, element, state)
            : pending.type === 'offer'
              ? offerFor(element, pending.query, snapshot, state)
              : describeElement(element, snapshot, state),
        pending,
      ),
    );
  }

  if (ctx.askAI && (await routesToAI(intent, state, ctx))) {
    return aiTurn(input, clearPending(state), ctx, 'none', () => localTurn(intent, state, ctx));
  }

  return localTurn(intent, state, ctx);
}

/** Handles one input and records it in the short history sent with AI requests. */
export async function handleInput(input: string, state: SessionState, ctx: ControllerContext): Promise<ControllerResult> {
  const result = await respond(input, state, ctx);
  if (result.turn.clearConversation) return result;

  const history: ConversationTurn[] = [
    ...result.state.history,
    { role: 'user' as const, text: input },
    { role: 'assistant' as const, text: result.turn.message },
  ].slice(-HISTORY_TURNS);

  return { ...result, state: { ...result.state, history } };
}

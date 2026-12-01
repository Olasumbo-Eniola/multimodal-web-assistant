import { normaliseInput } from '@/shared/text/text';
import { reply, withMessage, type ControllerContext, type ControllerResult, type SessionState } from '../session';
import { aiTurn } from './aiTurn';

/** Answers the "allow once / always on this site / no" question for cloud AI. */

type Respond = (input: string, state: SessionState, ctx: ControllerContext) => Promise<ControllerResult>;

/**
 * Reply to the consent question; null when the input is about something
 * else. `respond` re-runs the original request (passed in to avoid an import
 * cycle with the controller).
 */
export async function answerConsent(
  input: string,
  pending: { input: string; origin: string },
  state: SessionState,
  ctx: ControllerContext,
  respond: Respond,
): Promise<ControllerResult | null> {
  const text = normaliseInput(input);
  const cleared = { ...state, pendingConsent: null };
  const localOnly = (from: SessionState) => respond(pending.input, from, { ...ctx, askAI: undefined });

  if (/\balways\b/.test(text)) {
    const allowed = ctx.allowSite ? await ctx.allowSite() : null;
    if (!allowed?.ok) return reply(allowed?.error.message ?? 'I couldn’t save that permission.', cleared);
    return aiTurn(pending.input, cleared, ctx, 'none', () => localOnly(cleared));
  }

  if (/^(allow( once)?|once|yes|yeah|yep|ok(ay)?|sure|go ahead|just this once)\b/.test(text)) {
    return aiTurn(pending.input, cleared, ctx, 'once', () => localOnly(cleared));
  }

  if (/^(no|nope|nah|don'?t|do not|never|deny)\b/.test(text)) {
    const declined = { ...cleared, declinedOrigins: [...new Set([...cleared.declinedOrigins, pending.origin])] };
    const local = await localOnly(declined);
    return withMessage(local, `Okay, I won’t send anything from this site. ${local.turn.message}`);
  }

  return null;
}

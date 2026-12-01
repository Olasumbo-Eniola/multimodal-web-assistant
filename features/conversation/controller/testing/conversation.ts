import type { AssistantTurn } from '../../types';
import { handleInput } from '../controller';
import { INITIAL_SESSION, type ControllerContext, type SessionState } from '../session';

/** Test helper: runs a scripted conversation and returns every reply and the final state. */
export async function runConversation(ctx: ControllerContext, ...inputs: string[]) {
  let state: SessionState = INITIAL_SESSION;
  const turns: AssistantTurn[] = [];

  for (const input of inputs) {
    const result = await handleInput(input, state, ctx);
    state = result.state;
    turns.push(result.turn);
  }

  return { turns, state };
}

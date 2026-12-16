// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { snapshotFromHtml } from '@/features/page-model/testing/snapshotFixture';
import type { PageSnapshot } from '@/features/page-model/types';
import { fail, ok, type Result } from '@/shared/messaging/protocol';
import type { CloudGrant, ConversationTurn, ConverseAnswer } from '@/features/ai/types';
import type { ControllerContext } from '../session';
import { runConversation } from '../testing/conversation';

const PAGE = `
  <main>
    <h1>Store</h1><p>Welcome.</p>
    <h2>Up to 55% off clothing &amp; more</h2>
    <a href="/clothing">See more</a>
    <h2>Contact</h2><p>Email us.</p>
  </main>`;

let snapshot: PageSnapshot;
let askAI: ReturnType<typeof vi.fn<(input: string, history: ConversationTurn[], grant: CloudGrant) => Promise<Result<{ answer: ConverseAnswer }>>>>;
let allowSite: ReturnType<typeof vi.fn>;
let ctx: ControllerContext;
let allowed: boolean;

const idOf = (name: string) => snapshot.elements.find((e) => e.name === name)!.id;

beforeEach(() => {
  snapshot = snapshotFromHtml(PAGE, { title: 'Store', url: 'https://shop.example/' });
  allowed = true;
  askAI = vi.fn(async (_input, _history, grant) =>
    allowed || grant === 'once'
      ? ok({ answer: { text: 'This is Store’s home page.', citations: [], notFound: false, offers: [] } })
      : fail('consent-required', 'https://shop.example'),
  );
  allowSite = vi.fn(async () => {
    allowed = true;
    return ok({ origin: 'https://shop.example' });
  });
  ctx = {
    getSnapshot: async () => ok(snapshot),
    hasPendingAction: false,
    askAI,
    allowSite: allowSite as unknown as ControllerContext['allowSite'],
  };
});

const converse = (...inputs: string[]) => runConversation(ctx, ...inputs);

describe('Gemini route', () => {
  it('sends free-form questions to the AI and replies with its text', async () => {
    const { turns } = await converse('what page is this');

    expect(turns[0]!.message).toBe('This is Store’s home page.');
    expect(askAI).toHaveBeenCalledWith('what page is this', [], 'none');
  });

  it('keeps fixed commands and exact references local', async () => {
    await converse('list headings', 'more', 'repeat', 'help', 'go to contact');

    expect(askAI).not.toHaveBeenCalled();
  });

  it('turns valid offers into a question and drops invalid ones', async () => {
    askAI.mockResolvedValueOnce(
      ok({
        answer: {
          text: 'Shirts are in the “Up to 55% off clothing & more” section.',
          citations: [],
          notFound: false,
          offers: [
            { action: 'navigate', targetId: idOf('Up to 55% off clothing & more'), phrase: 'scroll there' },
            { action: 'click', targetId: idOf('Up to 55% off clothing & more'), phrase: 'click the heading' },
            { action: 'click', targetId: idOf('See more'), phrase: 'open its page' },
            { action: 'focus', targetId: 'e9999', phrase: 'focus a ghost' },
          ],
        },
      }),
    );

    const { turns, state } = await converse('where can i find shirts', 'open it');

    expect(turns[0]!.message).toBe(
      'Shirts are in the “Up to 55% off clothing & more” section. It’s a level 2 heading. Do you want me to scroll there or open it?',
    );
    expect(turns[1]!.proposedAction).toMatchObject({ kind: 'click', targetId: idOf('See more') });
    expect(state.offer).toBeNull();
  });

  it('gives the exact name when the reply rewords it, so it can be found by screen reader', async () => {
    askAI.mockResolvedValueOnce(
      ok({
        answer: {
          text: 'The page suggests shirts would be in the up to 55 percent off clothing and more section.',
          citations: [idOf('Up to 55% off clothing & more')],
          notFound: false,
          offers: [
            { action: 'navigate', targetId: idOf('See more'), phrase: 'scroll to the clothing link' },
            { action: 'focus', targetId: idOf('See more'), phrase: 'move focus to the clothing link' },
          ],
        },
      }),
    );

    const { turns, state } = await converse('where can i find shirts');

    expect(turns[0]!.message).toBe(
      'The page suggests shirts would be in the up to 55 percent off clothing and more section. “Up to 55% off clothing & more” is a level 2 heading. Do you want me to scroll there or move focus to it?',
    );
    expect(state.selectedId).toBe(idOf('Up to 55% off clothing & more'));
    expect(state.offer?.options.map((o) => o.targetId)).toEqual([
      idOf('Up to 55% off clothing & more'),
      idOf('Up to 55% off clothing & more'),
    ]);
  });

  it('adds no location line to answers that point nowhere', async () => {
    const { turns } = await converse('what page is this');

    expect(turns[0]!.message).toBe('This is Store’s home page.');
  });

  it('sends recent turns with follow-ups', async () => {
    await converse('what page is this', 'and who runs it');

    expect(askAI.mock.calls[1]![1]).toEqual([
      { role: 'user', text: 'what page is this' },
      { role: 'assistant', text: 'This is Store’s home page.' },
    ]);
  });

  it('asks for consent, then sends once on “allow once”', async () => {
    allowed = false;
    const { turns } = await converse('what page is this', 'allow once', 'what is this about');

    expect(turns[0]!.consentRequest).toEqual({ origin: 'https://shop.example' });
    expect(turns[0]!.message).toMatch(/Allow once, always allow on this site, or no\?$/);
    expect(turns[1]!.message).toBe('This is Store’s home page.');
    expect(askAI.mock.calls[1]![2]).toBe('once');
    // A one-time grant doesn't carry over to the next question.
    expect(turns[2]!.consentRequest).toBeDefined();
  });

  it('remembers “always allow on this site”', async () => {
    allowed = false;
    const { turns } = await converse('what page is this', 'always allow on this site', 'what is this about');

    expect(allowSite).toHaveBeenCalledOnce();
    expect(turns[1]!.message).toBe('This is Store’s home page.');
    expect(turns[2]!.consentRequest).toBeUndefined();
  });

  it('answers locally after “no” and stops asking on this site', async () => {
    allowed = false;
    const { turns } = await converse('what page is this', 'no', 'what is this about');

    expect(turns[1]!.message).toMatch(/^Okay, I won’t send anything from this site\. This is Shop’s home page\./);
    expect(turns[2]!.consentRequest).toBeUndefined();
    expect(askAI).toHaveBeenCalledTimes(1);
  });

  it('answers locally in private mode, without a note', async () => {
    askAI.mockResolvedValue(fail('cloud-disabled', 'Private mode is on, so I answered on this device.'));
    const { turns } = await converse('what page is this');

    expect(turns[0]!.message).toBe('This is Shop’s home page. Do you need help with anything?');
  });

  it('falls back to a local answer with a short note when the service fails', async () => {
    askAI.mockResolvedValue(fail('ai-unavailable', 'x'));
    const { turns } = await converse('what page is this');

    expect(turns[0]!.message).toBe(
      'This is Shop’s home page. Do you need help with anything?\n(I couldn’t reach the AI service, so that was a basic answer.)',
    );
  });
});

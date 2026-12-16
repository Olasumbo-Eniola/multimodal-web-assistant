// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { snapshotFromHtml } from '@/features/page-model/testing/snapshotFixture';
import type { PageSnapshot } from '@/features/page-model/types';
import { handleInput } from './controller';
import { INITIAL_SESSION, type ControllerContext } from './session';
import { runConversation } from './testing/conversation';

const PAGE = `
  <a href="#main">Skip to main content</a>
  <nav aria-label="Main"><a href="/">Home</a><a href="/contact">Contact us</a></nav>
  <main id="main">
    <h1>Computer Science BSc</h1>
    <p>A three year programme. Tuition fees are 9,250 pounds per year.</p>
    <h2>Entry requirements</h2>
    <p>Five credits including Mathematics and English.</p>
    <a href="/apply">Apply</a>
    <a href="/apply-intl">Apply</a>
    <h2>Contact</h2>
    <p>Email the admissions office.</p>
    <img src="x.jpg">
    <form aria-label="Enquiry">
      <label for="n">Name</label><input id="n" required value="Ada">
      <label for="p">Password</label><input id="p" type="password" value="secret123">
      <button>Send</button>
    </form>
  </main>`;

let snapshot: PageSnapshot;
let ctx: ControllerContext;

beforeEach(() => {
  snapshot = snapshotFromHtml(PAGE, { title: 'CS BSc', url: 'https://uni.example/cs' });
  ctx = { getSnapshot: async () => ({ ok: true, data: snapshot }), hasPendingAction: false };
});

const converse = (...inputs: string[]) => runConversation(ctx, ...inputs);

describe('handleInput', () => {
  it('answers “what page is this” with just the page', async () => {
    const { turns } = await converse('what page is this');

    expect(turns[0]!.message).toBe('This is a page on Uni. Do you need help with anything?');
  });

  it('names a few sections when asked what is on the page', async () => {
    const { turns } = await converse('What is on this page?');

    expect(turns[0]!.message).toBe(
      'This is a page on Uni. It has sections like “Computer Science BSc”, “Entry requirements”, and “Contact”. Do you want to go to one of them?',
    );
  });

  it('answers “where can I find” with the section and offers actions', async () => {
    const { turns } = await converse('where can i find entry requirements');

    expect(turns[0]!.message).toBe(
      'You can find entry requirements in the “Entry requirements” section. Do you want me to scroll there or move focus to it?',
    );
  });

  it('turns a reply to the offer into a proposed action', async () => {
    const { turns, state } = await converse('where can i find entry requirements', 'scroll there');

    expect(turns[1]!.proposedAction?.kind).toBe('navigate');
    expect(turns[1]!.proposedAction?.summary).toBe('Go to “Entry requirements”');
    expect(state.offer).toBeNull();
  });

  it('asks which action when the reply to an offer is just “yes”', async () => {
    const { turns } = await converse('where can i find entry requirements', 'yes');

    expect(turns[1]!.message).toBe('Should I scroll there or move focus to it?');
    expect(turns[1]!.proposedAction).toBeUndefined();
  });

  it('offers to open or focus a link it finds', async () => {
    const { turns } = await converse('where is the home link');

    expect(turns[0]!.message).toMatch(/^There’s a “Home” link.*Do you want me to open it or move focus to it\?$/);
  });

  it('points to the section when several matching items sit in it', async () => {
    const { turns } = await converse('where is apply');

    expect(turns[0]!.message).toBe(
      'You can find apply in the “Entry requirements” section. Do you want me to scroll there or move focus to it?',
    );
  });

  it('states the page topic from the title, main heading and opening text', async () => {
    const { turns } = await converse('what is the main topic');
    const message = turns[0]!.message;

    expect(message).toContain('The page title is “CS BSc”.');
    expect(message).toContain('The main heading is “Computer Science BSc”.');
    expect(message).toContain('The main content begins: “A three year programme.');
    expect(message).toContain('not my own summary');
    expect(message).not.toContain('Skip to');
  });

  it('treats “what’s happening on the page” as an overview', async () => {
    const { turns } = await converse('what’s happening on the page');

    expect(turns[0]!.message).toMatch(/^This is a page on Uni\. It has sections like/);
  });

  it('never matches skip links or generic words when searching', async () => {
    const { turns } = await converse('what does the main content say about mathematics');
    const message = turns[0]!.message;

    expect(message).not.toContain('Skip to main content');
    expect(message).toContain('Mathematics');
  });

  it('resolves “the second one” against the last list', async () => {
    const { turns, state } = await converse('list headings', 'tell me about the second one');

    expect(turns[1]!.message).toContain('Heading level 2: Entry requirements.');
    expect(turns[1]!.message).toContain('Five credits');
    expect(state.selectedId).toBe(snapshot.elements.find((e) => e.name === 'Entry requirements')?.id);
  });

  it('follows up with “it” on the selected element', async () => {
    const { turns } = await converse('list form fields', '1', 'what is it');

    expect(turns[2]!.message).toContain('Name, text field.');
  });

  it('asks which one instead of picking arbitrarily, then continues', async () => {
    const { turns } = await converse('click apply', '2');

    expect(turns[0]!.proposedAction).toBeUndefined();
    expect(turns[0]!.message).toContain('Which one do you mean?');
    expect(turns[1]!.proposedAction).toMatchObject({ kind: 'click' });
    expect(turns[1]!.proposedAction?.targetId).toBe(
      snapshot.elements.filter((e) => e.name === 'Apply')[1]?.id,
    );
  });

  it('proposes, never performs, navigation', async () => {
    const { turns } = await converse('go to contact us');

    expect(turns[0]!.proposedAction).toMatchObject({ kind: 'navigate', summary: 'Go to “Contact us”' });
  });

  it('cancel beats a pending choice', async () => {
    const { turns, state } = await converse('click apply', 'cancel');

    expect(turns[1]!.cancelPending).toBe(true);
    expect(state.pendingChoice).toBeNull();
  });

  it('never reveals sensitive or typed values', async () => {
    const { turns } = await converse('list form fields', '2', 'list form fields', '1');
    const all = turns.map((t) => t.message).join(' ');

    expect(all).toContain('sensitive field');
    expect(all).not.toContain('secret123');
    expect(all).not.toContain('Ada');
  });

  it('searches page text and says when nothing matches', async () => {
    const found = await converse('find tuition fees');
    expect(found.turns[0]!.message).toContain('Tuition fees are 9,250 pounds per year.');

    const missing = await converse('find parking');
    expect(missing.turns[0]!.message).toContain('couldn’t find anything about “parking”');
  });

  it('answers questions only with page text, flagged as such', async () => {
    const { turns } = await converse('how much are the tuition fees?');

    expect(turns[0]!.message).toContain('can’t answer questions in my own words yet');
    expect(turns[0]!.message).toContain('9,250');
  });

  it('reads a section by heading name and reports missing sections', async () => {
    const { turns } = await converse('read entry requirements', 'read accommodation');

    expect(turns[0]!.message).toContain('Entry requirements: “Five credits');
    expect(turns[1]!.message).toContain('couldn’t find a section called “accommodation”');
  });

  it('repeats the last answer and clears the session', async () => {
    const { turns, state } = await converse('list links', 'repeat', 'clear conversation');

    expect(turns[1]!.message).toBe(turns[0]!.message);
    expect(turns[2]!.clearConversation).toBe(true);
    expect(state).toEqual(INITIAL_SESSION);
  });

  it('pages long lists with “more”', async () => {
    snapshot = snapshotFromHtml(
      Array.from({ length: 13 }, (_, i) => `<a href="/${i}">Link ${i + 1}</a>`).join(''),
      snapshot.page,
    );

    const { turns } = await converse('list links', 'more', 'number 12');

    expect(turns[0]!.message).toContain('10. Link 10');
    expect(turns[0]!.message).not.toContain('11. Link 11');
    expect(turns[1]!.message).toContain('13. Link 13');
    expect(turns[2]!.message).toContain('Link: Link 12.');
  });

  it('reports a stale reference after the page changed', async () => {
    const { state } = await converse('list headings');
    snapshot = { ...snapshot, elements: snapshot.elements.filter((e) => e.name !== 'Entry requirements') };

    const result = await handleInput('the second one', state, ctx);

    expect(result.turn.message).toContain('no longer on the page');
  });

  it('passes connection errors through readably', async () => {
    ctx.getSnapshot = async () => ({ ok: false, error: { code: 'no-page-access', message: 'No access yet.' } });

    const { turns } = await converse('list links');

    expect(turns[0]!.message).toBe('No access yet.');
  });

  it('handles settings commands locally', async () => {
    const { turns } = await converse('speak faster', 'open settings');

    expect(turns[0]!.settingsAdjustment).toEqual({ key: 'speechRate', direction: 'increase' });
    expect(turns[1]!.uiCommand).toBe('open-settings');
  });
});

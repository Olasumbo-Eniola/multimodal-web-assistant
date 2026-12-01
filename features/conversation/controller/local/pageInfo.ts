import type { PageSnapshot } from '@/features/page-model/types';
import { contentHeadings, mainContentText, mainHeading, sectionText } from '@/features/page-model/queries';
import { naturalList } from '@/shared/text/lists';
import { firstSentences } from '@/shared/text/text';
import { matchByName } from '../intents/references';
import { reply, type ControllerResult, type SessionState } from '../session';
import { pageGist } from '../text/pageGist';
import { handleResolution, listOf, showList } from './lists';

/** Local answers about the page as a whole: which page, what's on it, what it says. */

const OVERVIEW_SECTIONS = 3;
const NOT_A_SUMMARY = '(This is the text from the page, not a summary. Summaries are coming in a later update.)';

/** "What page is this?": which page, nothing more. */
export function identify(snapshot: PageSnapshot, state: SessionState): ControllerResult {
  return reply(`${pageGist(snapshot)} Do you need help with anything?`, state);
}

/** "What's on this page?": which page, and a few of its sections. */
export function overview(snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const sections = contentHeadings(snapshot);
  const mentioned = sections.slice(0, OVERVIEW_SECTIONS);

  if (mentioned.length === 0) return identify(snapshot, state);

  const rest = sections.length - mentioned.length;
  const message = [
    pageGist(snapshot),
    `It has sections like ${naturalList(mentioned.map((e) => `“${e.name}”`))}${rest > 0 ? `, plus ${rest} more` : ''}.`,
    rest > 0 ? 'Do you want to hear the rest, or go to one of them?' : 'Do you want to go to one of them?',
  ].join(' ');

  return {
    turn: { message },
    state: {
      ...state,
      listed: { ...listOf('sections', sections, 'heading'), shown: mentioned.length },
      pendingChoice: { type: 'action', action: 'navigate' },
      lastAnswer: message,
    },
  };
}

/** "What is this page about?": title, main heading and opening text, quoted. */
export function topic(snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const heading = mainHeading(snapshot);
  const text = mainContentText(snapshot);
  const title = snapshot.page.title;
  const lines: string[] = [];

  if (title) lines.push(`The page title is “${title}”.`);
  if (heading && heading.name !== title) lines.push(`The main heading is “${heading.name}”.`);
  if (text) lines.push(`The main content begins: “${firstSentences(text, 400)}”`);

  if (lines.length === 0) {
    return reply('I couldn’t find a title, main heading or main text on this page, so I can’t tell what it is about.', state);
  }

  lines.push('(That is taken straight from the page, not my own summary. Summaries are coming in a later update.)');

  return reply(lines.join('\n'), heading ? { ...state, selectedId: heading.id } : state);
}

/** "Read entry requirements": the text under a heading, quoted. */
export function summary(target: string, snapshot: PageSnapshot, state: SessionState): ControllerResult {
  if (!target || /^(page|article|main( content)?|everything|it|all)$/.test(target)) {
    const text = mainContentText(snapshot);
    return text
      ? reply(`The main content begins: “${firstSentences(text, 500)}” ${NOT_A_SUMMARY}`, state)
      : reply('I couldn’t find any main text on this page.', state);
  }

  const headings = snapshot.elements.filter((e) => e.kind === 'heading');
  const matches = matchByName(headings, target, 'heading');

  if (matches.length === 0) {
    return headings.length
      ? showList(snapshot, listOf('headings', headings, 'heading'), `I couldn’t find a section called “${target}”. These are the headings:`, state)
      : reply(`I couldn’t find a section called “${target}”, and the page has no headings.`, state);
  }

  if (matches.length > 1) {
    return handleResolution({ status: 'ambiguous', candidates: matches }, snapshot, state, () => reply('', state), {
      type: 'describe',
    });
  }

  const heading = matches[0]!;
  const text = sectionText(snapshot, heading.id);

  return reply(
    text
      ? `${heading.name}: “${firstSentences(text, 600)}” ${NOT_A_SUMMARY}`
      : `The section “${heading.name}” has no text directly under its heading.`,
    { ...state, selectedId: heading.id },
  );
}

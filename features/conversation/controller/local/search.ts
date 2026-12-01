import type { PageSnapshot } from '@/features/page-model/types';
import { byId, contentSections, inContent, isSkipLink } from '@/features/page-model/queries';
import { firstSentences } from '@/shared/text/text';
import { keywords } from '@/shared/text/words';
import { reply, type ControllerResult, type SessionState } from '../session';
import { listOf, showList } from './lists';

/** Local keyword search: matching sentences from the page, and items whose name matches. */

/** The sentence in `text` sharing the most words with the query. */
export function matchingSentence(text: string, words: readonly string[]): string | undefined {
  let best: { sentence: string; hits: number } | undefined;

  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    const lower = sentence.toLowerCase();
    const hits = words.filter((word) => lower.includes(word)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { sentence, hits };
  }

  return best ? firstSentences(best.sentence, 300) : undefined;
}

/**
 * `asQuestion`: the user asked a question rather than "find X", so only page
 * content is searched (not menus) and the reply says it is quoting the page.
 */
export function search(query: string, snapshot: PageSnapshot, state: SessionState, asQuestion: boolean): ControllerResult {
  const words = keywords(query);

  if (words.length === 0) {
    return reply(
      asQuestion
        ? 'I can’t answer that from the page yet. Try “what is on this page?”, “what is this page about?”, or “find” followed by a word.'
        : 'What should I look for?',
      state,
    );
  }

  const all = byId(snapshot);
  const isContent = inContent(snapshot);
  const elements = snapshot.elements.filter((element) => {
    const name = element.name.toLowerCase();
    if (!name || isSkipLink(element)) return false;
    if (asQuestion && !isContent(element)) return false;
    return words.some((word) => name.includes(word));
  });

  const textHits = (asQuestion ? contentSections(snapshot) : snapshot.sections)
    .map((section) => ({ section, sentence: matchingSentence(section.text, words) }))
    .filter((hit): hit is { section: typeof hit.section; sentence: string } => Boolean(hit.sentence))
    .slice(0, 2);

  if (elements.length === 0 && textHits.length === 0) {
    return reply(`I couldn’t find anything about “${query}” on this page.`, state);
  }

  const lines: string[] = [];

  if (asQuestion) {
    lines.push('I can’t answer questions in my own words yet, but here is what the page says that matches:');
  }

  for (const hit of textHits) {
    const heading = hit.section.headingId ? all.get(hit.section.headingId)?.name : undefined;
    lines.push(heading ? `In “${heading}”: “${hit.sentence}”` : `“${hit.sentence}”`);
  }

  if (elements.length === 0) return reply(lines.join('\n'), state);

  lines.push(`${elements.length} ${elements.length === 1 ? 'item matches' : 'items match'} by name:`);

  return showList(snapshot, listOf('matches', elements), lines.join('\n'), state);
}

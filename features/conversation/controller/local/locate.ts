import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { byId, contentHeadings, contentSections, inContent, isSkipLink } from '@/features/page-model/queries';
import { naturalList } from '@/shared/text/lists';
import { hasDirectMatch, keywords, queryTerms, scoreText, stem } from '@/shared/text/words';
import { reply, type ControllerResult, type OfferOption, type SessionState } from '../session';
import { shortDescription } from '../text/describe';
import { offerQuestion, standardPhrase } from './actions';
import { listOf } from './lists';
import { matchingSentence } from './search';

/**
 * Offline answer to "where can I find X": the section (or item) that matches
 * by name, then 2–3 things I can do with it. With cloud AI on, Gemini answers
 * this instead; this is the fallback.
 */

const LOCATE_STOPWORDS = new Set('items item stuff things products product find get buy see look section sections'.split(' '));
const MORE_LINK = /\b(see (more|all)|shop (now|all|more)|explore|view (all|more)|discover|learn more)\b/i;
/** Cap on how much the items under a heading can add to its score. */
const MAX_ITEM_SCORE = 6;

/** The link that opens a section's own page, if the section has one. */
function sectionLink(heading: SnapshotElement, snapshot: PageSnapshot): SnapshotElement | undefined {
  const links = snapshot.elements.filter((e) => e.kind === 'link' && !e.samePage && e.name);
  const own = heading.name.toLowerCase();
  return (
    links.find((e) => e.name.toLowerCase() === own) ??
    links.find((e) => e.sectionId === heading.id && MORE_LINK.test(e.name))
  );
}

/** Answer "where is X" for one item, then offer what I can do with it. */
export function offerFor(element: SnapshotElement, query: string, snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const option = (action: OfferOption['action'], target: SnapshotElement, phrase = standardPhrase(action, target)) => ({
    action,
    targetId: target.id,
    phrase,
  });
  const options: OfferOption[] = [];
  let answer: string;

  if (element.kind === 'heading') {
    answer = `You can find ${query || 'it'} in the “${element.name}” section.`;
    options.push(option('navigate', element), option('focus', element));
    const link = sectionLink(element, snapshot);
    if (link) options.push(option('click', link, 'open its page'));
  } else {
    const section = element.sectionId ? byId(snapshot).get(element.sectionId)?.name : undefined;
    answer = `There’s ${shortDescription(element).replace(/^(.*) \((.*)\)$/, 'a “$1” $2')}${section ? ` in the “${section}” section` : ''}.`;
    if (element.kind === 'link' || element.kind === 'button') options.push(option('click', element));
    if (element.kind === 'field' || element.kind === 'image') options.push(option('navigate', element));
    options.push(option('focus', element));
  }

  const message = `${answer} ${offerQuestion(options)}`;

  return {
    turn: { message },
    state: { ...state, selectedId: element.id, pendingChoice: null, offer: { options }, lastAnswer: message },
  };
}

/** Best-matching items: sections first (by heading and the items under them), then any item, then text. */
function findMatches(words: string[], snapshot: PageSnapshot): SnapshotElement[] {
  const terms = queryTerms(words);
  const isContent = inContent(snapshot);
  const items = snapshot.elements.filter(
    (e) => (e.kind === 'link' || e.kind === 'image' || e.kind === 'button') && e.name && isContent(e) && !isSkipLink(e),
  );

  // "shirts" finds "Up to 55% off clothing & more" through a "Flannel Shirt" product under it.
  const sections = contentHeadings(snapshot)
    .map((heading) => {
      const under = items.filter((e) => e.sectionId === heading.id);
      const itemScore = under.reduce((sum, e) => sum + scoreText(e.name, terms), 0);
      const direct = hasDirectMatch(heading.name, terms) || under.some((e) => hasDirectMatch(e.name, terms));
      return { heading, score: scoreText(heading.name, terms) * 2 + Math.min(itemScore, MAX_ITEM_SCORE), direct };
    })
    .filter((s) => s.score > 0);

  const best = Math.max(0, ...sections.map((s) => s.score));
  const anyDirect = sections.some((s) => s.direct);
  const bySection = sections
    .filter((s) => s.score >= best / 2 && (s.direct || !anyDirect))
    .sort((x, y) => y.score - x.score)
    .map((s) => s.heading);
  if (bySection.length) return bySection;

  const scored = snapshot.elements
    .filter((e) => e.kind !== 'heading' && e.kind !== 'landmark' && e.name && !isSkipLink(e))
    .map((element) => ({ element, score: scoreText(element.name, terms) }))
    .filter((s) => s.score > 0);
  const top = Math.max(0, ...scored.map((s) => s.score));
  const byName = scored.filter((s) => s.score === top).map((s) => s.element);
  if (byName.length) {
    const content = byName.filter(isContent);
    return content.length ? content : byName;
  }

  const all = byId(snapshot);
  const sectionIds = contentSections(snapshot)
    .filter((section) => section.headingId && matchingSentence(section.text, words))
    .map((section) => section.headingId!);
  return [...new Set(sectionIds)].map((id) => all.get(id)).filter((e): e is SnapshotElement => Boolean(e));
}

export function locate(query: string, snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const words = keywords(query).filter((word) => !LOCATE_STOPWORDS.has(stem(word)));
  if (words.length === 0) return reply('What are you looking for?', state);

  const matches = findMatches(words, snapshot);

  if (matches.length === 0) {
    const searchBox = snapshot.elements.find((e) => e.kind === 'field' && (e.role === 'searchbox' || /\bsearch\b/i.test(e.name)));
    if (!searchBox) return reply(`I couldn’t find ${query} on this page.`, state);
    const message = `I couldn’t find ${query} on this page. Do you want me to move focus to the search box?`;
    return {
      turn: { message },
      state: {
        ...state,
        offer: { options: [{ action: 'focus', targetId: searchBox.id, phrase: 'move focus to the search box' }] },
        lastAnswer: message,
      },
    };
  }

  if (matches.length === 1) return offerFor(matches[0]!, query, snapshot, state);

  const named = matches.slice(0, 3);
  const others = matches.length - named.length;
  const where = matches.every((e) => e.kind === 'heading') ? 'sections' : 'places';
  const subject = `${query.charAt(0).toUpperCase()}${query.slice(1)} ${/s$/.test(query) ? 'are' : 'is'}`;
  const message = `${subject} in ${matches.length} ${where}: ${naturalList(named.map((e) => `“${e.name}”`))}${
    others > 0 ? `, and ${others} more` : ''
  }. Which one do you want?`;

  return {
    turn: { message },
    state: {
      ...state,
      listed: { ...listOf(where, matches), shown: named.length },
      pendingChoice: { type: 'offer', query },
      offer: null,
      lastAnswer: message,
    },
  };
}

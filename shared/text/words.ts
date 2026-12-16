/**
 * Word handling for local matching. Only plurals are handled ("shirts"
 * matches "Flannel Shirt"); matching on meaning is Gemini's job, so there are
 * no topic-specific word lists here.
 */

/** Rough singular form: shirts → shirt, boxes → box, accessories → accessory. */
export function stem(word: string): string {
  const w = word.toLowerCase();
  if (w === 'pcs' || w === 'tvs') return w.slice(0, -1);
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (/(ches|shes|sses|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1);
  return w;
}

/** Lower-case singular words of a text. */
export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/[\s-]+/)
    .filter(Boolean)
    .map(stem);
}

const STOPWORDS = new Set(
  'a an and are can do does for from has have how i in is it me my of on or the this to was what when where which who why will with you your about there any page pages site website article main content topic happening going thing things tell know show give info information please here'.split(
    ' ',
  ),
);

/** The words in a request that carry meaning (no "what", "the", "page"…). */
export function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

export interface QueryTerms {
  /** Words the user said (singular form). */
  direct: Set<string>;
}

export function queryTerms(words: readonly string[]): QueryTerms {
  return { direct: new Set(words.map(stem)) };
}

/** 2 per word the user said that appears in the text. */
export function scoreText(text: string, terms: QueryTerms): number {
  const words = new Set(tokens(text));
  let score = 0;
  for (const w of terms.direct) if (words.has(w)) score += 2;
  return score;
}

export function hasDirectMatch(text: string, terms: QueryTerms): boolean {
  const words = new Set(tokens(text));
  return [...terms.direct].some((w) => words.has(w));
}

import type { ElementKind, PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { byId } from '@/features/page-model/queries';

/**
 * Parses references such as "the second one", "number 3", "the last link",
 * "it", or "the contact link" and resolves them against the page snapshot and
 * what the assistant listed last. Never picks arbitrarily: several equally
 * good matches are returned so the user can choose.
 */

export interface Reference {
  /** 1-based position, or 'last'. */
  ordinal?: number | 'last';
  kind?: ElementKind;
  /** "it", "that", "this one": the element discussed most recently. */
  pronoun?: boolean;
  /** Remaining words that name the element. */
  name?: string;
}

const ORDINAL_WORDS: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const KIND_WORDS: [RegExp, ElementKind][] = [
  [/\bheadings?\b|\btitles?\b/, 'heading'],
  [/\blinks?\b/, 'link'],
  [/\bbuttons?\b/, 'button'],
  [/\b(form )?fields?\b|\binputs?\b|\btext ?box(es)?\b|\bcheck ?box(es)?\b|\bdrop ?downs?\b/, 'field'],
  [/\bimages?\b|\bpictures?\b|\bphotos?\b|\bgraphics?\b/, 'image'],
  [/\blandmarks?\b|\bregions?\b|\bareas?\b/, 'landmark'],
];

export function parseKind(text: string): ElementKind | undefined {
  const lower = text.toLowerCase();
  return KIND_WORDS.find(([pattern]) => pattern.test(lower))?.[1];
}

const FILLER =
  /\b(the|a|an|one|ones|please|item|option|result|choice|number|no\.?|on this page|on the page|called|named|labelled|labeled|that says|with the text)\b/g;

export function parseReference(text: string): Reference {
  const lower = text.toLowerCase().replace(/[?.!,]/g, ' ').trim();
  const reference: Reference = {};

  const numeric =
    /(?:^|\s)(?:number|no\.?|#|option|item)?\s*(\d{1,3})(?:st|nd|rd|th)?(?:\s|$)/.exec(lower);
  const word = new RegExp(`\\b(${Object.keys(ORDINAL_WORDS).join('|')})\\b`).exec(lower);

  if (/\blast\b/.test(lower)) reference.ordinal = 'last';
  else if (numeric) reference.ordinal = Number(numeric[1]);
  else if (word && !(word[1] === 'one' && /\b(this|that|the)\s+one\b/.test(lower) && !/\bnumber one\b/.test(lower))) {
    reference.ordinal = ORDINAL_WORDS[word[1] as keyof typeof ORDINAL_WORDS];
  }

  if (/\b(it|that|this|this one|that one)\b/.test(lower) && reference.ordinal === undefined) {
    reference.pronoun = true;
  }

  reference.kind = parseKind(lower);

  let name = lower;
  for (const [pattern] of KIND_WORDS) name = name.replace(pattern, ' ');
  name = name
    .replace(/\b(last|it|that|this)\b/g, ' ')
    .replace(new RegExp(`\\b(${Object.keys(ORDINAL_WORDS).join('|')})\\b`, 'g'), ' ')
    .replace(/(?:^|\s)#?\d{1,3}(?:st|nd|rd|th)?(?=\s|$)/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (name) reference.name = name;

  return reference;
}

/** True when the text is nothing but a reference ("2", "the second one"). */
export function isBareReference(text: string): boolean {
  const reference = parseReference(text);
  return (reference.ordinal !== undefined || reference.pronoun === true) && !reference.name;
}

export interface ListedResults {
  /** What was listed, e.g. "links" — used in follow-up prompts. */
  label: string;
  kind?: ElementKind;
  ids: string[];
  /** How many have been shown so far (for "more"). */
  shown: number;
}

export type Resolution =
  | { status: 'found'; element: SnapshotElement }
  | { status: 'ambiguous'; candidates: SnapshotElement[] }
  | { status: 'not-found'; reason: string }
  | { status: 'stale' };

function score(name: string, query: string): number {
  const a = name.toLowerCase();
  const q = query.toLowerCase();

  if (!a || !q) return 0;
  if (a === q) return 100;
  if (a.startsWith(q)) return 80;
  if (new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(a)) return 70;
  if (a.includes(q)) return 50;

  const words = q.split(/\s+/).filter((w) => w.length > 2);
  if (words.length === 0) return 0;

  const hits = words.filter((w) => a.includes(w)).length;
  return hits === words.length ? 40 : hits > 0 ? 20 * (hits / words.length) : 0;
}

/** Elements whose name best matches the query (all ties returned). */
export function matchByName(
  elements: readonly SnapshotElement[],
  query: string,
  kind?: ElementKind,
): SnapshotElement[] {
  let best = 0;
  let matches: SnapshotElement[] = [];

  for (const element of elements) {
    if (kind && element.kind !== kind) continue;
    if (!kind && element.kind === 'landmark' && !element.name) continue;

    const value = score(element.name, query);

    if (value <= 0 || value < best) continue;
    if (value > best) {
      best = value;
      matches = [];
    }
    matches.push(element);
  }

  return best >= 40 ? matches : [];
}

const KIND_PLURALS: Record<ElementKind, string> = {
  heading: 'headings',
  landmark: 'regions',
  link: 'links',
  button: 'buttons',
  field: 'form fields',
  image: 'images',
};

export function pluralKind(kind: ElementKind): string {
  return KIND_PLURALS[kind];
}

export function resolveReference(
  reference: Reference,
  snapshot: PageSnapshot,
  context: { listed: ListedResults | null; selectedId: string | null },
): Resolution {
  const elements = byId(snapshot);
  const pick = (id: string | undefined): Resolution => {
    if (!id) return { status: 'not-found', reason: 'There is no item at that position.' };
    const element = elements.get(id);
    return element ? { status: 'found', element } : { status: 'stale' };
  };

  if (reference.pronoun && !reference.name) {
    if (context.selectedId) return pick(context.selectedId);
    return { status: 'not-found', reason: 'I’m not sure which item you mean. Ask me to list something first, or name it.' };
  }

  if (reference.ordinal !== undefined) {
    const { listed } = context;
    const useListed = listed && (!reference.kind || listed.kind === reference.kind);
    const ids = useListed
      ? listed.ids
      : reference.kind
        ? snapshot.elements.filter((e) => e.kind === reference.kind).map((e) => e.id)
        : null;

    if (!ids) {
      return {
        status: 'not-found',
        reason: 'I haven’t listed anything yet, so I don’t know what that number refers to. Try “list the links”, or say “the second link”.',
      };
    }

    const index = reference.ordinal === 'last' ? ids.length - 1 : reference.ordinal - 1;

    if (index < 0 || index >= ids.length) {
      return {
        status: 'not-found',
        reason: `There ${ids.length === 1 ? 'is only 1 item' : `are only ${ids.length} items`} in that list.`,
      };
    }

    return pick(ids[index]);
  }

  if (reference.name) {
    // Prefer what was just listed, then the whole page.
    const listedElements = context.listed?.ids
      .map((id) => elements.get(id))
      .filter((e): e is SnapshotElement => Boolean(e));
    const inListed = listedElements ? matchByName(listedElements, reference.name, reference.kind) : [];
    const matches = inListed.length > 0 ? inListed : matchByName(snapshot.elements, reference.name, reference.kind);

    if (matches.length === 1) return { status: 'found', element: matches[0]! };
    if (matches.length > 1) return { status: 'ambiguous', candidates: matches };

    return {
      status: 'not-found',
      reason: `I couldn’t find ${reference.kind ? `a ${reference.kind}` : 'anything'} called “${reference.name}” on this page.`,
    };
  }

  return { status: 'not-found', reason: 'I’m not sure which item you mean.' };
}

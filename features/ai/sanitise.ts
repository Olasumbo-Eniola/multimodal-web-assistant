import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { byId, inContent } from '@/features/page-model/queries';
import { clip } from '@/shared/text/text';
import { tokens } from '@/shared/text/words';
import type { ConversationTurn, ConverseRequestBody } from './types';

/**
 * Builds the smallest useful, privacy-safe request for the proxy from a page
 * snapshot. Form values are never in snapshots; on top of that, sensitive
 * fields are dropped and emails, phone numbers and card-like numbers are
 * redacted from everything that leaves the device.
 */

export const REQUEST_LIMITS = {
  input: 500,
  title: 300,
  sections: 12,
  sectionChars: 2500,
  totalSectionChars: 14000,
  outline: 200,
  name: 200,
  turns: 6,
  turnChars: 1000,
} as const;

const REDACTED = '[redacted]';
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
/** 13–19 digits with optional spaces/dashes: card and account numbers. */
const CARD_LIKE = /\b\d(?:[ -]?\d){12,18}\b/g;
/** Phone candidates; kept only when they look like phones (see below). */
const PHONE_CANDIDATE = /\+?\(?\d[\d\s().-]{7,}\d/g;

function looksLikePhone(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return false;
  // Prices and quantities use commas or a single decimal point, not phone separators.
  if (/^\d{1,3}(\.\d+)?$/.test(candidate)) return false;
  return candidate.startsWith('+') || /[\s().-]/.test(candidate) || digits.startsWith('0');
}

export function redact(text: string): string {
  return text
    .replace(EMAIL, REDACTED)
    .replace(CARD_LIKE, REDACTED)
    .replace(PHONE_CANDIDATE, (match) => (looksLikePhone(match) ? REDACTED : match));
}

/** Meaningful singular words, for matching sections to the request. */
function words(text: string): Set<string> {
  return new Set(tokens(text).filter((w) => w.length > 2));
}

interface Candidate {
  id: string;
  heading?: string;
  text: string;
  order: number;
  score: number;
  content: boolean;
}

/**
 * Picks the sections most relevant to the request: the opening content, then
 * sections sharing words with the request (or recent conversation), then the
 * rest in page order until the budget runs out.
 */
function pickSections(snapshot: PageSnapshot, query: string): ConverseRequestBody['sections'] {
  const elements = byId(snapshot);
  const isContent = inContent(snapshot);
  const queryWords = words(query);

  const candidates: Candidate[] = snapshot.sections
    .map((section, order) => {
      const heading = section.headingId ? elements.get(section.headingId)?.name : undefined;
      const sectionWords = words(`${heading ?? ''} ${section.text}`);
      let score = 0;
      for (const w of queryWords) if (sectionWords.has(w)) score += 1;
      return {
        id: section.headingId ?? `s${order}`,
        heading,
        text: section.text,
        order,
        score,
        content: isContent(section),
      };
    })
    .filter((c) => c.text.trim().length > 0);

  const content = candidates.filter((c) => c.content);
  const pool = content.length > 0 ? content : candidates;
  const first = pool[0];
  const ranked = [
    ...(first ? [first] : []),
    ...pool.filter((c) => c !== first && c.score > 0).sort((a, b) => b.score - a.score || a.order - b.order),
    ...pool.filter((c) => c !== first && c.score === 0),
  ];

  const chosen: Candidate[] = [];
  const seen = new Set<string>();
  let total = 0;

  for (const candidate of ranked) {
    if (chosen.length >= REQUEST_LIMITS.sections) break;
    // Merge-safe ids: two text blocks can share a heading id.
    const id = seen.has(candidate.id) ? `s${candidate.order}` : candidate.id;
    const text = clip(redact(candidate.text), REQUEST_LIMITS.sectionChars);
    if (total + text.length > REQUEST_LIMITS.totalSectionChars) continue;
    seen.add(id);
    total += text.length;
    chosen.push({ ...candidate, id, text });
  }

  return chosen
    .sort((a, b) => a.order - b.order)
    .map((c) => ({
      id: c.id,
      ...(c.heading ? { heading: clip(redact(c.heading), 200) } : {}),
      text: c.text,
    }));
}

const KIND_ORDER: SnapshotElement['kind'][] = ['heading', 'landmark', 'field', 'button', 'link', 'image'];

/** Names of things on the page, so the model can point at real items by id. */
function buildOutline(snapshot: PageSnapshot): ConverseRequestBody['outline'] {
  const usable = snapshot.elements.filter((e) => {
    if (e.kind === 'field' && e.field?.sensitive) return false;
    if (e.kind === 'image' && (e.image?.decorative || !e.name)) return false;
    return e.kind === 'landmark' || Boolean(e.name);
  });

  const ordered = KIND_ORDER.flatMap((kind) => usable.filter((e) => e.kind === kind));

  return ordered.slice(0, REQUEST_LIMITS.outline).map((e) => ({
    id: e.id,
    kind: e.kind,
    name: clip(redact(e.name || e.role), REQUEST_LIMITS.name) || e.role,
  }));
}

export function buildConverseRequest(
  snapshot: PageSnapshot,
  input: string,
  conversation: readonly ConversationTurn[],
): ConverseRequestBody {
  const recent = conversation.slice(-REQUEST_LIMITS.turns).map((turn) => ({
    role: turn.role,
    text: clip(redact(turn.text), REQUEST_LIMITS.turnChars),
  }));
  const query = [input, ...recent.filter((t) => t.role === 'user').map((t) => t.text)].join(' ');

  return {
    task: 'converse',
    input: clip(redact(input), REQUEST_LIMITS.input),
    detail: 'brief',
    page: {
      title: clip(redact(snapshot.page.title), REQUEST_LIMITS.title),
      origin: snapshot.page.origin,
      lang: snapshot.page.lang,
    },
    sections: pickSections(snapshot, query),
    outline: buildOutline(snapshot),
    conversation: recent.filter((t) => t.text.length > 0),
  };
}

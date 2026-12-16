import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { byId, inContent } from '@/features/page-model/queries';
import { clip } from '@/shared/text/text';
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
  sections: 400,
  sectionChars: 2500,
  totalSectionChars: 40000,
  outline: 600,
  name: 150,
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

interface Candidate {
  id: string;
  heading?: string;
  text: string;
  order: number;
  content: boolean;
}

/**
 * Sends the page's text so Gemini can judge relevance by meaning, not by
 * shared words: a question about shirts must still reach a section that only
 * says "polos" or "button-downs". Snapshots are already size-capped, so this
 * normally sends everything; on a page past the budget, main content is kept
 * before navigation, headers and footers. Page order is always preserved.
 */
function pickSections(snapshot: PageSnapshot): ConverseRequestBody['sections'] {
  const elements = byId(snapshot);
  const isContent = inContent(snapshot);

  const candidates: Candidate[] = snapshot.sections
    .map((section, order) => ({
      id: section.headingId ?? `s${order}`,
      heading: section.headingId ? elements.get(section.headingId)?.name : undefined,
      text: section.text,
      order,
      content: isContent(section),
    }))
    .filter((c) => c.text.trim().length > 0);

  const ranked = [...candidates.filter((c) => c.content), ...candidates.filter((c) => !c.content)];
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

/**
 * Things on the page, so the model can point at real items by id. Items on
 * screen carry their position (to match a screen picture) and are kept even
 * without a name, since those are exactly what a sighted look can explain.
 */
function buildOutline(snapshot: PageSnapshot): ConverseRequestBody['outline'] {
  const usable = snapshot.elements.filter((e) => {
    if (e.kind === 'field' && e.field?.sensitive) return false;
    if (e.kind === 'image' && e.image?.decorative) return false;
    return e.kind === 'landmark' || Boolean(e.name) || Boolean(e.box);
  });

  // On-screen items first when the list is too long, then by kind.
  const byKind = (items: SnapshotElement[]) => KIND_ORDER.flatMap((kind) => items.filter((e) => e.kind === kind));
  const kept = new Set(
    [...byKind(usable.filter((e) => e.box)), ...byKind(usable.filter((e) => !e.box))].slice(0, REQUEST_LIMITS.outline),
  );

  return byKind(usable.filter((e) => kept.has(e))).map((e) => ({
    id: e.id,
    kind: e.kind,
    name: e.name ? clip(redact(e.name), REQUEST_LIMITS.name) : e.kind === 'landmark' ? e.role : '',
    ...(e.box ? { box: e.box } : {}),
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

  return {
    task: 'converse',
    input: clip(redact(input), REQUEST_LIMITS.input),
    detail: 'brief',
    page: {
      title: clip(redact(snapshot.page.title), REQUEST_LIMITS.title),
      origin: snapshot.page.origin,
      lang: snapshot.page.lang,
    },
    sections: pickSections(snapshot),
    outline: buildOutline(snapshot),
    conversation: recent.filter((t) => t.text.length > 0),
  };
}

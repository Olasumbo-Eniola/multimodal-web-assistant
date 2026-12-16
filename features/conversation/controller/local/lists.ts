import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { elementsFor } from '@/features/page-model/queries';
import { countOf } from '@/shared/text/lists';
import { pluralKind, type ListedResults, type Resolution } from '../intents/references';
import { reply, type ControllerResult, type PendingChoice, type SessionState } from '../session';
import { longDescription, numberedList } from '../text/describe';

/** Numbered lists, "more", picking from a list, and describing one item. */

const PAGE_SIZE = 10;

export function listOf(label: string, elements: readonly SnapshotElement[], kind?: SnapshotElement['kind']): ListedResults {
  return { label, ...(kind ? { kind } : {}), ids: elements.map((e) => e.id), shown: 0 };
}

/** Shows the next page of a list (10 at a time). */
export function showList(
  snapshot: PageSnapshot,
  listed: ListedResults,
  intro: string,
  state: SessionState,
  extra: Partial<SessionState> = {},
): ControllerResult {
  const page = elementsFor(snapshot, listed.ids.slice(listed.shown, listed.shown + PAGE_SIZE));
  const shown = listed.shown + page.length;
  const remaining = listed.ids.length - shown;
  const footer =
    remaining > 0
      ? `Say “more” for the next ${Math.min(PAGE_SIZE, remaining)}, or a number for details.`
      : 'Say a number for details.';

  const message = `${intro}\n${numberedList(page, listed.shown)}\n${footer}`;

  return {
    turn: { message },
    state: { ...state, ...extra, listed: { ...listed, shown }, lastAnswer: message },
  };
}

/** Found → `onFound`; several → "which one?"; gone or missing → say so. */
export function handleResolution(
  resolution: Resolution,
  snapshot: PageSnapshot,
  state: SessionState,
  onFound: (element: SnapshotElement) => ControllerResult,
  choiceFor: PendingChoice | null,
): ControllerResult {
  switch (resolution.status) {
    case 'found':
      return onFound(resolution.element);
    case 'ambiguous':
      return showList(
        snapshot,
        listOf('matches', resolution.candidates),
        `I found ${resolution.candidates.length} matching items. Which one do you mean?`,
        state,
        { pendingChoice: choiceFor },
      );
    case 'stale':
      return reply(
        'That item is no longer on the page; it may have changed. Ask me to list things again and choose from the new list.',
        { ...state, selectedId: null },
      );
    case 'not-found':
      return reply(resolution.reason, state);
  }
}

export function describeElement(element: SnapshotElement, snapshot: PageSnapshot, state: SessionState) {
  return reply(longDescription(element, snapshot), { ...state, selectedId: element.id, pendingChoice: null });
}

/** "List the links", "list headings", … */
export function listKind(kind: SnapshotElement['kind'], snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const elements = snapshot.elements.filter((e) => e.kind === kind);
  const label = pluralKind(kind);

  if (elements.length === 0) return reply(`There are no ${label} on this page.`, state);

  return showList(snapshot, listOf(label, elements, kind), `This page has ${countOf(elements.length, label)}:`, state);
}

export function listImages(snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const images = snapshot.elements.filter((e) => e.kind === 'image' && !e.image?.decorative);
  if (images.length === 0) return reply('There are no meaningful images on this page.', state);
  return showList(snapshot, listOf('images', images, 'image'), `This page has ${images.length} images that aren’t decorative:`, state);
}

export function formOverview(snapshot: PageSnapshot, state: SessionState): ControllerResult {
  const fields = snapshot.elements.filter((e) => e.kind === 'field');

  if (fields.length === 0) return reply('There are no form fields on this page.', state);

  const required = fields.filter((e) => e.field?.required).length;

  return showList(
    snapshot,
    listOf('form fields', fields, 'field'),
    `This page has ${fields.length} form fields; ${required} ${required === 1 ? 'is' : 'are'} marked required.`,
    state,
  );
}

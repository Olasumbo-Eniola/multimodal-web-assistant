import type { PageSnapshot, SnapshotElement, TextSection } from './types';

/**
 * Read-only questions about a snapshot, shared by the conversation, the page
 * description and the AI request builder so they all agree on what counts as
 * page content versus site navigation.
 */

/** Landmarks that hold site chrome (menus, header, footer, sidebars), not page content. */
export const NON_CONTENT_LANDMARKS: ReadonlySet<string> = new Set([
  'navigation',
  'banner',
  'contentinfo',
  'complementary',
  'search',
]);

/** Headings that belong to site chrome rather than content ("Skip to", "Keyboard shortcuts"). */
const CHROME_HEADING = /^(skip to\b|keyboard shortcuts?$|main menu$|navigation( menu)?$)/i;
const SKIP_LINK = /\bskip\b|^(jump|go) to (main )?content$|^main content$/i;

export function byId(snapshot: PageSnapshot): Map<string, SnapshotElement> {
  return new Map(snapshot.elements.map((element) => [element.id, element]));
}

/** Elements for a list of ids, skipping ids that are no longer in the snapshot. */
export function elementsFor(snapshot: PageSnapshot, ids: readonly string[]): SnapshotElement[] {
  const elements = byId(snapshot);
  return ids.map((id) => elements.get(id)).filter((e): e is SnapshotElement => Boolean(e));
}

export function isChromeHeading(name: string): boolean {
  return CHROME_HEADING.test(name);
}

export function isSkipLink(element: SnapshotElement): boolean {
  return element.kind === 'link' && element.samePage === true && SKIP_LINK.test(element.name);
}

/** Returns a test for "is this element (or section) outside menus, header and footer?". */
export function inContent(snapshot: PageSnapshot): (item: { landmarkId?: string }) => boolean {
  const elements = byId(snapshot);
  return (item) => {
    const landmark = item.landmarkId ? elements.get(item.landmarkId) : undefined;
    return !landmark || !NON_CONTENT_LANDMARKS.has(landmark.role);
  };
}

/**
 * Text sections that hold page content. Text outside every landmark only
 * counts when the page has no <main>, because then nothing better is marked.
 */
export function contentSections(snapshot: PageSnapshot): TextSection[] {
  const elements = byId(snapshot);
  const hasMain = snapshot.elements.some((e) => e.kind === 'landmark' && e.role === 'main');

  return snapshot.sections.filter((section) => {
    const landmark = section.landmarkId ? elements.get(section.landmarkId) : undefined;
    if (!landmark) return !hasMain;
    return !NON_CONTENT_LANDMARKS.has(landmark.role);
  });
}

export function mainContentText(snapshot: PageSnapshot): string {
  return contentSections(snapshot)
    .map((section) => section.text)
    .join(' ');
}

/** Text directly under one heading (null = before the first heading). */
export function sectionText(snapshot: PageSnapshot, headingId: string | null): string {
  return snapshot.sections
    .filter((section) => section.headingId === headingId)
    .map((section) => section.text)
    .join(' ');
}

/** Headings (levels 1–3) that introduce page content, not site chrome. */
export function contentHeadings(snapshot: PageSnapshot): SnapshotElement[] {
  const isContent = inContent(snapshot);
  return snapshot.elements.filter(
    (e) => e.kind === 'heading' && e.name && (e.level ?? 6) <= 3 && isContent(e) && !isChromeHeading(e.name),
  );
}

/** The heading that best names the page: the first level-1 heading in content. */
export function mainHeading(snapshot: PageSnapshot): SnapshotElement | undefined {
  const isContent = inContent(snapshot);
  const headings = snapshot.elements.filter(
    (e) => e.kind === 'heading' && e.name && !isChromeHeading(e.name) && isContent(e),
  );

  return headings.find((e) => e.level === 1) ?? headings[0];
}

export function namesOf(snapshot: PageSnapshot, kind: SnapshotElement['kind']): string[] {
  return snapshot.elements.filter((e) => e.kind === kind && e.name).map((e) => e.name);
}

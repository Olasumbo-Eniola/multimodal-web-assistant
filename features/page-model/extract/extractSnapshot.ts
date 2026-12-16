import type { PageInfo } from '@/shared/messaging/protocol';
import {
  SNAPSHOT_LIMITS,
  type ElementKind,
  type FieldDetails,
  type ImageDetails,
  type PageSnapshot,
  type SnapshotElement,
  type TextSection,
} from '../types';
import type { ElementRegistry } from './elementRegistry';
import {
  BUTTON_ROLES,
  createHiddenCheck,
  FIELD_ROLES,
  getAccessibleName,
  getHeadingLevel,
  getRole,
  LANDMARK_ROLES,
  normalizeText,
  textFromContent,
  truncate,
  type HiddenCheck,
} from './semantics';
import { isSensitiveField } from './sensitive';

const SKIPPED_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'frame',
  'object',
  'embed',
  'canvas',
  'video',
  'audio',
]);

/** Elements whose text should not run into neighbouring text. */
const BLOCK_TAGS = new Set([
  'p', 'div', 'li', 'ul', 'ol', 'dl', 'dt', 'dd', 'br', 'tr', 'td', 'th', 'table',
  'section', 'article', 'aside', 'header', 'footer', 'nav', 'main', 'figure',
  'figcaption', 'blockquote', 'pre', 'hr', 'form', 'fieldset', 'label', 'details', 'summary',
]);

/** Text inside these is UI or user input, not page content. */
const NON_CONTENT_TEXT_TAGS = new Set(['button', 'select', 'option', 'textarea', 'input']);

interface WalkContext {
  landmarkId?: string;
  formId?: string;
  group?: string;
  inNonContent: boolean;
}

function idrefText(element: Element, attribute: string, hidden: HiddenCheck): string {
  const ids = element.getAttribute(attribute)?.trim().split(/\s+/) ?? [];

  return normalizeText(
    ids
      .map((id) => element.ownerDocument.getElementById(id))
      .filter((target): target is HTMLElement => Boolean(target))
      .map((target) => textFromContent(target, true, hidden))
      .join(' '),
  );
}

function describeHref(anchor: Element, pageUrl: URL | null): {
  href?: string;
  samePage?: boolean;
} {
  const raw = anchor.getAttribute('href');

  if (!raw) return {};

  try {
    const url = new URL(raw, pageUrl ?? undefined);

    if (url.protocol === 'javascript:') return { href: 'javascript', samePage: true };

    const samePage =
      pageUrl !== null &&
      url.origin === pageUrl.origin &&
      url.pathname === pageUrl.pathname &&
      url.search === pageUrl.search &&
      url.hash !== '';

    // Query strings can carry tokens or personal data; they are dropped.
    const href =
      url.protocol === 'http:' || url.protocol === 'https:'
        ? `${url.origin}${url.pathname}${samePage ? url.hash : ''}`
        : url.protocol.replace(/:$/, '');

    return { href, samePage };
  } catch {
    return {};
  }
}

function isUserInvalid(element: Element): boolean {
  if (element.getAttribute('aria-invalid') === 'true') return true;

  try {
    return element.matches(':user-invalid');
  } catch {
    return false;
  }
}

function fieldDetails(
  element: Element,
  role: string,
  name: string,
  ctx: WalkContext,
  hidden: HiddenCheck,
): FieldDetails {
  const tag = element.tagName.toLowerCase();
  const input = element as HTMLInputElement;
  const sensitive = isSensitiveField(element, name);
  const inputType =
    tag === 'input' ? (element.getAttribute('type') ?? 'text').toLowerCase() : tag === 'select' || tag === 'textarea' ? tag : role;

  const isToggle = role === 'checkbox' || role === 'radio' || role === 'switch';
  const nativeChecked = tag === 'input' && isToggle ? input.checked : undefined;
  const ariaChecked = element.getAttribute('aria-checked');
  const checked = nativeChecked ?? (ariaChecked === null ? undefined : ariaChecked === 'true');

  let hasValue = false;
  let options: string[] | undefined;
  let selectedOption: string | undefined;

  if (tag === 'select') {
    const select = element as HTMLSelectElement;
    const all = Array.from(select.options);

    options = all
      .slice(0, SNAPSHOT_LIMITS.selectOptions)
      .map((option) => normalizeText(option.label || option.text))
      .filter(Boolean);

    const selected = select.selectedIndex >= 0 ? all[select.selectedIndex] : undefined;

    hasValue = Boolean(selected && selected.value !== '');
    if (selected && !sensitive) selectedOption = normalizeText(selected.label || selected.text);
  } else if (isToggle) {
    hasValue = Boolean(checked);
  } else if (tag === 'input' || tag === 'textarea') {
    hasValue = (element as HTMLInputElement | HTMLTextAreaElement).value.length > 0;
  } else {
    hasValue = normalizeText(element.textContent).length > 0;
  }

  const invalid = isUserInvalid(element);
  const description = idrefText(element, 'aria-describedby', hidden) || undefined;
  const errorMessage = invalid
    ? idrefText(element, 'aria-errormessage', hidden) ||
      (tag === 'input' || tag === 'select' || tag === 'textarea'
        ? normalizeText(input.validationMessage) || undefined
        : undefined)
    : undefined;

  const details: FieldDetails = {
    inputType,
    required:
      (element as HTMLInputElement).required === true ||
      element.getAttribute('aria-required') === 'true',
    disabled:
      (element as HTMLInputElement).disabled === true ||
      element.getAttribute('aria-disabled') === 'true',
    readOnly:
      (element as HTMLInputElement).readOnly === true ||
      element.getAttribute('aria-readonly') === 'true',
    sensitive,
    hasValue,
    invalid,
  };

  if (checked !== undefined && !sensitive) details.checked = checked;
  if (options) details.options = options;
  if (selectedOption) details.selectedOption = selectedOption;
  if (description) details.description = truncate(description, SNAPSHOT_LIMITS.nameChars);
  if (errorMessage) details.errorText = truncate(errorMessage, SNAPSHOT_LIMITS.nameChars);
  if (ctx.formId) details.formId = ctx.formId;
  if (ctx.group) details.group = ctx.group;

  return details;
}

function imageDetails(element: Element, hidden: HiddenCheck): ImageDetails {
  const alt = element.getAttribute('alt');
  const role = element.getAttribute('role');
  const figure = element.closest('figure');
  const captionElement = figure?.querySelector('figcaption');
  const caption = captionElement ? textFromContent(captionElement, false, hidden) : '';

  const details: ImageDetails = {
    alt,
    decorative: alt === '' || role === 'presentation' || role === 'none',
  };

  if (caption) details.caption = truncate(caption, SNAPSHOT_LIMITS.nameChars);

  return details;
}

function classify(element: Element, role: string): ElementKind | null {
  const tag = element.tagName.toLowerCase();

  if (tag === 'input' && element.getAttribute('type') === 'hidden') return null;
  if (role === 'heading') return 'heading';
  if (LANDMARK_ROLES.has(role) || tag === 'form') return 'landmark';
  if (role === 'link') return 'link';
  if (BUTTON_ROLES.has(role) && tag !== 'input') return 'button';
  if (tag === 'input' && role === 'button') return 'button';
  if (FIELD_ROLES.has(role)) return 'field';
  if (tag === 'img' || role === 'img' || (tag === 'svg' && role === 'img')) return 'image';
  if (role === 'presentation' && tag === 'img') return 'image';

  // Focusable custom control with no role: listed so the user knows about it.
  const tabIndex = element.getAttribute('tabindex');
  if (role === 'generic' && tabIndex !== null && Number(tabIndex) >= 0) return 'button';

  return null;
}

/**
 * Walks the page once in document order and produces a snapshot. Element ids
 * come from the registry so they stay stable across snapshots.
 */
export function extractSnapshot(
  doc: Document,
  registry: ElementRegistry,
  page: PageInfo,
  revision: number,
): PageSnapshot {
  const hidden = createHiddenCheck();
  const elements: SnapshotElement[] = [];
  const sections: TextSection[] = [];
  const kindCounts = new Map<ElementKind, number>();
  let truncated = false;
  let totalTextChars = 0;
  let currentSectionId: string | undefined;
  let currentSection: { headingId: string | null; landmarkId?: string; parts: string[] } = {
    headingId: null,
    parts: [],
  };

  let pageUrl: URL | null = null;
  try {
    pageUrl = new URL(page.url);
  } catch {
    pageUrl = null;
  }

  const flushSection = () => {
    const text = normalizeText(currentSection.parts.join(''));

    if (!text) return;

    const remaining = SNAPSHOT_LIMITS.totalTextChars - totalTextChars;

    if (remaining <= 0) {
      truncated = true;
      return;
    }

    const limit = Math.min(SNAPSHOT_LIMITS.sectionChars, remaining);
    if (text.length > limit) truncated = true;

    const kept = truncate(text, limit);
    totalTextChars += kept.length;

    const section: TextSection = { headingId: currentSection.headingId, text: kept };
    if (currentSection.landmarkId) section.landmarkId = currentSection.landmarkId;
    sections.push(section);
  };

  const startSection = (headingId: string | null, landmarkId: string | undefined) => {
    flushSection();
    currentSection = { headingId, landmarkId, parts: [] };
  };

  const add = (element: SnapshotElement): boolean => {
    const count = kindCounts.get(element.kind) ?? 0;

    if (count >= SNAPSHOT_LIMITS.perKind || elements.length >= SNAPSHOT_LIMITS.elements) {
      truncated = true;
      return false;
    }

    kindCounts.set(element.kind, count + 1);
    elements.push(element);
    return true;
  };

  const visit = (element: Element, ctx: WalkContext) => {
    const tag = element.tagName.toLowerCase();

    if (SKIPPED_TAGS.has(tag)) return;
    if (hidden(element)) return;

    const role = getRole(element);
    const kind = classify(element, role);
    let childCtx = ctx;

    if (kind) {
      const effectiveRole = kind === 'landmark' && tag === 'form' ? 'form' : role;
      // A focusable role-less control is named from its content like a button.
      const nameRole = kind === 'button' && role === 'generic' ? 'button' : effectiveRole;
      const { name, source } = getAccessibleName(element, nameRole);
      const id = registry.register(element, effectiveRole, name);
      const issues: SnapshotElement['issues'] = [];

      if (kind !== 'landmark' || effectiveRole === 'form' || effectiveRole === 'region') {
        if (!name && !(kind === 'image' && imageIsDecorative(element))) issues.push('missing-name');
        else if (source === 'title' || source === 'placeholder') issues.push('weak-name');
      }
      if (kind === 'button' && role === 'generic') issues.push('missing-role');

      const entry: SnapshotElement = {
        id,
        kind,
        role: kind === 'button' && role === 'generic' ? 'unknown' : effectiveRole,
        name,
        nameSource: source,
        issues,
      };

      if (currentSectionId && kind !== 'heading') entry.sectionId = currentSectionId;
      if (ctx.landmarkId && kind !== 'landmark') entry.landmarkId = ctx.landmarkId;

      if (kind !== 'landmark') {
        const box = screenBox(element, doc);
        if (box) entry.box = box;
      }

      if (kind === 'heading') {
        entry.level = getHeadingLevel(element) ?? 2;
      } else if (kind === 'link') {
        Object.assign(entry, describeHref(element, pageUrl));
      } else if (kind === 'field') {
        entry.field = fieldDetails(element, role, name, ctx, hidden);
      } else if (kind === 'image') {
        entry.image = imageDetails(element, hidden);
      }

      const added = add(entry);

      if (added && kind === 'heading') {
        currentSectionId = id;
        startSection(id, ctx.landmarkId);
      }

      if (added && kind === 'landmark') {
        childCtx = { ...childCtx, landmarkId: id };
        if (effectiveRole === 'form') childCtx.formId = id;
        startSection(currentSection.headingId, id);
      }
    }

    if (tag === 'fieldset') {
      const legend = element.querySelector(':scope > legend');
      const group = legend ? textFromContent(legend, false, hidden) : '';
      if (group) childCtx = { ...childCtx, group };
    }

    if (NON_CONTENT_TEXT_TAGS.has(tag)) childCtx = { ...childCtx, inNonContent: true };

    // Headings contribute their text as the section title, not body text.
    const collectText = !childCtx.inNonContent && kind !== 'heading';

    const children = element.shadowRoot
      ? [...Array.from(element.shadowRoot.childNodes), ...Array.from(element.childNodes)]
      : Array.from(element.childNodes);

    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock && collectText) currentSection.parts.push(' ');

    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        visit(child as Element, childCtx);
      } else if (collectText && child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent;
        if (text && text.trim()) currentSection.parts.push(text);
      }
    }

    if (isBlock && collectText) currentSection.parts.push(' ');

    // Leaving a landmark: following text belongs to the outer landmark.
    if (kind === 'landmark' && childCtx.landmarkId !== ctx.landmarkId) {
      startSection(currentSection.headingId, ctx.landmarkId);
    }
  };

  if (doc.body) visit(doc.body, { inNonContent: false });
  flushSection();

  markDuplicateNames(elements);

  const snapshot: PageSnapshot = {
    version: 1,
    revision,
    capturedAt: Date.now(),
    page,
    elements,
    sections,
    truncated,
  };

  const active = doc.activeElement;
  const focusedId = active ? registry.idOf(active) : undefined;
  if (focusedId && elements.some((element) => element.id === focusedId)) {
    snapshot.focusedId = focusedId;
  }

  registry.prune();
  return snapshot;
}

/** The element's position in the viewport, scaled to 0–1000; undefined when off screen. */
export function screenBox(element: Element, doc: Document): SnapshotElement['box'] {
  const width = doc.defaultView?.innerWidth ?? 0;
  const height = doc.defaultView?.innerHeight ?? 0;
  if (width <= 0 || height <= 0) return undefined;

  const rect = element.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return undefined;
  if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= width || rect.top >= height) return undefined;

  const scale = (value: number, max: number) => Math.round((Math.min(Math.max(value, 0), max) / max) * 1000);
  return [scale(rect.left, width), scale(rect.top, height), scale(rect.right, width), scale(rect.bottom, height)];
}

function imageIsDecorative(element: Element): boolean {
  const role = element.getAttribute('role');
  return element.getAttribute('alt') === '' || role === 'presentation' || role === 'none';
}

/** Interactive elements that share a role and name cannot be told apart by name. */
function markDuplicateNames(elements: SnapshotElement[]): void {
  const groups = new Map<string, SnapshotElement[]>();

  for (const element of elements) {
    if (!['link', 'button', 'field'].includes(element.kind) || !element.name) continue;

    const key = `${element.role}\u0000${element.name.toLowerCase()}`;
    const group = groups.get(key) ?? [];
    group.push(element);
    groups.set(key, group);
  }

  for (const group of groups.values()) {
    if (group.length > 1) {
      for (const element of group) element.issues.push('duplicate-name');
    }
  }
}

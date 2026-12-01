import { SNAPSHOT_LIMITS, type NameSource } from '../types';

/**
 * A practical subset of HTML-AAM role mapping and the accessible name
 * computation. Extensions cannot query Chrome's accessibility tree directly,
 * so this works from DOM and ARIA attributes. Where it cannot be sure it says
 * so (see `nameSource` / issues) instead of guessing.
 */

export function normalizeText(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

export function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

// ---------------------------------------------------------------------------
// Visibility
// ---------------------------------------------------------------------------

/**
 * Whether this element itself (ignoring ancestors) hides its subtree from
 * everyone, including screen readers. Visually hidden "sr-only" content is
 * NOT hidden: screen reader users hear it.
 */
function hidesSelf(node: Element): boolean {
  if (node.hasAttribute('hidden')) return true;
  if (node.getAttribute('aria-hidden') === 'true') return true;
  if (node.hasAttribute('inert')) return true;

  const style = node.ownerDocument.defaultView?.getComputedStyle(node);
  if (style && (style.display === 'none' || style.visibility === 'hidden')) return true;

  // Content of a closed <details>, other than its <summary>.
  const parent = node.parentElement;
  return (
    parent instanceof HTMLDetailsElement && !parent.open && node.tagName !== 'SUMMARY'
  );
}

export type HiddenCheck = (element: Element) => boolean;

/**
 * Returns a memoised hidden-check for one extraction pass, so each ancestor's
 * style is computed once instead of once per descendant.
 */
export function createHiddenCheck(): HiddenCheck {
  const cache = new Map<Element, boolean>();

  const check: HiddenCheck = (element) => {
    const cached = cache.get(element);
    if (cached !== undefined) return cached;

    const parent = element.parentElement;
    const hidden = hidesSelf(element) || (parent ? check(parent) : false);

    cache.set(element, hidden);
    return hidden;
  };

  return check;
}

/** Uncached convenience check for one-off use. */
export function isHidden(element: Element): boolean {
  return createHiddenCheck()(element);
}

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

const SECTIONING = 'article, aside, main, nav, section';

function hasAccessibleNameAttr(element: Element): boolean {
  return element.hasAttribute('aria-label') || element.hasAttribute('aria-labelledby');
}

function inputRole(input: HTMLInputElement): string {
  const type = (input.getAttribute('type') ?? 'text').toLowerCase();

  switch (type) {
    case 'button':
    case 'submit':
    case 'reset':
    case 'image':
      return 'button';
    case 'checkbox':
      return 'checkbox';
    case 'radio':
      return 'radio';
    case 'range':
      return 'slider';
    case 'number':
      return 'spinbutton';
    case 'search':
      return input.hasAttribute('list') ? 'combobox' : 'searchbox';
    case 'hidden':
      return 'none';
    default:
      return input.hasAttribute('list') ? 'combobox' : 'textbox';
  }
}

/** Explicit ARIA role first, otherwise the implicit role of the element. */
export function getRole(element: Element): string {
  const explicit = element.getAttribute('role')?.trim().split(/\s+/)[0];

  if (explicit) return explicit.toLowerCase();

  const tag = element.tagName.toLowerCase();

  switch (tag) {
    case 'a':
    case 'area':
      return element.hasAttribute('href') ? 'link' : 'generic';
    case 'button':
    case 'summary':
      return 'button';
    case 'input':
      return inputRole(element as HTMLInputElement);
    case 'textarea':
      return 'textbox';
    case 'select': {
      const select = element as HTMLSelectElement;
      return select.multiple || select.size > 1 ? 'listbox' : 'combobox';
    }
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return 'heading';
    case 'img':
      return element.getAttribute('alt') === '' ? 'presentation' : 'img';
    case 'nav':
      return 'navigation';
    case 'main':
      return 'main';
    case 'aside':
      return 'complementary';
    case 'header':
      return element.parentElement?.closest(SECTIONING) ? 'generic' : 'banner';
    case 'footer':
      return element.parentElement?.closest(SECTIONING) ? 'generic' : 'contentinfo';
    case 'form':
      return hasAccessibleNameAttr(element) ? 'form' : 'generic';
    case 'section':
      return hasAccessibleNameAttr(element) ? 'region' : 'generic';
    case 'search':
      return 'search';
    case 'dialog':
      return 'dialog';
    default:
      return 'generic';
  }
}

export const LANDMARK_ROLES = new Set([
  'banner',
  'navigation',
  'main',
  'complementary',
  'contentinfo',
  'search',
  'form',
  'region',
  'dialog',
  'alertdialog',
]);

export const BUTTON_ROLES = new Set(['button', 'menuitem', 'tab', 'switch']);

export const FIELD_ROLES = new Set([
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'checkbox',
  'radio',
  'slider',
  'spinbutton',
  'switch',
]);

export function getHeadingLevel(element: Element): number | undefined {
  const ariaLevel = Number(element.getAttribute('aria-level'));

  if (Number.isInteger(ariaLevel) && ariaLevel >= 1 && ariaLevel <= 6) return ariaLevel;

  const match = /^h([1-6])$/i.exec(element.tagName);

  return match ? Number(match[1]) : undefined;
}

// ---------------------------------------------------------------------------
// Accessible names
// ---------------------------------------------------------------------------

const NAME_FROM_CONTENT_ROLES = new Set([
  'link',
  'button',
  'heading',
  'menuitem',
  'tab',
  'option',
  'checkbox',
  'radio',
  'switch',
  'cell',
  'columnheader',
  'rowheader',
  'tooltip',
  'treeitem',
]);

function idrefText(element: Element, attribute: string): string {
  const ids = element.getAttribute(attribute)?.trim().split(/\s+/) ?? [];
  const doc = element.ownerDocument;

  return normalizeText(
    ids
      .map((id) => doc.getElementById(id))
      .filter((target): target is HTMLElement => Boolean(target))
      .map((target) => textFromContent(target, true))
      .join(' '),
  );
}

/**
 * Text a screen reader would derive from an element's content: text nodes,
 * image alt text and nested labels, skipping hidden parts and form values.
 */
export function textFromContent(
  element: Element,
  includeHidden = false,
  hidden: HiddenCheck = createHiddenCheck(),
): string {
  const parts: string[] = [];

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? '');
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const child = node as Element;
    const tag = child.tagName.toLowerCase();

    if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'template') return;
    if (!includeHidden && child !== element && hidden(child)) return;

    // Form controls contribute their label-ish text, never their value.
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const label = child.getAttribute('aria-label');
    if (label && child !== element) {
      parts.push(` ${label} `);
      return;
    }

    if (tag === 'img' || child.getAttribute('role') === 'img') {
      parts.push(` ${child.getAttribute('alt') ?? child.getAttribute('aria-label') ?? ''} `);
      return;
    }

    const isBlock = /^(p|div|li|br|tr|h[1-6]|section|article)$/.test(tag);
    if (isBlock) parts.push(' ');
    child.childNodes.forEach(walk);
    if (isBlock) parts.push(' ');
  };

  element.childNodes.forEach(walk);

  return normalizeText(parts.join(''));
}

function labelText(element: Element): string {
  const doc = element.ownerDocument;
  const labels: Element[] = [];
  const id = element.getAttribute('id');

  if (id) {
    doc.querySelectorAll(`label[for="${CSS.escape(id)}"]`).forEach((label) => labels.push(label));
  }

  const wrapping = element.closest('label');
  if (wrapping && !labels.includes(wrapping)) labels.push(wrapping);

  return normalizeText(labels.map((label) => textFromContent(label)).join(' '));
}

export interface AccessibleName {
  name: string;
  source: NameSource;
}

export function getAccessibleName(element: Element, role = getRole(element)): AccessibleName {
  const finish = (name: string, source: NameSource): AccessibleName => ({
    name: truncate(normalizeText(name), SNAPSHOT_LIMITS.nameChars),
    source,
  });

  const labelledBy = idrefText(element, 'aria-labelledby');
  if (labelledBy) return finish(labelledBy, 'aria-labelledby');

  const ariaLabel = normalizeText(element.getAttribute('aria-label'));
  if (ariaLabel) return finish(ariaLabel, 'aria-label');

  const tag = element.tagName.toLowerCase();

  if (tag === 'input' || tag === 'textarea' || tag === 'select') {
    const type = (element.getAttribute('type') ?? '').toLowerCase();

    if (tag === 'input' && ['submit', 'reset', 'button'].includes(type)) {
      const value = normalizeText(element.getAttribute('value'));
      if (value) return finish(value, 'content');
      if (type === 'submit') return finish('Submit', 'content');
      if (type === 'reset') return finish('Reset', 'content');
    }

    if (tag === 'input' && type === 'image') {
      const alt = normalizeText(element.getAttribute('alt'));
      if (alt) return finish(alt, 'alt');
    }

    const label = labelText(element);
    if (label) return finish(label, 'label');
  }

  if (tag === 'img' || tag === 'area' || (tag === 'input' && element.getAttribute('type') === 'image')) {
    const alt = normalizeText(element.getAttribute('alt'));
    if (alt) return finish(alt, 'alt');
  }

  if (tag === 'fieldset') {
    const legend = element.querySelector(':scope > legend');
    const text = legend ? textFromContent(legend) : '';
    if (text) return finish(text, 'legend');
  }

  if (tag === 'figure') {
    const caption = element.querySelector(':scope > figcaption');
    const text = caption ? textFromContent(caption) : '';
    if (text) return finish(text, 'content');
  }

  if (NAME_FROM_CONTENT_ROLES.has(role)) {
    const content = textFromContent(element);
    if (content) return finish(content, 'content');
  }

  const title = normalizeText(element.getAttribute('title'));
  if (title) return finish(title, 'title');

  const placeholder = normalizeText(element.getAttribute('placeholder'));
  if (placeholder) return finish(placeholder, 'placeholder');

  return finish('', 'none');
}

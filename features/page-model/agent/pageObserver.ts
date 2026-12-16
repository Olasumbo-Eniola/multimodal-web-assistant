import { getAccessibleName, normalizeText, truncate } from '../extract/semantics';

/**
 * Watches the page for changes that matter to the user and reports them in
 * debounced batches. It never reports every mutation: ordinary content churn
 * only marks the snapshot stale, while URL/title changes, dialogs, alerts and
 * form errors are called out explicitly.
 */

export type ChangeReason =
  | 'content'
  | 'url'
  | 'title'
  | 'dialog-opened'
  | 'dialog-closed'
  | 'alert'
  | 'form-error';

export interface PageChange {
  revision: number;
  reasons: ChangeReason[];
  url: string;
  title: string;
  /** Short texts worth announcing (alerts, status messages, field errors). */
  announcements: string[];
}

export interface PageObserverOptions {
  doc?: Document;
  onChange: (change: PageChange) => void;
  /** Quiet period before a batch is reported. */
  debounceMs?: number;
  /** Longest a batch may be held back while the page keeps changing. */
  maxWaitMs?: number;
}

export interface PageObserver {
  /** Revision of the most recently reported batch. */
  readonly revision: number;
  stop: () => void;
  /**
   * Records an action as user-initiated (for actions the assistant performs
   * on the user's behalf, which are not trusted DOM events).
   */
  noteInteraction: () => void;
}

const MAX_ANNOUNCEMENTS = 3;
const ANNOUNCEMENT_CHARS = 200;

const WATCHED_ATTRIBUTES = [
  'hidden',
  'aria-hidden',
  'aria-invalid',
  'aria-modal',
  'open',
  'role',
];

const LIVE_SELECTOR =
  '[role="alert"], [role="status"], [aria-live="assertive"], [aria-live="polite"], output';

function isDialog(element: Element): boolean {
  const role = element.getAttribute('role');

  return (
    role === 'dialog' ||
    role === 'alertdialog' ||
    (element.tagName === 'DIALOG' && element.hasAttribute('open')) ||
    element.getAttribute('aria-modal') === 'true'
  );
}

function containsDialog(element: Element): boolean {
  return (
    isDialog(element) ||
    element.querySelector('[role="dialog"], [role="alertdialog"], dialog[open], [aria-modal="true"]') !==
      null
  );
}

/** Controls whose label text toggles (Play/Pause, Show/Hide) — never news. */
const CONTROL_SELECTOR =
  'button, a, input, select, textarea, [role="button"], [role="link"], [role="switch"], [role="slider"], [role="tab"], [role="menuitem"], [role="checkbox"]';

/** Auto-rotating widgets that use live regions for every slide change. */
const CAROUSEL_SELECTOR =
  '[aria-roledescription*="carousel" i], [aria-roledescription*="slide" i], marquee, [role="marquee"], [role="timer"]';

/** How long after a real user action a polite status message counts as feedback. */
export const INTERACTION_WINDOW_MS = 8000;
/** A region that keeps announcing is muted for a while. */
const REGION_BURST_LIMIT = 3;
const REGION_BURST_WINDOW_MS = 60000;

function isUrgentRegion(region: Element): boolean {
  return (
    region.getAttribute('role') === 'alert' || region.getAttribute('aria-live') === 'assertive'
  );
}

/** Live-region text without the labels of controls inside it. */
function liveText(region: Element): string {
  const parts: string[] = [];
  const walker = region.ownerDocument.createTreeWalker(region, NodeFilter.SHOW_TEXT);

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent) continue;
    if (parent.closest(CONTROL_SELECTOR) && parent.closest(CONTROL_SELECTOR) !== region) continue;
    if (parent.closest('[aria-hidden="true"], script, style')) continue;
    parts.push(node.textContent ?? '');
  }

  return normalizeText(parts.join(' '));
}

function liveRegionOf(node: Node): Element | null {
  const element = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;

  return element?.closest(LIVE_SELECTOR) ?? null;
}

function fieldError(field: Element): string {
  const doc = field.ownerDocument;
  const ids = [
    ...(field.getAttribute('aria-errormessage')?.split(/\s+/) ?? []),
    ...(field.getAttribute('aria-describedby')?.split(/\s+/) ?? []),
  ];
  const text = ids
    .map((id) => (id ? doc.getElementById(id)?.textContent : ''))
    .map(normalizeText)
    .filter(Boolean)
    .join(' ');
  const { name } = getAccessibleName(field);

  return truncate(
    normalizeText(`${name || 'A field'} has an error${text ? `: ${text}` : '.'}`),
    ANNOUNCEMENT_CHARS,
  );
}

export function createPageObserver({
  doc = document,
  onChange,
  debounceMs = 400,
  maxWaitMs = 2000,
}: PageObserverOptions): PageObserver {
  let revision = 0;
  let lastUrl = doc.location?.href ?? '';
  let lastTitle = doc.title;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let maxWaitTimer: ReturnType<typeof setTimeout> | undefined;
  const reasons = new Set<ChangeReason>();
  const announcements: string[] = [];
  const announcedLive = new WeakMap<Element, string>();
  const regionHistory = new WeakMap<Element, number[]>();
  let lastInteractionAt = Number.NEGATIVE_INFINITY;

  const announce = (text: string) => {
    const clean = truncate(normalizeText(text), ANNOUNCEMENT_CHARS);
    if (clean && !announcements.includes(clean) && announcements.length < MAX_ANNOUNCEMENTS) {
      announcements.push(clean);
    }
  };

  const flush = () => {
    clearTimeout(debounceTimer);
    clearTimeout(maxWaitTimer);
    debounceTimer = undefined;
    maxWaitTimer = undefined;

    const url = doc.location?.href ?? '';
    const title = doc.title;

    if (url !== lastUrl) reasons.add('url');
    if (title !== lastTitle) reasons.add('title');
    lastUrl = url;
    lastTitle = title;

    if (reasons.size === 0) return;

    revision += 1;
    const change: PageChange = {
      revision,
      reasons: [...reasons],
      url,
      title,
      announcements: [...announcements],
    };

    reasons.clear();
    announcements.length = 0;
    onChange(change);
  };

  const schedule = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(flush, debounceMs);
    maxWaitTimer ??= setTimeout(flush, maxWaitMs);
  };

  /**
   * Relays a live-region change only when it is likely to matter:
   * - alerts / assertive regions always (subject to the burst limit);
   * - polite status messages only shortly after a real user action, so they
   *   read as feedback ("Saved", "3 results") rather than background churn;
   * - never toggled control labels (Play/Pause) or carousel slide changes.
   */
  const handleLiveRegion = (region: Element, changedNode: Node) => {
    if (region.closest('[aria-hidden="true"]')) return;
    if (region.closest(CAROUSEL_SELECTOR)) return;

    const changedElement =
      changedNode.nodeType === Node.ELEMENT_NODE ? (changedNode as Element) : changedNode.parentElement;
    const changedControl = changedElement?.closest(CONTROL_SELECTOR);
    if (changedControl && changedControl !== region && region.contains(changedControl)) return;

    const urgent = isUrgentRegion(region);
    const now = Date.now();
    if (!urgent && now - lastInteractionAt > INTERACTION_WINDOW_MS) return;

    const text = liveText(region);
    if (!text || announcedLive.get(region) === text) return;

    const history = (regionHistory.get(region) ?? []).filter((t) => now - t < REGION_BURST_WINDOW_MS);
    if (history.length >= REGION_BURST_LIMIT) return;
    regionHistory.set(region, [...history, now]);

    announcedLive.set(region, text);
    reasons.add('alert');
    announce(text);
  };

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      reasons.add('content');

      if (mutation.type === 'childList') {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return;
          const element = node as Element;
          if (containsDialog(element)) reasons.add('dialog-opened');
          if (element.matches(LIVE_SELECTOR)) handleLiveRegion(element, element);
        });
        mutation.removedNodes.forEach((node) => {
          if (node.nodeType === Node.ELEMENT_NODE && containsDialog(node as Element)) {
            reasons.add('dialog-closed');
          }
        });
      }

      if (mutation.type === 'attributes') {
        const element = mutation.target as Element;
        const name = mutation.attributeName;

        if (name === 'aria-invalid' && element.getAttribute('aria-invalid') === 'true') {
          reasons.add('form-error');
          announce(fieldError(element));
        }

        if ((name === 'open' || name === 'hidden' || name === 'aria-hidden') && isDialog(element)) {
          const visible =
            !element.hasAttribute('hidden') &&
            element.getAttribute('aria-hidden') !== 'true' &&
            (element.tagName !== 'DIALOG' || element.hasAttribute('open'));
          reasons.add(visible ? 'dialog-opened' : 'dialog-closed');
        } else if (name === 'open' && element.tagName === 'DIALOG') {
          reasons.add(element.hasAttribute('open') ? 'dialog-opened' : 'dialog-closed');
        }
      }

      const region = liveRegionOf(mutation.target);
      if (region && (mutation.type === 'childList' || mutation.type === 'characterData')) {
        handleLiveRegion(region, mutation.target);
      }
    }

    schedule();
  });

  observer.observe(doc.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: WATCHED_ATTRIBUTES,
  });

  // Real (trusted) user actions in the page open the feedback window.
  const onInteraction = (event: Event) => {
    if (event.isTrusted) lastInteractionAt = Date.now();
  };
  const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'input', 'change', 'submit'] as const;
  for (const type of INTERACTION_EVENTS) doc.addEventListener(type, onInteraction, true);

  // History changes in single-page apps do not always touch the DOM at once.
  const onHistory = () => schedule();
  const view = doc.defaultView;
  view?.addEventListener('popstate', onHistory);
  view?.addEventListener('hashchange', onHistory);

  const navigation = (view as (Window & { navigation?: EventTarget }) | null)?.navigation;
  navigation?.addEventListener('currententrychange', onHistory);

  return {
    get revision() {
      return revision;
    },
    stop: () => {
      observer.disconnect();
      clearTimeout(debounceTimer);
      clearTimeout(maxWaitTimer);
      view?.removeEventListener('popstate', onHistory);
      view?.removeEventListener('hashchange', onHistory);
      navigation?.removeEventListener('currententrychange', onHistory);
      for (const type of INTERACTION_EVENTS) doc.removeEventListener(type, onInteraction, true);
    },
    noteInteraction: () => {
      lastInteractionAt = Date.now();
    },
  };
}

import type { MessageError } from '@/shared/messaging/protocol';

/**
 * Pure helpers that decide whether the assistant can work on a page and turn
 * browser errors into short, readable explanations. Kept free of `browser.*`
 * calls so they can be unit tested.
 */

const RESTRICTED_PROTOCOLS = new Set([
  'about:',
  'chrome:',
  'chrome-extension:',
  'chrome-search:',
  'chrome-untrusted:',
  'devtools:',
  'edge:',
  'javascript:',
  'view-source:',
  'data:',
]);

/** Extension stores block all extensions from reading their pages. */
const STORE_PREFIXES = [
  'https://chromewebstore.google.com/',
  'https://chrome.google.com/webstore',
  'https://microsoftedge.microsoft.com/addons',
];

export const UNSUPPORTED_PAGE_MESSAGE =
  'This is a browser or extension store page. Browsers do not let extensions read these pages, so the assistant cannot help here. Switch to a normal webpage to continue.';

export const NO_PAGE_ACCESS_MESSAGE =
  'The assistant does not have access to this page yet. Press the Web Access Assistant toolbar button or its keyboard shortcut while on this page, or choose "Allow on all sites".';

export const FILE_ACCESS_MESSAGE =
  'This is a file on your computer. To use the assistant here, turn on "Allow access to file URLs" for Web Access Assistant on the browser extensions page.';

export type UrlSupport =
  | { kind: 'supported' }
  | { kind: 'unknown' }
  | { kind: 'unsupported'; error: MessageError };

/**
 * Decides support from the tab URL. Without host access the browser hides the
 * URL from the extension, so an undefined URL is "unknown", not unsupported.
 */
export function classifyTabUrl(url: string | undefined): UrlSupport {
  if (!url) return { kind: 'unknown' };

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    return { kind: 'unknown' };
  }

  if (
    RESTRICTED_PROTOCOLS.has(parsed.protocol) ||
    STORE_PREFIXES.some((prefix) => url.startsWith(prefix))
  ) {
    return {
      kind: 'unsupported',
      error: { code: 'unsupported-page', message: UNSUPPORTED_PAGE_MESSAGE },
    };
  }

  if (parsed.protocol === 'file:') {
    // Supported only when the user has enabled file access; the injection
    // attempt decides, and its error is mapped to FILE_ACCESS_MESSAGE.
    return { kind: 'supported' };
  }

  if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
    return { kind: 'supported' };
  }

  return {
    kind: 'unsupported',
    error: { code: 'unsupported-page', message: UNSUPPORTED_PAGE_MESSAGE },
  };
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return '';
}

/**
 * Chrome's own wording for pages no extension may script. Matched against the
 * start of the message only: errors such as "Cannot access contents of url
 * "<page URL>"" embed the page URL, which can itself contain "chrome://" or
 * "about:" in its query string.
 */
const RESTRICTED_PAGE_ERRORS = [
  /^cannot access a chrome:\/\//,
  /^cannot access a chrome-extension:\/\//,
  /^cannot access a edge:\/\//,
  /^cannot access "?about:/,
  /^the extensions gallery cannot be scripted/,
  /^cannot script the (new tab|chrome web store)/,
];

/** Maps errors thrown by `scripting.executeScript` / `tabs.sendMessage`. */
export function describeBrowserError(error: unknown): MessageError {
  const text = errorText(error).trim();
  const lower = text.toLowerCase();

  if (/^no tab with id|tab was closed/.test(lower)) {
    return {
      code: 'tab-closed',
      message: 'That tab was closed. Switch to an open webpage to continue.',
    };
  }

  if (RESTRICTED_PAGE_ERRORS.some((pattern) => pattern.test(lower))) {
    return { code: 'unsupported-page', message: UNSUPPORTED_PAGE_MESSAGE };
  }

  if (/^cannot access contents of url "file:\/\//.test(lower)) {
    return { code: 'no-page-access', message: FILE_ACCESS_MESSAGE };
  }

  if (/^cannot access contents of|must request permission|missing host permission/.test(lower)) {
    return { code: 'no-page-access', message: NO_PAGE_ACCESS_MESSAGE };
  }

  if (/^frame with id|error page|receiving end does not exist|could not establish connection/.test(lower)) {
    return {
      code: 'page-unavailable',
      message:
        'The page is not ready or could not be reached. Wait for it to finish loading, then try again.',
    };
  }

  return {
    code: 'unknown',
    message: 'Something went wrong while connecting to the page. Please try again.',
  };
}

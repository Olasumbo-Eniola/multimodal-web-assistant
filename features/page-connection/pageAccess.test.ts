import { describe, expect, it } from 'vitest';
import { classifyTabUrl, describeBrowserError } from './pageAccess';

describe('classifyTabUrl', () => {
  it.each([
    'https://example.com/article',
    'http://localhost:3000/',
    'file:///Users/me/test.html',
  ])('treats %s as supported', (url) => {
    expect(classifyTabUrl(url).kind).toBe('supported');
  });

  it.each([
    'chrome://settings',
    'chrome-extension://abc/page.html',
    'edge://extensions',
    'about:blank',
    'view-source:https://example.com',
    'https://chromewebstore.google.com/detail/xyz',
    'https://chrome.google.com/webstore/category/extensions',
    'ftp://example.com/file',
  ])('treats %s as unsupported', (url) => {
    const support = classifyTabUrl(url);
    expect(support.kind).toBe('unsupported');
    if (support.kind === 'unsupported') {
      expect(support.error.code).toBe('unsupported-page');
    }
  });

  it('treats a hidden or malformed URL as unknown', () => {
    expect(classifyTabUrl(undefined).kind).toBe('unknown');
    expect(classifyTabUrl('not a url').kind).toBe('unknown');
  });
});

describe('describeBrowserError', () => {
  it.each([
    ['No tab with id: 42.', 'tab-closed'],
    ['Cannot access a chrome:// URL', 'unsupported-page'],
    ['The extensions gallery cannot be scripted.', 'unsupported-page'],
    [
      'Cannot access contents of the page. Extension manifest must request permission to access the respective host.',
      'no-page-access',
    ],
    ['Cannot access contents of url "file:///x.html".', 'no-page-access'],
    ['Frame with ID 0 is showing error page', 'page-unavailable'],
    [
      'Could not establish connection. Receiving end does not exist.',
      'page-unavailable',
    ],
    ['Something odd', 'unknown'],
  ])('maps "%s" to %s', (message, code) => {
    expect(describeBrowserError(new Error(message)).code).toBe(code);
  });

  it.each([
    'Cannot access contents of url "https://www.airbnb.com/rooms/1?next=chrome://newtab". Extension manifest must request permission to access this host.',
    'Cannot access contents of url "https://www.airbnb.com/s?ref=about:blank&x=edge://y". Extension manifest must request permission to access this host.',
    'Cannot access contents of url "https://example.com/?u=chrome-extension://abc". Extension manifest must request permission to access this host.',
  ])('does not mistake a normal site for a browser page: %s', (message) => {
    expect(describeBrowserError(new Error(message)).code).toBe('no-page-access');
  });

  it('always returns a readable message', () => {
    expect(describeBrowserError(undefined).message.length).toBeGreaterThan(10);
  });
});

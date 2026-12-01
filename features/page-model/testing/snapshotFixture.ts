import type { PageInfo } from '@/shared/messaging/protocol';
import { ElementRegistry } from '../extract/elementRegistry';
import { extractSnapshot } from '../extract/extractSnapshot';
import type { PageSnapshot } from '../types';

/**
 * Test helper: renders HTML into the (happy-dom) document and extracts a
 * snapshot from it. Tests using it need `// @vitest-environment happy-dom`.
 */
export function snapshotFromHtml(
  html: string,
  page: Partial<PageInfo> & { url?: string } = {},
  revision = 0,
  registry = new ElementRegistry(),
): PageSnapshot {
  document.body.innerHTML = html;
  const url = page.url ?? 'https://example.test/';

  return extractSnapshot(
    document,
    registry,
    {
      title: page.title ?? 'Test page',
      url,
      origin: page.origin ?? new URL(url).origin,
      lang: page.lang === undefined ? 'en' : page.lang,
      readyState: page.readyState ?? 'complete',
    },
    revision,
  );
}

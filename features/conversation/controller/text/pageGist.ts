import type { PageSnapshot } from '@/features/page-model/types';
import { namesOf } from '@/features/page-model/queries';
import { domainLabel } from '@/shared/url';

/**
 * Says which page this is ("This is Amazon’s home page.") from local cues
 * only. It doesn't read out headings or structure (a screen reader already
 * does that), and it doesn't guess what the user wants to do.
 */

export type PageKind =
  | 'sign-in page'
  | 'search results page'
  | 'shopping cart'
  | 'checkout page'
  | 'product page'
  | 'shopping page'
  | 'article'
  | 'form'
  | 'page';

const SHOP = /\b(add to (cart|basket|bag)|buy now|shop( now| all)?|cart|basket|checkout|deals?|free shipping|delivery|prices?)\b/i;
const PRICE = /(?:[$£€₦]\s?\d|\d\s?(?:usd|gbp|eur|ngn)\b)/i;

/** The site's own name: the title segment that matches the domain, else the domain label. */
export function siteName(snapshot: PageSnapshot): string {
  const label = domainLabel(snapshot.page.origin);
  const segments = (snapshot.page.title ?? '')
    .split(/\s+[|–—-]\s+|:\s+|\.\s+/)
    .map((s) => s.trim().replace(/\.(com|org|net|co\.\w+|ng|io)$/i, ''))
    .filter(Boolean);
  const match = label && segments.find((s) => s.toLowerCase().replace(/\s+/g, '') === label.toLowerCase());

  if (match) return match;
  if (!label) return '';
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function pageKind(snapshot: PageSnapshot): PageKind {
  const { url, title } = snapshot.page;
  let path = '';
  let query = '';
  try {
    const parsed = new URL(url);
    path = parsed.pathname.toLowerCase();
    query = parsed.search.toLowerCase();
  } catch {
    /* keep empty */
  }

  const fields = snapshot.elements.filter((e) => e.kind === 'field');
  const headings = namesOf(snapshot, 'heading');
  const buttons = namesOf(snapshot, 'button');
  const links = namesOf(snapshot, 'link');
  const text = snapshot.sections.map((s) => s.text).join(' ');
  const titleAndPath = `${title} ${path}`;

  const hasPassword = fields.some((f) => f.field?.inputType === 'password');
  if (hasPassword && fields.length <= 4 && /sign.?in|log.?in|password/i.test(`${titleAndPath} ${buttons.join(' ')}`)) {
    return 'sign-in page';
  }
  if (/\b(cart|basket|bag)\b/i.test(titleAndPath)) return 'shopping cart';
  if (/checkout/i.test(titleAndPath)) return 'checkout page';
  if (/[?&](q|query|k|search|s)=/.test(query) || /\b(search results?|results for)\b/i.test(`${title} ${headings.join(' ')}`)) {
    return 'search results page';
  }
  if (buttons.some((b) => /\b(add to (cart|basket|bag)|buy now)\b/i.test(b)) && buttons.filter((b) => /add to (cart|basket|bag)/i.test(b)).length <= 2) {
    return 'product page';
  }

  const shopHits = [...headings, ...links, ...buttons].filter((n) => SHOP.test(n) || PRICE.test(n)).length;
  if (shopHits >= 3 || (PRICE.test(text) && shopHits >= 1)) return 'shopping page';

  const mainHeadings = snapshot.elements.filter((e) => e.kind === 'heading' && e.level === 1);
  if (mainHeadings.length === 1 && text.length > 1500 && fields.length <= 2) return 'article';
  if (fields.filter((f) => f.role !== 'searchbox').length >= 3) return 'form';

  return 'page';
}

function isHomePage(url: string): boolean {
  try {
    return new URL(url).pathname.replace(/\/(index\.\w+)?$/, '') === '';
  } catch {
    return false;
  }
}

/** Which page this is, in one plain sentence: "This is Amazon’s home page." */
export function pageGist(snapshot: PageSnapshot): string {
  const site = siteName(snapshot);
  const kind = pageKind(snapshot);
  const home = isHomePage(snapshot.page.url) && ['page', 'shopping page', 'article', 'form'].includes(kind);

  if (home) return site ? `This is ${site}’s home page.` : 'This is a home page.';
  if (kind === 'page') return site ? `This is a page on ${site}.` : 'This is a webpage.';
  if (site) return `This is ${site}’s ${kind}.`;
  return `This is ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind}.`;
}

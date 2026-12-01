/** Helpers for showing and comparing web addresses. */

/** "www.amazon.com" → "amazon.com"; returns the input when it isn't a URL. */
export function siteHostname(origin: string): string {
  try {
    return new URL(origin).hostname.replace(/^www\./, '');
  } catch {
    return origin;
  }
}

/** The registrable name of a site: "https://www.amazon.co.uk" → "amazon". */
export function domainLabel(origin: string): string {
  try {
    const parts = new URL(origin).hostname.replace(/^www\./, '').split('.');
    if (parts.length > 2 && /^(co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]!)) return parts[parts.length - 3]!;
    return parts.length > 1 ? parts[parts.length - 2]! : parts[0]!;
  } catch {
    return '';
  }
}

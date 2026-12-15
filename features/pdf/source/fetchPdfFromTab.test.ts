// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadInPage, fetchPdfFromTab, type InPageDownload } from './fetchPdfFromTab';

const PDF_URL = 'https://uni.example/fees.pdf';
const base64 = (text: string) => btoa(text);
const fromTab = (download: InPageDownload | unknown) => ({ runInTab: vi.fn(async () => download) });

describe('fetchPdfFromTab', () => {
  it('returns the PDF the tab downloaded', async () => {
    const result = await fetchPdfFromTab(3, PDF_URL, fromTab({ ok: true, base64: base64('%PDF-1.7 fees') }));

    expect(result.ok && new TextDecoder().decode(result.data)).toBe('%PDF-1.7 fees');
  });

  it('suggests signing in again when the website sends a web page instead', async () => {
    const result = await fetchPdfFromTab(3, PDF_URL, fromTab({ ok: true, base64: base64('<title>Sign in</title>') }));

    expect(result).toMatchObject({ ok: false, message: expect.stringContaining('sign in again') });
  });

  it('explains how to give access when the tab cannot be reached', async () => {
    const deps = { runInTab: vi.fn(async () => Promise.reject(new Error('Cannot access contents of the page.'))) };

    expect(await fetchPdfFromTab(3, PDF_URL, deps)).toMatchObject({
      ok: false,
      message: expect.stringContaining('press the Web Access Assistant toolbar button'),
    });
  });

  it.each([
    [{ ok: false, reason: 'moved' }, 'no longer shows the PDF'],
    [{ ok: false, reason: 'network' }, 'internet connection'],
    [{ ok: false, reason: 'too-large' }, 'too large'],
    [{ ok: false, reason: 'http', status: 403 }, 'sign in again'],
    [{ ok: false, reason: 'http', status: 500 }, 'error 500'],
    [{ unexpected: true }, 'Something went wrong'],
  ])('explains %j', async (download, wording) => {
    expect(await fetchPdfFromTab(3, PDF_URL, fromTab(download))).toMatchObject({
      ok: false,
      message: expect.stringContaining(wording),
    });
  });
});

describe('downloadInPage', () => {
  afterEach(() => vi.unstubAllGlobals());

  const onPage = (url: string, response: () => Promise<Response>) => {
    vi.stubGlobal('location', { href: url });
    vi.stubGlobal('fetch', vi.fn(response));
  };

  it('downloads the page it is running in', async () => {
    onPage(PDF_URL, async () => new Response('%PDF-1.7'));

    expect(await downloadInPage(PDF_URL, 100)).toEqual({ ok: true, base64: base64('%PDF-1.7') });
    expect(fetch).toHaveBeenCalledWith(PDF_URL);
  });

  it('refuses when the tab has moved to another address', async () => {
    onPage('https://uni.example/other', async () => new Response('%PDF-1.7'));

    expect(await downloadInPage(PDF_URL, 100)).toEqual({ ok: false, reason: 'moved' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports the website’s error code', async () => {
    onPage(PDF_URL, async () => new Response('', { status: 404 }));

    expect(await downloadInPage(PDF_URL, 100)).toEqual({ ok: false, reason: 'http', status: 404 });
  });

  it('reports a failed connection', async () => {
    onPage(PDF_URL, async () => Promise.reject(new TypeError('Failed to fetch')));

    expect(await downloadInPage(PDF_URL, 100)).toEqual({ ok: false, reason: 'network' });
  });

  it('refuses a PDF over the size limit', async () => {
    onPage(PDF_URL, async () => new Response('%PDF-1.7 and much more'));

    expect(await downloadInPage(PDF_URL, 5)).toEqual({ ok: false, reason: 'too-large' });
  });
});

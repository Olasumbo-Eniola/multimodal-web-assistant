import type { PdfResult } from '../types';
import { fetchPdfFromTab } from './fetchPdfFromTab';
import { isPdf } from './isPdf';
import { readPdfFile } from './readPdfFile';

export type PdfSource = { file: File } | { tabId: number };

export interface OpenedPdf {
  bytes: Uint8Array;
  name: string;
  url?: string;
}

const SAVE_FILE = 'Save the PDF to your computer and choose “Open a file”.';

export function webTabUrl(url: string | undefined): URL | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
}

export async function readPdfSource(
  source: PdfSource,
  signal: AbortSignal,
): Promise<PdfResult<OpenedPdf>> {
  if ('file' in source) {
    const result = await readPdfFile(source.file);
    return result.ok ? { ok: true, data: { bytes: result.data, name: source.file.name } } : result;
  }

  const tab = await browser.tabs.get(source.tabId).catch(() => undefined);
  const url = webTabUrl(tab?.url);
  if (!url) {
    return {
      ok: false,
      message: `The reader could not get the PDF address. Press the Web Access Assistant toolbar button on the PDF tab and try again. ${SAVE_FILE}`,
    };
  }

  signal.throwIfAborted();
  const result = await readPdfFromAddress(source.tabId, url, signal);
  if (!result.ok) return result;
  return {
    ok: true,
    data: { bytes: result.data, name: tab?.title || url.pathname.split('/').pop() || 'PDF document', url: url.href },
  };
}

async function readPdfFromAddress(
  tabId: number,
  url: URL,
  signal: AbortSignal,
): Promise<PdfResult<Uint8Array>> {
  let response: Response;
  let bytes: Uint8Array;
  try {
    // Chrome's own PDF viewer cannot run the page agent. Request a fresh
    // copy with the extension's existing host access and the site's cookies.
    response = await fetch(url, { credentials: 'include', signal });
    if (!response.ok) {
      return { ok: false, message: `The website could not send the PDF (error ${response.status}). Check that you can open it on the website, then try again. ${SAVE_FILE}` };
    }
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    signal.throwIfAborted();
    // Ordinary tabs can also use the site's own request context.
    return fetchPdfFromTab(tabId, url.href);
  }

  if (!isPdf(bytes)) {
    return { ok: false, message: `The website sent a response without a PDF. If it requires a sign-in, sign in and try again. ${SAVE_FILE}` };
  }
  return { ok: true, data: bytes };
}

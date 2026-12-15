import type { PdfResult } from '../types';
import { isPdf } from './isPdf';

/** Chrome limits how much a tab can hand back to the extension in one go. */
export const MAX_PDF_BYTES = 40 * 1024 * 1024;

export type InPageDownload =
  | { ok: true; base64: string }
  | { ok: false; reason: 'moved' | 'network' | 'too-large' }
  | { ok: false; reason: 'http'; status: number };

/**
 * Runs inside the PDF's tab, so the download carries the user's sign-in for
 * that site. Chrome copies this function into the tab on its own: it must
 * not use anything from outside it.
 */
export async function downloadInPage(expectedUrl: string, maxBytes: number): Promise<InPageDownload> {
  if (location.href !== expectedUrl) return { ok: false, reason: 'moved' };

  let blob: Blob;
  try {
    const response = await fetch(location.href);
    if (!response.ok) return { ok: false, reason: 'http', status: response.status };
    blob = await response.blob();
  } catch {
    return { ok: false, reason: 'network' };
  }

  if (blob.size > maxBytes) return { ok: false, reason: 'too-large' };

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  return { ok: true, base64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
}

export interface FetchFromTabDeps {
  runInTab: (tabId: number, url: string) => Promise<unknown>;
}

const SAVE_INSTEAD = 'Or save the PDF to your computer and choose “Open a file”.';

export async function fetchPdfFromTab(
  tabId: number,
  url: string,
  deps: FetchFromTabDeps = browserFetchFromTabDeps,
): Promise<PdfResult<Uint8Array>> {
  let download: unknown;
  try {
    download = await deps.runInTab(tabId, url);
  } catch {
    return {
      ok: false,
      message: `The assistant can’t reach the PDF’s tab. Go to that tab, press the Web Access Assistant toolbar button, then try again. ${SAVE_INSTEAD}`,
    };
  }

  if (!isInPageDownload(download)) {
    return { ok: false, message: `Something went wrong while getting the PDF. Try again. ${SAVE_INSTEAD}` };
  }

  if (!download.ok) return { ok: false, message: explain(download) };

  const bytes = Uint8Array.from(atob(download.base64), (char) => char.charCodeAt(0));

  if (!isPdf(bytes)) {
    return {
      ok: false,
      message: `The website sent a web page instead of the PDF. You may need to sign in again. Reload the PDF’s tab, then try again. ${SAVE_INSTEAD}`,
    };
  }

  return { ok: true, data: bytes };
}

function explain(download: Extract<InPageDownload, { ok: false }>): string {
  switch (download.reason) {
    case 'moved':
      return 'That tab no longer shows the PDF. Go back to the PDF, then try again.';
    case 'network':
      return `The PDF could not be downloaded. Check your internet connection, then try again. ${SAVE_INSTEAD}`;
    case 'too-large':
      return 'This PDF is too large to get from the tab. Save it to your computer and choose “Open a file”.';
    case 'http':
      return download.status === 401 || download.status === 403
        ? `The website refused to send the PDF. You may need to sign in again. ${SAVE_INSTEAD}`
        : `The website could not send the PDF (error ${download.status}). Try again later. ${SAVE_INSTEAD}`;
  }
}

function isInPageDownload(value: unknown): value is InPageDownload {
  if (typeof value !== 'object' || value === null) return false;
  const download = value as Record<string, unknown>;
  if (download.ok === true) return typeof download.base64 === 'string';
  if (download.reason === 'http') return typeof download.status === 'number';
  return download.reason === 'moved' || download.reason === 'network' || download.reason === 'too-large';
}

export const browserFetchFromTabDeps: FetchFromTabDeps = {
  runInTab: async (tabId, url) => {
    const [result] = await browser.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      func: downloadInPage,
      args: [url, MAX_PDF_BYTES],
    });
    return result?.result;
  },
};

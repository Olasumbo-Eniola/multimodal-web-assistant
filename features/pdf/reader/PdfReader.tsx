import { useCallback, useEffect, useRef, useState } from 'react';

import { readPdfDocument } from '../extract/readPdfDocument';
import { readPdfSource, type PdfSource } from '../source/readPdfSource';
import type { ReadablePdf } from '../types';
import { PdfContents } from './PdfContents';

type ReaderState =
  | { status: 'empty' | 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; document: ReadablePdf };

export function PdfReader({ openFromTab }: { openFromTab: boolean }) {
  const [state, setState] = useState<ReaderState>({ status: openFromTab ? 'loading' : 'empty' });
  const fileInput = useRef<HTMLInputElement>(null);
  const openFileButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const activeRequest = useRef<AbortController | null>(null);

  const open = useCallback(async (getSource: () => Promise<PdfSource | null>) => {
    activeRequest.current?.abort();
    const request = new AbortController();
    activeRequest.current = request;
    setState({ status: 'loading' });

    try {
      const source = await getSource();
      request.signal.throwIfAborted();
      if (!source) {
        setState({ status: 'error', message: 'The original tab could not be found. Save the PDF and choose “Open a file”.' });
        return;
      }
      const file = await readPdfSource(source, request.signal);
      if (request.signal.aborted) return;
      const result = file.ok ? await readPdfDocument(file.data, request.signal) : file;
      if (request.signal.aborted) return;
      setState(result.ok ? { status: 'ready', document: result.data } : { status: 'error', message: result.message });
    } catch {
      if (!request.signal.aborted) {
        setState({ status: 'error', message: 'The reader could not open the PDF. Try opening it again with “Open a file”.' });
      }
    }
  }, []);

  useEffect(() => {
    if (openFromTab) {
      void open(async () => {
        const tab = await browser.tabs.getCurrent();
        return tab?.openerTabId === undefined ? null : { tabId: tab.openerTabId };
      });
    } else {
      openFileButton.current?.focus();
    }
    return () => activeRequest.current?.abort();
  }, [open, openFromTab]);

  const pdf = state.status === 'ready' ? state.document : null;
  useEffect(() => {
    document.title = pdf?.title ? `${pdf.title} | Accessible PDF reader` : 'Accessible PDF reader';
    if (pdf) {
      const destination = /^#page-\d+$/.test(location.hash)
        ? document.getElementById(location.hash.slice(1))
        : null;
      (destination ?? heading.current)?.focus();
    }
  }, [pdf]);

  return (
    <main>
      <h1 ref={heading} tabIndex={-1} lang={pdf?.lang ?? undefined} dir="auto">{pdf?.title || 'Accessible PDF reader'}</h1>
      <button ref={openFileButton} type="button" onClick={() => fileInput.current?.click()}>Open a file</button>
      <input
        ref={fileInput}
        type="file"
        accept=".pdf,application/pdf"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          // The old page bookmark and browser tab belong to the previous PDF.
          history.replaceState(null, '', location.pathname);
          void open(async () => ({ file }));
        }}
      />
      <div role="status">{state.status === 'loading' && 'Opening PDF…'}</div>
      {state.status === 'error' && <p role="alert">{state.message}</p>}
      {pdf && <PdfContents pdf={pdf} />}
    </main>
  );
}

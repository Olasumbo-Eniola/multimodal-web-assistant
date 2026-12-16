import { AnnotationMode, type PDFDocumentProxy } from 'pdfjs-dist';

import type { PdfBounds } from '../types';

export async function renderPdfFigure(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  [left, top, right, bottom]: PdfBounds,
  signal: AbortSignal,
): Promise<Blob> {
  signal.throwIfAborted();
  const page = await pdf.getPage(pageNumber);
  signal.throwIfAborted();
  const width = right - left;
  const height = bottom - top;
  const scale = Math.min(3, 1700 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const task = page.render({
    canvas,
    viewport: page.getViewport({ scale }),
    transform: [1, 0, 0, 1, -left * scale, -top * scale],
    annotationMode: AnnotationMode.DISABLE,
  });
  const cancel = () => task.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await task.promise;
    signal.throwIfAborted();
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not encode PDF figure')), 'image/jpeg', 0.9);
    });
  } finally {
    signal.removeEventListener('abort', cancel);
    canvas.width = 0;
    canvas.height = 0;
    page.cleanup();
  }
}

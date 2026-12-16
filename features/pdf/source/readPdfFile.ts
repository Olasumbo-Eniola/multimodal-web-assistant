import type { PdfResult } from '../types';
import { isPdf } from './isPdf';

export async function readPdfFile(file: File): Promise<PdfResult<Uint8Array>> {
  let bytes: Uint8Array;

  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return {
      ok: false,
      message: `“${file.name}” could not be read. It may have been moved, deleted or not fully downloaded. Check the file, then choose it again.`,
    };
  }

  if (bytes.length === 0) {
    return {
      ok: false,
      message: `“${file.name}” is empty. Download or copy it again, then choose the new file.`,
    };
  }

  if (!isPdf(bytes)) {
    return {
      ok: false,
      message: `“${file.name}” is not a PDF. Choose a different file.`,
    };
  }

  return { ok: true, data: bytes };
}

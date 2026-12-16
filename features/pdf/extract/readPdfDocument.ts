import {
  getDocument,
  GlobalWorkerOptions,
  InvalidPDFException,
  PasswordException,
} from "pdfjs-dist";

import { renderPdfFigure } from "../figures/renderFigure";
import type { OpenedPdf } from "../source/readPdfSource";
import type { PdfPage, PdfResult, ReadablePdf } from "../types";
import { readPdfPage } from "./readPdfPage";

export async function readPdfDocument(
  file: OpenedPdf,
  signal: AbortSignal,
): Promise<PdfResult<ReadablePdf>> {
  signal.throwIfAborted();
  const assets = new URL("pdfjs/", location.href).href;
  GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs`;
  const task = getDocument({
    data: file.bytes,
    docBaseUrl: file.url,
    cMapUrl: `${assets}cmaps/`,
    standardFontDataUrl: `${assets}standard_fonts/`,
    useWorkerFetch: false,
    useWasm: false,
    disableWorkerRendering: true,
  });

  let cleanup: Promise<void> | undefined;
  const destroy = () => {
    cleanup ??= task.destroy().catch(() => undefined);
    return cleanup;
  };
  signal.addEventListener("abort", destroy, { once: true });
  let keepOpen = false;

  try {
    const pdf = await task.promise;
    const [metadata, labels] = await Promise.all([
      pdf.getMetadata().catch(() => null),
      pdf.getPageLabels().catch(() => null),
    ]);
    const info = metadata?.info as
      | { Title?: unknown; Language?: unknown }
      | undefined;
    const pages: PdfPage[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted();
      const label = labels?.[number - 1];
      const printedLabel = label && label !== String(number) ? label : null;
      try {
        pages.push(await readPdfPage(pdf, number, printedLabel));
      } catch {
        signal.throwIfAborted();
        pages.push({
          number,
          label: printedLabel,
          source: "none",
          blocks: [],
          issue:
            "This page could not be read. Try opening a fresh copy of the PDF.",
        });
      }
    }
    signal.throwIfAborted();
    keepOpen = true;
    return {
      ok: true,
      data: {
        title:
          typeof info?.Title === "string"
            ? info.Title.trim() || file.name
            : file.name,
        lang:
          typeof info?.Language === "string"
            ? info.Language.trim() || null
            : null,
        pageCount: pdf.numPages,
        pages,
        renderImage: (pageNumber, bounds, renderSignal) =>
          renderPdfFigure(
            pdf,
            pageNumber,
            bounds,
            AbortSignal.any([signal, renderSignal]),
          ),
      },
    };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof PasswordException) {
      return {
        ok: false,
        message:
          "This PDF is password-protected. Open it with its password in your usual PDF viewer. If you have an unlocked copy, choose it with “Open a file”.",
      };
    }
    if (error instanceof InvalidPDFException) {
      return {
        ok: false,
        message:
          "This PDF is damaged or incomplete. Download or copy it again, then choose the new copy with “Open a file”.",
      };
    }
    return {
      ok: false,
      message:
        "The reader could not read this PDF. Open it in your usual PDF viewer to check the file, then try again.",
    };
  } finally {
    if (!keepOpen) {
      signal.removeEventListener("abort", destroy);
      await destroy();
    }
  }
}

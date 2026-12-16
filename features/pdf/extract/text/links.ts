import type { PDFDocumentProxy, PageViewport } from "pdfjs-dist";

import { isRecord } from "@/shared/guards";
import type { PdfLink, PdfText } from "../../types";

export interface PdfLinkArea {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  link: PdfLink;
}

const words = new Intl.Segmenter(undefined, { granularity: "word" });

export async function readLinkAreas(
  pdf: PDFDocumentProxy,
  viewport: PageViewport,
  annotations: unknown[],
): Promise<PdfLinkArea[]> {
  const byAnnotation = await Promise.all(
    annotations.map(async (annotation): Promise<PdfLinkArea[]> => {
      if (!isRecord(annotation) || annotation.subtype !== "Link") return [];
      const link = await annotationLink(pdf, annotation);
      if (!link || typeof annotation.id !== "string") return [];

      const quads: unknown = annotation.quadPoints;
      const areas: number[][] = [];
      if (
        quads instanceof Float32Array ||
        (Array.isArray(quads) && quads.every(Number.isFinite))
      ) {
        for (let index = 0; index + 7 < quads.length; index += 8) {
          const x = [
            quads[index]!,
            quads[index + 2]!,
            quads[index + 4]!,
            quads[index + 6]!,
          ];
          const y = [
            quads[index + 1]!,
            quads[index + 3]!,
            quads[index + 5]!,
            quads[index + 7]!,
          ];
          areas.push([
            Math.min(...x),
            Math.min(...y),
            Math.max(...x),
            Math.max(...y),
          ]);
        }
      }
      if (
        !areas.length &&
        Array.isArray(annotation.rect) &&
        annotation.rect.length === 4 &&
        annotation.rect.every(Number.isFinite)
      ) {
        areas.push(annotation.rect);
      }
      const id = annotation.id;
      return areas.map((rect) => {
        const [x1, y1] = viewport.convertToViewportPoint(
          rect[0]!,
          rect[1]!,
        ) as [number, number];
        const [x2, y2] = viewport.convertToViewportPoint(
          rect[2]!,
          rect[3]!,
        ) as [number, number];
        return {
          id,
          left: Math.min(x1, x2),
          right: Math.max(x1, x2),
          top: Math.min(y1, y2),
          bottom: Math.max(y1, y2),
          link,
        };
      });
    }),
  );
  return byAnnotation.flat();
}

async function annotationLink(
  pdf: PDFDocumentProxy,
  annotation: Record<string, unknown>,
): Promise<PdfLink | null> {
  if (typeof annotation.url === "string") {
    try {
      const url = new URL(annotation.url);
      if (["http:", "https:", "mailto:", "tel:"].includes(url.protocol))
        return { type: "web", url: url.href };
    } catch {
      return null;
    }
  }

  try {
    const dest =
      typeof annotation.dest === "string"
        ? await pdf.getDestination(annotation.dest)
        : annotation.dest;
    if (!Array.isArray(dest)) return null;
    const target: unknown = dest[0];
    const index =
      typeof target === "number"
        ? target
        : isRecord(target) &&
            typeof target.num === "number" &&
            typeof target.gen === "number"
          ? await pdf.getPageIndex({ num: target.num, gen: target.gen })
          : -1;
    if (Number.isInteger(index) && index >= 0 && index < pdf.numPages)
      return { type: "page", pageNumber: index + 1 };
  } catch {
    // A malformed optional link should not prevent the page from being read.
  }
  return null;
}

export function textWithLinks(
  text: string,
  left: number,
  right: number,
  centerY: number,
  rtl: boolean,
  areas: PdfLinkArea[],
): PdfText[] {
  const candidates = areas.filter(
    (area) =>
      area.top <= centerY &&
      area.bottom >= centerY &&
      area.right > left &&
      area.left < right,
  );
  if (!candidates.length) return [{ text, link: null }];

  const parts: PdfText[] = [];
  for (const { segment, index } of words.segment(text)) {
    // PDF.js can return an entire line as one run. Estimate positions only
    // within that run and keep whole words together in the link label.
    const fraction = (index + segment.length / 2) / text.length;
    const x = left + (right - left) * (rtl ? 1 - fraction : fraction);
    const link =
      candidates.find((area) => x >= area.left && x <= area.right)?.link ??
      null;
    const previous = parts.at(-1);
    if (previous?.link === link) previous.text += segment;
    else parts.push({ text: segment, link });
  }
  return parts;
}

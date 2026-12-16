import type { PDFDocumentProxy } from "pdfjs-dist";

import {
  area,
  fallsInsideFigure,
  readFigureLabels,
  readFigureRegions,
} from "../figures/figureRegions";
import { readTaggedTextFields } from "../forms/readTaggedTextFields";
import type { PdfBlock, PdfImage, PdfPage } from "../types";
import { readLayoutBlocks } from "./structure/layoutBlocks";
import { readTaggedBlocks } from "./structure/taggedBlocks";
import { readLinkAreas } from "./text/links";
import { readTextRuns, type PdfTextRun } from "./text/textRuns";

function withFigureLabels(blocks: PdfBlock[], runs: PdfTextRun[]): PdfBlock[] {
  return blocks.map((block) =>
    block.type === "image"
      ? { ...block, labels: readFigureLabels(block.bounds, runs) }
      : block,
  );
}

export async function readPdfPage(
  pdf: PDFDocumentProxy,
  number: number,
  label: string | null,
): Promise<PdfPage> {
  const page = await pdf.getPage(number);
  try {
    const [text, annotations, tree, images] = await Promise.all([
      page.getTextContent({ includeMarkedContent: true }),
      page.getAnnotations().catch(() => []),
      page.getStructTree().catch(() => null),
      readFigureRegions(page).catch(() => []),
    ]);
    const viewport = page.getViewport({ scale: 1 });
    const links = await readLinkAreas(pdf, viewport, annotations);
    const runs = readTextRuns(text, viewport, links);
    const figureAreaLimit = viewport.width * viewport.height * 0.8;
    const bodyText = (textRuns: PdfTextRun[], figures: PdfImage[]) => {
      // A page-sized scan can have its own searchable text layer.
      const labelRegions = figures.filter(
        ({ bounds }) => area(bounds) < figureAreaLimit,
      );
      return textRuns.filter(
        (run) =>
          !labelRegions.some(({ bounds }) => fallsInsideFigure(run, bounds)),
      );
    };
    if (tree) {
      const fields = readTaggedTextFields(tree, annotations);
      const tagged = readTaggedBlocks(
        tree,
        runs,
        links,
        images,
        viewport,
        fields,
      );
      if (tagged.blocks.length) {
        const figures = [
          ...images,
          ...tagged.blocks.filter((block) => block.type === "image"),
        ];
        const remaining = bodyText(tagged.remaining, figures);
        return {
          number,
          label,
          source: "tags",
          blocks: withFigureLabels(
            [
              ...tagged.blocks,
              ...readLayoutBlocks(remaining, tagged.remainingImages),
            ],
            tagged.remaining,
          ),
        };
      }
    }
    const body = bodyText(runs, images);
    const blocks = withFigureLabels(readLayoutBlocks(body, images), runs);
    return {
      number,
      label,
      source: runs.some((run) => run.content.some(({ text }) => text.trim()))
        ? "layout"
        : "none",
      blocks,
    };
  } finally {
    page.cleanup();
  }
}

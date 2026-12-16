import type { PageViewport } from "pdfjs-dist";
import type { TextContent } from "pdfjs-dist/types/src/display/api";

import type { PdfText } from "../../types";
import { textWithLinks, type PdfLinkArea } from "./links";
import { removePdfTextArtifacts } from "./textArtifacts";

export interface PdfTextRun {
  content: PdfText[];
  left: number;
  right: number;
  baseline: number;
  size: number;
  rtl: boolean;
  hasEol: boolean;
  markedIds: string[];
  artifact: boolean;
}

export function readTextRuns(
  content: TextContent,
  viewport: PageViewport,
  links: PdfLinkArea[],
): PdfTextRun[] {
  const runs: PdfTextRun[] = [];
  const marked: Array<{ id: string; artifact: boolean }> = [];
  for (const item of removePdfTextArtifacts(content.items)) {
    if (!("str" in item)) {
      if (item.type === "endMarkedContent") marked.pop();
      else {
        // PDF.js also returns a tag on begin markers.
        marked.push({
          id: item.id,
          artifact: "tag" in item && item.tag === "Artifact",
        });
      }
      continue;
    }
    if (!item.str) {
      if (item.hasEOL && runs.length) runs[runs.length - 1]!.hasEol = true;
      continue;
    }

    const [left, baseline] = viewport.convertToViewportPoint(
      item.transform[4],
      item.transform[5],
    ) as [number, number];
    const scale = viewport.scale * viewport.userUnit;
    const size =
      (Math.hypot(item.transform[2], item.transform[3]) || item.height || 12) *
      scale;
    const rtl = item.dir === "rtl";
    const right = left + item.width * scale;
    runs.push({
      content: textWithLinks(
        item.str,
        left,
        right,
        baseline - size * 0.35,
        rtl,
        links,
      ),
      left,
      right,
      baseline,
      size,
      rtl,
      hasEol: item.hasEOL,
      markedIds: marked.map(({ id }) => id).filter(Boolean),
      artifact: marked.some(({ artifact }) => artifact),
    });
  }
  return runs;
}

export function joinPdfText(groups: Iterable<readonly PdfText[]>): PdfText[] {
  const joined: PdfText[] = [];
  for (const group of groups) {
    for (const part of group) {
      if (!part.text) continue;
      const previous = joined.at(-1);
      if (previous?.link === part.link) previous.text += part.text;
      else joined.push({ ...part });
    }
  }
  const first = joined[0];
  const last = joined.at(-1);
  if (first) first.text = first.text.trimStart();
  if (last) last.text = last.text.trimEnd();
  return joined.filter(({ text }) => text.length > 0);
}

export function joinTextRuns(runs: readonly PdfTextRun[]): PdfText[] {
  return joinPdfText(
    runs.map((run, index) => {
      const previous = runs[index - 1];
      if (!previous) return run.content;
      const gap = run.rtl
        ? previous.left - run.right
        : run.left - previous.right;
      const space =
        previous.hasEol ||
        Math.abs(previous.baseline - run.baseline) >
          Math.min(previous.size, run.size) * 0.5 ||
        gap > Math.min(previous.size, run.size) * 0.15;
      if (
        !space ||
        /\s$/u.test(previous.content.at(-1)?.text ?? "") ||
        /^\s/u.test(run.content[0]?.text ?? "")
      ) {
        return run.content;
      }
      const before = previous.content.at(-1)?.link;
      return [
        {
          text: " ",
          link: before === run.content[0]?.link ? (before ?? null) : null,
        },
        ...run.content,
      ];
    }),
  );
}

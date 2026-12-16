import type { PageViewport } from "pdfjs-dist";
import type {
  StructTreeContent,
  StructTreeNode,
} from "pdfjs-dist/types/src/display/api";

import {
  area,
  intersectBounds,
  transformedBounds,
} from "../../figures/figureRegions";
import type {
  PdfBlock,
  PdfHeading,
  PdfImage,
  PdfInline,
  PdfLink,
  PdfList,
  PdfListItem,
  PdfTableCell,
  PdfTextField,
} from "../../types";
import type { PdfLinkArea } from "../text/links";
import { joinTextRuns, type PdfTextRun } from "../text/textRuns";

type Node = StructTreeNode & { alt?: string; bbox?: ArrayLike<number> };
type Part = Node | StructTreeContent;
type InlineRun = PdfTextRun | PdfTextField;

const INLINE_ROLES = new Set([
  "NonStruct",
  "Span",
  "Link",
  "Reference",
  "Em",
  "Strong",
  "Quote",
  "Code",
  "Sub",
  "Sup",
  "Ruby",
  "Form",
]);
const BULLET = /^[•◦▪▫●○‣⁃*–-]$/u;
const isNode = (part: Part): part is Node => "role" in part;

function childNodes(node: Node, role: string): Node[] {
  return node.children.filter(
    (child): child is Node => isNode(child) && child.role === role,
  );
}

export function readTaggedBlocks(
  tree: StructTreeNode,
  runs: PdfTextRun[],
  links: PdfLinkArea[],
  images: PdfImage[],
  viewport: PageViewport,
  fields: ReadonlyMap<string, PdfTextField>,
): {
  blocks: PdfBlock[];
  remaining: PdfTextRun[];
  remainingImages: PdfImage[];
} {
  const byId = new Map<string, PdfTextRun[]>();
  for (const run of runs) {
    for (const id of run.markedIds) {
      const found = byId.get(id);
      if (found) found.push(run);
      else byId.set(id, [run]);
    }
  }
  const byAnnotation = new Map(links.map(({ id, link }) => [id, link]));
  const used = new Set<PdfTextRun>();
  const usedWidgets = new Set<string>();
  const availableImages = new Set(images);

  function imageTags(node: Node): Node[] {
    const nested = node.children.filter(isNode).flatMap(imageTags);
    return node.role === "Figure" && (node.bbox || !nested.length)
      ? [node]
      : nested;
  }

  const tags = imageTags(tree);
  const orderedTags = new Map(
    tags.length === images.length
      ? tags.map((tag, index) => [tag, images[index]!])
      : [],
  );

  function takeFigure(node: Node): PdfImage | undefined {
    const box = Array.from(node.bbox ?? []);
    if (box.length === 4 && box.every(Number.isFinite)) {
      const bounds = intersectBounds(
        transformedBounds(box, viewport.transform),
        [0, 0, viewport.width, viewport.height],
      );
      if (bounds) {
        for (const image of availableImages) {
          const overlap = intersectBounds(bounds, image.bounds);
          if (overlap && area(overlap) >= area(image.bounds) * 0.75)
            availableImages.delete(image);
        }
        return {
          type: "image",
          bounds,
          alt: node.alt?.trim() || null,
          caption: null,
        };
      }
    }
    const matched = orderedTags.get(node);
    if (!matched || !availableImages.delete(matched)) return undefined;
    return { ...matched, alt: node.alt?.trim() || null };
  }

  function inlineRuns(part: Part, link?: PdfLink): InlineRun[] {
    if (isNode(part)) {
      const annotation =
        part.role === "Link"
          ? part.children.find(
              (child): child is StructTreeContent =>
                "type" in child &&
                (child.type === "annotation" || child.type === "object"),
            )
          : undefined;
      const target = annotation
        ? (byAnnotation.get(annotation.id.replace(/^pdfjs_internal_id_/, "")) ??
          link)
        : link;
      return part.children.flatMap((child) => inlineRuns(child, target));
    }
    if (part.type !== "content") {
      const field = fields.get(part.id);
      if (!field || usedWidgets.has(field.widgetId)) return [];
      usedWidgets.add(field.widgetId);
      return [field];
    }
    const available: PdfTextRun[] = [];
    for (const run of byId.get(part.id) ?? []) {
      if (used.has(run)) continue;
      used.add(run);
      available.push(
        link
          ? { ...run, content: run.content.map(({ text }) => ({ text, link })) }
          : run,
      );
    }
    return available;
  }

  function joinInlineRuns(runs: readonly InlineRun[]): PdfInline[] {
    const content: PdfInline[] = [];
    let text: PdfTextRun[] = [];
    for (const run of runs) {
      if ("widgetId" in run) {
        content.push(...joinTextRuns(text), run);
        text = [];
      } else text.push(run);
    }
    content.push(...joinTextRuns(text));
    return content;
  }

  function nestedLists(node: Node): { runs: InlineRun[]; lists: PdfList[] } {
    const runs: InlineRun[] = [];
    const lists: PdfList[] = [];
    for (const part of node.children) {
      if (isNode(part) && part.role === "L") {
        const list = readList(part);
        if (list.items.length) lists.push(list);
      } else if (isNode(part) && ["LBody", "Div", "P"].includes(part.role)) {
        const contents = nestedLists(part);
        runs.push(...contents.runs);
        lists.push(...contents.lists);
      } else if (!isNode(part) || part.role !== "Lbl") {
        runs.push(...inlineRuns(part));
      }
    }
    return { runs, lists };
  }

  function readList(node: Node): PdfList {
    const items: PdfListItem[] = [];
    for (const item of childNodes(node, "LI")) {
      const marker = childNodes(item, "Lbl")[0];
      const printed = marker
        ? joinInlineRuns(inlineRuns(marker))
            .flatMap((part) => ("text" in part ? [part.text] : []))
            .join("")
        : "";
      const body = nestedLists(item);
      const content = joinInlineRuns(body.runs);
      if (!content.length && !body.lists.length) continue;
      items.push({
        label: printed && !BULLET.test(printed) ? printed : null,
        content,
        children: body.lists,
      });
    }
    return { type: "list", items };
  }

  function readTable(node: Node): PdfBlock[] {
    const caption = childNodes(node, "Caption")[0];
    const rows: PdfTableCell[][] = [];
    for (const section of node.children) {
      if (!isNode(section)) continue;
      const group =
        section.role === "TR" ? [section] : childNodes(section, "TR");
      for (const row of group) {
        const cells = row.children.filter(
          (child): child is Node =>
            isNode(child) && ["TH", "TD"].includes(child.role),
        );
        if (!cells.length) continue;
        rows.push(
          cells.map(
            (cell, index): PdfTableCell => ({
              content: joinInlineRuns(inlineRuns(cell)),
              header:
                cell.role === "TD"
                  ? null
                  : cell.scope === "Both"
                    ? "both"
                    : cell.scope === "Row" ||
                        (cell.scope !== "Column" &&
                          section.role !== "THead" &&
                          rows.length > 0 &&
                          index === 0)
                      ? "row"
                      : "column",
              rowSpan: cell.rowSpan && cell.rowSpan > 1 ? cell.rowSpan : 1,
              colSpan: cell.colSpan && cell.colSpan > 1 ? cell.colSpan : 1,
              id: cell.structId,
              headers: cell.headers,
            }),
          ),
        );
      }
    }
    if (!rows.length) return container(node);
    return [
      {
        type: "table",
        rows,
        caption: caption ? joinInlineRuns(inlineRuns(caption)) : null,
      },
    ];
  }

  function container(node: Node): PdfBlock[] {
    const blocks: PdfBlock[] = [];
    let pending: InlineRun[] = [];
    const flush = () => {
      const content = joinInlineRuns(pending);
      if (content.length) blocks.push({ type: "paragraph", content });
      pending = [];
    };
    for (const part of node.children) {
      if (!isNode(part) || INLINE_ROLES.has(part.role))
        pending.push(...inlineRuns(part));
      else {
        flush();
        blocks.push(...readBlocks(part));
      }
    }
    flush();
    return blocks;
  }

  function readBlocks(node: Node): PdfBlock[] {
    if (node.role === "L") {
      const list = readList(node);
      return list.items.length ? [list] : container(node);
    }
    if (node.role === "Table") return readTable(node);
    if (node.role === "Figure") {
      const image = takeFigure(node);
      const captionTag = childNodes(node, "Caption")[0];
      const caption =
        image && captionTag ? joinInlineRuns(inlineRuns(captionTag)) : null;
      const blocks = image ? [image] : container(node);
      const onlyImage =
        blocks.length === 1 && blocks[0]?.type === "image"
          ? blocks[0]
          : undefined;
      if (onlyImage && caption?.length) onlyImage.caption = caption;
      // Some exporters wrap a single image and a sibling caption in Figure.
      if (
        !image &&
        captionTag &&
        blocks[0]?.type === "image" &&
        blocks.length === 2 &&
        blocks[1]?.type === "paragraph"
      ) {
        blocks[0].caption = blocks[1].content;
        blocks.pop();
      }
      return blocks;
    }
    if (/^H[1-6]?$/u.test(node.role)) {
      const content = joinInlineRuns(inlineRuns(node));
      const level = Math.max(
        2,
        Math.min(6, Number(node.role.slice(1)) + 1),
      ) as PdfHeading["level"];
      return content.length ? [{ type: "heading", level, content }] : [];
    }
    return container(node);
  }

  const blocks = readBlocks(tree);
  return {
    blocks,
    remaining: runs.filter((run) => !used.has(run) && !run.artifact),
    remainingImages: [...availableImages],
  };
}

import type {
  PdfBlock,
  PdfHeading,
  PdfImage,
  PdfListItem,
  PdfTable,
  PdfText,
} from "../../types";
import { joinPdfText, joinTextRuns, type PdfTextRun } from "../text/textRuns";

interface TextLine {
  baseline: number;
  left: number;
  right: number;
  size: number;
  rtl: boolean;
  content: PdfText[];
  text: string;
}

const MARKER =
  /^(?:([•◦▪▫●○‣⁃–-])|(\(?(?:\d{1,4}|[a-z]|[ivxl]{2,5})[.)]))\s+/iu;
const NUMERIC_CELL = /^[-+−]?\s*\p{Sc}?\s*\p{Nd}[\p{Nd}\s,.:'’/-]*[%‰]?$/u;

function makeLine(runs: PdfTextRun[]): TextLine {
  // The text within a run is already in logical string order.
  const rtl = runs.filter((run) => run.rtl).length > runs.length / 2;
  const ordered = [...runs].sort((a, b) =>
    rtl ? b.right - a.right : a.left - b.left,
  );
  const content = joinTextRuns(ordered);
  let left = Infinity;
  let right = -Infinity;
  let size = 0;
  for (const run of runs) {
    left = Math.min(left, run.left);
    right = Math.max(right, run.right);
    size = Math.max(size, run.size);
  }
  return {
    baseline: runs[0]!.baseline,
    left,
    right,
    size,
    rtl,
    content,
    text: content.map(({ text }) => text).join(""),
  };
}

function groupRows(runs: PdfTextRun[]): PdfTextRun[][] {
  const ordered = runs
    .filter((run) => run.content.some(({ text }) => text.trim()))
    .sort((a, b) => a.baseline - b.baseline || a.left - b.left);
  const rows: PdfTextRun[][] = [];
  for (const run of ordered) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (
      first &&
      Math.abs(run.baseline - first.baseline) <=
        Math.max(1, Math.min(first.size, run.size) * 0.3)
    ) {
      row!.push(run);
    } else rows.push([run]);
  }
  return rows;
}

function splitRow(row: PdfTextRun[]): TextLine[] {
  const fragments: TextLine[] = [];
  let group: PdfTextRun[] = [];
  let right = -Infinity;
  for (const run of [...row].sort((a, b) => a.left - b.left)) {
    if (run.left - right > Math.max(13, run.size * 1.25) && group.length) {
      fragments.push(makeLine(group));
      group = [];
    }
    if (!group.length) right = run.right;
    else right = Math.max(right, run.right);
    group.push(run);
  }
  if (group.length) fragments.push(makeLine(group));
  return fragments;
}

function mergeFragments(fragments: TextLine[]): TextLine {
  const left = fragments[0]!;
  const right = fragments.at(-1)!;
  if (left === right) return left;
  const rtl =
    fragments.filter((fragment) => fragment.rtl).length > fragments.length / 2;
  const ordered = rtl ? [...fragments].reverse() : fragments;
  const content = ordered.reduce<PdfText[]>(
    (combined, line) =>
      combined.length ? appendLine(combined, line.content) : line.content,
    [],
  );
  return {
    ...left,
    rtl,
    right: right.right,
    size: fragments.reduce(
      (size, fragment) => Math.max(size, fragment.size),
      left.size,
    ),
    content,
    text: content.map(({ text }) => text).join(""),
  };
}

function columnGutter(rows: TextLine[][]): number | null {
  const gaps: Array<{ row: number; from: number; to: number }> = [];
  for (const [rowIndex, row] of rows.entries()) {
    for (let index = 1; index < row.length; index++) {
      const left = row[index - 1]!;
      const right = row[index]!;
      const margin = Math.max(left.size, right.size) / 2;
      if (
        left.text.length < 12 ||
        right.text.length < 12 ||
        right.left - left.right < margin * 3
      )
        continue;
      gaps.push({
        row: rowIndex,
        from: left.right + margin,
        to: right.left - margin,
      });
    }
  }
  let best: number | null = null;
  let support = 2;
  for (const gap of gaps) {
    const others = gaps.filter(
      ({ from, to }) => from <= gap.to && to >= gap.to,
    );
    const count = new Set(others.map(({ row }) => row)).size;
    if (count < 3 || count <= support) continue;
    support = count;
    best = (gap.to + Math.max(...others.map(({ from }) => from))) / 2;
  }
  return best;
}

function readingGroups(rows: TextLine[][], depth = 0): TextLine[][][] {
  const gutter = depth < 2 ? columnGutter(rows) : null;
  if (gutter === null) return [rows];

  const groups: TextLine[][][] = [];
  let left: TextLine[][] = [];
  let right: TextLine[][] = [];
  const flush = () => {
    const lines = [...left.flat(), ...right.flat()];
    const rtl = lines.filter((line) => line.rtl).length > lines.length / 2;
    const columns = rtl ? [right, left] : [left, right];
    for (const column of columns) {
      if (column.length) groups.push(...readingGroups(column, depth + 1));
    }
    left = [];
    right = [];
  };
  for (const row of rows) {
    if (
      row.some((fragment) => fragment.left < gutter && fragment.right > gutter)
    ) {
      flush();
      groups.push([row]);
      continue;
    }
    const leftSide = row.filter((fragment) => fragment.left < gutter);
    const rightSide = row.filter((fragment) => fragment.left >= gutter);
    if (leftSide.length) left.push(leftSide);
    if (rightSide.length) right.push(rightSide);
  }
  flush();
  return groups;
}

function alignedCells(first: TextLine[], next: TextLine[]): boolean {
  return (
    first.length === next.length &&
    first.every((cell, index) => {
      const other = next[index]!;
      const left = cell.left - other.left;
      const right = cell.right - other.right;
      return (
        Math.min(
          Math.abs(left),
          Math.abs(right),
          Math.abs((left + right) / 2),
        ) <=
        Math.max(cell.size, other.size) * 0.65
      );
    })
  );
}

function tableAt(
  rows: TextLine[][],
  start: number,
): { table: PdfTable; end: number } | null {
  const first = rows[start]!;
  const second = rows[start + 1];
  if (first.length < 2 || !second || !alignedCells(first, second)) return null;
  const spacing = second[0]!.baseline - first[0]!.baseline;
  const lineSize = Math.max(first[0]!.size, second[0]!.size);
  if (spacing > lineSize * 3.2) return null;

  let end = start + 2;
  while (end < rows.length) {
    const row = rows[end]!;
    const gap = row[0]!.baseline - rows[end - 1]![0]!.baseline;
    if (Math.abs(gap - spacing) > lineSize * 0.65 || !alignedCells(first, row))
      break;
    end++;
  }
  if (end - start < 3) return null;

  const data = rows.slice(start + 1, end);
  const numeric = first.map(
    (_, index) =>
      data.filter((row) => NUMERIC_CELL.test(row[index]!.text)).length,
  );
  // Repeated numeric cells distinguish many simple data grids from columns
  // of prose. With weaker evidence keep the text in reading order.
  const threshold = Math.max(2, Math.ceil(data.length * 0.7));
  if (!numeric.some((count) => count >= threshold)) return null;
  const hasHeader = numeric.some(
    (count, index) =>
      count >= threshold && !NUMERIC_CELL.test(first[index]!.text),
  );
  const table: PdfTable = {
    type: "table",
    caption: null,
    rows: rows.slice(start, end).map((row, index) =>
      row.map(({ content }) => ({
        content,
        header: hasHeader && index === 0 ? "column" : null,
        rowSpan: 1,
        colSpan: 1,
      })),
    ),
  };
  return { table, end };
}

function fontSizes(lines: TextLine[]): { body: number; headings: number[] } {
  const weight = new Map<number, number>();
  const round = (size: number) => Math.round(size * 2) / 2;
  let total = 0;
  for (const line of lines) {
    const size = round(line.size);
    const count = Math.min(line.text.length, 48);
    total += count;
    weight.set(size, (weight.get(size) ?? 0) + count);
  }
  let body = lines[0]?.size ?? 12;
  let cumulative = 0;
  for (const [size, count] of [...weight].sort(([a], [b]) => a - b)) {
    cumulative += count;
    if (cumulative >= total / 2) {
      body = size;
      break;
    }
  }
  const headings = [...weight.keys()]
    .filter((size) => size >= body * 1.18)
    .sort((a, b) => b - a);
  return { body, headings };
}

function appendLine(content: PdfText[], following: PdfText[]): PdfText[] {
  const last = content.at(-1);
  const first = following[0];
  const separator: PdfText[] =
    last && /[\p{L}][-\u00ad]$/u.test(last.text)
      ? []
      : [
          {
            text: " ",
            link: last?.link === first?.link ? (last?.link ?? null) : null,
          },
        ];
  return joinPdfText([content, separator, following]);
}

function stripMarker(content: PdfText[], length: number): PdfText[] {
  const body: PdfText[] = [];
  for (const part of content) {
    if (length >= part.text.length) {
      length -= part.text.length;
      continue;
    }
    body.push({ ...part, text: part.text.slice(length) });
    length = 0;
  }
  return body;
}

function nextListMarker(lines: TextLine[], index: number): boolean {
  const start = lines[index]!;
  for (const next of lines.slice(index + 1, index + 4)) {
    if (next.baseline - start.baseline > start.size * 4.5) break;
    const indent = start.rtl
      ? start.right - next.right
      : next.left - start.left;
    if (Math.abs(indent) <= start.size * 0.6) return MARKER.test(next.text);
    if (indent < 0) break;
  }
  return false;
}

function blocksFromLines(
  lines: TextLine[],
  sizes: ReturnType<typeof fontSizes>,
): PdfBlock[] {
  const blocks: PdfBlock[] = [];
  let paragraph: PdfText[] = [];
  let list:
    | { type: "list"; items: Array<PdfListItem & { content: PdfText[] }> }
    | undefined;
  let listLeft: number | undefined;
  const flush = () => {
    if (paragraph.length)
      blocks.push({ type: "paragraph", content: paragraph });
    paragraph = [];
    list = undefined;
  };

  for (const [index, line] of lines.entries()) {
    const previous = lines[index - 1];
    const atNewParagraph =
      !previous ||
      line.baseline - previous.baseline >
        Math.max(line.size, previous.size) * 1.6 ||
      Math.abs(line.size - previous.size) > sizes.body * 0.18;
    const sizeIndex = sizes.headings.indexOf(Math.round(line.size * 2) / 2);
    const marker = MARKER.exec(line.text);
    if (sizeIndex >= 0 && line.text.length <= 140 && !marker) {
      flush();
      const level = Math.min(6, sizeIndex + 2) as PdfHeading["level"];
      blocks.push({ type: "heading", level, content: line.content });
      continue;
    }

    // Require a neighbouring marker before interpreting a numbered line as a list.
    if (marker && (list || nextListMarker(lines, index))) {
      const label = marker[2] ?? null;
      if (!list || (list.items[0]?.label === null) !== (label === null)) {
        flush();
        list = { type: "list", items: [] };
        listLeft = line.rtl ? line.right : line.left;
        blocks.push(list);
      }
      list.items.push({
        label,
        content: stripMarker(line.content, marker[0].length),
        children: [],
      });
      continue;
    }

    const item = list?.items.at(-1);
    const indent =
      listLeft === undefined
        ? 0
        : line.rtl
          ? listLeft - line.right
          : line.left - listLeft;
    if (item && !atNewParagraph && indent > line.size * 0.45) {
      item.content = appendLine(item.content, line.content);
      continue;
    }
    if (
      list ||
      atNewParagraph ||
      (previous &&
        (line.rtl ? previous.right - line.right : line.left - previous.left) >
          line.size * 0.8)
    )
      flush();
    paragraph = paragraph.length
      ? appendLine(paragraph, line.content)
      : line.content;
  }
  flush();
  return blocks;
}

function readRowGroup(
  group: TextLine[][],
  sizes: ReturnType<typeof fontSizes>,
): PdfBlock[] {
  const blocks: PdfBlock[] = [];
  let start = 0;
  for (let index = 0; index < group.length; index++) {
    const match = tableAt(group, index);
    if (!match) continue;
    blocks.push(
      ...blocksFromLines(group.slice(start, index).map(mergeFragments), sizes),
      match.table,
    );
    start = match.end;
    index = match.end - 1;
  }
  blocks.push(
    ...blocksFromLines(group.slice(start).map(mergeFragments), sizes),
  );
  return blocks;
}

export function readLayoutBlocks(
  runs: PdfTextRun[],
  images: PdfImage[] = [],
): PdfBlock[] {
  const rows = groupRows(runs).map(splitRow);
  if (!rows.length) return images;
  const sizes = fontSizes(rows.map(mergeFragments));
  const groups = readingGroups(rows);
  const placements = groups.map(
    () => [] as Array<{ row: number; image: PdfImage }>,
  );
  for (const image of images) {
    const [left, top, right, bottom] = image.bounds;
    let nearestGroup = 0;
    let nearestRow = 0;
    let distance = Infinity;
    for (const [groupIndex, group] of groups.entries()) {
      for (const [rowIndex, row] of group.entries()) {
        const rowLeft = row[0]!.left;
        const rowRight = row.at(-1)!.right;
        const y = row[0]!.baseline;
        const d =
          Math.max(0, rowLeft - right, left - rowRight) * 3 +
          Math.max(0, top - y, y - bottom);
        if (d >= distance) continue;
        distance = d;
        nearestGroup = groupIndex;
        nearestRow = rowIndex + Number(y < top);
      }
    }
    placements[nearestGroup]!.push({ row: nearestRow, image });
  }

  return groups.flatMap((group, index) => {
    let start = 0;
    const blocks: PdfBlock[] = [];
    for (const { row, image } of placements[index]!.sort(
      (a, b) => a.row - b.row,
    )) {
      blocks.push(...readRowGroup(group.slice(start, row), sizes), image);
      start = row;
    }
    blocks.push(...readRowGroup(group.slice(start), sizes));
    return blocks;
  });
}

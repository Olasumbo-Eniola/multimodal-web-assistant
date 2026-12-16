import { AnnotationMode, OPS, Util, type PDFPageProxy } from 'pdfjs-dist';

import type { PositionedImageLabel } from '@/features/image-description/figurePanels';
import type { PdfTextRun } from '../extract/text/textRuns';
import type { PdfBounds, PdfImage } from '../types';

const UNIT_BOX: PdfBounds = [0, 0, 1, 1];
const PAINT_IMAGE = new Set<number>([OPS.paintImageXObject, OPS.paintInlineImageXObject]);

function numbers(value: unknown, length: number): number[] | null {
  if (!Array.isArray(value) && !ArrayBuffer.isView(value)) return null;
  const array = Array.from(value as ArrayLike<number>);
  return array.length === length && array.every(Number.isFinite) ? array : null;
}

export function intersectBounds(a: PdfBounds, b: PdfBounds): PdfBounds | null {
  const result: PdfBounds = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  return result[0] < result[2] && result[1] < result[3] ? result : null;
}

export function area(bounds: PdfBounds): number {
  return (bounds[2] - bounds[0]) * (bounds[3] - bounds[1]);
}

export function transformedBounds(rect: number[], transform: number[]): PdfBounds {
  const result: PdfBounds = [Infinity, Infinity, -Infinity, -Infinity];
  Util.axialAlignedBoundingBox(rect, transform, result);
  return result;
}

export function fallsInsideFigure(run: PdfTextRun, bounds: PdfBounds): boolean {
  const centerY = run.baseline - run.size * 0.3;
  if (centerY < bounds[1] || centerY > bounds[3]) return false;
  const width = run.right - run.left;
  if (width <= 0) return run.left >= bounds[0] && run.left <= bounds[2];
  return Math.min(run.right, bounds[2]) - Math.max(run.left, bounds[0]) >= width * 0.8;
}

export function readFigureLabels(bounds: PdfBounds, runs: readonly PdfTextRun[]): PositionedImageLabel[] {
  const [left, top, right, bottom] = bounds;
  const width = right - left;
  const height = bottom - top;
  if (!(width > 0 && height > 0)) return [];

  const labels: PositionedImageLabel[] = [];
  const position = (value: number, offset: number, span: number) => Math.round((value - offset) / span * 1000);

  for (const run of runs) {
    if (!fallsInsideFigure(run, bounds)) continue;
    const text = run.content.map((part) => part.text).join('').trim();
    if (!text) continue;
    // The text run gives us a baseline and a font size, so height is approximate.
    const visible = intersectBounds(bounds, [
      run.left, run.baseline - run.size * 0.8, run.right, run.baseline + run.size * 0.2,
    ]);
    if (!visible) continue;

    const box: PositionedImageLabel['box'] = [
      position(visible[0], left, width),
      position(visible[1], top, height),
      position(visible[2], left, width),
      position(visible[3], top, height),
    ];
    // Hidden PDF metadata can have positive but imperceptibly small dimensions.
    if (box[0] === box[2] || box[1] === box[3]) continue;
    labels.push({ text, box });
  }

  return labels.sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
}

export async function readFigureRegions(page: PDFPageProxy): Promise<PdfImage[]> {
  const viewport = page.getViewport({ scale: 1 });
  const pageBounds: PdfBounds = [0, 0, viewport.width, viewport.height];
  const ops = await page.getOperatorList({ annotationMode: AnnotationMode.DISABLE });
  const candidates: PdfBounds[] = [];
  const matrices: number[][] = [];
  const forms: Array<{ bounds: PdfBounds | null; paths: number; hasImage: boolean }> = [];
  let transform = viewport.transform;

  function add(box: PdfBounds, matrix = transform) {
    const bounds = intersectBounds(transformedBounds(box, matrix), pageBounds);
    if (bounds && bounds[2] - bounds[0] >= 8 && bounds[3] - bounds[1] >= 8) candidates.push(bounds);
    for (const form of forms) form.hasImage = true;
  }

  for (const [index, op] of ops.fnArray.entries()) {
    const args: unknown[] = ops.argsArray[index] ?? [];
    if (op === OPS.save || op === OPS.beginGroup || op === OPS.paintFormXObjectBegin) matrices.push(transform);
    if (op === OPS.restore || op === OPS.endGroup || op === OPS.paintFormXObjectEnd) transform = matrices.pop() ?? viewport.transform;
    if (op === OPS.transform || op === OPS.paintFormXObjectBegin) {
      const matrix = numbers(op === OPS.transform ? args : args[0], 6);
      if (matrix) transform = Util.transform(transform, matrix);
    }
    if (op === OPS.paintFormXObjectBegin) {
      const box = numbers(args[1], 4);
      forms.push({ bounds: box ? intersectBounds(transformedBounds(box, transform), pageBounds) : null, paths: 0, hasImage: false });
    } else if (op === OPS.paintFormXObjectEnd) {
      const form = forms.pop();
      const box = form?.bounds;
      if (box && (form.hasImage || form.paths >= 4) && box[2] - box[0] >= 24 && box[3] - box[1] >= 20
        && area(box) < area(pageBounds) * 0.9) {
        candidates.push(box);
      }
    } else if (op === OPS.constructPath) {
      for (const form of forms) form.paths++;
    } else if (PAINT_IMAGE.has(op)) {
      add(UNIT_BOX);
    } else if (op === OPS.paintImageXObjectRepeat) {
      const [, scaleX, scaleY, positions] = args;
      if (typeof scaleX === 'number' && typeof scaleY === 'number' && positions instanceof Float32Array) {
        for (let i = 0; i + 1 < positions.length; i += 2) {
          add(UNIT_BOX, Util.transform(transform, [scaleX, 0, 0, scaleY, positions[i]!, positions[i + 1]!]));
        }
      }
    } else if (op === OPS.paintInlineImageXObjectGroup && Array.isArray(args[1])) {
      for (const entry of args[1]) {
        const matrix = numbers(entry?.transform, 6);
        if (matrix) add(UNIT_BOX, Util.transform(transform, matrix));
      }
    }
  }

  const outer: PdfBounds[] = [];
  for (const bounds of candidates.sort((a, b) => area(b) - area(a))) {
    if (outer.some((box) => {
      const overlap = intersectBounds(box, bounds);
      return overlap && area(overlap) >= area(bounds) * 0.97;
    })) continue;
    outer.push(bounds);
  }
  return outer.sort((a, b) => a[1] - b[1] || a[0] - b[0])
    .map((bounds) => ({ type: 'image', bounds, alt: null, caption: null }));
}

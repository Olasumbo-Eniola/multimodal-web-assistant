import type { ImageContext } from '@/features/ai/imageDescription';
import type { PdfBlock, PdfImage, PdfInline, PdfPage } from '../types';

function inlineText(content: readonly PdfInline[]): string {
  return content.flatMap((item) => 'text' in item ? [item.text] : []).join('').trim();
}

function text(block: PdfBlock | undefined): string {
  if (block?.type !== 'heading' && block?.type !== 'paragraph') return '';
  return inlineText(block.content);
}

function isCaption(value: string): boolean {
  return /^fig(?:ure|\.)\s+[a-z]?\d+[.\s:|]/iu.test(value);
}

function isPageLabel(value: string, page: PdfPage): boolean {
  return value === String(page.number) || value === page.label;
}

export function figureContext(
  title: string | null,
  page: PdfPage,
  nextPage: PdfPage | undefined,
  image: PdfImage,
  blockIndex: number,
): ImageContext {
  const before = page.blocks.slice(0, blockIndex);
  const after = page.blocks.slice(blockIndex + 1);
  const heading = text(before.findLast((block) => block.type === 'heading'));
  const afterText = after.map(text).filter((value, index) =>
    value && !(index === after.length - 1 && isPageLabel(value, page)),
  );
  const nextCaption = afterText.length ? '' : nextPage?.blocks.slice(0, 2).map(text).find(isCaption) ?? '';
  const caption = inlineText(image.caption ?? []) || afterText.find(isCaption) || nextCaption;
  const nearby = [text(before.findLast((block) => block.type === 'paragraph')), ...afterText.slice(0, 2)]
    .filter((value) => value && value !== caption)
    .join('\n');
  return { title: title ?? undefined, location: `PDF page ${page.number}`, heading, caption, nearby };
}

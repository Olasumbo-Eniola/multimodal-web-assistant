import type { PositionedImageLabel } from '@/features/image-description/figurePanels';

export interface PdfDocumentInfo {
  title: string | null;
  lang: string | null;
  pageCount: number;
}

export interface ReadablePdf extends PdfDocumentInfo {
  pages: PdfPage[];
  renderImage: (pageNumber: number, bounds: PdfBounds, signal: AbortSignal) => Promise<Blob>;
}

export interface PdfPage {
  number: number;
  /** The printed page number when it differs, such as "iv". */
  label: string | null;
  source: 'tags' | 'layout' | 'none';
  blocks: PdfBlock[];
  issue?: string;
}

export type PdfBlock = PdfHeading | PdfParagraph | PdfList | PdfTable | PdfImage;

export interface PdfHeading {
  type: 'heading';
  /** Level 1 is reserved for the document's title. */
  level: 2 | 3 | 4 | 5 | 6;
  content: PdfInline[];
}

export interface PdfParagraph {
  type: 'paragraph';
  content: PdfInline[];
}

export interface PdfList {
  type: 'list';
  items: PdfListItem[];
}

export interface PdfListItem {
  /** The printed marker, such as "3." or "(b)"; null for bullets. */
  label: string | null;
  content: PdfInline[];
  children: PdfList[];
}

export interface PdfTable {
  type: 'table';
  caption: PdfInline[] | null;
  rows: PdfTableCell[][];
}

export interface PdfTableCell {
  header: 'column' | 'row' | 'both' | null;
  content: PdfInline[];
  colSpan: number;
  rowSpan: number;
  id?: string;
  headers?: string[];
}

export interface PdfImage {
  type: 'image';
  bounds: PdfBounds;
  alt: string | null;
  caption: PdfInline[] | null;
  /** Extracted text kept with the figure for on-request descriptions. */
  labels?: readonly PositionedImageLabel[];
}

/** Figure bounds in the PDF.js viewport at scale 1, measured from the top left. */
export type PdfBounds = [left: number, top: number, right: number, bottom: number];

export interface PdfText {
  text: string;
  link: PdfLink | null;
}

export type PdfInline = PdfText | PdfTextField;

export interface PdfTextField {
  widgetId: string;
  label: string | null;
  value: string;
  multiline: boolean;
  readOnly: boolean;
}

export type PdfLink =
  | { type: 'web'; url: string }
  | { type: 'page'; pageNumber: number };

export type PdfResult<T> = { ok: true; data: T } | { ok: false; message: string };

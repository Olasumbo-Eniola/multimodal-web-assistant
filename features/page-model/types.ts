import type { PageInfo } from '@/shared/messaging/protocol';

/**
 * Compact, serialisable description of a webpage built from DOM and ARIA
 * semantics. It never contains typed form values, and element ids are only
 * meaningful to the page agent that produced them.
 */

export type ElementKind =
  | 'heading'
  | 'landmark'
  | 'link'
  | 'button'
  | 'field'
  | 'image';

/** Where an element's accessible name came from. */
export type NameSource =
  | 'aria-labelledby'
  | 'aria-label'
  | 'label'
  | 'alt'
  | 'legend'
  | 'content'
  | 'title'
  | 'placeholder'
  | 'none';

/**
 * Problems a user should be told about rather than having the assistant
 * guess: no name, a name only from title/placeholder, several elements with
 * the same role and name, or an interactive element with no role.
 */
export type ElementIssue = 'missing-name' | 'weak-name' | 'duplicate-name' | 'missing-role';

export interface FieldDetails {
  /** Input type (`text`, `email`, `checkbox`…), `textarea` or `select`. */
  inputType: string;
  required: boolean;
  disabled: boolean;
  readOnly: boolean;
  /** Password, card, OTP or similar. Never read out or sent anywhere. */
  sensitive: boolean;
  /** Whether the field has a value. The value itself is never included. */
  hasValue: boolean;
  /** Checkbox / radio state; omitted for sensitive fields. */
  checked?: boolean;
  /** Visible option labels for selects (capped). */
  options?: string[];
  /** Selected option label for selects; omitted for sensitive fields. */
  selectedOption?: string;
  /** Hint text from aria-describedby. */
  description?: string;
  invalid: boolean;
  /** Error text from aria-errormessage / aria-describedby when invalid. */
  errorText?: string;
  /** Id of the containing form landmark, if any. */
  formId?: string;
  /** Name of the enclosing fieldset (from its legend). */
  group?: string;
}

export interface ImageDetails {
  /** Raw alt attribute; null when the attribute is absent. */
  alt: string | null;
  decorative: boolean;
  caption?: string;
}

export interface SnapshotElement {
  id: string;
  kind: ElementKind;
  role: string;
  name: string;
  nameSource: NameSource;
  issues: ElementIssue[];
  /** Heading level 1–6. */
  level?: number;
  /** Id of the nearest preceding heading (the section this element sits in). */
  sectionId?: string;
  /** Id of the enclosing landmark. */
  landmarkId?: string;
  /** Link destination without query string or fragment details. */
  href?: string;
  /** Same-page anchor link. */
  samePage?: boolean;
  field?: FieldDetails;
  image?: ImageDetails;
  /**
   * Where it is in the visible part of the page when the snapshot was taken:
   * left, top, right, bottom, each 0–1000 across the viewport. Only for items
   * at least partly on screen; lets a screen picture be matched to items.
   */
  box?: [number, number, number, number];
}

/** Readable text grouped under the heading that introduces it. */
export interface TextSection {
  /** Heading element id, or null for text before the first heading. */
  headingId: string | null;
  landmarkId?: string;
  text: string;
}

export interface PageSnapshot {
  version: 1;
  /** Increments every time the page agent detects a relevant change. */
  revision: number;
  capturedAt: number;
  page: PageInfo;
  elements: SnapshotElement[];
  sections: TextSection[];
  /** Id of the element that currently has focus, if it is in the snapshot. */
  focusedId?: string;
  /** True when limits were hit and some elements or text were left out. */
  truncated: boolean;
}

export const SNAPSHOT_LIMITS = {
  elements: 1500,
  perKind: 500,
  sectionChars: 2000,
  totalTextChars: 40000,
  selectOptions: 30,
  nameChars: 200,
} as const;

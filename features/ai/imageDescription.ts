import type { PositionedImageLabel } from '@/features/image-description/figurePanels';
import { isRecord } from '@/shared/guards';
import type { AiSettings } from './types';

export const MAX_IMAGE_DATA = 2_000_000;
export const IMAGE_CONTEXT_LIMITS = {
  title: 300,
  location: 100,
  heading: 200,
  caption: 1000,
  nearby: 1200,
} as const;

export const IMAGE_LABEL_LIMITS = {
  count: 600,
  text: 300,
  totalText: 16_000,
} as const;

export type ImageContext = Partial<Record<keyof typeof IMAGE_CONTEXT_LIMITS, string>>;

export interface DescriptionImage {
  mimeType: 'image/jpeg' | 'image/png';
  data: string;
}

export interface ImageDescriptionInput {
  image: DescriptionImage;
  context: ImageContext;
  labels?: readonly PositionedImageLabel[];
}

export const IMAGE_DESCRIPTION_MAX_CHARS = 500;

export function hasValidImageLabels(labels: unknown): boolean {
  if (labels === undefined) return true;
  if (!Array.isArray(labels) || labels.length > IMAGE_LABEL_LIMITS.count) return false;

  let textLength = 0;
  for (const label of labels) {
    if (!isRecord(label) || typeof label.text !== 'string' || !label.text.trim() || label.text.length > IMAGE_LABEL_LIMITS.text) return false;
    if (!Array.isArray(label.box) || label.box.length !== 4 || !label.box.every((coordinate) =>
      Number.isInteger(coordinate) && coordinate >= 0 && coordinate <= 1000,
    )) return false;
    const [left, top, right, bottom] = label.box;
    if (left >= right || top >= bottom) return false;
    textLength += label.text.length;
    if (textLength > IMAGE_LABEL_LIMITS.totalText) return false;
  }
  return true;
}

export function isImageDescriptionInput(value: Record<string, unknown>): value is Record<string, unknown> & ImageDescriptionInput {
  const { image, context, labels } = value;
  if (!isRecord(image) || !isRecord(context) || (image.mimeType !== 'image/jpeg' && image.mimeType !== 'image/png')) return false;
  return typeof image.data === 'string' && image.data.length > 0 && image.data.length <= MAX_IMAGE_DATA
    && /^[A-Za-z0-9+/]+={0,2}$/.test(image.data)
    && Object.keys(context).every((name) => Object.hasOwn(IMAGE_CONTEXT_LIMITS, name))
    && Object.entries(IMAGE_CONTEXT_LIMITS).every(([name, limit]) =>
      context[name] === undefined || (typeof context[name] === 'string' && context[name].length <= limit),
    )
    && hasValidImageLabels(labels);
}

export interface ImageDescription {
  text: string;
}

export function isImageDescription(value: unknown): value is ImageDescription {
  return isRecord(value) && typeof value.text === 'string' && value.text.trim().length > 0 && value.text.length <= IMAGE_DESCRIPTION_MAX_CHARS;
}

export function imageDescriptionAvailability(settings: AiSettings): string | null {
  if (settings.privateMode) return 'Private mode is on. Image descriptions are unavailable.';
  if (!settings.cloudEnabled) return 'Cloud AI is off. Enable it in assistant settings to request an image description.';
  if (!settings.screenCapture) return 'Image sharing is off. Enable “Let Gemini look at the screen” in assistant settings to request a description.';
  return null;
}

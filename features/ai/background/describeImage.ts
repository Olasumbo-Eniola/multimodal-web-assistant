import type { PositionedImageLabel } from '@/features/image-description/figurePanels';
import { fail, type Result } from '@/shared/messaging/protocol';
import { clip } from '@/shared/text/text';
import {
  IMAGE_CONTEXT_LIMITS,
  IMAGE_LABEL_LIMITS,
  imageDescriptionAvailability,
  isImageDescription,
  type ImageContext,
  type ImageDescription,
  type ImageDescriptionInput,
} from '../imageDescription';
import { redact } from '../sanitise';
import type { AiSettings } from '../types';
import { postAssist } from './proxy';

export async function describeImage(
  request: ImageDescriptionInput & { grant: 'once' },
  deps: { readSettings: () => Promise<AiSettings>; fetch: typeof fetch },
): Promise<Result<ImageDescription>> {
  const settings = await deps.readSettings();
  const unavailable = imageDescriptionAvailability(settings);
  if (unavailable) return fail('cloud-disabled', unavailable);
  if (request.grant !== 'once') return fail('consent-required', 'Allow sharing this image to describe it.');

  const context: ImageContext = {};
  for (const key of Object.keys(IMAGE_CONTEXT_LIMITS) as Array<keyof ImageContext>) {
    const value = request.context[key]?.trim();
    if (value) context[key] = clip(redact(value), IMAGE_CONTEXT_LIMITS[key]);
  }
  const labels: PositionedImageLabel[] = [];
  let remainingLabelText = IMAGE_LABEL_LIMITS.totalText;
  for (const label of request.labels ?? []) {
    if (!remainingLabelText) break;
    const text = clip(redact(label.text), Math.min(remainingLabelText, IMAGE_LABEL_LIMITS.text));
    if (!text) continue;
    labels.push({ text, box: label.box });
    remainingLabelText -= text.length;
  }

  const body = { task: 'describe-image', context, image: request.image, ...(labels.length ? { labels } : {}) };
  return postAssist(settings.proxyUrl, body, isImageDescription, 'The assistant could not get an image description. Try again.', deps);
}

import {
  IMAGE_CONTEXT_LIMITS,
  isImageDescription,
  MAX_IMAGE_DATA,
  type DescriptionImage,
  type ImageContext,
} from '@/features/ai/imageDescription';
import { clip } from '@/shared/text/text';
import { imageDescriptionRequest, parseResult } from '@/shared/messaging/protocol';
import type { PositionedImageLabel } from './figurePanels';

async function encodeImage(blob: Blob): Promise<DescriptionImage> {
  let image = blob;
  const maxBytes = Math.floor(MAX_IMAGE_DATA / 4) * 3;
  if ((image.type !== 'image/jpeg' && image.type !== 'image/png') || image.size > maxBytes) {
    const bitmap = await createImageBitmap(image);
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Could not prepare the image');
      context.fillStyle = 'white';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      image = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => result ? resolve(result) : reject(new Error('Could not encode the image')), 'image/jpeg', 0.85);
      });
    } finally {
      bitmap.close();
    }
  }
  if ((image.type !== 'image/jpeg' && image.type !== 'image/png') || !image.size || image.size > maxBytes) {
    throw new Error('Could not prepare the image');
  }
  const mimeType = image.type;
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',', 2)[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(image);
  });
  return { mimeType, data };
}

export async function requestImageDescription(
  blob: Blob,
  context: ImageContext,
  signal: AbortSignal,
  labels?: readonly PositionedImageLabel[],
) {
  signal.throwIfAborted();
  const image = await encodeImage(blob);
  signal.throwIfAborted();
  const limited: ImageContext = {};
  for (const key of Object.keys(IMAGE_CONTEXT_LIMITS) as Array<keyof ImageContext>) {
    if (context[key]) limited[key] = clip(context[key], IMAGE_CONTEXT_LIMITS[key]);
  }
  const request = imageDescriptionRequest({
    image,
    context: limited,
    ...(labels?.length ? { labels } : {}),
  });
  return parseResult(await browser.runtime.sendMessage(request), isImageDescription);
}

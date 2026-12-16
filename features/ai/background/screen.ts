import type { PageSnapshot } from '@/features/page-model/types';
import type { ScreenImage } from '../types';

/**
 * The "sighted peer" route: when the page's structure isn't enough, Gemini
 * also gets a picture of what is visible in the tab.
 *
 * A picture is sent straight away when the user asks the assistant to look,
 * or describes something by how it looks. Otherwise Gemini answers from text
 * first and says (needsScreen) when a look would help, e.g. for unlabelled
 * buttons or images with no description; that judgement is by meaning, so it
 * is left to the model rather than to word lists here.
 */

export type ScreenReason = 'asked' | 'appearance';

const ASKED =
  /\b(look(?:s|ing)? (?:at|like)|can you see|do you see|what do you see|what(?:'|’)?s on (?:the |my )?screen|on (?:the |my )?screen|screenshot|glance|describe (?:the |this )?(?:screen|page|layout|picture|image|photo|icon|logo|banner))\b/i;

const APPEARANCE =
  /\b(red|blue|green|yellow|orange|purple|pink|black|white|gr[ae]y|brown|gold|silver|colou?r(?:ed|ful)?|big|large|huge|small|tiny|bold|bright|highlighted|flashing|round|square|icon|logo|picture|photo|image|banner|arrow|symbol|thumbnail|(?:top|bottom|left|right)[- ]hand|corner|top of the (?:page|screen)|bottom of the (?:page|screen))\b/i;

export function screenReason(input: string): ScreenReason | null {
  if (ASKED.test(input)) return 'asked';
  if (APPEARANCE.test(input)) return 'appearance';
  return null;
}

/**
 * No picture while a password, card or similar field on screen has something
 * typed in it: browsers may show it, and a picture can't be redacted like text.
 */
export function screenIsSafeToCapture(snapshot: PageSnapshot): boolean {
  return !snapshot.elements.some((e) => e.box && e.field?.sensitive && e.field.hasValue);
}

/** Longest side of the picture sent; enough to read normal text. */
export const SCREEN_MAX_SIDE = 1280;
const JPEG_QUALITY = 0.7;

/**
 * Captures the visible part of the tab (only if it is the active tab in its
 * window) and shrinks it. Returns null on any failure; the caller then answers
 * from text alone.
 */
export async function captureVisibleScreen(tabId: number): Promise<ScreenImage | null> {
  try {
    const tab = await browser.tabs.get(tabId);
    if (!tab.active || tab.windowId === undefined) return null;

    const dataUrl = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 80 });
    const blob = await shrink(await (await fetch(dataUrl)).blob());

    return { mimeType: 'image/jpeg', data: await toBase64(blob) };
  } catch {
    return null;
  }
}

async function shrink(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, SCREEN_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no 2d context');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  return canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY });
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

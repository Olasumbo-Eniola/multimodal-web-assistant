import { DEFAULT_AI_SETTINGS, DEFAULT_PROXY_URL, type AiSettings } from '../types';

/**
 * AI settings live in extension storage so the background worker can enforce
 * them; the panel's toggles are only a view of this value. Consent ("always on
 * this site") is stored here too, so it is never just a UI flag.
 */

export const AI_SETTINGS_KEY = 'ai-settings';

function isOrigin(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

function isProxyUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch {
    return false;
  }
}

/** Field-by-field: one bad value falls back to its default. */
export function normalizeAiSettings(value: unknown): AiSettings {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

  return {
    privateMode: typeof raw.privateMode === 'boolean' ? raw.privateMode : DEFAULT_AI_SETTINGS.privateMode,
    cloudEnabled: typeof raw.cloudEnabled === 'boolean' ? raw.cloudEnabled : DEFAULT_AI_SETTINGS.cloudEnabled,
    proxyUrl: isProxyUrl(raw.proxyUrl) ? raw.proxyUrl.replace(/\/+$/, '') : DEFAULT_PROXY_URL,
    allowedOrigins: Array.isArray(raw.allowedOrigins) ? [...new Set(raw.allowedOrigins.filter(isOrigin))] : [],
    screenCapture: typeof raw.screenCapture === 'boolean' ? raw.screenCapture : DEFAULT_AI_SETTINGS.screenCapture,
  };
}

export { isProxyUrl };

export async function readAiSettings(): Promise<AiSettings> {
  try {
    const stored = await browser.storage.local.get(AI_SETTINGS_KEY);
    return normalizeAiSettings(stored[AI_SETTINGS_KEY]);
  } catch {
    return { ...DEFAULT_AI_SETTINGS };
  }
}

export async function writeAiSettings(patch: Partial<AiSettings>): Promise<AiSettings> {
  const next = normalizeAiSettings({ ...(await readAiSettings()), ...patch });
  await browser.storage.local.set({ [AI_SETTINGS_KEY]: next });
  return next;
}

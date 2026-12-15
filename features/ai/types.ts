import { isRecord } from '@/shared/guards';

/**
 * Shared AI types for the side panel and the background worker. The shapes
 * mirror the proxy's `converse` task (see server/src/schema.ts).
 */

export type OfferAction = 'navigate' | 'focus' | 'click';

export interface ConverseOffer {
  action: OfferAction;
  targetId: string;
  phrase: string;
}

export interface ConverseAnswer {
  text: string;
  citations: string[];
  notFound: boolean;
  offers: ConverseOffer[];
  /** Gemini would answer better with a picture of the screen. */
  needsScreen?: boolean;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  text: string;
}

/** Whether the panel already has the user's OK to send this one request. */
export type CloudGrant = 'once' | 'none';

export interface AiSettings {
  /** Never send anything to the cloud. */
  privateMode: boolean;
  /** Cloud AI switched on at all. */
  cloudEnabled: boolean;
  /** Base URL of the Gemini proxy, e.g. http://localhost:8787 */
  proxyUrl: string;
  /** Sites the user chose "always allow" for. */
  allowedOrigins: string[];
  /** Let Gemini look at a picture of the visible page when it helps. */
  screenCapture: boolean;
}

export const DEFAULT_PROXY_URL = 'http://localhost:8787';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  privateMode: false,
  cloudEnabled: true,
  proxyUrl: DEFAULT_PROXY_URL,
  allowedOrigins: [],
  screenCapture: true,
};

/** Request body for POST /v1/assist with task "converse". */
export interface ConverseRequestBody {
  task: 'converse';
  input: string;
  detail: 'brief';
  page: { title: string; origin: string; lang?: string | null };
  sections: { id: string; heading?: string; text: string }[];
  outline: {
    id: string;
    kind: 'heading' | 'landmark' | 'link' | 'button' | 'field' | 'image';
    name: string;
    box?: [number, number, number, number];
  }[];
  conversation: ConversationTurn[];
  screen?: ScreenImage;
}

/** A picture of the visible part of the tab, base64 without the data: prefix. */
export interface ScreenImage {
  mimeType: 'image/jpeg';
  data: string;
}

const ACTIONS: readonly string[] = ['navigate', 'focus', 'click'];

export function isConverseAnswer(value: unknown): value is ConverseAnswer {
  return (
    isRecord(value) &&
    typeof value.text === 'string' &&
    value.text.length > 0 &&
    Array.isArray(value.citations) &&
    value.citations.every((id) => typeof id === 'string') &&
    typeof value.notFound === 'boolean' &&
    (value.needsScreen === undefined || typeof value.needsScreen === 'boolean') &&
    Array.isArray(value.offers) &&
    value.offers.every(
      (offer) =>
        isRecord(offer) &&
        typeof offer.action === 'string' &&
        ACTIONS.includes(offer.action) &&
        typeof offer.targetId === 'string' &&
        typeof offer.phrase === 'string',
    )
  );
}

export function isAiSettings(value: unknown): value is AiSettings {
  return (
    isRecord(value) &&
    typeof value.privateMode === 'boolean' &&
    typeof value.cloudEnabled === 'boolean' &&
    typeof value.proxyUrl === 'string' &&
    typeof value.screenCapture === 'boolean' &&
    Array.isArray(value.allowedOrigins) &&
    value.allowedOrigins.every((origin) => typeof origin === 'string')
  );
}

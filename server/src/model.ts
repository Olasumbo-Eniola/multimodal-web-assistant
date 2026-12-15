import { GoogleGenAI, ThinkingLevel } from '@google/genai';

/**
 * The narrow interface the app needs from a model, so tests can use a fake
 * and the provider can be swapped without touching routes.
 */
export interface GenerateRequest {
  systemInstruction: string;
  prompt: string;
  jsonSchema: unknown;
  /** Optional picture sent alongside the prompt (base64, no data: prefix). */
  image?: { mimeType: string; data: string };
  signal: AbortSignal;
}

export interface AssistModel {
  /** Returns the model's raw JSON text. Throws on failure. */
  generate(request: GenerateRequest): Promise<string>;
}

export interface GeminiOptions {
  apiKey: string;
  model: string;
  /** Used when the main model is overloaded or too slow. */
  fallbackModel?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
}

const THINKING: Record<NonNullable<GeminiOptions['thinkingLevel']>, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

export function createGeminiModel({ apiKey, model, fallbackModel, thinkingLevel }: GeminiOptions): AssistModel {
  const ai = new GoogleGenAI({ apiKey });

  const callModel = async (name: string, { systemInstruction, prompt, jsonSchema, image }: GenerateRequest, signal: AbortSignal) => {
    const response = await ai.models.generateContent({
      model: name,
      contents: image
        ? [{ role: 'user', parts: [{ text: prompt }, { inlineData: { mimeType: image.mimeType, data: image.data } }] }]
        : prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseJsonSchema: jsonSchema,
        temperature: 0.2,
        maxOutputTokens: 1024,
        abortSignal: signal,
        ...(thinkingLevel ? { thinkingConfig: { thinkingLevel: THINKING[thinkingLevel] } } : {}),
      },
    });

    const text = response.text;
    if (!text) throw new Error('empty model response');
    return text;
  };

  return withFallback(callModel, model, fallbackModel);
}

/** How long the main model gets before switching to the fallback model. */
export const PRIMARY_ATTEMPT_MS = 6000;
const RETRY_DELAY_MS = 1200;

type CallModel = (model: string, request: GenerateRequest, signal: AbortSignal) => Promise<string>;

/**
 * Popular models are sometimes overloaded: they answer 503/429 or just hang.
 * With a fallback model, the main model gets PRIMARY_ATTEMPT_MS and then the
 * fallback takes over; without one, a temporary error is retried once.
 */
export function withFallback(
  callModel: CallModel,
  model: string,
  fallbackModel: string | undefined,
  primaryAttemptMs = PRIMARY_ATTEMPT_MS,
): AssistModel {
  return {
    async generate(request) {
      const outer = request.signal;

      if (!fallbackModel || fallbackModel === model) {
        try {
          return await callModel(model, request, outer);
        } catch (error) {
          if (outer.aborted || !isTemporary(error)) throw error;
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
          if (outer.aborted) throw error;
          return callModel(model, request, outer);
        }
      }

      const attempt = AbortSignal.timeout(primaryAttemptMs);
      try {
        return await callModel(model, request, AbortSignal.any([outer, attempt]));
      } catch (error) {
        if (outer.aborted) throw error;
        if (!attempt.aborted && !isTemporary(error)) throw error;
        return callModel(fallbackModel, request, outer);
      }
    },
  };
}

export function isTemporary(error: unknown): boolean {
  const status = (error as { status?: unknown })?.status;
  if (status === 503 || status === 429) return true;
  const message = error instanceof Error ? error.message : '';
  return /"code":\s*(503|429)|UNAVAILABLE|RESOURCE_EXHAUSTED/.test(message);
}

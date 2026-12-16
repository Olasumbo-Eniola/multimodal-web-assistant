import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';

import type { AssistModel } from './model.js';
import { buildImageDescriptionPrompt, buildSystemInstruction, buildUserPrompt } from './prompts.js';
import {
  assistRequestSchema,
  CONVERSE_ANSWER_JSON_SCHEMA,
  converseAnswerSchema,
  MAX_OFFERS,
  INTENT_ANSWER_JSON_SCHEMA,
  intentAnswerSchema,
  IMAGE_DESCRIPTION_JSON_SCHEMA,
  imageDescriptionAnswerSchema,
  imageDescriptionRequestSchema,
  TEXT_ANSWER_JSON_SCHEMA,
  textAnswerSchema,
  type AssistRequest,
  type ImageDescriptionRequest,
} from './schema.js';

export interface AppConfig {
  /** Exact origins allowed to call the API, e.g. chrome-extension://<id>. */
  allowedOrigins: string[];
  /** Development only: accept any Chrome extension origin. */
  allowAnyExtension: boolean;
  /** Development only: accept requests without an Origin header (curl). */
  allowNoOrigin: boolean;
  requestsPerMinute: number;
  modelTimeoutMs: number;
  /** Receives one content-free line per request. */
  log: (entry: Record<string, unknown>) => void;
}

const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;

type ErrorCode =
  | 'forbidden-origin'
  | 'invalid-request'
  | 'too-large'
  | 'rate-limited'
  | 'model-error'
  | 'model-timeout'
  | 'not-found';

function sendError(res: Response, status: number, code: ErrorCode, message: string) {
  res.status(status).json({ error: { code, message } });
}

function isAllowedOrigin(origin: string | undefined, config: AppConfig): boolean {
  if (!origin) return config.allowNoOrigin;
  if (config.allowedOrigins.includes(origin)) return true;
  return config.allowAnyExtension && EXTENSION_ORIGIN.test(origin);
}

/** Runs the model with a timeout and validates its output against the task schema. */
async function runTask(model: AssistModel, request: AssistRequest | ImageDescriptionRequest, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (request.task === 'describe-image') {
      const raw = await model.generate({
        ...buildImageDescriptionPrompt(request),
        jsonSchema: IMAGE_DESCRIPTION_JSON_SCHEMA,
        image: request.image,
        signal: controller.signal,
      });
      return imageDescriptionAnswerSchema.parse(JSON.parse(raw));
    }
    const isIntent = request.task === 'classify-intent';
    const isConverse = request.task === 'converse';
    const raw = await model.generate({
      systemInstruction: buildSystemInstruction(request),
      prompt: buildUserPrompt(request),
      jsonSchema: isIntent
        ? INTENT_ANSWER_JSON_SCHEMA
        : isConverse
          ? CONVERSE_ANSWER_JSON_SCHEMA
          : TEXT_ANSWER_JSON_SCHEMA,
      ...(request.screen ? { image: request.screen } : {}),
      signal: controller.signal,
    });

    const parsed: unknown = JSON.parse(raw);

    if (isIntent) return intentAnswerSchema.parse(parsed);

    if (isConverse) {
      // Keep only ids that were actually sent; offers must target outline items.
      const answer = converseAnswerSchema.parse(parsed);
      const outlineIds = new Set(request.outline.map((item) => item.id));
      const knownIds = new Set([...outlineIds, ...request.sections.map((section) => section.id)]);
      return {
        ...answer,
        citations: answer.citations.filter((id) => knownIds.has(id)),
        offers: answer.offers.filter((offer) => outlineIds.has(offer.targetId)).slice(0, MAX_OFFERS),
        // It already had the picture; asking again would loop.
        needsScreen: request.screen ? false : answer.needsScreen,
      };
    }

    // Model output is untrusted: keep only citations that were actually sent.
    const answer = textAnswerSchema.parse(parsed);
    const sentIds = new Set(request.sections.map((section) => section.id));
    return { ...answer, citations: answer.citations.filter((id) => sentIds.has(id)) };
  } finally {
    clearTimeout(timer);
  }
}

export function createApp(model: AssistModel, config: AppConfig) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());

  // Content-free access log: never bodies, queries, headers or IPs.
  app.use((req, res, next) => {
    const started = performance.now();
    res.on('finish', () => {
      config.log({
        method: req.method,
        // Full path without the query string.
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        ms: Math.round(performance.now() - started),
        bytes: Number(req.headers['content-length'] ?? 0),
      });
    });
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  const api = express.Router();

  api.use((req, res, next) => {
    if (!isAllowedOrigin(req.headers.origin, config)) {
      sendError(res, 403, 'forbidden-origin', 'This client is not allowed to use the proxy.');
      return;
    }
    next();
  });

  api.use(
    cors({
      origin: (origin, callback) => callback(null, isAllowedOrigin(origin, config)),
      methods: ['POST'],
      allowedHeaders: ['Content-Type'],
      maxAge: 600,
    }),
  );

  api.use(
    rateLimit({
      windowMs: 60_000,
      limit: config.requestsPerMinute,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_req, res) =>
        sendError(res, 429, 'rate-limited', 'Too many requests. Wait a minute and try again.'),
    }),
  );

  // Room for one screen picture; text-only requests stay far smaller.
  api.use(express.json({ limit: '3mb' }));

  api.post('/assist', async (req, res) => {
    const parsed = req.body?.task === 'describe-image'
      ? imageDescriptionRequestSchema.safeParse(req.body)
      : assistRequestSchema.safeParse(req.body);

    if (!parsed.success) {
      // Report which fields failed, never their contents.
      const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.') || 'body'))];
      sendError(res, 400, 'invalid-request', `Invalid request: ${fields.join(', ')}.`);
      return;
    }

    try {
      const result = await runTask(model, parsed.data, config.modelTimeoutMs);
      res.json({ task: parsed.data.task, result });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        sendError(res, 504, 'model-timeout', 'The AI service took too long to respond.');
        return;
      }
      sendError(res, 502, 'model-error', 'The AI service could not produce a valid answer.');
    }
  });

  app.use('/v1', api);

  app.use((_req, res) => sendError(res, 404, 'not-found', 'Not found.'));

  // Body-parser errors (too large, malformed JSON) without echoing input.
  app.use((error: { type?: string; status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (error.type === 'entity.too.large') {
      sendError(res, 413, 'too-large', 'The request is too large.');
      return;
    }
    sendError(res, error.status === 400 ? 400 : 500, 'invalid-request', 'The request could not be read.');
  });

  return app;
}

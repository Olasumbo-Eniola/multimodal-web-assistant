import { z } from 'zod';

/**
 * The only shapes the proxy accepts and returns. Requests are already
 * sanitised by the extension; the caps here are a second line of defence so
 * the proxy can never be used to send arbitrary large payloads to Gemini.
 */

export const LIMITS = {
  input: 500,
  title: 300,
  sectionText: 4000,
  sections: 12,
  totalSectionChars: 24000,
  heading: 200,
  outline: 200,
  outlineName: 200,
  turns: 6,
  turnText: 1000,
} as const;

const id = z.string().regex(/^[es]\d{1,9}$/, 'invalid id');

export const TASKS = ['converse', 'summarise', 'topic', 'answer', 'classify-intent'] as const;
export type Task = (typeof TASKS)[number];

export const INTENTS = [
  'overview',
  'topic',
  'summary',
  'list',
  'find',
  'describe',
  'navigation',
  'form',
  'image',
  'question',
  'unsupported',
] as const;

export const ELEMENT_KINDS = ['heading', 'landmark', 'link', 'button', 'field', 'image'] as const;
export const ACTIONS = ['navigate', 'focus', 'click'] as const;

export const assistRequestSchema = z
  .object({
    task: z.enum(TASKS),
    input: z.string().trim().min(1).max(LIMITS.input),
    detail: z.enum(['brief', 'detailed']).default('brief'),
    page: z.object({
      title: z.string().max(LIMITS.title),
      origin: z.string().url().max(300),
      lang: z.string().max(35).nullable().optional(),
    }),
    sections: z
      .array(
        z.object({
          id,
          heading: z.string().max(LIMITS.heading).optional(),
          text: z.string().max(LIMITS.sectionText),
        }),
      )
      .max(LIMITS.sections)
      .default([]),
    outline: z
      .array(
        z.object({
          id,
          kind: z.enum(ELEMENT_KINDS),
          name: z.string().max(LIMITS.outlineName),
        }),
      )
      .max(LIMITS.outline)
      .default([]),
    conversation: z
      .array(
        z.object({
          role: z.enum(['user', 'assistant']),
          text: z.string().max(LIMITS.turnText),
        }),
      )
      .max(LIMITS.turns)
      .default([]),
  })
  .strict()
  .refine(
    (request) =>
      request.sections.reduce((total, section) => total + section.text.length, 0) <=
      LIMITS.totalSectionChars,
    { message: 'page context too large', path: ['sections'] },
  );

export type AssistRequest = z.infer<typeof assistRequestSchema>;

/** What Gemini must return for summarise / topic / answer. */
export const textAnswerSchema = z.object({
  text: z.string().max(4000),
  citations: z.array(z.string()).max(12),
  notFound: z.boolean(),
  confidence: z.enum(['high', 'medium', 'low']),
});

export type TextAnswer = z.infer<typeof textAnswerSchema>;

/** What Gemini must return for classify-intent. */
export const intentAnswerSchema = z.object({
  intent: z.enum(INTENTS),
  target: z.string().max(200).optional(),
  kind: z.enum(ELEMENT_KINDS).optional(),
  action: z.enum(ACTIONS).optional(),
});

export type IntentAnswer = z.infer<typeof intentAnswerSchema>;

export const MAX_OFFERS = 3;

/** What Gemini must return for converse: a reply plus optional actions on page items. */
export const converseAnswerSchema = z.object({
  text: z.string().min(1).max(2000),
  citations: z.array(z.string()).max(12),
  notFound: z.boolean(),
  offers: z
    .array(
      z.object({
        action: z.enum(ACTIONS),
        targetId: z.string().max(20),
        phrase: z.string().min(1).max(80),
      }),
    )
    .max(6)
    .default([]),
});

export type ConverseAnswer = z.infer<typeof converseAnswerSchema>;

/** JSON Schemas handed to Gemini's structured output. */
export const TEXT_ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    text: { type: 'string', description: 'The reply to read to the user.' },
    citations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Ids of the page sections the reply is based on.',
    },
    notFound: {
      type: 'boolean',
      description: 'True when the page content does not contain the answer.',
    },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
  },
  required: ['text', 'citations', 'notFound', 'confidence'],
} as const;

export const INTENT_ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    intent: { type: 'string', enum: [...INTENTS] },
    target: { type: 'string', description: 'The thing the user refers to, in their words.' },
    kind: { type: 'string', enum: [...ELEMENT_KINDS] },
    action: { type: 'string', enum: [...ACTIONS] },
  },
  required: ['intent'],
} as const;

export const CONVERSE_ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    text: {
      type: 'string',
      description: 'The reply to read to the user. Answers only what was asked. Does not list the offers.',
    },
    citations: {
      type: 'array',
      items: { type: 'string' },
      description: 'Ids of the sections or outline items the reply is based on.',
    },
    notFound: { type: 'boolean', description: 'True when the page does not contain what was asked.' },
    offers: {
      type: 'array',
      maxItems: MAX_OFFERS,
      description: 'Up to 3 actions on one outline item that follow directly from the request. Empty when none fit.',
      items: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [...ACTIONS],
            description: 'navigate = scroll to it, focus = move keyboard focus to it, click = open/press it (links and buttons only).',
          },
          targetId: { type: 'string', description: 'An id from the OUTLINE.' },
          phrase: {
            type: 'string',
            description: 'Short verb phrase completing "Do you want me to …", e.g. "scroll there", "move focus to it", "open its page".',
          },
        },
        required: ['action', 'targetId', 'phrase'],
      },
    },
  },
  required: ['text', 'citations', 'notFound', 'offers'],
} as const;

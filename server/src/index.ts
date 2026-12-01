import { createApp } from './app.js';
import { createGeminiModel, type GeminiOptions } from './model.js';

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.error('GEMINI_API_KEY is not set. Copy .env.example to .env and add your key.');
  process.exit(1);
}

const isProduction = process.env.NODE_ENV === 'production';
const thinking = process.env.GEMINI_THINKING_LEVEL as GeminiOptions['thinkingLevel'] | undefined;

const app = createApp(
  createGeminiModel({
    apiKey,
    model: process.env.GEMINI_MODEL ?? 'gemini-3.5-flash',
    fallbackModel: process.env.GEMINI_FALLBACK_MODEL ?? 'gemini-3.5-flash-lite',
    thinkingLevel: thinking,
  }),
  {
    allowedOrigins: list(process.env.ALLOWED_ORIGINS),
    // Convenience for unpacked development builds, whose extension id varies.
    allowAnyExtension: !isProduction && process.env.ALLOW_ANY_EXTENSION !== 'false',
    allowNoOrigin: !isProduction && process.env.ALLOW_NO_ORIGIN === 'true',
    requestsPerMinute: Number(process.env.REQUESTS_PER_MINUTE ?? 30),
    modelTimeoutMs: Number(process.env.MODEL_TIMEOUT_MS ?? 20000),
    log: (entry) => console.log(JSON.stringify({ time: new Date().toISOString(), ...entry })),
  },
);

const port = Number(process.env.PORT ?? 8787);

app.listen(port, () => {
  console.log(`Proxy listening on http://localhost:${port} (${isProduction ? 'production' : 'development'})`);
});

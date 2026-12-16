import { fail, isRecord, ok, type Result } from '@/shared/messaging/protocol';

export const PROXY_TIMEOUT_MS = 25_000;

export async function postAssist<T>(
  proxyUrl: string,
  body: { task: string },
  isResult: (value: unknown) => value is T,
  unavailable: string,
  deps: { fetch: typeof fetch; timeoutMs?: number },
): Promise<Result<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? PROXY_TIMEOUT_MS);
  try {
    const response = await deps.fetch(`${proxyUrl}/v1/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
      credentials: 'omit',
    });
    if (!response.ok) return fail('ai-unavailable', unavailable);
    const json: unknown = await response.json();
    return isRecord(json) && json.task === body.task && isResult(json.result)
      ? ok(json.result)
      : fail('ai-unavailable', unavailable);
  } catch {
    return fail('ai-unavailable', unavailable);
  } finally {
    clearTimeout(timer);
  }
}

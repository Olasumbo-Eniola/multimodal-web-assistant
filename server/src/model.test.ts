import { describe, expect, it, vi } from 'vitest';
import { isTemporary, withFallback } from './model.js';

const request = () => ({ systemInstruction: 's', prompt: 'p', jsonSchema: {}, signal: new AbortController().signal });
const overloaded = Object.assign(new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}'), { status: 503 });

describe('withFallback', () => {
  it('switches to the fallback model when the main one is overloaded', async () => {
    const call = vi.fn(async (model: string) => {
      if (model === 'main') throw overloaded;
      return '{"ok":true}';
    });

    expect(await withFallback(call, 'main', 'backup').generate(request())).toBe('{"ok":true}');
    expect(call.mock.calls.map((c) => c[0])).toEqual(['main', 'backup']);
  });

  it('switches when the main model hangs past its attempt time', async () => {
    const call = vi.fn(
      (model: string, _req: unknown, signal: AbortSignal) =>
        new Promise<string>((resolve, reject) => {
          if (model === 'backup') return resolve('{"ok":true}');
          signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        }),
    );

    expect(await withFallback(call, 'main', 'backup', 20).generate(request())).toBe('{"ok":true}');
  });

  it('does not switch on a real error such as bad input', async () => {
    const call = vi.fn(async () => {
      throw Object.assign(new Error('bad request'), { status: 400 });
    });

    await expect(withFallback(call, 'main', 'backup').generate(request())).rejects.toThrow('bad request');
    expect(call).toHaveBeenCalledTimes(1);
  });

  it('recognises temporary errors', () => {
    expect(isTemporary(overloaded)).toBe(true);
    expect(isTemporary(new Error('RESOURCE_EXHAUSTED'))).toBe(true);
    expect(isTemporary(new Error('invalid argument'))).toBe(false);
  });
});

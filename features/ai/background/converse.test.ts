// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { snapshotFromHtml } from '@/features/page-model/testing/snapshotFixture';
import { ok } from '@/shared/messaging/protocol';
import { DEFAULT_AI_SETTINGS, type AiSettings } from '../types';
import { converse, type ConverseDeps } from './converse';

const ANSWER = { text: 'This is Shop’s home page.', citations: [], notFound: false, offers: [] };

let settings: AiSettings;
let fetchMock: ReturnType<typeof vi.fn>;
let deps: ConverseDeps;

beforeEach(() => {
  const snapshot = snapshotFromHtml('<main><h1>Shop</h1><p>Contact me@shop.example</p><input type="password" value="hunter22"></main>', { title: 'Shop', url: 'https://shop.example/' }, 3);
  settings = { ...DEFAULT_AI_SETTINGS };
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ task: 'converse', result: ANSWER }), { status: 200 }));
  deps = {
    readSettings: async () => settings,
    getSnapshot: async () => ok(snapshot),
    fetch: fetchMock as unknown as typeof fetch,
  };
});

const request = (grant: 'once' | 'none' = 'none') => ({ tabId: 1, input: 'what page is this', conversation: [], grant });

describe('converse (background)', () => {
  it('never calls the cloud in private mode or with cloud AI off', async () => {
    settings.privateMode = true;
    expect(await converse(request('once'), deps)).toMatchObject({ ok: false, error: { code: 'cloud-disabled' } });

    settings = { ...DEFAULT_AI_SETTINGS, cloudEnabled: false };
    expect(await converse(request('once'), deps)).toMatchObject({ ok: false, error: { code: 'cloud-disabled' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks for consent on a site the user has not allowed', async () => {
    const result = await converse(request(), deps);

    expect(result).toEqual({ ok: false, error: { code: 'consent-required', message: 'https://shop.example' } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends a sanitised request once allowed, and returns the answer', async () => {
    settings.allowedOrigins = ['https://shop.example'];
    const result = await converse(request(), deps);

    expect(result).toEqual({ ok: true, data: { answer: ANSWER, revision: 3 } });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://localhost:8787/v1/assist');
    expect(init.credentials).toBe('omit');
    expect(init.body).not.toContain('hunter22');
    expect(init.body).not.toContain('me@shop.example');
    expect(JSON.parse(init.body).task).toBe('converse');
  });

  it('allows a single request with a one-time grant', async () => {
    expect((await converse(request('once'), deps)).ok).toBe(true);
  });

  it('reports the service as unavailable on errors or bad replies', async () => {
    settings.allowedOrigins = ['https://shop.example'];

    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 502 }));
    expect(await converse(request(), deps)).toMatchObject({ ok: false, error: { code: 'ai-unavailable' } });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ task: 'converse', result: { text: 1 } })));
    expect(await converse(request(), deps)).toMatchObject({ ok: false, error: { code: 'ai-unavailable' } });

    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await converse(request(), deps)).toMatchObject({ ok: false, error: { code: 'ai-unavailable' } });
  });
});

// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { snapshotFromHtml } from '@/features/page-model/testing/snapshotFixture';
import { ok } from '@/shared/messaging/protocol';
import { DEFAULT_AI_SETTINGS, type AiSettings } from '../types';
import { converse, type ConverseDeps } from './converse';

const ANSWER = { text: 'This is Shop’s home page.', citations: [], notFound: false, offers: [] };

let settings: AiSettings;
let fetchMock: ReturnType<typeof vi.fn>;
let captureScreen: ReturnType<typeof vi.fn>;
let deps: ConverseDeps;
const SCREEN = { mimeType: 'image/jpeg' as const, data: 'AAAA' };
const reply = (result: object) => new Response(JSON.stringify({ task: 'converse', result }), { status: 200 });
const sentBodies = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));

beforeEach(() => {
  const snapshot = snapshotFromHtml('<main><h1>Shop</h1><p>Contact me@shop.example</p><input type="password" value="hunter22"></main>', { title: 'Shop', url: 'https://shop.example/' }, 3);
  settings = { ...DEFAULT_AI_SETTINGS };
  fetchMock = vi.fn(async () => reply(ANSWER));
  captureScreen = vi.fn(async () => SCREEN);
  deps = {
    readSettings: async () => settings,
    getSnapshot: async () => ok(snapshot),
    captureScreen: captureScreen as unknown as ConverseDeps['captureScreen'],
    fetch: fetchMock as unknown as typeof fetch,
  };
});

const request = (grant: 'once' | 'none' = 'none', input = 'what page is this') => ({ tabId: 1, input, conversation: [], grant });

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

    expect(result).toEqual({ ok: true, data: { answer: ANSWER, revision: 3, usedScreen: false } });
    expect(captureScreen).not.toHaveBeenCalled();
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

  describe('looking at the screen', () => {
    beforeEach(() => {
      settings.allowedOrigins = ['https://shop.example'];
    });

    it('sends a picture straight away when the user asks it to look', async () => {
      const result = await converse(request('none', 'what can you see?'), deps);

      expect(result).toMatchObject({ ok: true, data: { usedScreen: true } });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sentBodies()[0].screen).toEqual(SCREEN);
    });

    it('looks and asks again when Gemini says the text is not enough', async () => {
      const better = { ...ANSWER, text: 'The bag icon at the top opens your basket.' };
      fetchMock.mockResolvedValueOnce(reply({ ...ANSWER, needsScreen: true })).mockResolvedValueOnce(reply(better));

      const result = await converse(request('none', 'what does that unlabelled button do?'), deps);

      expect(result).toEqual({ ok: true, data: { answer: better, revision: 3, usedScreen: true } });
      expect(sentBodies().map((body) => Boolean(body.screen))).toEqual([false, true]);
    });

    it('keeps the text answer if the second call fails', async () => {
      const first = { ...ANSWER, needsScreen: true };
      fetchMock.mockResolvedValueOnce(reply(first)).mockResolvedValueOnce(new Response('{}', { status: 502 }));

      expect(await converse(request(), deps)).toEqual({ ok: true, data: { answer: first, revision: 3, usedScreen: false } });
    });

    it('never takes a picture when the setting is off', async () => {
      settings.screenCapture = false;
      fetchMock.mockResolvedValue(reply({ ...ANSWER, needsScreen: true }));

      await converse(request('none', 'what can you see?'), deps);

      expect(captureScreen).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('never takes a picture while a filled-in password field is on screen', async () => {
      const snapshot = snapshotFromHtml('<main><h1>Log in</h1><input type="password" value="hunter22"></main>', { url: 'https://shop.example/' });
      snapshot.elements.find((e) => e.kind === 'field')!.box = [100, 100, 400, 140];
      deps.getSnapshot = async () => ok(snapshot);

      await converse(request('none', 'what can you see?'), deps);

      expect(captureScreen).not.toHaveBeenCalled();
    });

    it('answers from text when the picture cannot be taken', async () => {
      captureScreen.mockResolvedValue(null);

      expect(await converse(request('none', 'what can you see?'), deps)).toMatchObject({ ok: true, data: { usedScreen: false } });
      expect(sentBodies()[0].screen).toBeUndefined();
    });
  });
});

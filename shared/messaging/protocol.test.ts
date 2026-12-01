import { describe, expect, it } from 'vitest';
import {
  agentPingRequest,
  isAgentRequest,
  isPageInfo,
  isPanelRequest,
  MESSAGE_CHANNEL,
  pageConnectRequest,
  parseResult,
} from './protocol';

const validPage = {
  title: 'Example',
  url: 'https://example.com/',
  origin: 'https://example.com',
  lang: 'en',
  readyState: 'complete',
};

describe('isPanelRequest', () => {
  it('accepts a well-formed connect request', () => {
    expect(isPanelRequest(pageConnectRequest(12))).toBe(true);
  });

  it.each([
    ['null', null],
    ['a string', 'page/connect'],
    ['wrong channel', { channel: 'other', type: 'page/connect', tabId: 1 }],
    ['unknown type', { channel: MESSAGE_CHANNEL, type: 'page/run-script', tabId: 1 }],
    ['missing tabId', { channel: MESSAGE_CHANNEL, type: 'page/connect' }],
    ['negative tabId', { channel: MESSAGE_CHANNEL, type: 'page/connect', tabId: -1 }],
    ['fractional tabId', { channel: MESSAGE_CHANNEL, type: 'page/connect', tabId: 1.5 }],
    ['string tabId', { channel: MESSAGE_CHANNEL, type: 'page/connect', tabId: '1' }],
  ])('rejects %s', (_label, message) => {
    expect(isPanelRequest(message)).toBe(false);
  });
});

describe('isAgentRequest', () => {
  it('accepts a ping and rejects other messages', () => {
    expect(isAgentRequest(agentPingRequest())).toBe(true);
    expect(isAgentRequest(pageConnectRequest(1))).toBe(false);
    expect(isAgentRequest({ type: 'agent/ping' })).toBe(false);
  });
});

describe('isPageInfo', () => {
  it('accepts valid page info, including a missing lang', () => {
    expect(isPageInfo(validPage)).toBe(true);
    expect(isPageInfo({ ...validPage, lang: null })).toBe(true);
  });

  it('rejects bad ready states and missing fields', () => {
    expect(isPageInfo({ ...validPage, readyState: 'done' })).toBe(false);
    expect(isPageInfo({ ...validPage, title: undefined })).toBe(false);
  });
});

describe('parseResult', () => {
  it('passes through valid success and error results', () => {
    expect(parseResult({ ok: true, data: validPage }, isPageInfo)).toEqual({
      ok: true,
      data: validPage,
    });

    const error = { ok: false, error: { code: 'timeout', message: 'Slow.' } };
    expect(parseResult(error, isPageInfo)).toEqual(error);
  });

  it('turns malformed replies into invalid-message errors', () => {
    for (const reply of [
      undefined,
      { ok: true, data: { title: 1 } },
      { ok: false, error: { code: 'made-up', message: 'x' } },
      { ok: 'yes' },
    ]) {
      const result = parseResult(reply, isPageInfo);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('invalid-message');
    }
  });
});

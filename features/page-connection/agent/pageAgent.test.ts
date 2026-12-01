// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  agentCheckElementRequest,
  agentPingRequest,
  agentSnapshotRequest,
  pageConnectRequest,
} from '@/shared/messaging/protocol';
import { isPageSnapshot } from '@/features/page-model/validate';
import { createAgentState, handleAgentMessage, readPageInfo } from './pageAgent';

describe('readPageInfo', () => {
  beforeEach(() => {
    document.title = '  Course Page  ';
    document.documentElement.setAttribute('lang', 'en-GB');
  });

  it('returns page identity only', () => {
    const info = readPageInfo();

    expect(info.title).toBe('Course Page');
    expect(info.lang).toBe('en-GB');
    expect(Object.keys(info).sort()).toEqual(
      ['lang', 'origin', 'readyState', 'title', 'url'].sort(),
    );
  });

  it('reports a missing lang attribute as null', () => {
    document.documentElement.removeAttribute('lang');
    expect(readPageInfo().lang).toBeNull();
  });
});

describe('handleAgentMessage', () => {
  const state = () => createAgentState(() => undefined);

  it('answers a ping', () => {
    const response = handleAgentMessage(agentPingRequest(), state());
    expect(response?.ok).toBe(true);
  });

  it('ignores messages that are not agent requests', () => {
    expect(handleAgentMessage(pageConnectRequest(1), state())).toBeUndefined();
    expect(handleAgentMessage({ type: 'agent/ping' }, state())).toBeUndefined();
    expect(handleAgentMessage('hello', state())).toBeUndefined();
  });

  it('returns a valid snapshot and starts watching the page', () => {
    document.body.innerHTML = '<main><h1>Title</h1><button>Save</button></main>';
    const agent = state();

    const response = handleAgentMessage(agentSnapshotRequest(), agent);

    expect(response?.ok).toBe(true);
    if (response?.ok) expect(isPageSnapshot(response.data)).toBe(true);
    expect(agent.observer).not.toBeNull();
    agent.observer?.stop();
  });

  it('checks whether an element is still the same', () => {
    document.body.innerHTML = '<button>Save</button>';
    const agent = state();
    const response = handleAgentMessage(agentSnapshotRequest(), agent);
    const id = response?.ok
      ? (response.data as { elements: { id: string }[] }).elements[0]?.id
      : undefined;

    expect(id).toBeDefined();
    expect(handleAgentMessage(agentCheckElementRequest(id!), agent)).toEqual({
      ok: true,
      data: { status: 'present' },
    });

    document.querySelector('button')!.textContent = 'Delete';
    expect(handleAgentMessage(agentCheckElementRequest(id!), agent)).toEqual({
      ok: true,
      data: { status: 'changed', role: 'button', name: 'Delete' },
    });

    document.body.innerHTML = '';
    expect(handleAgentMessage(agentCheckElementRequest(id!), agent)).toEqual({
      ok: true,
      data: { status: 'removed' },
    });
    agent.observer?.stop();
  });
});

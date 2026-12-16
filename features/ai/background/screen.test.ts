import { describe, expect, it } from 'vitest';
import type { PageSnapshot, SnapshotElement } from '@/features/page-model/types';
import { screenIsSafeToCapture, screenReason } from './screen';

describe('screenReason', () => {
  it('looks when asked to', () => {
    for (const input of ['what can you see?', 'What’s on the screen', 'look at the page for me', 'describe this picture']) {
      expect(screenReason(input)).toBe('asked');
    }
  });

  it('looks when the user describes something by how it looks', () => {
    for (const input of ['press the big red button', 'what does the logo say', 'is there an icon in the top right-hand corner', 'are there blue shirts']) {
      expect(screenReason(input)).toBe('appearance');
    }
  });

  it('leaves ordinary questions to Gemini’s own judgement', () => {
    for (const input of ['are there any shirts here?', 'where can I find shirts', 'what page is this', 'show me the reviews']) {
      expect(screenReason(input)).toBeNull();
    }
  });
});

describe('screenIsSafeToCapture', () => {
  const snapshot = (elements: Partial<SnapshotElement>[]) => ({ elements }) as unknown as PageSnapshot;
  const field = (sensitive: boolean, hasValue: boolean) => ({ sensitive, hasValue }) as SnapshotElement['field'];

  it('refuses while a filled-in sensitive field is on screen', () => {
    expect(screenIsSafeToCapture(snapshot([{ box: [0, 0, 10, 10], field: field(true, true) }]))).toBe(false);
  });

  it('allows empty sensitive fields and filled-in ones that are off screen', () => {
    expect(screenIsSafeToCapture(snapshot([{ box: [0, 0, 10, 10], field: field(true, false) }]))).toBe(true);
    expect(screenIsSafeToCapture(snapshot([{ field: field(true, true) }]))).toBe(true);
  });
});

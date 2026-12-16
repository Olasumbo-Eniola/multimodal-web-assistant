import { describe, expect, it } from 'vitest';
import { isPdf } from './isPdf';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('isPdf', () => {
  it('accepts a PDF', () => {
    expect(isPdf(bytes('%PDF-1.7\n1 0 obj'))).toBe(true);
  });

  it('accepts a PDF with stray bytes before the signature', () => {
    expect(isPdf(bytes(`${'\n'.repeat(200)}%PDF-1.4`))).toBe(true);
  });

  it('rejects a sign-in page sent in place of the PDF', () => {
    expect(isPdf(bytes('<!doctype html><title>Sign in</title>'))).toBe(false);
  });

  it('rejects a file that only mentions the signature further in', () => {
    expect(isPdf(bytes(`${'a'.repeat(2000)}%PDF-1.7`))).toBe(false);
  });

  it('rejects an empty file', () => {
    expect(isPdf(new Uint8Array())).toBe(false);
  });
});

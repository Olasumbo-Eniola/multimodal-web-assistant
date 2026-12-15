import { describe, expect, it, vi } from 'vitest';
import { readPdfFile } from './readPdfFile';

describe('readPdfFile', () => {
  it('returns the contents of a PDF', async () => {
    const result = await readPdfFile(new File(['%PDF-1.7 content'], 'notes.pdf'));

    expect(result.ok && new TextDecoder().decode(result.data)).toBe('%PDF-1.7 content');
  });

  it('accepts a PDF whose name does not end in .pdf', async () => {
    expect(await readPdfFile(new File(['%PDF-1.7'], 'download'))).toMatchObject({ ok: true });
  });

  it('explains when the file is not a PDF', async () => {
    expect(await readPdfFile(new File(['hello'], 'essay.pdf'))).toEqual({
      ok: false,
      message: '“essay.pdf” is not a PDF. Choose a different file.',
    });
  });

  it('explains when the file is empty', async () => {
    expect(await readPdfFile(new File([], 'notes.pdf'))).toMatchObject({
      ok: false,
      message: expect.stringContaining('is empty'),
    });
  });

  it('explains when the file cannot be read', async () => {
    const file = new File(['%PDF-1.7'], 'notes.pdf');
    vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('NotReadableError'));

    expect(await readPdfFile(file)).toMatchObject({
      ok: false,
      message: expect.stringContaining('could not be read'),
    });
  });
});

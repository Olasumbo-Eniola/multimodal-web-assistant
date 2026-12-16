const SIGNATURE = '%PDF-';
/** Some PDFs have stray bytes before the signature; PDF readers allow up to 1024. */
const SEARCH_LENGTH = 1024;

export function isPdf(bytes: Uint8Array): boolean {
  const start = new TextDecoder('latin1').decode(bytes.subarray(0, SEARCH_LENGTH));
  return start.includes(SIGNATURE);
}

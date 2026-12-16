/** Shortening and comparing text that is shown, spoken or sent to the AI. */

/** Collapses whitespace and cuts to `max` characters with an ellipsis. */
export function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`;
}

/** Cuts at a sentence end when there is one in a sensible place. */
export function firstSentences(text: string, maxChars = 300): string {
  if (text.length <= maxChars) return text;

  const cut = text.slice(0, maxChars);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));

  return end > maxChars / 3 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
}

/** For "does the reply already say this name?": case, quotes and spacing ignored. */
export function normaliseName(text: string): string {
  return text.toLowerCase().replace(/[“”"‘’']/g, '').replace(/\s+/g, ' ').trim();
}

/** User input with curly apostrophes, trailing punctuation and extra spaces removed. */
export function normaliseInput(input: string): string {
  return input
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

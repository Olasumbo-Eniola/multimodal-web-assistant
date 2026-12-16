/** Spoken-style lists: "a, b, and c" / "a or b". */
export function naturalList(items: readonly string[], joiner = 'and'): string {
  if (items.length <= 1) return items.join('');
  const comma = items.length > 2 ? ',' : '';
  return `${items.slice(0, -1).join(', ')}${comma} ${joiner} ${items[items.length - 1]}`;
}

/** "1 heading" / "3 headings" from a plural label. */
export function countOf(count: number, plural: string): string {
  return `${count} ${count === 1 ? plural.replace(/s$/, '') : plural}`;
}

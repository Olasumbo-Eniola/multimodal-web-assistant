import type { TextContent, TextItem } from "pdfjs-dist/types/src/display/api";

// LaTeXiT embeds source data as zero-height text. PDF.js can split the
// wrapper, whitespace and base64 data into separate text items.
const LATEXIT =
  /<latexit\s+sha1_base64\s*=\s*(?:"[A-Za-z0-9+/=\s]+"|'[A-Za-z0-9+/=\s]+')\s*>[A-Za-z0-9+/=\s]{32,}<\/latexit\s*>/gi;

export function removePdfTextArtifacts(
  items: TextContent["items"],
): TextContent["items"] {
  const cleaned: TextContent["items"] = [];
  let hidden: TextItem[] = [];

  function flush() {
    if (!hidden.length) return;
    const joined = hidden.map(({ str }) => str).join("");
    const ranges = [...joined.matchAll(LATEXIT)].map((match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }));
    let offset = 0;
    for (const item of hidden) {
      const end = offset + item.str.length;
      let start = offset;
      let str = "";
      for (const range of ranges) {
        if (range.end <= start || range.start >= end) continue;
        if (range.start > start)
          str += item.str.slice(start - offset, range.start - offset);
        start = Math.min(end, range.end);
      }
      str += item.str.slice(start - offset);
      if (str || item.hasEOL)
        cleaned.push(str === item.str ? item : { ...item, str });
      offset = end;
    }
    hidden = [];
  }

  for (const item of items) {
    if ("str" in item && item.height === 0) {
      hidden.push(item);
      continue;
    }
    flush();
    cleaned.push(item);
  }
  flush();
  return cleaned;
}

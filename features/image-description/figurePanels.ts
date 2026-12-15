export interface PositionedImageLabel {
  text: string;
  /** Approximate bounds within the whole image, scaled from 0 to 1000 on each axis. */
  box: [left: number, top: number, right: number, bottom: number];
}

const PANEL_MARKER = /^(?:\(([a-z])\)|([a-z])[.)]?)$/iu;
// Figure coordinates run from 0 to 1000. These gaps distinguish panel
// boundaries from letters that sit next to each other in text or a legend.
const ALIGNMENT = 35;
const COLUMN_GAP = 100;
const ROW_GAP = 80;

/** Read a consistently marked panel sequence in visual order. */
export function readFigurePanels(labels: readonly PositionedImageLabel[] = []): PositionedImageLabel[] {
  const candidates = labels.flatMap((label) => {
    const marker = PANEL_MARKER.exec(label.text);
    const letter = marker?.[1] ?? marker?.[2];
    const [left, top, right, bottom] = label.box;
    const height = bottom - top;
    if (!letter || right - left > 60 || height <= 0 || height > 90) return [];
    return [{
      label,
      left,
      top,
      height,
      index: letter.toLowerCase().charCodeAt(0) - 'a'.charCodeAt(0),
      style: label.text.replace(letter, letter === letter.toUpperCase() ? 'A' : 'a'),
    }];
  });

  const firstMarkers = candidates.filter(({ index, left, top }) => index === 0 && left <= 120 && top <= 170);
  const first = firstMarkers[0];
  if (firstMarkers.length !== 1 || !first) return [];

  const sameStyle = candidates.filter(({ style, height }) =>
    style === first.style && height >= first.height / 2 && height <= first.height * 2,
  );
  const panels = [first.label];
  let current = first;
  let rowTop = first.top;

  for (let index = 1; index < 26; index++) {
    // Consider the next two letters. A later isolated letter can be part of a formula.
    const following = sameStyle.filter((candidate) => candidate.index >= index && candidate.index <= index + 1 && (
      // Continue across this row, or start the next row at the figure's left.
      (Math.abs(candidate.top - rowTop) <= ALIGNMENT && candidate.left - current.left >= COLUMN_GAP)
      || (candidate.top - rowTop >= ROW_GAP && Math.abs(candidate.left - first.left) <= ALIGNMENT)
    ));
    if (!following.length) break;

    const nextMarkers = following.filter((candidate) => candidate.index === index);
    const next = nextMarkers[0];
    if (nextMarkers.length !== 1 || !next) return [];
    if (next.top - rowTop >= ROW_GAP) rowTop = next.top;
    current = next;
    panels.push(next.label);
  }

  return panels.length > 1 ? panels : [];
}

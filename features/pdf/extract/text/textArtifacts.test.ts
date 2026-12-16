import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { expect, it } from 'vitest';

import { removePdfTextArtifacts } from './textArtifacts';

function item(str: string, height: number): TextItem {
  return { str, height, width: 0, dir: 'ltr', transform: [], fontName: 'f1', hasEOL: false };
}

const payload = 'AAAIWXicpVXLTttQEB2gLa77AMqyG6soEpVKmiBE6Q6pmy66oBUBJIIi27kBK37Vvi6gyLv';
const xml = `<latexit sha1_base64="abc=">${payload}</latexit>`;

it('removes invisible LaTeXiT source split across PDF text runs', () => {
  expect(removePdfTextArtifacts([
    item('Before', 12), item('<latexit', 0), item(' ', 0),
    item(`sha1_base64="abc=">${payload.slice(0, 35)}`, 0),
    item(`${payload.slice(35)}</latexit>  `, 0), item('x²', 12),
  ]).map((part) => 'str' in part && part.str)).toEqual(['Before', '  ', 'x²']);
});

it('keeps visible markup and an incomplete hidden lookalike', () => {
  const items = [item(xml, 12), item('<latexit sha1_base64="abc=">', 0), item('Visible', 12)];
  expect(removePdfTextArtifacts(items)).toEqual(items);
});

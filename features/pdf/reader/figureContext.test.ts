import { expect, it } from 'vitest';

import type { PdfImage, PdfPage, PdfParagraph } from '../types';
import { figureContext } from './figureContext';

const image: PdfImage = { type: 'image', bounds: [50, 50, 500, 700], alt: null, caption: null };
const paragraph = (text: string): PdfParagraph => ({ type: 'paragraph', content: [{ text, link: null }] });

it('uses the caption at the start of the next page when only a page number follows the figure', () => {
  const page: PdfPage = { number: 6, label: null, source: 'layout', blocks: [image, paragraph('6')] };
  const captionPage: PdfPage = {
    number: 7,
    label: null,
    source: 'layout',
    blocks: [paragraph('Paper title'), paragraph('Figure 2. Successive visual fixations.')],
  };

  expect(figureContext('Paper title', page, captionPage, image, 0)).toMatchObject({
    caption: 'Figure 2. Successive visual fixations.',
    location: 'PDF page 6',
    nearby: '',
  });
});

it('leaves the next page out when substantive text follows the selected figure', () => {
  const page: PdfPage = {
    number: 6,
    label: null,
    source: 'layout',
    blocks: [image, paragraph('The model uses three fixations.'), paragraph('6')],
  };
  const nextPage: PdfPage = { ...page, number: 7, blocks: [paragraph('Figure 3. A different image.')] };

  expect(figureContext('Paper title', page, nextPage, image, 0)).toMatchObject({
    caption: '',
    nearby: 'The model uses three fixations.',
  });
});

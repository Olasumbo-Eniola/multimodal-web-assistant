import type { FormEvent } from 'react';

import type { PdfBlock, PdfImage, PdfPage, PdfText, ReadablePdf } from '../types';
import { figureContext } from './figureContext';
import { PdfFigure } from './PdfFigure';

function InlineText({ content }: { content: PdfText[] }) {
  return content.map(({ text, link }, index) => {
    if (link?.type === 'page') return <a key={index} href={`#page-${link.pageNumber}`}>{text}</a>;
    if (link?.type === 'web') return <a key={index} href={link.url} target="_blank" rel="noopener noreferrer">{text}</a>;
    return text;
  });
}

function Block({ block, tablePrefix }: { block: Exclude<PdfBlock, PdfImage>; tablePrefix?: string }) {
  switch (block.type) {
    case 'heading': {
      const Heading = `h${block.level}` as const;
      return <Heading dir="auto"><InlineText content={block.content} /></Heading>;
    }
    case 'paragraph':
      return <p dir="auto"><InlineText content={block.content} /></p>;
    case 'list': {
      const List = block.items.some(({ label }) => label !== null) ? 'ol' : 'ul';
      return (
        <List role="list">
          {block.items.map((item, index) => (
            <li key={index} className={item.label === null ? undefined : 'printed-list-marker'} dir="auto">
              {item.label !== null && <>{item.label}{' '}</>}
              <InlineText content={item.content} />
              {item.children.map((list, childIndex) => <Block key={childIndex} block={list} />)}
            </li>
          ))}
        </List>
      );
    }
    case 'table':
      return (
        <div className="pdf-table">
          <table>
            {block.caption && <caption><InlineText content={block.caption} /></caption>}
            <tbody>
              {block.rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, column) => {
                    const Cell = cell.header ? 'th' : 'td';
                    const scope = cell.header === 'column' ? 'col' : cell.header === 'row' ? 'row' : undefined;
                    return (
                      <Cell
                        key={column}
                        id={cell.id ? `${tablePrefix}-${encodeURIComponent(cell.id)}` : undefined}
                        headers={cell.headers?.map((id) => `${tablePrefix}-${encodeURIComponent(id)}`).join(' ')}
                        scope={scope}
                        colSpan={cell.colSpan}
                        rowSpan={cell.rowSpan}
                        dir="auto"
                      >
                        <InlineText content={cell.content} />
                      </Cell>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

function Page({ page, nextPage, pdf }: { page: PdfPage; nextPage?: PdfPage; pdf: ReadablePdf }) {
  const label = `page-label-${page.number}`;
  let imageNumber = 0;
  return (
    <section className="pdf-page" id={`page-${page.number}`} aria-labelledby={label} tabIndex={-1}>
      <p id={label} className="pdf-page-label">
        Page {page.number}{page.label && ` (printed page ${page.label})`}
      </p>
      {page.issue && <p>{page.issue}</p>}
      {page.source === 'none' && !page.issue && <p>This page has no extractable text.</p>}
      {page.blocks.map((block, index) => block.type === 'image' ? (
        <PdfFigure
          key={index}
          image={block}
          pageNumber={page.number}
          renderImage={pdf.renderImage}
          caption={block.caption && <InlineText content={block.caption} />}
          descriptionLabel={`Describe image ${++imageNumber} on page ${page.number}`}
          context={figureContext(pdf.title, page, nextPage, block, index)}
        />
      ) : <Block key={index} block={block} tablePrefix={`table-${page.number}-${index}`} />)}
    </section>
  );
}

export function PdfContents({ pdf }: { pdf: ReadablePdf }) {
  function goToPage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('page');
    const page = document.getElementById(`page-${value}`);
    if (!page) return;
    page.focus({ preventScroll: true });
    page.scrollIntoView({ block: 'start' });
  }

  return (
    <>
      <nav aria-label="PDF pages">
        <form className="pdf-navigation" onSubmit={goToPage}>
          <label htmlFor="page-number">Page number (1 to {pdf.pageCount})</label>
          <input id="page-number" name="page" type="number" min={1} max={pdf.pageCount} required />
          <button type="submit">Go to page</button>
        </form>
      </nav>
      <article lang={pdf.lang ?? undefined}>
        {pdf.pages.map((page, index) => <Page key={page.number} page={page} nextPage={pdf.pages[index + 1]} pdf={pdf} />)}
      </article>
    </>
  );
}

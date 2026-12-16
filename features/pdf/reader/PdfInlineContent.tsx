import type { PdfInline } from '../types';

export function PdfInlineContent({ content }: { content: PdfInline[] }) {
  return content.map((part, index) => {
    if ('widgetId' in part) {
      const props = {
        className: 'pdf-text-field',
        'aria-label': part.label ?? 'Unnamed PDF text field',
        defaultValue: part.value,
        readOnly: part.readOnly,
        dir: 'auto',
      };
      return part.multiline
        ? <textarea key={part.widgetId} {...props} cols={1} rows={4} />
        : <input key={part.widgetId} {...props} type="text" size={1} />;
    }
    const { text, link } = part;
    if (link?.type === 'page') return <a key={index} href={`#page-${link.pageNumber}`}>{text}</a>;
    if (link?.type === 'web') return <a key={index} href={link.url} target="_blank" rel="noopener noreferrer">{text}</a>;
    return text;
  });
}

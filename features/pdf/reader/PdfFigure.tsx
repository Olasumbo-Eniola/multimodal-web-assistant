import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

import { hasValidImageLabels, type ImageContext } from '@/features/ai/imageDescription';
import { DescribeImage } from '@/features/image-description/DescribeImage';
import { readFigurePanels } from '@/features/image-description/figurePanels';
import type { PdfImage, ReadablePdf } from '../types';

type Preview = { url: string; image: Blob } | { error: true };

export function PdfFigure({
  image,
  pageNumber,
  renderImage,
  caption,
  descriptionLabel,
  context,
}: {
  image: PdfImage;
  pageNumber: number;
  renderImage: ReadablePdf['renderImage'];
  caption: ReactNode;
  descriptionLabel: string;
  context: ImageContext;
}) {
  const figure = useRef<HTMLElement>(null);
  const [preview, setPreview] = useState<Preview>();
  const figureId = useId();
  const captionId = `${figureId}-caption`;
  const panelDescriptionId = `${figureId}-panels`;
  const panelCount = readFigurePanels(image.labels).length;
  const [left, top, right, bottom] = image.bounds;
  const width = right - left;
  const height = bottom - top;

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void renderImage(pageNumber, image.bounds, controller.signal).then((blob) => {
        if (controller.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setPreview({ url, image: blob });
      }, () => {
        if (!controller.signal.aborted) setPreview({ error: true });
      });
    }, { rootMargin: '350px' });
    if (figure.current) observer.observe(figure.current);
    return () => {
      observer.disconnect();
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [image, pageNumber, renderImage]);

  return (
    <figure
      ref={figure}
      className="pdf-figure"
      aria-labelledby={caption ? captionId : undefined}
      aria-describedby={panelCount ? panelDescriptionId : undefined}
    >
      {panelCount > 0 && <span id={panelDescriptionId} hidden>{`Group of ${panelCount} panels`}</span>}
      {preview && 'url' in preview ? (
        <img src={preview.url} width={Math.ceil(width * 1.35)} height={Math.ceil(height * 1.35)} alt={image.alt ?? ''} />
      ) : preview ? (
        <p>This image could not be displayed. Open the original PDF to see it.</p>
      ) : (
        <div aria-hidden="true" style={{ width: width * 1.35, aspectRatio: `${width} / ${height}` }} />
      )}
      {caption && <figcaption id={captionId}>{caption}</figcaption>}
      {!(preview && 'error' in preview) && (
        <DescribeImage
          label={descriptionLabel}
          context={context}
          labels={hasValidImageLabels(image.labels) ? image.labels : undefined}
          loadImage={(signal) => preview && 'image' in preview
            ? Promise.resolve(preview.image)
            : renderImage(pageNumber, image.bounds, signal)}
        />
      )}
    </figure>
  );
}

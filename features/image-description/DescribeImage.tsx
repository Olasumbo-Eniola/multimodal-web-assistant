import { useEffect, useId, useRef, useState } from 'react';

import { imageDescriptionAvailability, type ImageContext } from '@/features/ai/imageDescription';
import { readAiSettings } from '@/features/ai/settings/aiSettingsStore';
import type { PositionedImageLabel } from './figurePanels';
import { requestImageDescription } from './requestImageDescription';

type State = 'idle' | 'checking' | 'consent' | 'loading';

export function DescribeImage({
  label,
  context,
  labels,
  loadImage,
}: {
  label: string;
  context: ImageContext;
  labels?: readonly PositionedImageLabel[];
  loadImage: (signal: AbortSignal) => Promise<Blob>;
}) {
  const [state, setState] = useState<State>('idle');
  const [message, setMessage] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const approval = useRef<HTMLButtonElement>(null);
  const active = useRef<AbortController | null>(null);
  const consentId = useId();
  const disclosureId = useId();

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (state === 'consent') approval.current?.focus();
  }, [state]);

  async function promptForConsent() {
    if (state !== 'idle') return;
    const request = new AbortController();
    active.current = request;
    setMessage('');
    setState('checking');
    try {
      const unavailable = imageDescriptionAvailability(await readAiSettings());
      if (request.signal.aborted) return;
      if (unavailable) setMessage(unavailable);
      setState(unavailable ? 'idle' : 'consent');
    } catch {
      if (request.signal.aborted) return;
      setState('idle');
      setMessage('The assistant could not check image sharing settings. Try again.');
    }
  }

  async function describe() {
    const request = active.current;
    if (state !== 'consent' || !request) return;
    setState('loading');
    trigger.current?.focus();
    try {
      const image = await loadImage(request.signal);
      const result = await requestImageDescription(image, context, request.signal, labels);
      if (!request.signal.aborted) setMessage(result.ok ? result.data.text : result.error.message);
    } catch {
      if (!request.signal.aborted) setMessage('The assistant could not describe this image. Try again.');
    } finally {
      if (!request.signal.aborted) setState('idle');
    }
  }

  return (
    <div className="describe-image">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-expanded={state === 'consent'}
        aria-controls={state === 'consent' ? consentId : undefined}
        aria-disabled={state === 'checking' || state === 'loading'}
        onClick={() => void promptForConsent()}
      >
        Describe image
      </button>
      {state === 'consent' && (
        <div id={consentId} className="describe-image-consent">
          <p id={disclosureId}>
            {labels?.length
              ? 'Send this image, nearby text, and the extracted labels with their positions to Google Gemini for a brief description?'
              : 'Send this image and nearby text to Google Gemini for a brief description?'}
          </p>
          <button ref={approval} type="button" aria-describedby={disclosureId} onClick={() => void describe()}>Allow once</button>{' '}
          <button type="button" onClick={() => {
            setState('idle');
            trigger.current?.focus();
          }}>Cancel</button>
        </div>
      )}
      <div role="status">
        {state === 'loading' ? 'Describing image…' : message && <p>{message}</p>}
      </div>
    </div>
  );
}

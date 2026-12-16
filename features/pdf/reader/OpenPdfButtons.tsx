import { useState } from 'react';

export function OpenPdfButtons({ tabId }: { tabId: number | null }) {
  const [error, setError] = useState('');

  async function openReader(sourceTabId?: number) {
    setError('');
    try {
      const url = browser.runtime.getURL('/pdf-reader.html');
      if (sourceTabId === undefined) {
        await browser.tabs.create({ url });
      } else {
        const tab = await browser.tabs.get(sourceTabId);
        await browser.tabs.create({
          url: `${url}?from=tab`,
          openerTabId: sourceTabId,
          windowId: tab.windowId,
        });
      }
    } catch {
      setError('The PDF reader tab could not be opened. Try again.');
    }
  }

  return (
    <>
      <div className="button-group page-connection-actions">
        {tabId !== null && (
          <button className="button button--secondary" type="button" onClick={() => void openReader(tabId)}>
            Open in the accessible reader
          </button>
        )}
        <button className="button button--secondary" type="button" onClick={() => void openReader()}>
          Open a file
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

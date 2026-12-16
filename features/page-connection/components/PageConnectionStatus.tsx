import { OpenPdfButtons } from '@/features/pdf/reader/OpenPdfButtons';
import type { PageConnection } from '../usePageConnection';

interface PageConnectionStatusProps {
  connection: PageConnection;
  hasAllSitesAccess: boolean;
  pdfTabId: number | null;
  onReconnect: () => void;
  onRequestAllSitesAccess: () => void;
}

function describeConnection(connection: PageConnection): string {
  switch (connection.status) {
    case 'checking':
      return 'Connecting to the page…';
    case 'connected': {
      const { title, origin } = connection.page;
      return `Connected to ${title || origin || 'this page'}`;
    }
    case 'unavailable':
      return connection.error.message;
  }
}

export function PageConnectionStatus({
  connection,
  hasAllSitesAccess,
  pdfTabId,
  onReconnect,
  onRequestAllSitesAccess,
}: PageConnectionStatusProps) {
  const isUnavailable = connection.status === 'unavailable';
  const canRequestAccess =
    isUnavailable &&
    connection.error.code === 'no-page-access' &&
    !hasAllSitesAccess;

  return (
    <div className="page-connection">
      <p className={`connection-status connection-status--${connection.status}`}>
        <span className="status-dot" aria-hidden="true" />
        <span>{describeConnection(connection)}</span>
      </p>
      {isUnavailable && (
        <div className="button-group page-connection-actions">
          <button
            type="button"
            className="button button--secondary"
            onClick={onReconnect}
          >
            Try again
          </button>
          {canRequestAccess && (
            <button
              type="button"
              className="button button--secondary"
              onClick={onRequestAllSitesAccess}
            >
              Allow on all sites
            </button>
          )}
        </div>
      )}
      <OpenPdfButtons tabId={pdfTabId} />
      {/* Only problems are announced; switching tabs is already announced by
          the browser and screen reader. */}
      <p className="sr-only" role="status">
        {isUnavailable ? connection.error.message : ''}
      </p>
    </div>
  );
}

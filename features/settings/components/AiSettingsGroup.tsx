import { useEffect, useState } from 'react';

import { isProxyUrl } from '@/features/ai/settings/aiSettingsStore';
import type { AiSettings } from '../../ai/types';
import { siteHostname } from '@/shared/url';

interface AiSettingsGroupProps {
  settings: AiSettings;
  error: string | null;
  onChange: (patch: Partial<AiSettings>) => void;
}

export function AiSettingsGroup({ settings, error, onChange }: AiSettingsGroupProps) {
  const [proxyUrl, setProxyUrl] = useState(settings.proxyUrl);
  const [proxyError, setProxyError] = useState<string | null>(null);

  useEffect(() => setProxyUrl(settings.proxyUrl), [settings.proxyUrl]);

  const saveProxyUrl = () => {
    const value = proxyUrl.trim();
    if (value === settings.proxyUrl) return;
    if (!isProxyUrl(value)) {
      setProxyError('Use an https address, or http://localhost for development.');
      return;
    }
    setProxyError(null);
    onChange({ proxyUrl: value });
  };

  return (
    <fieldset className="settings-group">
      <legend>AI and privacy</legend>
      <p>These choices are always remembered, so the assistant keeps to them in every session.</p>

      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={settings.privateMode}
          onChange={(event) => onChange({ privateMode: event.target.checked })}
        />
        <span>
          <strong>Private mode</strong>
          <small>Nothing is sent to the cloud. Answers are simpler and come from this device only.</small>
        </span>
      </label>

      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={settings.cloudEnabled}
          disabled={settings.privateMode}
          onChange={(event) => onChange({ cloudEnabled: event.target.checked })}
        />
        <span>
          <strong>Use Google Gemini for conversation</strong>
          <small>Asks before sending anything from a new site. Form entries and personal details are never sent.</small>
        </span>
      </label>

      <label className="checkbox-field">
        <input
          type="checkbox"
          checked={settings.screenCapture}
          disabled={settings.privateMode || !settings.cloudEnabled}
          onChange={(event) => onChange({ screenCapture: event.target.checked })}
        />
        <span>
          <strong>Let Gemini look at the screen</strong>
          <small>
            When the page’s text isn’t enough, or you ask about how something looks, a picture of the visible page is
            sent too. Never while a password or card number is filled in.
          </small>
        </span>
      </label>

      <label className="settings-field" htmlFor="proxy-url">
        <span>AI service address</span>
        <input
          id="proxy-url"
          type="url"
          value={proxyUrl}
          aria-invalid={proxyError ? true : undefined}
          aria-describedby={proxyError ? 'proxy-url-error' : undefined}
          onChange={(event) => setProxyUrl(event.target.value)}
          onBlur={saveProxyUrl}
          onKeyDown={(event) => {
            if (event.key === 'Enter') saveProxyUrl();
          }}
        />
      </label>
      {proxyError && (
        <p className="settings-error" id="proxy-url-error" role="alert">
          {proxyError}
        </p>
      )}

      <div className="settings-field">
        <span id="allowed-sites-label">Sites always allowed to use Gemini</span>
        {settings.allowedOrigins.length === 0 ? (
          <p>None yet.</p>
        ) : (
          <ul aria-labelledby="allowed-sites-label">
            {settings.allowedOrigins.map((origin) => (
              <li key={origin}>
                {siteHostname(origin)}{' '}
                <button
                  className="button button--secondary"
                  type="button"
                  onClick={() => onChange({ allowedOrigins: settings.allowedOrigins.filter((o) => o !== origin) })}
                >
                  Remove<span className="sr-only"> {siteHostname(origin)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className="settings-error" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

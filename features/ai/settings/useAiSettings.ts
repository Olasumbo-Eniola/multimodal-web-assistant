import { useCallback, useEffect, useState } from 'react';

import { AI_SETTINGS_KEY, normalizeAiSettings, readAiSettings, writeAiSettings } from './aiSettingsStore';
import { DEFAULT_AI_SETTINGS, type AiSettings } from '../types';

/**
 * The panel's view of the AI settings. Storage is the source of truth (the
 * background worker enforces it), so the view follows storage changes.
 */
export function useAiSettings() {
  const [aiSettings, setAiSettings] = useState<AiSettings>(DEFAULT_AI_SETTINGS);
  const [aiSettingsError, setAiSettingsError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void readAiSettings().then((value) => active && setAiSettings(value));

    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && AI_SETTINGS_KEY in changes) {
        setAiSettings(normalizeAiSettings(changes[AI_SETTINGS_KEY]?.newValue));
      }
    };
    browser.storage.onChanged.addListener(listener);

    return () => {
      active = false;
      browser.storage.onChanged.removeListener(listener);
    };
  }, []);

  const updateAiSettings = useCallback(async (patch: Partial<AiSettings>) => {
    try {
      setAiSettings(await writeAiSettings(patch));
      setAiSettingsError(null);
    } catch {
      setAiSettingsError('The AI setting could not be saved. Please try again.');
    }
  }, []);

  return { aiSettings, aiSettingsError, updateAiSettings };
}

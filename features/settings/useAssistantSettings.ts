import { useCallback, useEffect, useRef, useState } from 'react';

import { multiplierToRatePercent } from '../speech/voiceParameters';
import {
  DEFAULT_ASSISTANT_SETTINGS,
  DEFAULT_VOICE_SETTINGS,
  NUMERIC_SETTINGS,
  adjustSetting as computeAdjustedValue,
  clampSetting,
  sanitizeSettingsPatch,
} from './schema';
import type {
  AssistantSettings,
  AssistantSettingsPatch,
  NumericSettingKey,
  SettingsAdjustment,
} from './types';

const STORAGE_KEY = 'assistant-settings';
/**
 * Version 2 stores rate, pitch and volume as VoiceOver-style percentages.
 * Version 1 (and unversioned values) stored Web Speech multipliers.
 */
const STORAGE_VERSION = 2;
/** Sliders change on every arrow key, so storage writes are debounced. */
const SAVE_DELAY_MS = 300;

interface StoredSettingsEnvelope {
  values: AssistantSettings;
  version: number;
}

const LEGACY_RATE_MULTIPLIERS: Record<string, number> = {
  slow: 0.8,
  normal: 1,
  fast: 1.2,
};

function readNumericSetting(key: NumericSettingKey, value: unknown): number {
  return typeof value === 'number'
    ? clampSetting(key, value)
    : NUMERIC_SETTINGS[key].defaultValue;
}

function migrateLegacySpeechValues(settings: Record<string, unknown>) {
  const { speechPitch, speechRate, speechVolume } = settings;
  const rateMultiplier =
    typeof speechRate === 'string'
      ? LEGACY_RATE_MULTIPLIERS[speechRate]
      : speechRate;

  return {
    speechPitch: typeof speechPitch === 'number' ? speechPitch * 50 : undefined,
    speechRate:
      typeof rateMultiplier === 'number' && rateMultiplier > 0
        ? multiplierToRatePercent(rateMultiplier)
        : undefined,
    speechVolume:
      typeof speechVolume === 'number' ? speechVolume * 100 : undefined,
  };
}

/**
 * Field-by-field validation: one invalid or missing value falls back to its
 * default instead of discarding every saved setting.
 */
function normalizeAssistantSettings(
  value: unknown,
  version: number,
): AssistantSettings {
  const settings =
    value && typeof value === 'object'
      ? { ...(value as Record<string, unknown>) }
      : {};

  if (version < 2) Object.assign(settings, migrateLegacySpeechValues(settings));

  return {
    autoReadResponses:
      typeof settings.autoReadResponses === 'boolean'
        ? settings.autoReadResponses
        : DEFAULT_ASSISTANT_SETTINGS.autoReadResponses,
    languageMode:
      settings.languageMode === 'english' ||
      settings.languageMode === 'match-input'
        ? settings.languageMode
        : DEFAULT_ASSISTANT_SETTINGS.languageMode,
    sentencePauseMs: readNumericSetting(
      'sentencePauseMs',
      settings.sentencePauseMs,
    ),
    speechPitch: readNumericSetting('speechPitch', settings.speechPitch),
    speechRate: readNumericSetting('speechRate', settings.speechRate),
    speechVolume: readNumericSetting('speechVolume', settings.speechVolume),
    verboseImageDescriptions:
      typeof settings.verboseImageDescriptions === 'boolean'
        ? settings.verboseImageDescriptions
        : DEFAULT_ASSISTANT_SETTINGS.verboseImageDescriptions,
    voiceURI:
      typeof settings.voiceURI === 'string' && settings.voiceURI
        ? settings.voiceURI
        : null,
  };
}

function readStoredSettings(stored: unknown): AssistantSettings | null {
  if (!stored || typeof stored !== 'object') return null;

  if ('values' in stored) {
    const envelope = stored as Partial<StoredSettingsEnvelope>;
    const version = typeof envelope.version === 'number' ? envelope.version : 1;

    return normalizeAssistantSettings(envelope.values, version);
  }

  return normalizeAssistantSettings(stored, 1);
}

function createStoredSettings(
  settings: AssistantSettings,
): StoredSettingsEnvelope {
  return { values: settings, version: STORAGE_VERSION };
}

export function useAssistantSettings() {
  const [settings, setSettings] = useState(DEFAULT_ASSISTANT_SETTINGS);
  const [persistAcrossSessions, setPersistAcrossSessions] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  // The ref lets conversational adjustments read the latest value and return
  // the result synchronously, without side effects inside state updaters.
  const settingsRef = useRef(settings);
  const lastSavedRef = useRef<string | null>(null);

  const commitSettings = useCallback((nextSettings: AssistantSettings) => {
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
  }, []);

  useEffect(() => {
    let isActive = true;

    async function loadSettings() {
      try {
        const storage = browser.storage?.local;

        if (!storage) return;

        const storedValues = await storage.get(STORAGE_KEY);
        const storedSettings = readStoredSettings(storedValues[STORAGE_KEY]);

        if (isActive && storedSettings) {
          commitSettings(storedSettings);
          setPersistAcrossSessions(true);
        }
      } catch {
        if (isActive) {
          setPersistenceError(
            'Saved settings could not be loaded. Session settings are still available.',
          );
        }
      } finally {
        if (isActive) setIsLoaded(true);
      }
    }

    void loadSettings();

    return () => {
      isActive = false;
    };
  }, [commitSettings]);

  useEffect(() => {
    const storage = browser.storage?.local;

    if (!isLoaded || !persistAcrossSessions || !storage) return;

    const serialized = JSON.stringify(settings);

    if (serialized === lastSavedRef.current) return;

    const timer = window.setTimeout(() => {
      storage
        .set({ [STORAGE_KEY]: createStoredSettings(settings) })
        .then(() => {
          lastSavedRef.current = serialized;
          setPersistenceError(null);
        })
        .catch(() =>
          setPersistenceError(
            'This change is active for the session but could not be saved.',
          ),
        );
    }, SAVE_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [isLoaded, persistAcrossSessions, settings]);

  const updateSettings = useCallback(
    (patch: AssistantSettingsPatch) => {
      commitSettings({
        ...settingsRef.current,
        ...sanitizeSettingsPatch(patch),
      });
    },
    [commitSettings],
  );

  /** Applies a relative change and returns the resulting value. */
  const adjustSetting = useCallback(
    ({ direction, key }: SettingsAdjustment): number => {
      const value = computeAdjustedValue(
        key,
        settingsRef.current[key],
        direction,
      );

      commitSettings({ ...settingsRef.current, [key]: value });
      return value;
    },
    [commitSettings],
  );

  const resetVoiceSettings = useCallback(() => {
    updateSettings(DEFAULT_VOICE_SETTINGS);
  }, [updateSettings]);

  const updatePersistence = useCallback(async (shouldPersist: boolean) => {
    const storage = browser.storage?.local;

    if (!storage) return;

    try {
      if (shouldPersist) {
        const currentSettings = settingsRef.current;

        await storage.set({
          [STORAGE_KEY]: createStoredSettings(currentSettings),
        });
        lastSavedRef.current = JSON.stringify(currentSettings);
      } else {
        await storage.remove(STORAGE_KEY);
        lastSavedRef.current = null;
      }

      setPersistAcrossSessions(shouldPersist);
      setPersistenceError(null);
    } catch {
      setPersistenceError(
        'The persistence preference could not be changed. Please try again.',
      );
    }
  }, []);

  return {
    adjustSetting,
    isLoaded,
    persistenceError,
    persistAcrossSessions,
    resetVoiceSettings,
    settings,
    updatePersistence,
    updateSettings,
  };
}

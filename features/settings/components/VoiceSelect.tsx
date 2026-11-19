import { useMemo } from 'react';

interface VoiceSelectProps {
  onChange: (voiceURI: string | null) => void;
  voiceURI: string | null;
  voices: readonly SpeechSynthesisVoice[];
}

function getLanguageName(lang: string): string {
  try {
    return new Intl.DisplayNames(undefined, { type: 'language' }).of(lang) ?? lang;
  } catch {
    return lang;
  }
}

/** Native select grouped by language, so long voice lists stay navigable. */
export function VoiceSelect({ onChange, voiceURI, voices }: VoiceSelectProps) {
  const groups = useMemo(() => {
    const byLanguage = new Map<string, SpeechSynthesisVoice[]>();

    for (const voice of voices) {
      const language = getLanguageName(voice.lang);

      byLanguage.set(language, [...(byLanguage.get(language) ?? []), voice]);
    }

    return [...byLanguage.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [voices]);

  // A saved voice may not exist on this device; fall back to the default.
  const selectedValue = voices.some((voice) => voice.voiceURI === voiceURI)
    ? (voiceURI ?? '')
    : '';

  return (
    <label className="settings-field" htmlFor="speech-voice">
      <span>Voice</span>
      <select
        id="speech-voice"
        value={selectedValue}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">System default</option>
        {groups.map(([language, languageVoices]) => (
          <optgroup key={language} label={language}>
            {languageVoices.map((voice) => (
              <option key={voice.voiceURI} value={voice.voiceURI}>
                {voice.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

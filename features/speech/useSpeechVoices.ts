import { useEffect, useState } from 'react';

/** Voices load asynchronously in Chrome, so listen for `voiceschanged`. */
export function useSpeechVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    const synth = window.speechSynthesis;

    if (!synth) return;

    const updateVoices = () => setVoices(synth.getVoices());

    updateVoices();
    synth.addEventListener('voiceschanged', updateVoices);

    return () => synth.removeEventListener('voiceschanged', updateVoices);
  }, []);

  return voices;
}

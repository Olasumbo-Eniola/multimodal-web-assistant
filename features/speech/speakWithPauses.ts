import type { SpeechSettings } from '../settings/types';
import { applyVoiceParameters } from './voiceParameters';

/**
 * Splits text into sentences so a pause can be inserted between them. The Web
 * Speech API has no sentence-pause option, so this is done by speaking one
 * sentence at a time. `Intl.Segmenter` is used because it handles sentence
 * boundaries for many languages, not only English punctuation.
 *
 * This is deliberately small: the full playback queue (stop, skip, repeat)
 * will build on the same sentence-by-sentence approach.
 */
export function splitIntoSentences(text: string, locale?: string): string[] {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });

  return Array.from(segmenter.segment(text), ({ segment }) =>
    segment.trim(),
  ).filter(Boolean);
}

interface SpeakOptions {
  onDone?: () => void;
  settings: SpeechSettings;
  text: string;
  voices: readonly SpeechSynthesisVoice[];
}

/** Speaks text sentence by sentence. Returns a function that stops playback. */
export function speakWithPauses({
  onDone,
  settings,
  text,
  voices,
}: SpeakOptions): () => void {
  const synth = window.speechSynthesis;

  if (!synth) {
    onDone?.();
    return () => undefined;
  }

  const sentences = splitIntoSentences(text);
  let index = 0;
  let pauseTimer: number | undefined;
  let isStopped = false;

  const finish = () => {
    if (isStopped) return;
    isStopped = true;
    onDone?.();
  };

  const speakNext = () => {
    if (isStopped) return;

    if (index >= sentences.length) {
      finish();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(sentences[index]);

    applyVoiceParameters(utterance, settings, voices);
    index += 1;
    utterance.onend = () => {
      pauseTimer = window.setTimeout(
        speakNext,
        index < sentences.length ? settings.sentencePauseMs : 0,
      );
    };
    utterance.onerror = finish;
    synth.speak(utterance);
  };

  synth.cancel();
  speakNext();

  return () => {
    window.clearTimeout(pauseTimer);
    synth.cancel();
    finish();
  };
}

/** The English side of listening along, in the device's own English voice. The Dutch voices are in speech.ts. */

import { englishLine } from '../content/spoken';
import type { TtsAdapter } from './speech';

const synth = () => (typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis);

function englishVoice(): SpeechSynthesisVoice | undefined {
  const all = (synth()?.getVoices() ?? []).filter((v) => /^en\b/i.test(v.lang.replace('_', '-')));
  const score = (v: SpeechSynthesisVoice) => (/natural|neural|online|premium|enhanced|google/i.test(v.name) ? 10 : 0) + (v.default ? 2 : 0) + (/^en[-_](GB|US)/i.test(v.lang) ? 1 : 0);
  return all.sort((a, b) => score(b) - score(a))[0];
}

export const canSayEnglish = () => !!englishVoice();

/** Says a line in English: the recording where there is one, otherwise the device. */
export async function sayMeaning(tts: TtsAdapter, text: string, signal: AbortSignal): Promise<void> {
  const line = englishLine(text);
  if (!tts.recorded?.(line)) return sayEnglish(text, signal);
  const stop = () => tts.stop();
  signal.addEventListener('abort', stop, { once: true });
  await tts.speak(text, line).catch(() => undefined);
  signal.removeEventListener('abort', stop);
}

/** Says a line in English. Never fails: without a voice, or when stopped, it is simply over. */
export function sayEnglish(text: string, signal: AbortSignal): Promise<void> {
  const s = synth();
  const voice = englishVoice();
  if (!s || !voice || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    const end = () => {
      clearTimeout(t);
      resolve();
    };
    // Some browsers never say that a line has ended.
    const t = setTimeout(end, 5000 + text.length * 150);
    u.onend = end;
    u.onerror = end;
    signal.addEventListener('abort', () => (s.cancel(), end()), { once: true });
    s.cancel();
    s.speak(u);
  });
}

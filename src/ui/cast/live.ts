import { useSyncExternalStore } from 'react';
import { LETTERS_PER_SECOND, Pace, type Probe } from '../../adapters/loudness';
import type { SpeakOptions, TtsAdapter } from '../../adapters/speech';

/** The line that sounds right now, wherever in the app it was started. The characters on the screen move their mouths to it. */
export interface Speaking {
  text: string;
  speaker?: string;
  probe: Probe;
}

let now: Speaking | null = null;
const watchers = new Set<() => void>();
function set(s: Speaking | null) {
  now = s;
  for (const w of watchers) w();
}
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};

export const useSpeaking = (): Speaking | null => useSyncExternalStore(watch, () => now, () => null);

/** The same voice, which also tells the characters what it is saying. */
export function withMouths(tts: TtsAdapter): TtsAdapter {
  return {
    name: tts.name,
    available: (line) => tts.available(line),
    async speak(text: string, opts: SpeakOptions = {}) {
      let mine: Speaking | null = null;
      try {
        await tts.speak(text, {
          ...opts,
          onSound: (probe) => {
            mine = { text, probe, ...(opts.speaker && { speaker: opts.speaker }) };
            set(mine);
            opts.onSound?.(probe);
          },
        });
      } finally {
        // Another line may have started in the meantime.
        if (mine && now === mine) set(null);
      }
    },
    stop() {
      tts.stop();
      set(null);
    },
    ...(tts.recordedVoice && { recordedVoice: (text: string) => tts.recordedVoice!(text) }),
    ...(tts.genders && { genders: () => tts.genders!() }),
    ...(tts.prepare && { prepare: (lines: Parameters<NonNullable<TtsAdapter['prepare']>>[0]) => tts.prepare!(lines) }),
    ...(tts.recorded && { recorded: (line: Parameters<NonNullable<TtsAdapter['recorded']>>[0]) => tts.recorded!(line) }),
    ...(tts.clip && { clip: (line: Parameters<NonNullable<TtsAdapter['clip']>>[0]) => tts.clip!(line) }),
  };
}

/** Acts a line without sound, at reading speed, where there is no Dutch voice. Ends early when stopped. */
export function mime(text: string, speaker: string, rate: number, signal: AbortSignal): Promise<void> {
  const perSecond = LETTERS_PER_SECOND * 0.85 * rate;
  const mine: Speaking = { text, speaker, probe: new Pace(text, perSecond).probe };
  set(mine);
  return new Promise((resolve) => {
    const end = () => {
      clearTimeout(t);
      if (now === mine) set(null);
      resolve();
    };
    const t = setTimeout(end, (text.length / perSecond) * 1000 + 700);
    signal.addEventListener('abort', end, { once: true });
  });
}

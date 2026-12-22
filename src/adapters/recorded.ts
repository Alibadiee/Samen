import { castVoice, recordingId } from '../content/spoken';
import type { AudioPlayer, SpeakOptions, TtsAdapter } from './speech';

type Fetch = typeof fetch;

/** The ids of the recordings that ship with the app. Empty when none were made yet, or when offline before the first visit. */
export async function loadRecordings(fetchFn: Fetch = (...a) => fetch(...a)): Promise<Set<string>> {
  try {
    const res = await fetchFn('/audio/manifest.json');
    if (!res.ok) return new Set();
    const m = (await res.json()) as { files?: unknown };
    return new Set(Array.isArray(m.files) ? m.files.filter((f): f is string => typeof f === 'string') : []);
  } catch {
    return new Set();
  }
}

const urlOf = (id: string) => `/audio/${id.slice(0, 2)}/${id}.mp3`;

/** Plays the course's own recordings; anything without one goes to the fallback voice. */
export class RecordedTts implements TtsAdapter {
  readonly name;
  private turn = 0;
  constructor(
    private readonly ids: ReadonlySet<string>,
    private readonly fallback: TtsAdapter,
    private readonly player: AudioPlayer,
    private readonly fetchFn: Fetch = (...a) => fetch(...a),
  ) {
    this.name = fallback.name;
  }

  available(): boolean {
    return true;
  }

  private async load(id: string): Promise<Blob | null> {
    try {
      const res = await this.fetchFn(urlOf(id));
      // A host may answer a missing file with the app's page.
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('audio/')) return null;
      return await res.blob();
    } catch {
      return null;
    }
  }

  async speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    this.stop();
    const turn = this.turn;
    const cast = castVoice(opts.speaker, opts.voice);
    const rate = opts.rate ?? 1;
    const slow = recordingId(text, cast, true);
    const normal = recordingId(text, cast);
    const useSlow = rate < 1 && this.ids.has(slow);
    const id = useSlow ? slow : this.ids.has(normal) ? normal : null;
    const blob = id && (await this.load(id));
    // Another line was started, or playback was stopped, while this one was loading.
    if (turn !== this.turn) return;
    if (blob) return this.player.play(blob, useSlow ? 1 : rate);
    return this.fallback.speak(text, opts);
  }

  stop(): void {
    this.turn++;
    this.player.stop();
    this.fallback.stop();
  }

  async prepare(lines: { text: string; voice?: 'female' | 'male'; speaker?: string; slow?: boolean }[]): Promise<void> {
    const ids = lines.flatMap((l) => {
      const cast = castVoice(l.speaker, l.voice);
      return [recordingId(l.text, cast), ...(l.slow ? [recordingId(l.text, cast, true)] : [])];
    });
    // Four at a time, quietly: the service worker keeps what arrives.
    const queue = [...new Set(ids)].filter((id) => this.ids.has(id));
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) await this.load(id);
    }));
  }
}

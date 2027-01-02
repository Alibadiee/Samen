import { castVoice, recordingId, type SpokenLine } from '../content/spoken';
import { soundOf, type AudioPlayer, type SpeakOptions, type TtsAdapter } from './speech';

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

/** A recording that takes longer than this on a weak connection is said by the device's voice instead. */
export const SLOW_MS = 5000;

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

  /** Only part of the course may be recorded, so the rest still depends on the other voice. */
  available(line?: SpokenLine): boolean {
    return (!!line && this.ids.has(recordingId(line))) || this.fallback.available(line);
  }

  recordedVoice(text: string): string | undefined {
    return this.ids.has(recordingId({ text })) ? castVoice({ text }) : undefined;
  }

  genders() {
    return this.fallback.genders?.() ?? (['female', 'male'] as const).slice();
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

  /** The late recording is still kept for next time. Without another voice, waiting is better than silence. */
  private async inTime(load: Promise<Blob | null>): Promise<Blob | null> {
    if (!this.fallback.available()) return load;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((done) => (timer = setTimeout(() => done(null), SLOW_MS)));
    return Promise.race([load, late]).finally(() => clearTimeout(timer));
  }

  async speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    this.stop();
    const turn = this.turn;
    const rate = opts.rate ?? 1;
    const id = recordingId({ ...opts, text });
    const blob = this.ids.has(id) ? await this.inTime(this.load(id)) : null;
    // Another line was started, or playback was stopped, while this one was loading.
    if (turn !== this.turn) return;
    if (blob) return this.player.play(blob, rate, soundOf(text, opts));
    return this.fallback.speak(text, opts);
  }

  recorded(line: SpokenLine): boolean {
    return this.ids.has(recordingId(line));
  }

  async clip(line: SpokenLine): Promise<Blob | null> {
    const id = recordingId(line);
    return this.ids.has(id) ? this.load(id) : null;
  }

  stop(): void {
    this.turn++;
    this.player.stop();
    this.fallback.stop();
  }

  async prepare(lines: SpokenLine[]): Promise<void> {
    const ids = lines.map(recordingId);
    // Four at a time, quietly: the service worker keeps what arrives.
    const queue = [...new Set(ids)].filter((id) => this.ids.has(id));
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) await this.load(id);
    }));
  }
}

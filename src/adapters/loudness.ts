/** What can be known about a line while it is being said. */
export interface Heard {
  /** How far the voice is, as a position in the text. */
  at: number;
  /** How loud it is, 0 to 1. Unknown for the browser's own voice. */
  open?: number;
}

/** Asked on every frame while a line sounds. */
export type Probe = () => Heard;

/** The loudness of a recording: 50 values a second, and how much of the talking is done at each of them. */
export interface Loudness {
  level: Float32Array;
  done: Float32Array;
}

export const PER_SECOND = 50;
/** Quieter than this part of the loudest moment is a pause. */
const QUIET = 0.08;

export function loudness(samples: Float32Array, sampleRate: number): Loudness {
  const size = Math.max(1, Math.round(sampleRate / PER_SECOND));
  const n = Math.ceil(samples.length / size);
  const level = new Float32Array(n);
  let max = 0;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const end = Math.min(samples.length, (i + 1) * size);
    for (let k = i * size; k < end; k++) sum += samples[k]! * samples[k]!;
    level[i] = Math.sqrt(sum / (end - i * size));
    max = Math.max(max, level[i]!);
  }
  const done = new Float32Array(n);
  let talked = 0;
  for (let i = 0; i < n; i++) {
    level[i] = max ? level[i]! / max : 0;
    if (level[i]! > QUIET) talked++;
    done[i] = talked;
  }
  for (let i = 0; i < n; i++) done[i] = talked ? done[i]! / talked : 0;
  return { level, done };
}

/** Where the voice is in the text at a moment of the recording. Pauses hold it still, so it does not run ahead of the voice. */
export function heardAt(l: Loudness, seconds: number, length: number): Heard {
  const i = Math.min(l.level.length - 1, Math.max(0, Math.floor(seconds * PER_SECOND)));
  if (i < 0) return { at: 0 };
  const level = l.level[i]!;
  return { at: l.done[i]! * length, open: level > QUIET ? Math.min(1, 0.25 + level) : 0 };
}

/** Null when this browser cannot read the recording: the mouth then follows the text alone. */
export async function loudnessOf(blob: Blob): Promise<Loudness | null> {
  try {
    if (typeof OfflineAudioContext === 'undefined') return null;
    // An offline context needs no click first, and makes no sound.
    const audio = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(await blob.arrayBuffer());
    return loudness(audio.getChannelData(0), audio.sampleRate);
  } catch {
    return null;
  }
}

/** Letters a second of a calm Dutch voice, until a voice has been measured. */
export const LETTERS_PER_SECOND = 14;

/** A position that moves on by the clock, for voices that say nothing about where they are. `told` puts it right. */
export class Pace {
  private from = 0;
  private since: number;
  private limit: number;
  constructor(
    private readonly text: string,
    private readonly perSecond: number,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.since = this.now();
    this.limit = text.length;
  }

  /** The voice says it is at the word that starts here: go on from there, and wait at the end of that word. */
  told(index: number) {
    this.from = index;
    this.since = this.now();
    const end = this.text.slice(index).search(/\s/);
    this.limit = end < 0 ? this.text.length : index + end;
  }

  readonly probe: Probe = () => ({ at: Math.min(this.limit, this.from + ((this.now() - this.since) / 1000) * this.perSecond) });
}

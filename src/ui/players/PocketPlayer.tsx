import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TtsAdapter } from '../../adapters/speech';
import { framesOf, silence } from '../../adapters/joinMp3';
import { beatsOf, cueAt, type Cue, type Track } from '../../learn/listen';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { HearNow, type Said } from './HearNow';

const asFile = (parts: Uint8Array<ArrayBuffer>[]) => new Blob(parts, { type: 'audio/mpeg' });

/**
 * The player of the phone itself. Phones only let a page make sound later on an element that played in answer to a press,
 * so this must be made by the press.
 */
export class PocketAudio {
  private readonly el = new Audio(URL.createObjectURL(asFile([silence(100).bytes])));
  constructor() {
    void this.el.play().catch(() => {});
  }
  /** Made by a press on another screen, for the one that it opens. */
  private static ready: PocketAudio | null = null;
  static arm(tts: TtsAdapter) {
    if (tts.clip) PocketAudio.ready = new PocketAudio();
  }
  static take() {
    const a = PocketAudio.ready ?? new PocketAudio();
    PocketAudio.ready = null;
    return a;
  }
  get now() {
    return this.el.currentTime;
  }
  get paused() {
    return this.el.paused;
  }
  /** What really sounded: parts that were skipped do not count, and a part that was heard twice counts once. */
  get heardMs() {
    const { played, playbackRate } = this.el;
    let s = 0;
    for (let i = 0; i < played.length; i++) s += played.end(i) - played.start(i);
    return (s / playbackRate) * 1000;
  }
  seek(seconds: number) {
    this.el.currentTime = seconds;
  }
  toggle() {
    if (this.el.paused) void this.el.play().catch(() => {});
    else this.el.pause();
  }
  /** Plays a file until the returned function is called. */
  open(file: Blob, rate: number, on: { look: () => void; state: () => void; over: () => void }): () => void {
    const { el } = this;
    const url = URL.createObjectURL(file);
    el.src = url;
    el.defaultPlaybackRate = el.playbackRate = rate;
    const events = [['timeupdate', on.look], ['play', on.state], ['pause', on.state], ['ended', on.over]] as const;
    for (const [e, f] of events) el.addEventListener(e, f);
    // Where the phone wants another press, the button says Play.
    void el.play().catch(() => {});
    return () => {
      for (const [e, f] of events) el.removeEventListener(e, f);
      el.pause();
      el.removeAttribute('src');
      URL.revokeObjectURL(url);
    };
  }
}

const SLOW = 0.8;

export interface Tape {
  file: Blob;
  cues: Cue[];
  seconds: number;
}

/** The whole tape as one recording. Lines without a recording are left out; null when nothing could be fetched. */
export async function record(tape: Track[], clip: (line: Said) => Promise<Blob | null>, signal: AbortSignal, english: (t: Track) => boolean = () => false): Promise<Tape | null> {
  const beats = tape.flatMap((t, track) => beatsOf(t, english(t)).map((beat) => ({ track, beat })));
  const sound: ({ bytes: Uint8Array<ArrayBuffer>; seconds: number } | null)[] = Array.from({ length: beats.length }, () => null);
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < beats.length && !signal.aborted) {
        const i = next++;
        const { beat } = beats[i]!;
        if ('pause' in beat) sound[i] = silence(beat.pause);
        else {
          const blob = await clip(beat);
          sound[i] = blob && framesOf(new Uint8Array(await blob.arrayBuffer()));
        }
      }
    }),
  );
  const cues: Cue[] = [];
  let seconds = 0;
  for (const [i, s] of sound.entries()) {
    if (!s) continue;
    cues.push({ from: seconds, ...beats[i]! });
    seconds += s.seconds;
  }
  return cues.some((c) => 'say' in c.beat) ? { file: asFile(sound.flatMap((s) => (s ? [s.bytes] : []))), cues, seconds } : null;
}

/** Luister mee as one long recording, which plays on while the phone is locked. */
export function PocketPlayer({ audio, tape, slow, title, onEnd }: { audio: PocketAudio; tape: Track[]; slow: boolean; title: string; /** How long was listened, and the track it ended at. */ onEnd: (ms: number, upTo: number) => void }) {
  const { adapters, learning, profileId } = useApp();
  const tts = adapters.tts;
  const [made, setMade] = useState<Tape | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const paid = useRef(0);

  useEffect(() => {
    const stop = new AbortController();
    void record(tape, (line) => tts.clip?.(line) ?? Promise.resolve(null), stop.signal)
      .catch(() => null)
      .then((t) => {
        if (stop.signal.aborted) return;
        if (t) setMade(t);
        else setFailed(true);
      });
    return () => stop.abort();
  }, [tape, tts]);

  const pay = useCallback(
    (all: boolean) => {
      const due = audio.heardMs / 60_000 - paid.current;
      const m = all ? Math.round(due) : Math.floor(due);
      if (m < (all ? 1 : 5)) return;
      paid.current += m;
      void learning.listened(profileId, m);
    },
    [audio, learning, profileId],
  );
  const end = useRef(onEnd);
  useEffect(() => void (end.current = onEnd));

  useEffect(() => {
    if (!made) return;
    const close = audio.open(made.file, slow ? SLOW : 1, {
      look: () => {
        setAt(cueAt(made.cues, audio.now));
        pay(false);
      },
      state: () => setPlaying(!audio.paused),
      over: () => {
        pay(true);
        end.current(audio.heardMs, tape.length);
      },
    });
    return () => {
      // Left with Back: what was heard still counts.
      pay(true);
      close();
    };
  }, [made, audio, slow, tape, pay]);

  const cue = made?.cues[at];
  const track = cue?.track ?? 0;
  const toggle = useCallback(() => audio.toggle(), [audio]);
  const move = useCallback(
    (d: number) => {
      const to = made?.cues.find((c) => c.track === Math.max(0, track + d));
      if (to) audio.seek(to.from);
      else if (made && d > 0) {
        pay(true);
        end.current(audio.heardMs, tape.length);
      }
    },
    [audio, made, track, pay, tape],
  );

  // The buttons on headphones and on the lock screen.
  useEffect(() => {
    const media = 'mediaSession' in navigator ? navigator.mediaSession : undefined;
    if (!media || !made) return;
    if (typeof MediaMetadata !== 'undefined') media.metadata = new MediaMetadata({ title, artist: 'Samen', artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
    const act: [MediaSessionAction, () => void][] = [
      ['play', toggle],
      ['pause', toggle],
      ['nexttrack', () => move(1)],
      ['previoustrack', () => move(-1)],
    ];
    const set = (a: MediaSessionAction, f: (() => void) | null) => {
      try {
        media.setActionHandler(a, f);
      } catch {
        // This browser does not know the button.
      }
    };
    for (const [a, f] of act) set(a, f);
    return () => {
      media.metadata = null;
      for (const [a] of act) set(a, null);
    };
  }, [made, title, toggle, move]);

  // The last thing said stays on the screen in the silence after it.
  const shown = useMemo(() => {
    if (!made) return null;
    let said: Said | undefined;
    let answered = false;
    for (const c of made.cues.slice(0, at + 1)) {
      if (c.track !== track || !('say' in c.beat)) continue;
      said = c.beat;
      answered ||= !!c.beat.shows;
    }
    return { said, answered };
  }, [made, at, track]);

  const left = made && cue ? (made.seconds - cue.from) / (slow ? SLOW : 1) / 60 : 0;
  return (
    <section className="stack runner">
      <div className="runner-top">
        <button
          type="button"
          onClick={() => {
            pay(true);
            onEnd(audio.heardMs, track);
          }}
        >
          Stop
        </button>
        <ProgressBar value={made && cue ? cue.from / made.seconds : 0} label="Listening" />
        {made && <span className="count small muted">{Math.max(1, Math.ceil(left))} min to go</span>}
      </div>
      {made && <p className="small muted pocket-note">You can lock your phone now.</p>}
      <div className="card play">
        <div className="play-body hear">
          {failed ? (
            <p role="alert">The recordings could not be fetched. Is this device online? Press Stop and try again.</p>
          ) : !made ? (
            <p role="status">Getting your recording ready…</p>
          ) : (
            <HearNow key={track} track={tape[track]!} beat={cue!.beat} said={shown!.said} answered={shown!.answered} />
          )}
        </div>
        {made && (
          <div className="hear-buttons">
            <button type="button" aria-label="Back" onClick={() => move(-1)}>
              ‹
            </button>
            <button type="button" className="primary" autoFocus onClick={toggle}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button type="button" aria-label="Next" onClick={() => move(1)}>
              ›
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

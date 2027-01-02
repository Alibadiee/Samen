import { useCallback, useEffect, useRef, useState } from 'react';
import { canSayEnglish, sayMeaning } from '../../adapters/english';
import { aloud, castVoice, englishLine, lemmaLabel, VOICES } from '../../content/spoken';
import { beatsOf, cueAt, drillTape, type Beat, type Track } from '../../learn/listen';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { Portrait } from '../street/Portrait';
import { useApp } from '../context';
import { useAwake } from '../useAwake';
import type { Said } from './HearNow';
import { PocketAudio, record, type Tape } from './PocketPlayer';

export type DrillMode = 'gym' | 'drive';
type Tonight = Awaited<ReturnType<ReturnType<typeof useApp>['learning']['tonight']>>;

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

/** What is on the screen: the track, and what was said in it so far. */
interface Now {
  track: Track;
  beat: Beat;
  said?: Said;
  answered: boolean;
}
const step = (last: Now | null, track: Track, beat: Beat): Now => {
  const same = last?.track === track ? last : undefined;
  const said = 'say' in beat && !(track.kind === 'word' && beat.text === track.cue) ? beat : same?.said;
  return { track, beat, ...(said && { said }), answered: !!same?.answered || 'shows' in beat };
};

interface Engine {
  toggle: () => void;
  move: (d: number) => void;
  close: () => void;
  /** Milliseconds that really sounded. */
  heardMs: () => number;
}

interface Hooks {
  tapeOf: (nth: number) => Track[];
  show: (track: Track, beat: Beat) => void;
  playing: (on: boolean) => void;
  ready: () => void;
  failed: () => void;
}

/**
 * One recording after another in the player of the phone: it goes on behind a map, with a locked screen and over the
 * speakers of a car. While one plays the next is made.
 */
function tapeEngine(audio: PocketAudio, clip: (line: Said) => Promise<Blob | null>, on: Hooks): Engine {
  const stop = new AbortController();
  const english = (t: Track) => t.kind === 'word';
  const make = (n: number) => {
    const tracks = on.tapeOf(n);
    return record(tracks, (b) => clip(b.say === 'en' ? { ...b, ...englishLine(b.text) } : b), stop.signal, english)
      .catch(() => null)
      .then((tape) => tape && { tape, tracks });
  };
  let now: { tape: Tape; tracks: Track[] } | null = null;
  let close = () => {};
  let heard = 0;
  let nth = 0;
  let next = make(0);
  const shown = { at: -1 };
  const look = () => {
    if (!now) return;
    const at = cueAt(now.tape.cues, audio.now);
    // Every moment in between counts too, or an answer could be missed.
    for (let i = at > shown.at ? shown.at + 1 : at; i <= at; i++) on.show(now.tracks[now.tape.cues[i]!.track]!, now.tape.cues[i]!.beat);
    shown.at = at;
  };
  const go = async () => {
    const made = await next;
    if (stop.signal.aborted) return;
    // Without a connection the last recording comes once more.
    if (!made && !now) return on.failed();
    const first = !now;
    if (now) heard += audio.heardMs;
    close();
    now = made ?? now;
    shown.at = -1;
    close = audio.open(now!.tape.file, 1, { look, state: () => on.playing(!audio.paused), over: () => void go() });
    look();
    if (first) on.ready();
    next = make(++nth);
  };
  void go();
  return {
    toggle: () => audio.toggle(),
    move: (d) => {
      if (!now) return;
      const to = now.tape.cues.find((c) => c.track === Math.max(0, now!.tape.cues[Math.max(0, shown.at)]!.track + d));
      if (to) {
        shown.at = now.tape.cues.indexOf(to) - 1;
        audio.seek(to.from);
      } else void go();
    },
    heardMs: () => heard + audio.heardMs,
    close: () => {
      stop.abort();
      close();
    },
  };
}

/** Line by line in whatever voices there are, where the recordings or their English are missing. Needs the screen on. */
function liveEngine(tts: ReturnType<typeof useApp>['adapters']['tts'], on: Hooks): Engine {
  let run = new AbortController();
  let nth = 0;
  let tracks = on.tapeOf(0);
  let at = 0;
  let heard = 0;
  let paused = false;
  const english = canSayEnglish();
  const play = async () => {
    run.abort();
    tts.stop();
    const { signal } = (run = new AbortController());
    paused = false;
    on.playing(true);
    for (; ; at++) {
      if (at >= tracks.length) {
        tracks = on.tapeOf(++nth);
        at = 0;
      }
      const t = tracks[at];
      if (!t) return on.failed();
      void tts.prepare?.(tracks.slice(at, at + 3).flatMap((x) => beatsOf(x, english).filter((b): b is Said => 'say' in b && b.say === 'nl')));
      for (const b of beatsOf(t, english)) {
        const from = Date.now();
        on.show(t, b);
        if ('pause' in b) await wait(b.pause, signal);
        else if (b.say === 'en') await sayMeaning(tts, b.text, signal);
        else
          try {
            // Some browsers never say that a line has ended.
            await Promise.race([tts.speak(b.text, { voice: b.voice, speaker: b.speaker }), wait(5000 + b.text.length * 250, signal)]);
          } catch {
            if (!signal.aborted) return on.failed();
          }
        // A device that slept makes one long gap.
        heard += Math.min(20_000, Date.now() - from);
        if (signal.aborted) return;
      }
    }
  };
  on.ready();
  void play();
  return {
    toggle: () => {
      if (paused) return void play();
      paused = true;
      run.abort();
      tts.stop();
      on.playing(false);
    },
    move: (d) => {
      at = Math.max(0, at + d);
      void play();
    },
    heardMs: () => heard,
    close: () => {
      run.abort();
      tts.stop();
    },
  };
}

/** Gym and car: a large picture, one word, one button. All of it is also said, and it goes on until it is stopped. */
export function DrillPlayer({ mode, tonight, onEnd }: { mode: DrillMode; tonight: Tonight; /** How long was listened, and the words that were heard. */ onEnd: (ms: number, words: Track[]) => void }) {
  const { adapters, learning, profileId } = useApp();
  const { tts } = adapters;
  const [now, setNow] = useState<Now | null>(null);
  const [state, setState] = useState<'making' | 'on' | 'failed'>('making');
  const [playing, setPlaying] = useState(false);
  const engine = useRef<Engine>(undefined);
  const met = useRef(new Map<string, Track>());
  const paid = useRef(0);
  useAwake(playing);

  const pay = useCallback(
    (all: boolean) => {
      const due = (engine.current?.heardMs() ?? 0) / 60_000 - paid.current;
      const m = all ? Math.round(due) : Math.floor(due);
      if (m < (all ? 1 : 5)) return;
      paid.current += m;
      void learning.listened(profileId, m);
    },
    [learning, profileId],
  );

  useEffect(() => {
    const seed = String(Date.now());
    const { clip } = tts;
    // The recordings are only good for this when the meaning is among them.
    const recorded = (l: Parameters<typeof lemmaLabel>[0]) => !!tts.recorded?.({ text: lemmaLabel(l) }) && !!tts.recorded(englishLine(aloud(l.en)));
    const tapeOf = (taped: boolean) => (nth: number) => drillTape({ units: learning.units, st: tonight.st, cards: tonight.cards, dayStart: tonight.dayStart, seed, nth, talk: mode === 'drive', ...(taped && { has: recorded }) });
    const hooks = {
      show: (track: Track, beat: Beat) => {
        if (track.kind === 'word') met.current.set(track.id, track);
        setNow((last) => step(last, track, beat));
        pay(false);
      },
      playing: setPlaying,
      ready: () => setState('on'),
      failed: () => (setPlaying(false), setState('failed')),
    };
    const taped = !!clip && tapeOf(true)(0).length > 0;
    engine.current = taped ? tapeEngine(PocketAudio.take(), (line) => clip.call(tts, line), { ...hooks, tapeOf: tapeOf(true) }) : liveEngine(tts, { ...hooks, tapeOf: tapeOf(false) });
    return () => {
      // Left with Back: what was heard still counts.
      pay(true);
      engine.current?.close();
    };
    // One drill from beginning to end: what changes in the meantime is for the next one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The keys, the buttons on headphones, the steering wheel and the lock screen.
  useEffect(() => {
    const toggle = () => engine.current?.toggle();
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === 'ArrowRight') engine.current?.move(1);
      else if (e.key === 'ArrowLeft') engine.current?.move(-1);
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) toggle();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    const media = 'mediaSession' in navigator ? navigator.mediaSession : undefined;
    const set = (a: MediaSessionAction, f: (() => void) | null) => {
      try {
        media?.setActionHandler(a, f);
      } catch {
        // This browser does not know the button.
      }
    };
    const act: [MediaSessionAction, () => void][] = [
      ['play', toggle],
      ['pause', toggle],
      ['nexttrack', () => engine.current?.move(1)],
      ['previoustrack', () => engine.current?.move(-1)],
    ];
    for (const [a, f] of act) set(a, f);
    return () => {
      window.removeEventListener('keydown', onKey);
      for (const [a] of act) set(a, null);
      if (media) media.metadata = null;
    };
  }, []);
  const title = now?.track.kind === 'word' ? lemmaLabel(now.track.l) : 'Samen';
  useEffect(() => {
    if (typeof MediaMetadata !== 'undefined' && 'mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'Samen', artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  }, [title]);

  const end = () => {
    pay(true);
    onEnd(engine.current?.heardMs() ?? 0, [...met.current.values()]);
  };
  return (
    <section className={`drill ${mode}`}>
      <div className="drill-top">
        <button type="button" onClick={end}>
          Stop
        </button>
        <span className="drill-cue" role="status">
          {now && cueOf(now)}
        </span>
      </div>
      {state === 'failed' ? (
        <p role="alert" className="drill-face">
          There is no sound. Is this device online? Press Stop and try again.
        </p>
      ) : (
        // The whole face is the button: nobody has to aim.
        <button type="button" className="drill-face" aria-label={playing ? 'Pause' : 'Play'} onClick={() => engine.current?.toggle()} disabled={state !== 'on'}>
          {now ? <Face now={now} /> : <span>Getting ready…</span>}
        </button>
      )}
      <div className="drill-bar">
        <button type="button" aria-label="Back" onClick={() => engine.current?.move(-1)}>
          ‹
        </button>
        <button type="button" className="drill-main" autoFocus disabled={state !== 'on'} onClick={() => engine.current?.toggle()}>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" aria-label="Next" onClick={() => engine.current?.move(1)}>
          ›
        </button>
      </div>
    </section>
  );
}

function cueOf({ beat, track }: Now): string {
  if ('pause' in beat) return beat.why === 'repeat' ? 'Say it' : beat.why === 'think' ? 'In Dutch?' : '';
  return track.kind === 'word' && beat.text === track.cue ? beat.text : '';
}

/** A word without a picture shows whose voice it is in. */
const FACES: Record<string, string> = { [VOICES.Melanie]: 'Negar', [VOICES.Emma]: 'Marieke', [VOICES.Thomas]: 'Ali', [VOICES.Ido]: 'Daan' };
const speakerOf = (text: string) => {
  const voice = castVoice({ text });
  return { name: FACES[voice] ?? (voice === VOICES.Lotte ? 'Karin' : 'Bas') };
};

function Face({ now: { track, said, answered } }: { now: Now }) {
  if (track.kind === 'word') {
    const { l, round } = track;
    const nl = round !== 'say' || answered;
    const text = round === 'line' ? l.example.nl : lemmaLabel(l);
    return (
      <>
        {l.pic ? <Pic l={l} size="l" /> : <Portrait {...speakerOf(text)} size={170} />}
        <strong className={text.length > 34 ? 'longer' : text.length > 16 ? 'long' : ''} lang={nl ? 'nl' : 'en'}>
          {!nl ? l.en : round === 'line' ? text : <Lemma l={l} />}
        </strong>
        <span className="drill-en">{nl && (answered || round === 'say') ? (round === 'line' ? l.example.en : l.en) : '\u00a0'}</span>
      </>
    );
  }
  if (track.kind !== 'talk') return null;
  const line = said?.line === undefined ? undefined : track.talk.lines[said.line];
  const who = track.talk.speakers.find((s) => s.name === line?.speaker);
  return (
    <>
      {who ? <Portrait name={who.name} voice={who.voice} size={170} /> : null}
      <strong className="longer" lang="nl">
        {line?.nl ?? track.talk.title}
      </strong>
      <span className="drill-en">{line ? line.en : track.talk.setting}</span>
    </>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BOOK } from '../../content/book';
import { canSayEnglish, sayMeaning } from '../../adapters/english';
import { beatsOf, bookTape, chaptersRead, LISTEN_MINUTES, makeTape, trackMs, type Beat, type Track } from '../../learn/listen';
import { ProgressBar } from '../components/bits';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { useApp } from '../context';
import { DrillPlayer, type DrillMode } from '../players/DrillPlayer';
import { HearNow, type Said } from '../players/HearNow';
import { PocketAudio, PocketPlayer } from '../players/PocketPlayer';
import { playSound } from '../sound';
import { useAwake } from '../useAwake';
import { useLive } from '../useService';

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

/** Luister mee: words and conversations for the ears, without reading or pressing anything. */
export function ListenAlong({ onlyBook = false, mode }: { onlyBook?: boolean; /** Straight to the gym or the car. */ mode?: DrillMode }) {
  const [drill, setDrill] = useState<DrillMode | null>(mode ?? null);
  const [lastDrill, setLastDrill] = useState<DrillMode | null>(null);
  const { adapters, learning, profileId, go } = useApp();
  const tts = adapters.tts;
  const tonight = useLive(() => learning.tonight(profileId), [profileId]);
  const [minutes, setMinutes] = useState(10);
  const [english, setEnglish] = useState(true);
  const [slow, setSlow] = useState(false);
  const [book, setBook] = useState(onlyBook);
  const [pocket, setPocket] = useState(false);
  const [audio, setAudio] = useState<PocketAudio | null>(null);
  const [tape, setTape] = useState<Track[] | null>(null);
  const [at, setAt] = useState(0);
  const [beat, setBeat] = useState<Beat>();
  const [said, setSaid] = useState<Said>();
  const [answered, setAnswered] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState<{ minutes: number; words: Track[] } | null>(null);
  /** English only where there is a voice for it. */
  const both = useRef(true);
  const run = useRef<AbortController>(undefined);
  /** Listened to and not yet counted. */
  const heard = useRef(0);
  const total = useRef(0);
  const since = useRef<number | null>(null);
  useAwake(playing);

  /** Adds the time since the last look at the clock, but only while it plays. */
  const clock = useCallback((on: boolean) => {
    const now = Date.now();
    if (since.current !== null) {
      // A device that slept makes one long gap.
      const ms = Math.min(20_000, now - since.current);
      heard.current += ms;
      total.current += ms;
    }
    since.current = on ? now : null;
  }, []);
  const pay = useCallback(
    (all: boolean) => {
      const m = all ? Math.round(heard.current / 60_000) : Math.floor(heard.current / 60_000);
      if (m < (all ? 1 : 5)) return;
      heard.current = all ? 0 : heard.current - m * 60_000;
      void learning.listened(profileId, m);
    },
    [learning, profileId],
  );
  const halt = useCallback(() => {
    run.current?.abort();
    tts.stop();
    clock(false);
  }, [tts, clock]);
  useEffect(
    () => () => {
      // Left with Back: what was heard still counts.
      halt();
      pay(true);
    },
    [halt, pay],
  );

  const finish = (tracks: Track[], upTo: number) => {
    halt();
    setPlaying(false);
    setAudio(null);
    pay(true);
    const words = [...new Map(tracks.slice(0, upTo).flatMap((t) => (t.kind === 'word' ? [[t.id, t] as const] : []))).values()];
    if (total.current < 30_000) return go({ name: 'home' });
    playSound('done');
    setOver({ minutes: Math.max(1, Math.round(total.current / 60_000)), words });
  };

  const play = async (tracks: Track[], from: number) => {
    halt();
    const { signal } = (run.current = new AbortController());
    setPlaying(true);
    clock(true);
    for (let i = from; i < tracks.length; i++) {
      const t = tracks[i]!;
      setAt(i);
      setAnswered(false);
      setSaid(undefined);
      void tts.prepare?.(tracks.slice(i, i + 3).flatMap((x) => beatsOf(x, both.current).flatMap((b) => ('say' in b && b.say === 'nl' ? [{ text: b.text, speaker: b.speaker, voice: b.voice }] : []))));
      for (const b of beatsOf(t, both.current)) {
        setBeat(b);
        if ('say' in b) setSaid(b);
        if ('shows' in b) setAnswered(true);
        if ('pause' in b) await wait(slow ? b.pause * 1.25 : b.pause, signal);
        else if (b.say === 'en') await sayMeaning(tts, b.text, signal);
        else {
          try {
            // Some browsers never say that a line has ended.
            await Promise.race([tts.speak(b.text, { voice: b.voice, speaker: b.speaker, rate: slow ? 0.75 : 1 }), wait(5000 + b.text.length * 250, signal)]);
          } catch (e) {
            if (signal.aborted) return;
            halt();
            setPlaying(false);
            setProblem((e as Error).message);
            return;
          }
        }
        if (signal.aborted) return;
        clock(true);
      }
      pay(false);
    }
    finish(tracks, tracks.length);
  };

  const startDrill = (m: DrillMode) => {
    PocketAudio.arm(tts);
    setOver(null);
    setLastDrill(m);
    setDrill(m);
  };

  const begin = () => {
    if (!tonight) return;
    setLastDrill(null);
    setProblem(null);
    setOver(null);
    total.current = 0;
    // The English is the device's own voice, which a locked phone does not let speak.
    both.current = english && !pocket && canSayEnglish();
    const made = book ? bookTape(tonight.st, minutes, both.current) : makeTape({ units: learning.units, st: tonight.st, cards: tonight.cards, dayStart: tonight.dayStart, minutes, english: both.current, seed: String(Date.now()) });
    setTape(made);
    if (pocket) setAudio(new PocketAudio());
    else void play(made, 0);
  };
  const pause = () => {
    halt();
    setPlaying(false);
  };
  const toggle = () => (playing ? pause() : tape && (setProblem(null), void play(tape, at)));
  const move = (d: number) => {
    if (!tape) return;
    if (at + d >= tape.length) return finish(tape, tape.length);
    void play(tape, Math.max(0, at + d));
  };

  const on = tape !== null && !over && !audio;
  const keys = useRef({ toggle, move });
  useEffect(() => {
    keys.current = { toggle, move };
  });
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === 'ArrowRight') keys.current.move(1);
      else if (e.key === 'ArrowLeft') keys.current.move(-1);
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) keys.current.toggle();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    // The buttons on headphones and on the lock screen, where the browser passes them on.
    const media = typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : undefined;
    const set = (a: MediaSessionAction, f: (() => void) | null) => {
      try {
        media?.setActionHandler(a, f);
      } catch {
        // This browser does not know the button.
      }
    };
    const act: [MediaSessionAction, () => void][] = [
      ['play', () => keys.current.toggle()],
      ['pause', () => keys.current.toggle()],
      ['nexttrack', () => keys.current.move(1)],
      ['previoustrack', () => keys.current.move(-1)],
    ];
    for (const [a, f] of act) set(a, f);
    return () => {
      window.removeEventListener('keydown', onKey);
      for (const [a] of act) set(a, null);
    };
  }, [on]);

  const sums = useMemo(() => (tape ?? []).map((t) => trackMs(t, english)), [tape, english]);
  if (!tonight) return <p>Loading…</p>;
  const read = chaptersRead(tonight.st).length;
  const withEnglish = english && !pocket;

  if (drill)
    return (
      <DrillPlayer
        mode={drill}
        tonight={tonight}
        onEnd={(ms, words) => {
          setDrill(null);
          setLastDrill(drill);
          if (ms < 30_000) return go({ name: 'home' });
          playSound('done');
          setOver({ minutes: Math.max(1, Math.round(ms / 60_000)), words });
        }}
      />
    );

  if (over)
    return (
      <section className="finish">
        <div className="finish-top">
          <h1>Goed geluisterd!</h1>
          <p>
            {over.minutes} {over.minutes === 1 ? 'minute' : 'minutes'} of Dutch, and your hands were free. It counts for today.
          </p>
        </div>
        <div className="row finish-go">
          <button type="button" className="primary big" autoFocus onClick={() => go({ name: 'home' })}>
            Done
          </button>
          <button type="button" className="big" onClick={() => (lastDrill ? startDrill(lastDrill) : begin())}>
            {lastDrill ? 'Go on' : `${minutes} more minutes`}
          </button>
        </div>
        {over.words.length > 0 && (
          <div className="misses">
            <h2>You heard</h2>
            <ul className="grown">
              {over.words.map((t) => t.kind === 'word' && (
                <li key={t.id}>
                  <Pic l={t.l} /> <Lemma l={t.l} /> <span className="small muted">{t.l.en}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    );

  if (!tape)
    return (
      <section className="stack listen-along">
        <h1>Hands free</h1>
        {!onlyBook && (
          <>
            <p className="lead">One press, and Samen does the rest. It says every word, its meaning and a sentence, waits for you to say it, and repeats until you stop it.</p>
            <div className="start">
              <button type="button" className="way mode" onClick={() => startDrill('gym')}>
                <GymIcon />
                <strong>Gym</strong>
                <span>Four words at a time, in three rounds. A big picture to glance at between sets.</span>
              </button>
              <button type="button" className="way mode" onClick={() => startDrill('drive')}>
                <CarIcon />
                <strong>Driving</strong>
                <span>All by ear, with a conversation in between. Start it before you drive off; you never need to look.</span>
              </button>
            </div>
            <h2>
              Cooking, walking, on the train: <span lang="nl">Luister mee</span>
            </h2>
            <p>For as many minutes as you choose, with whole conversations to follow.</p>
          </>
        )}
        {read > 0 && (
          <div className="row" role="group" aria-label="What to listen to">
            <button type="button" className="chip" aria-pressed={!book} onClick={() => setBook(false)}>
              A bit of everything
            </button>
            <button type="button" className="chip" aria-pressed={book} onClick={() => setBook(true)}>
              The book
            </button>
          </div>
        )}
        {book ? (
          <p>
            The story of <span lang="nl">{BOOK.title}</span> once more, {read === 1 ? 'the chapter' : `the last of the ${read} chapters`} you have read. You know what happens, so your ears can do the work.
          </p>
        ) : (
          <ol className="ride">
            <li>
              <strong>Your own words</strong>
              <span>With a moment to think, and one to say them aloud</span>
            </li>
            <li>
              <strong>{read ? 'A conversation, or a chapter you have read' : 'A conversation'}</strong>
              <span>First in Dutch, then line by line{withEnglish && ' with the English'}</span>
            </li>
            <li>
              <strong>The words once more</strong>
              <span>{withEnglish ? 'Now from English to Dutch' : 'And new ones'}</span>
            </li>
          </ol>
        )}
        <div className="row" role="group" aria-label="How long">
          {LISTEN_MINUTES.map((m) => (
            <button key={m} type="button" className="chip" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
              {m} min
            </button>
          ))}
        </div>
        <div className="row" role="group" aria-label="What you hear">
          <button type="button" className="chip" aria-pressed={withEnglish} disabled={pocket} onClick={() => setEnglish(!english)}>
            English too
          </button>
          <button type="button" className="chip" aria-pressed={slow} onClick={() => setSlow(!slow)}>
            Slow
          </button>
          {tts.clip && (
            <button type="button" className="chip" aria-pressed={pocket} onClick={() => setPocket(!pocket)}>
              Screen off
            </button>
          )}
        </div>
        <div>
          <button type="button" className="primary big" onClick={begin}>
            Start listening
          </button>
        </div>
        <p className="small muted">{pocket ? 'It plays on when you lock your phone. All in Dutch, because the English voice stops with the screen.' : 'Samen keeps your screen on while it talks, because a locked phone goes silent.'}</p>
      </section>
    );

  if (audio)
    return (
      <PocketPlayer
        audio={audio}
        tape={tape}
        slow={slow}
        title={book ? BOOK.title : 'Luister mee'}
        onEnd={(ms, upTo) => {
          total.current = ms;
          finish(tape, upTo);
        }}
      />
    );

  const all = sums.reduce((a, b) => a + b, 0) || 1;
  const gone = sums.slice(0, at).reduce((a, b) => a + b, 0);
  return (
    <section className="stack runner">
      <div className="runner-top">
        <button type="button" onClick={() => finish(tape, at)}>
          Stop
        </button>
        <ProgressBar value={gone / all} label="Listening" />
        <span className="count small muted">{Math.max(1, Math.ceil((all - gone) / 60_000))} min to go</span>
      </div>
      <div className="card play">
        <div className="play-body hear">
          <HearNow key={at} track={tape[at]!} beat={beat} said={said} answered={answered} />
        </div>
        {english && !canSayEnglish() && <p className="small muted">This device has no English voice, so the meanings are only on the screen.</p>}
        {problem && (
          <p className="small" role="alert">
            {problem}
          </p>
        )}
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
      </div>
    </section>
  );
}

export const GymIcon = () => (
  <svg viewBox="0 0 48 32" aria-hidden="true" className="mode-icon">
    <path d="M4 12v8M10 6v20M10 16h28M38 6v20M44 12v8" />
  </svg>
);
export const CarIcon = () => (
  <svg viewBox="0 0 48 32" aria-hidden="true" className="mode-icon">
    <path d="M5 23v-6l5-2 5-8h17l6 8 5 2v6h-4M12 23h21M10 15h28" />
    <circle cx="12" cy="24" r="3.5" />
    <circle cx="36" cy="24" r="3.5" />
  </svg>
);

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { canSayEnglish, sayEnglish } from '../../adapters/english';
import { beatsOf, LISTEN_MINUTES, makeTape, trackMs, type Beat, type Track } from '../../learn/listen';
import { stageAt } from '../cast/act';
import { useSpeaking } from '../cast/live';
import { byPhone, placeOfUnit } from '../cast/places';
import { Stage } from '../cast/Stage';
import { ProgressBar } from '../components/bits';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { Star } from '../components/Star';
import { useApp } from '../context';
import { playSound } from '../sound';
import { useAwake } from '../useAwake';
import { useLive } from '../useService';
import { lemmaLabel } from '../../content/spoken';

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

type Said = Extract<Beat, { say: unknown }>;

/** What someone hears now, large enough to read from across the kitchen. */
function Now({ track, beat, said, answered }: { track: Track; beat: Beat | undefined; /** The last thing that was said: it stays on the screen in the silence after it. */ said: Said | undefined; answered: boolean }) {
  const speaking = useSpeaking();
  const line = said?.line;
  const cast = useMemo(() => {
    if (track.kind !== 'talk') return [];
    if (track.story) return stageAt(track.story, line ?? -1);
    const { speakers, lines } = track.talk;
    const spots = speakers.length === 2 ? [180, 460] : [120, 320, 520];
    return stageAt({ start: Object.fromEntries(speakers.map((s, i) => [s.name, { x: spots[i]!, ...(byPhone(track.unit!) && { hold: 'phone' as const }) }])), lines }, line ?? -1);
  }, [track, line]);

  if (track.kind === 'talk') {
    const l = line === undefined ? undefined : track.talk.lines[line];
    return (
      <div className="stack hear-talk">
        <h2 lang="nl">{track.talk.title}</h2>
        <Stage place={track.story?.place ?? placeOfUnit(track.unit!)} rain={track.story?.rain} cast={cast} voices={Object.fromEntries(track.talk.speakers.map((s) => [s.name, s.voice]))} line={speaking} label={track.talk.setting} />
        {l ? (
          <div className="hear-line">
            <p className="nl" lang="nl">
              {l.nl}
            </p>
            <p className="muted">{said?.say === 'en' ? l.en : '\u00a0'}</p>
          </div>
        ) : (
          <p className="muted hear-line">{track.talk.setting}</p>
        )}
      </div>
    );
  }
  const { l, ask } = track;
  const why = beat && 'pause' in beat ? beat.why : undefined;
  const nl = ask === 'nl' || answered;
  const en = ask === 'en' || answered;
  return (
    <div className="stack hear-word">
      <span className="hear-pic">{en && <Pic l={l} size="l" />}</span>
      <p className={`headword${lemmaLabel(l).length > 18 ? ' long' : ''}`}>{nl ? <Lemma l={l} /> : l.en}</p>
      <p className="big">{nl && en ? l.en : '\u00a0'}</p>
      <p className="nl" lang="nl">
        {ask === 'nl' && answered ? l.example.nl : '\u00a0'}
      </p>
      <p className="hear-cue" role="status">
        {why === 'repeat' ? 'Say it after me' : why === 'think' ? (ask === 'en' ? 'Say it in Dutch' : 'What does it mean?') : '\u00a0'}
      </p>
      <Star id={track.id} label={lemmaLabel(l)} />
    </div>
  );
}

/** Luister mee: words and conversations for the ears, without reading or pressing anything. */
export function ListenAlong() {
  const { adapters, learning, profileId, go } = useApp();
  const tts = adapters.tts;
  const tonight = useLive(() => learning.tonight(profileId), [profileId]);
  const [minutes, setMinutes] = useState(10);
  const [english, setEnglish] = useState(true);
  const [slow, setSlow] = useState(false);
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
        else if (b.say === 'en') await sayEnglish(b.text, signal);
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

  const begin = () => {
    if (!tonight) return;
    setProblem(null);
    setOver(null);
    total.current = 0;
    both.current = english && canSayEnglish();
    const made = makeTape({ units: learning.units, st: tonight.st, cards: tonight.cards, dayStart: tonight.dayStart, minutes, english: both.current, seed: String(Date.now()) });
    setTape(made);
    void play(made, 0);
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

  const on = tape !== null && !over;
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
          <button type="button" className="big" onClick={begin}>
            {minutes} more minutes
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
        <h1>
          <span lang="nl">Luister mee</span>
        </h1>
        <p className="lead">Dutch for your ears, while you cook, walk or sit on the train. Press start once and put your phone down.</p>
        <ol className="ride">
          <li>
            <strong>Your own words</strong>
            <span>With a moment to think, and one to say them aloud</span>
          </li>
          <li>
            <strong>A conversation</strong>
            <span>First in Dutch, then line by line{english && ' with the English'}</span>
          </li>
          <li>
            <strong>The words once more</strong>
            <span>{english ? 'Now from English to Dutch' : 'And new ones'}</span>
          </li>
        </ol>
        <div className="row" role="group" aria-label="How long">
          {LISTEN_MINUTES.map((m) => (
            <button key={m} type="button" className="chip" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
              {m} min
            </button>
          ))}
        </div>
        <div className="row" role="group" aria-label="What you hear">
          <button type="button" className="chip" aria-pressed={english} onClick={() => setEnglish(!english)}>
            English too
          </button>
          <button type="button" className="chip" aria-pressed={slow} onClick={() => setSlow(!slow)}>
            Slow
          </button>
        </div>
        <div>
          <button type="button" className="primary big" onClick={begin}>
            Start listening
          </button>
        </div>
        <p className="small muted">Samen keeps your screen on while it talks, because a locked phone goes silent.</p>
      </section>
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
          <Now key={at} track={tape[at]!} beat={beat} said={said} answered={answered} />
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

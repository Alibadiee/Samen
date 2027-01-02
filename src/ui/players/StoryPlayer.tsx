import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storyLines, type Story } from '../../content/stories';
import { splitWords } from '../../learn/glossary';
import { stageAt } from '../cast/act';
import { mime, useSpeaking } from '../cast/live';
import { Stage } from '../cast/Stage';
import { Listen, PersianNote, ProgressBar } from '../components/bits';
import { Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { useApp } from '../context';
import { playSound } from '../sound';
import { markWatched } from '../watched';
import { linesOf, Questions } from './ContentViews';
import { RolePart } from './RolePart';

const XP = 5;
export const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), resolve()), { once: true });
  });

/** What is being said, with the word that sounds now marked. A tail points at the speaker. */
export function Bubble({ text, en, speaker, x }: { text: string; en?: string; speaker: string; x: number }) {
  const speaking = useSpeaking();
  const box = useRef<HTMLDivElement>(null);
  const line = speaking?.text === text && speaking.speaker === speaker ? speaking : null;
  useEffect(() => {
    const el = box.current;
    if (!line || !el || typeof requestAnimationFrame === 'undefined') return;
    const ends: number[] = [];
    for (const p of splitWords(text)) ends.push((ends.at(-1) ?? 0) + p.text.length);
    let id = 0;
    let was = -1;
    const step = () => {
      const at = line.probe().at;
      const i = ends.findIndex((e) => at < e);
      if (i !== was && i >= 0) {
        const word = el.querySelector(`[data-i="${i}"]`);
        // Between two words the last one stays marked.
        if (word) {
          el.querySelector('.sounds')?.classList.remove('sounds');
          word.classList.add('sounds');
        }
        was = i;
      }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(id);
      el.querySelector('.sounds')?.classList.remove('sounds');
    };
  }, [line, text]);
  return (
    <div className="says" ref={box} style={{ '--tail': `${(x / 640) * 100}%` } as React.CSSProperties}>
      <span className="who">{speaker}</span>
      <p className="nl">
        <Dutch text={text} />
      </p>
      {en && <p className="en muted">{en}</p>}
    </div>
  );
}

/**
 * Plays a little story: the characters act it out line by line, with the voice, their mouths and the marked word together.
 * Then a few questions, and the two sentences worth keeping. Without a Dutch voice they act it out at reading speed.
 */
export function StoryPlayer({ story, onClose, onDone, doneLabel = 'All stories' }: { story: Story; onClose: () => void; onDone: () => void; doneLabel?: string }) {
  const { adapters, learning, profileId } = useApp();
  const tts = adapters.tts;
  const [part, setPart] = useState<'watch' | 'questions' | 'end' | 'act'>('watch');
  const [at, setAt] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(false);
  const [slow, setSlow] = useState(false);
  const [showEn, setShowEn] = useState(false);
  const [mute, setMute] = useState(false);
  const speaking = useSpeaking();
  const voices = useMemo(() => Object.fromEntries(story.speakers.map((s) => [s.name, s.voice])), [story]);
  const cast = useMemo(() => stageAt(story, at), [story, at]);
  const line = story.lines[at];

  useEffect(() => void tts.prepare?.(storyLines(story)), [tts, story]);

  const run = useRef<AbortController>(undefined);
  const stop = useCallback(() => {
    run.current?.abort();
    tts.stop();
    setPlaying(false);
  }, [tts]);
  useEffect(
    () => () => {
      run.current?.abort();
      tts.stop();
    },
    [tts],
  );

  const speed = useRef(1);
  const playFrom = async (from: number) => {
    run.current?.abort();
    tts.stop();
    const { signal } = (run.current = new AbortController());
    setPlaying(true);
    for (let i = from; i < story.lines.length; i++) {
      const l = story.lines[i]!;
      setAt(i);
      if (l.sound) playSound(l.sound);
      // A moment for people to turn, walk or grab something before they speak.
      await wait(l.sound ? 600 : 250, signal);
      if (signal.aborted) return;
      let silent = tts.name === 'silent';
      if (!silent) {
        try {
          // Some browsers never say that a line has ended.
          await Promise.race([tts.speak(l.nl, { voice: voices[l.speaker], speaker: l.speaker, rate: speed.current }), wait(5000 + (l.nl.length * 200) / speed.current, signal)]);
        } catch {
          silent = true;
          if (!signal.aborted) setMute(true);
        }
      }
      if (signal.aborted) return;
      if (silent) await mime(l.nl, l.speaker, speed.current, signal);
      if (signal.aborted) return;
      await wait(450, signal);
      if (signal.aborted) return;
    }
    setPlaying(false);
    setSeen(true);
  };

  const last = story.lines.length - 1;
  const toggle = () => (playing ? stop() : void playFrom(at < 0 || (seen && at === last) ? 0 : at));
  const move = (d: number) => {
    const to = Math.min(last, Math.max(0, at + d));
    if (at === last && d > 0) return setSeen(true);
    void playFrom(to);
  };
  const setSpeed = () => {
    speed.current = slow ? 1 : 0.75;
    setSlow(!slow);
    if (playing) void playFrom(at);
  };

  useEffect(() => {
    if (part !== 'watch') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === 'ArrowRight') move(1);
      else if (e.key === 'ArrowLeft') move(-1);
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) toggle();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const paid = useRef(false);
  const finish = () => {
    markWatched(profileId, story.id);
    if (!paid.current) void learning.awardXp(profileId, XP, 'Story');
    paid.current = true;
    playSound('done');
    setPart('end');
  };

  const top = (
    <div className="runner-top">
      <button type="button" onClick={() => (stop(), onClose())}>
        Stop
      </button>
      <ProgressBar value={part === 'watch' ? (at + 1) / (story.lines.length + story.questions.length) : part === 'questions' ? 0.85 : 1} label="Story" />
    </div>
  );

  if (part === 'questions')
    return (
      <section className="stack runner">
        {top}
        <div className="card play">
          <Questions questions={story.questions} where={(q) => linesOf(story.lines.map((l) => ({ nl: l.nl, en: l.en, speaker: l.speaker, voice: story.speakers.find((x) => x.name === l.speaker)?.voice })), q.from)} aloud onDone={finish} />
        </div>
      </section>
    );
  if (part === 'act')
    return (
      <section className="stack runner">
        {top}
        <RolePart d={story} onDone={() => setPart('end')} />
      </section>
    );
  if (part === 'end')
    return (
      <section className="stack runner">
        {top}
        <div className="card play">
          <div className="play-body stack">
            <Stage place={story.place} rain={story.rain} cast={stageAt(story, last).map((a) => ({ ...a, look: 0, mood: 'happy' as const, pose: a.hold ? a.pose : ('wave' as const) }))} voices={voices} label="Everyone waves" />
            <h1>Leuk gedaan!</h1>
            <h2>Say this yourself</h2>
            <ul className="examples">
              {story.tips.map((t) => (
                <li key={t.nl}>
                  <Listen text={t.nl} />
                  <span>
                    <Dutch className="example" text={t.nl} />
                    <br />
                    <span className="muted">{t.en}</span>
                    <PersianNote text={t.fa} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <Dock
            actions={
              <>
                <button type="button" className="ghost" onClick={() => (setPart('watch'), setSeen(false), void playFrom(0))}>
                  Watch again
                </button>
                <button type="button" onClick={() => setPart('act')}>
                  Act it out
                </button>
                <button type="button" className="primary" autoFocus onClick={onDone}>
                  {doneLabel}
                </button>
              </>
            }
          />
        </div>
      </section>
    );

  return (
    <section className="stack runner">
      {top}
      <div className="card play">
        <div className="play-body stack story">
          <div className="between">
            <h1>
              <Dutch text={story.title} /> <span className="muted small">{story.titleEn}</span>
            </h1>
            <div className="row">
              <button type="button" className="chip" aria-pressed={slow} onClick={setSpeed}>
                Slow
              </button>
              <button type="button" className="chip" aria-pressed={showEn} onClick={() => setShowEn(!showEn)}>
                English
              </button>
            </div>
          </div>
          <Stage place={story.place} rain={story.rain} cast={cast} voices={voices} line={speaking} label={story.setting} />
          {/* A tapped word is spoken too, so the story waits. */}
          <div onClickCapture={(e) => (e.target as Element).closest('[data-i]') && stop()}>
            {line ? <Bubble key={at} text={line.nl} speaker={line.speaker} x={cast.find((a) => a.name === line.speaker)?.x ?? 320} {...(showEn && { en: line.en })} /> : <p className="story-intro">{story.setting}</p>}
          </div>
          {mute && <p className="small muted">This device has no Dutch voice, so read along. Microsoft Edge has good ones.</p>}
        </div>
        <Dock
          actions={
            seen ? (
              <>
                <button type="button" onClick={() => (setSeen(false), void playFrom(0))}>
                  Watch again
                </button>
                <button type="button" className="primary" autoFocus onClick={() => (stop(), setPart('questions'))}>
                  Answer questions
                </button>
              </>
            ) : (
              <>
                {at >= 0 && (
                  <>
                    <button type="button" aria-label="Line before" disabled={at === 0} onClick={() => move(-1)}>
                      ‹
                    </button>
                    <button type="button" aria-label="Next line" onClick={() => move(1)}>
                      ›
                    </button>
                  </>
                )}
                <button type="button" className="primary" autoFocus onClick={toggle}>
                  {playing ? 'Pause' : at < 0 ? 'Play the story' : 'Play'}
                </button>
              </>
            )
          }
        />
      </div>
    </section>
  );
}

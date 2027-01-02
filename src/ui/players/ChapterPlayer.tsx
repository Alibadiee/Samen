import { useEffect, useMemo, useRef, useState } from 'react';
import { BOOK_NAMES, chapterLines, CHAPTERS, NARRATOR, type Chapter } from '../../content/book';
import { BOOK_UNIT } from '../../learn/chapters';
import type { Placed } from '../cast/act';
import { Stage } from '../cast/Stage';
import { Listen, ProgressBar } from '../components/bits';
import { Dock } from '../components/Dock';
import { Dutch, LocalWords } from '../components/Dutch';
import { SpeechInput } from '../components/SpeechInput';
import { useApp } from '../context';
import { playSound } from '../sound';
import { useAwake } from '../useAwake';
import { linesOf, Questions } from './ContentViews';
import { wait } from './StoryPlayer';

const XP = 10;
const NAMES = BOOK_NAMES.map((nl) => ({ nl, en: 'a name' }));

/** Everyone in the picture looks at the one beside them. */
export const chapterCast = (c: Chapter): Placed[] => c.cast.map((a, i) => ({ ...a, mood: a.mood ?? 'neutral', look: c.cast.length === 1 ? 0 : i < c.cast.length / 2 ? 1 : -1 }));
/** Women have the voice, and with it the figure, of a woman. */
const WOMEN = ['Negar', 'Marieke', 'Karin', 'Johanna', 'Johanna-toen', 'Eva'];
export const chapterVoices = (c: Chapter) => Object.fromEntries(c.cast.map((a): [string, 'female' | 'male'] => [a.name, WOMEN.includes(a.name) ? 'female' : 'male']));

/** One chapter of the book: read it, have it read to you with the sentence marked, or both. Then a few questions, and tell it again. */
export function ChapterPlayer({ chapter: c, inEvening = false, onClose, onDone }: { chapter: Chapter; inEvening?: boolean; onClose: () => void; onDone: (xp: number) => void }) {
  const { adapters, learning, profileId, go } = useApp();
  const tts = adapters.tts;
  const number = CHAPTERS.indexOf(c) + 1;
  const [start] = useState(() => Date.now());
  const [part, setPart] = useState<'read' | 'questions' | 'end'>('read');
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [english, setEnglish] = useState(false);
  const [problem, setProblem] = useState(false);
  const [told, setTold] = useState('');
  const sentences = useMemo(() => c.text.flat(), [c]);
  const words = useMemo(() => [...c.words, ...NAMES], [c]);
  const box = useRef<HTMLElement>(null);
  const run = useRef<AbortController>(undefined);
  useAwake(playing);

  useEffect(() => void tts.prepare?.(chapterLines(c)), [tts, c]);
  useEffect(
    () => () => {
      run.current?.abort();
      tts.stop();
    },
    [tts],
  );
  const stop = () => {
    run.current?.abort();
    tts.stop();
    setPlaying(false);
  };
  const readFrom = async (from: number, rate: number) => {
    run.current?.abort();
    tts.stop();
    const { signal } = (run.current = new AbortController());
    setPlaying(true);
    for (let i = from; i < sentences.length; i++) {
      setAt(i);
      box.current?.querySelector(`[data-s="${i}"]`)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
      const { nl } = sentences[i]!;
      try {
        // Some browsers never say that a line has ended.
        await Promise.race([tts.speak(nl, { ...NARRATOR, rate }), wait(5000 + (nl.length * 200) / rate, signal)]);
      } catch {
        if (signal.aborted) return;
        setProblem(true);
        break;
      }
      await wait(350, signal);
      if (signal.aborted) return;
    }
    setPlaying(false);
    setAt(null);
  };
  const rate = (s: boolean) => (s ? 0.75 : 0.95);

  const paid = useRef(false);
  const finish = async (score: number) => {
    setPart('end');
    playSound('done');
    await learning.attempt(profileId, { unitId: BOOK_UNIT, exercise: { id: c.id, skill: 'reading', tags: [] }, score, errorTags: [], durationMs: Date.now() - start, evaluator: 'exact' });
    if (!paid.current && !inEvening) await learning.awardXp(profileId, XP, 'Chapter');
    paid.current = true;
  };

  const top = !inEvening && (
    <div className="runner-top">
      <button type="button" onClick={() => (stop(), onClose())}>
        Stop
      </button>
      <ProgressBar value={number / CHAPTERS.length} label="The book" />
      <span className="count small muted">
        {number} of {CHAPTERS.length}
      </span>
    </div>
  );
  // Counted through, so that reading aloud can point at a sentence.
  const first = c.text.map((_, k) => c.text.slice(0, k).reduce((n, p) => n + p.length, 0));
  const text = (
    <LocalWords value={words}>
      <article className={`paper chapter${playing ? ' following' : ''}`} ref={box} onClickCapture={(e) => playing && (e.target as Element).closest('[data-i]') && stop()}>
        {c.text.map((p, k) => (
          <div key={k}>
            <p>
              {p.map((s, j) => (
                <span key={j} data-s={first[k]! + j} className={at === first[k]! + j ? 'now' : undefined}>
                  <Dutch text={s.nl} />{' '}
                </span>
              ))}
            </p>
            {english && <p className="en muted">{p.map((s) => s.en).join(' ')}</p>}
          </div>
        ))}
      </article>
    </LocalWords>
  );

  if (part === 'questions')
    return (
      <>
        {top}
        <div className="card play">
          <details className="reread">
            <summary>Read the chapter again</summary>
            {text}
          </details>
          <Questions questions={c.questions} where={(q) => linesOf(c.text.flat().map((s) => ({ ...s, ...NARRATOR })), q.from)} aloud onDone={(s) => void finish(s)} />
        </div>
      </>
    );
  const coming = CHAPTERS[number];
  if (part === 'end')
    return (
      <>
        {top}
        <div className="card play">
          <div className="play-body stack">
            <h1>{coming ? `Chapter ${number} is done` : 'You read a whole book in Dutch!'}</h1>
            <div className="stack retell">
              <h2>Now you tell it</h2>
              <p>
                Say in two or three sentences what happened, as if someone missed this chapter. Mistakes don’t matter. You can begin with <strong lang="nl">{number === 1 ? 'Negar wil …' : 'In dit hoofdstuk …'}</strong>
              </p>
              <SpeechInput onResult={(r) => setTold(r.text)} />
              {told && (
                <p>
                  Heard: <em lang="nl">{told}</em>
                </p>
              )}
            </div>
            {c.words.length > 0 && (
              <details>
                <summary>Words of this chapter</summary>
                <ul className="chapter-words">
                  {c.words.map((w) => (
                    <li key={w.nl}>
                      <Listen text={w.nl} /> <strong lang="nl">{w.nl}</strong> <span className="muted">{w.en}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {coming && (
              <p className="coming">
                <span className="muted small">Next time</span>
                <strong lang="nl">{coming.title}</strong>
              </p>
            )}
          </div>
          <Dock
            actions={
              <>
                {!inEvening && (
                  <button type="button" {...(!coming && { className: 'primary' })} onClick={() => onDone(XP)}>
                    To the book
                  </button>
                )}
                {(inEvening || coming) && (
                  <button type="button" className="primary" autoFocus onClick={() => (inEvening ? onDone(XP) : go({ name: 'book', id: coming!.id }))}>
                    {inEvening ? 'Carry on' : 'Next chapter'}
                  </button>
                )}
              </>
            }
          />
        </div>
      </>
    );
  return (
    <>
      {top}
      <div className="card play">
        <div className="play-body stack book-page">
          <div className="between">
            <h1>
              <span className="muted small">Chapter {number}</span>
              <span lang="nl">{c.title}</span>
            </h1>
            <div className="row">
              <button
                type="button"
                className="chip"
                aria-pressed={slow}
                onClick={() => {
                  setSlow(!slow);
                  if (playing) void readFrom(at ?? 0, rate(!slow));
                }}
              >
                Slow
              </button>
              <button type="button" className="chip" aria-pressed={english} onClick={() => setEnglish(!english)}>
                English
              </button>
            </div>
          </div>
          <Stage place={c.place} cast={chapterCast(c)} voices={chapterVoices(c)} label={c.titleEn} />
          {problem ? <p className="small muted">This device has no Dutch voice, so read it yourself. Microsoft Edge has good ones.</p> : <p className="small muted">Read it, or let it be read to you. Tap any word to see what it means.</p>}
          {text}
        </div>
        <Dock
          actions={
            <>
              {inEvening && (
                <button type="button" className="ghost" onClick={() => (stop(), onClose())}>
                  Not now
                </button>
              )}
              <button type="button" onClick={() => (playing ? stop() : void readFrom(at ?? 0, rate(slow)))}>
                {playing ? 'Pause' : at ? 'Read on to me' : 'Read it to me'}
              </button>
              <button type="button" className="primary" onClick={() => (stop(), setAt(null), setPart('questions'), globalThis.scrollTo?.({ top: 0 }))}>
                Answer questions
              </button>
            </>
          }
        />
      </div>
    </>
  );
}

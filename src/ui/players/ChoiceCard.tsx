import { useEffect, useRef, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import type { Choice } from '../../learn/forms';
import { Continue, Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { Listen, Speak } from '../components/bits';
import { Star } from '../components/Star';
import { playSound } from '../sound';
import { countAnswer, inRow, restoreRow } from '../streak';

/** Longer than this and it did not come by itself. */
const SLOW_MS = 15_000;

const ASKS: Record<Choice['form'], string> = { meaning: 'What does it mean?', listen: 'Listen. What does it mean?', gap: 'Which word is missing?' };

/** A review in which the answer is picked: by eye, by ear or in a sentence. One tap answers, and the word itself is shown again after it. */
export function ChoiceCard({ id, lexeme: l, choice, onRated }: { /** Card id without a direction, for the star. */ id: string; lexeme: LexemeEntry; choice: Choice; onRated: (g: 1 | 2 | 3 | 4, ms: number) => void }) {
  const { form, options, right, sentence } = choice;
  const [start] = useState(() => Date.now());
  /** The option that was picked; -1 for "I don't know". */
  const [picked, setPicked] = useState<number | null>(null);
  const [ms, setMs] = useState(0);
  const [row, setRow] = useState({ before: 0, now: 0 });
  const done = picked !== null;
  const ok = picked === right;
  const rated = useRef(false);
  const rate = (g: 1 | 2 | 3) => {
    if (rated.current) return;
    rated.current = true;
    onRated(g, ms);
  };
  const pick = (i: number) => {
    if (done) return;
    const good = i === right;
    playSound(good ? 'right' : 'wrong');
    const before = inRow();
    setRow({ before, now: countAnswer(good) });
    setMs(Date.now() - start);
    setPicked(i);
  };
  useEffect(() => {
    if (done) return;
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= options.length && !e.ctrlKey && !e.metaKey && !e.altKey) pick(n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="card play">
      <div className="play-body stack word review">
        <div className="corner">
          <Star id={id} label={done || form === 'meaning' ? lemmaLabel(l) : 'this word'} />
        </div>
        <h2>{ASKS[form]}</h2>
        {form === 'meaning' && (
          <>
            <p className={`headword${lemmaLabel(l).length > 18 ? ' long' : ''}`}>
              <Lemma l={l} />
            </p>
            <Speak text={lemmaLabel(l)} autoPlay />
          </>
        )}
        {form === 'listen' && <Speak big text={lemmaLabel(l)} autoPlay showTextOnFail />}
        {sentence && (
          <>
            <p className="nl" lang="nl">
              {sentence.before}
              <span className={`blank${done ? ' filled' : ''}`}>{done ? l.lemma : <span className="sr-only">missing word</span>}</span>
              {sentence.after}
            </p>
            <p className="muted">{sentence.en}</p>
          </>
        )}
        <div className="options numbered two" role="radiogroup" aria-label={ASKS[form]}>
          {options.map((o, i) => (
            <button type="button" role="radio" key={o.id} className={`option ${done ? (i === right ? 'good' : picked === i ? 'bad' : '') : ''}`} aria-checked={picked === i} disabled={done} onClick={() => pick(i)}>
              {form === 'gap' ? <span lang="nl">{o.lemma}</span> : o.en}
            </button>
          ))}
        </div>
      </div>
      {!done ? (
        <Dock
          actions={
            <button type="button" className="ghost" onClick={() => pick(-1)}>
              I don’t know
            </button>
          }
        />
      ) : (
        <Dock
          coach={{ seed: l.id, row: row.now }}
          tone={ok ? 'good' : 'bad'}
          title={ok ? 'Goed zo!' : picked < 0 ? 'Now you know.' : 'Not quite.'}
          actions={
            <>
              {!ok && picked >= 0 && (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    restoreRow(row.before);
                    rate(3);
                  }}
                >
                  I was right
                </button>
              )}
              <Continue auto={ok} onPress={() => rate(!ok ? 1 : ms > SLOW_MS ? 2 : 3)} />
            </>
          }
        >
          <div className="answer-word">
            <Pic l={l} />
            <p>
              <strong className="card-nl">
                <Lemma l={l} />
              </strong>{' '}
              {l.en}
            </p>
            <Listen text={sentence?.nl ?? lemmaLabel(l)} />
          </div>
          {!ok && !sentence && (
            <p>
              <Dutch text={l.example.nl} />
            </p>
          )}
        </Dock>
      )}
    </div>
  );
}

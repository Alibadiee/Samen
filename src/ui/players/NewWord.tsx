import { useEffect, useMemo, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import { Speak } from '../components/bits';
import { Dock } from '../components/Dock';
import { Lemma } from '../components/Lemma';
import { playSound } from '../sound';
import { WordDetails } from './WordCard';

/** First meeting with a word: see it, hear it, read an example. */
export function MeetWord({ lexeme: l, onDone }: { lexeme: LexemeEntry; onDone: () => void }) {
  return (
    <div className="card play">
      <div className="play-body stack word">
        <span className="badge accent">New word</span>
        <p className="headword">
          <Lemma l={l} />
        </p>
        <p className="big">{l.en}</p>
        <Speak text={lemmaLabel(l)} autoPlay />
        <WordDetails l={l} />
      </div>
      <Dock
        actions={
          <button type="button" className="primary" autoFocus onClick={onDone}>
            Got it
          </button>
        }
      />
    </div>
  );
}

/** The meaning among four: words of the same kind from the same unit, so it cannot be guessed from the form. */
export function meaningsFor(l: LexemeEntry, unit: readonly LexemeEntry[]): string[] {
  const others = [...unit.filter((x) => x.pos === l.pos), ...unit.filter((x) => x.pos !== l.pos)].map((x) => x.en).filter((en) => en !== l.en);
  const at = unit.indexOf(l);
  // The same ones each time for a word, but different from word to word.
  const near = [...new Set(others)].map((en, i, all) => ({ en, k: (i - at + all.length * 2) % Math.min(all.length, 8) + (i >= 8 ? 8 : 0) })).sort((a, b) => a.k - b.k);
  const picked = near.slice(0, 3).map((x) => x.en);
  picked.splice((at * 7 + l.id.length) % 4, 0, l.en);
  return picked;
}

export function ChooseMeaning({ lexeme: l, unit, onRated }: { lexeme: LexemeEntry; unit: readonly LexemeEntry[]; onRated: (g: 1 | 3, ms: number) => void }) {
  const [start] = useState(() => Date.now());
  const options = useMemo(() => meaningsFor(l, unit), [l, unit]);
  const [picked, setPicked] = useState<number | null>(null);
  const right = options.indexOf(l.en);
  const pick = (i: number) => {
    if (picked !== null) return;
    playSound(i === right ? 'right' : 'wrong');
    setPicked(i);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= options.length) pick(n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const ok = picked === right;
  return (
    <div className="card play">
      <div className="play-body stack word">
        <h2>What does it mean?</h2>
        <p className="headword">
          <Lemma l={l} />
        </p>
        <Speak text={lemmaLabel(l)} autoPlay />
        <div className="options numbered">
          {options.map((o, i) => (
            <button type="button" key={o} className={`option ${picked === null ? '' : i === right ? 'good' : i === picked ? 'bad' : ''}`} disabled={picked !== null} onClick={() => pick(i)}>
              {o}
            </button>
          ))}
        </div>
      </div>
      {picked !== null && (
        <Dock
          tone={ok ? 'good' : 'bad'}
          title={ok ? 'Goed zo!' : 'Not quite.'}
          actions={
            <button type="button" className="primary" autoFocus onClick={() => onRated(ok ? 3 : 1, Date.now() - start)}>
              Continue
            </button>
          }
        >
          {!ok && (
            <p>
              <Lemma l={l} />: <strong>{l.en}</strong>
            </p>
          )}
        </Dock>
      )}
    </div>
  );
}

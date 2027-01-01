import { useEffect, useRef, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import { seededShuffle } from '../../learn/coop';
import { Dock } from '../components/Dock';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { useApp } from '../context';
import { playSound } from '../sound';

type Side = 'nl' | 'en';

/** One board of Dutch words and their meanings. Words with the same meaning must not be on one board. */
export function MatchBoard({ title, words, onPair, onDone }: { title: string; words: LexemeEntry[]; /** Two cards were put together, rightly or not. */ onPair?: (ok: boolean) => void; /** A moment after the last pair. */ onDone: () => void }) {
  const { adapters } = useApp();
  const [board] = useState(() => {
    const seed = crypto.randomUUID();
    return { nl: seededShuffle(words, `${seed}nl`), en: seededShuffle(words, `${seed}en`) };
  });
  const [picked, setPicked] = useState<{ side: Side; id: string } | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [clash, setClash] = useState<[string, string] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const idOf = (w: LexemeEntry) => `${w.id}|${w.en}`;

  const pick = (side: Side, w: LexemeEntry) => {
    const id = idOf(w);
    if (clash || found.includes(id)) return;
    if (side === 'nl') void adapters.tts.speak(lemmaLabel(w)).catch(() => {});
    if (!picked || picked.side === side) return setPicked({ side, id });
    setPicked(null);
    const ok = picked.id === id;
    onPair?.(ok);
    if (!ok) {
      playSound('wrong');
      setClash(side === 'nl' ? [id, picked.id] : [picked.id, id]);
      timer.current = setTimeout(() => setClash(null), 600);
      return;
    }
    playSound('match');
    setFound([...found, id]);
    if (found.length + 1 === words.length) timer.current = setTimeout(onDone, 500);
  };

  const column = (side: Side) => (
    <div className="match-col" role="group" aria-label={side === 'nl' ? 'Dutch' : 'English'}>
      {board[side].map((w) => {
        const id = idOf(w);
        const done = found.includes(id);
        const bad = clash?.[side === 'nl' ? 0 : 1] === id;
        return (
          <button type="button" key={id} className={`option${done ? ' good gone' : ''}${bad ? ' bad' : ''}`} disabled={done} aria-pressed={picked?.side === side && picked.id === id} onClick={() => pick(side, w)}>
            {side === 'nl' ? (
              <Lemma l={w} />
            ) : (
              <>
                <Pic l={w} />
                <span>{w.en}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
  return (
    <div className="card play">
      <div className="play-body stack">
        <h2>{title}</h2>
        <div className="match">
          {column('nl')}
          {column('en')}
        </div>
      </div>
      <Dock actions={<span className="small muted">Pick a Dutch word, then its meaning.</span>} />
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { lemmaLabel } from '../../content/spoken';
import { seededShuffle } from '../../learn/coop';
import { Dock } from '../components/Dock';
import { Lemma } from '../components/Lemma';
import { Pic } from '../components/Pic';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { playSound } from '../sound';

const PAIRS = 5;
type Side = 'nl' | 'en';

/** Match Dutch words with their meaning, five pairs at a time. Quick practice: it earns a little XP and does not move reviews. */
export function MatchGame({ words, onDone }: { words: LexemeEntry[]; onDone: () => void }) {
  const { adapters, learning, profileId } = useApp();
  const [seed] = useState(() => crypto.randomUUID());
  const rounds = useMemo(() => {
    // Two words with the same meaning on one board could not be told apart.
    const seen = new Set<string>();
    const unique = words.filter((w) => !seen.has(w.en) && seen.add(w.en));
    return Array.from({ length: Math.floor(unique.length / PAIRS) }, (_, r) => {
      const part = unique.slice(r * PAIRS, (r + 1) * PAIRS);
      return { nl: seededShuffle(part, `${seed}nl${r}`), en: seededShuffle(part, `${seed}en${r}`) };
    });
  }, [words, seed]);
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<{ side: Side; id: string } | null>(null);
  const [found, setFound] = useState<string[]>([]);
  const [clash, setClash] = useState<[string, string] | null>(null);
  const [slips, setSlips] = useState(0);
  const [finished, setFinished] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const paid = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (finished) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [finished]);

  const idOf = (w: LexemeEntry) => `${w.id}|${w.en}`;
  const total = rounds.length * PAIRS;

  const pick = (side: Side, w: LexemeEntry) => {
    const id = idOf(w);
    if (clash || found.includes(id)) return;
    if (side === 'nl') void adapters.tts.speak(lemmaLabel(w)).catch(() => {});
    if (!picked || picked.side === side) return setPicked({ side, id });
    setPicked(null);
    if (picked.id !== id) {
      setSlips(slips + 1);
      playSound('wrong');
      setClash(side === 'nl' ? [id, picked.id] : [picked.id, id]);
      timer.current = setTimeout(() => setClash(null), 600);
      return;
    }
    const all = [...found, id];
    setFound(all);
    playSound('match');
    if (all.length === total) {
      setFinished(true);
      playSound('done');
      if (!paid.current) {
        paid.current = true;
        void learning.awardXp(profileId, 5, 'Word match');
      }
    } else if (all.length % PAIRS === 0) timer.current = setTimeout(() => setRound((r) => r + 1), 500);
  };

  if (finished) {
    return (
      <section className="center stack">
        <h1>All matched</h1>
        <div className="finish-facts">
          <div>
            <strong>{seconds}s</strong>
            <span>for {total} words</span>
          </div>
          <div>
            <strong>{slips}</strong>
            <span>{slips === 1 ? 'slip' : 'slips'}</span>
          </div>
          <div>
            <strong>+5</strong>
            <span>XP</span>
          </div>
        </div>
        <button type="button" className="primary big" autoFocus onClick={onDone}>
          Back to your words
        </button>
      </section>
    );
  }

  const board = rounds[round]!;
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
    <section className="runner stack">
      <div className="runner-top">
        <button type="button" onClick={onDone}>
          Stop
        </button>
        <ProgressBar value={found.length / total} label="Words matched" />
        <span className="count small muted">
          {found.length} of {total}
        </span>
      </div>
      <div className="step">
        <div className="card play">
          <div className="play-body stack">
            <h2>Match the words</h2>
            <div className="match">
              {column('nl')}
              {column('en')}
            </div>
          </div>
          <Dock actions={<span className="small muted">Pick a Dutch word, then its meaning.</span>} />
        </div>
      </div>
    </section>
  );
}

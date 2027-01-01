import { useEffect, useMemo, useRef, useState } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { playSound } from '../sound';
import { MatchBoard } from './MatchBoard';

const PAIRS = 5;

/** Match Dutch words with their meaning, five pairs at a time. Quick practice: it earns a little XP and does not move reviews. */
export function MatchGame({ words, onDone }: { words: LexemeEntry[]; onDone: () => void }) {
  const { learning, profileId } = useApp();
  const rounds = useMemo(() => {
    // Two words with the same meaning on one board could not be told apart.
    const seen = new Set<string>();
    const unique = words.filter((w) => !seen.has(w.en) && seen.add(w.en));
    return Array.from({ length: Math.floor(unique.length / PAIRS) }, (_, r) => unique.slice(r * PAIRS, (r + 1) * PAIRS));
  }, [words]);
  const [round, setRound] = useState(0);
  const [found, setFound] = useState(0);
  const [slips, setSlips] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const total = rounds.length * PAIRS;
  const finished = found === total;
  useEffect(() => {
    if (finished) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [finished]);
  const paid = useRef(false);
  const onPair = (ok: boolean) => {
    if (!ok) return setSlips((n) => n + 1);
    setFound(found + 1);
    if (found + 1 < total || paid.current) return;
    paid.current = true;
    playSound('done');
    void learning.awardXp(profileId, 5, 'Word match');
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

  return (
    <section className="runner stack">
      <div className="runner-top">
        <button type="button" onClick={onDone}>
          Stop
        </button>
        <ProgressBar value={found / total} label="Words matched" />
        <span className="count small muted">
          {found} of {total}
        </span>
      </div>
      <div className="step">
        <MatchBoard key={round} title="Match the words" words={rounds[round]!} onPair={onPair} onDone={() => setRound(round + 1)} />
      </div>
    </section>
  );
}

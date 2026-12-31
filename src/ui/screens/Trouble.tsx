import { useState } from 'react';
import { lexemeForCard } from '../../learn/planner';
import { useApp } from '../context';
import { useLive } from '../useService';
import { WordCard } from '../players/WordCard';

/** Words forgotten six times or more. Practised here outside the normal queue. */
export function Trouble() {
  const { learning, profileId, go } = useApp();
  const [i, setI] = useState(0);
  const leeches = useLive(async (s) => {
    const st = await s.profileState(profileId);
    return [...learning.cards(st).values()].filter((c) => c.isLeech).map((c) => c.cardId).sort();
  }, [profileId]);
  if (!leeches) return null;
  if (!leeches.length || i >= leeches.length) {
    return (
      <section className="card stack">
        <h1>Trouble words</h1>
        <p>{leeches.length ? 'Done for now. These words come back in normal reviews once you know them again.' : 'No trouble words right now.'}</p>
        <button type="button" className="primary" onClick={() => go({ name: 'home' })}>
          Home
        </button>
      </section>
    );
  }
  const found = lexemeForCard(learning.units, leeches[i]!);
  if (!found) return null;
  return (
    <section className="stack">
      <h1>Trouble words</h1>
      <p className="muted small">
        {i + 1} / {leeches.length}. Tip: say the example sentence aloud twice; a sentence sticks better than a word.
      </p>
      <WordCard
        key={leeches[i]}
        lexeme={found.lexeme}
        direction={found.direction}
        id={leeches[i]!.slice(0, -2)}
        onRated={async (g, ms) => {
          await learning.review(profileId, leeches[i]!, g, ms);
          setI(i + 1);
        }}
      />
    </section>
  );
}

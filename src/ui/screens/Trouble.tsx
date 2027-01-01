import { useState } from 'react';
import { choiceFor } from '../../learn/forms';
import { lemmaLabel } from '../../content/spoken';
import { lexemeForCard } from '../../learn/planner';
import { useApp } from '../context';
import { useLive } from '../useService';
import { ChoiceCard } from '../players/ChoiceCard';
import { WordCard } from '../players/WordCard';

/** Words forgotten six times or more. Practised here outside the normal queue. */
export function Trouble() {
  const { learning, profileId, go, adapters } = useApp();
  const [i, setI] = useState(0);
  const leeches = useLive(async (s) => {
    const st = await s.profileState(profileId);
    return [...learning.cards(st).values()].filter((c) => c.isLeech).map((c) => ({ cardId: c.cardId, reviews: c.reviews })).sort((a, b) => (a.cardId < b.cardId ? -1 : 1));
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
  const { cardId, reviews } = leeches[i]!;
  const found = lexemeForCard(learning.units, cardId);
  if (!found) return null;
  const { lexeme, direction } = found;
  const card = {
    lexeme,
    id: cardId.slice(0, -2),
    onRated: async (g: 1 | 2 | 3 | 4, ms: number) => {
      await learning.review(profileId, cardId, g, ms);
      setI(i + 1);
    },
  };
  const choice = choiceFor(learning.units, cardId, lexeme, reviews, adapters.tts.available({ text: lemmaLabel(lexeme) }));
  return (
    <section className="stack">
      <h1>Trouble words</h1>
      <p className="muted small">
        {i + 1} / {leeches.length}. Tip: say the example sentence aloud twice; a sentence sticks better than a word.
      </p>
      {choice ? <ChoiceCard key={cardId} choice={choice} {...card} /> : <WordCard key={cardId} direction={direction} {...card} />}
    </section>
  );
}

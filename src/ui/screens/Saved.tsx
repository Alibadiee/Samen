import { useState } from 'react';
import { lexemeOf } from '../../learn/planner';
import { useApp } from '../context';
import { Deck, type DeckCard } from '../players/Deck';
import { useLive } from '../useService';

/** The words and phrases saved with the star, as flashcards. Going through them does not move the normal reviews. */
export function Saved() {
  const { learning, profileId, go } = useApp();
  const [round, setRound] = useState(0);
  const [done, setDone] = useState(false);
  // The pile stays as it was when a star is taken off halfway.
  const [cards, setCards] = useState<DeckCard[] | null>(null);
  const now = useLive(async (s) => {
    const { starred } = await s.profileState(profileId);
    return Object.entries(starred)
      .sort((a, b) => b[1] - a[1])
      .flatMap(([id]): DeckCard[] => {
        const lexeme = lexemeOf(learning.units, id)?.lexeme;
        return lexeme ? [{ id, lexeme }] : [];
      });
  }, [profileId]);
  if (now && !cards) setCards(now);
  if (!now || !cards) return <p>Loading…</p>;
  const back = () => go({ name: 'words' });
  if (!cards.length || done) {
    return (
      <section className="card stack">
        <h1>Saved words</h1>
        <p>{cards.length ? 'That was all of them.' : 'Nothing saved yet. Tap the star on a card, or tap a word in a text and then the star.'}</p>
        <div className="row">
          <button type="button" className="primary" onClick={back}>
            Back to your words
          </button>
          {now.length > 0 && (
            <button type="button" onClick={() => (setCards(now), setDone(false), setRound(round + 1))}>
              Once more
            </button>
          )}
        </div>
      </section>
    );
  }
  return (
    <section className="stack runner">
      <div className="runner-top">
        <button type="button" onClick={back}>
          Stop
        </button>
        <h1>Saved words</h1>
      </div>
      <Deck key={round} cards={cards} badge={(l) => (l.pos === 'phrase' ? 'Phrase' : 'Word')} onDone={() => setDone(true)} />
    </section>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LexemeEntry } from '../../content/schema';
import { cardLines, lemmaLabel } from '../../content/spoken';
import { Dock } from '../components/Dock';
import { Dutch } from '../components/Dutch';
import { Lemma } from '../components/Lemma';
import { fetchPics, Pic } from '../components/Pic';
import { CardVoice, Speak } from '../components/bits';
import { Star } from '../components/Star';
import { Teacher, teacherFor } from '../cast/Teacher';
import { useApp } from '../context';
import { FlipCard } from './FlipCard';
import { WordBack } from './WordCard';

export interface DeckCard {
  /** Card id without a direction. */
  id: string;
  lexeme: LexemeEntry;
}

/**
 * Flashcards to go through: the Dutch with its sound on the front, the meaning and examples on the back. One push or one
 * press takes you to the next card. "Show again" puts a card at the end of the pile.
 */
export function Deck({ cards, badge, note, onPassed, onDone }: { cards: DeckCard[]; badge: (l: LexemeEntry) => string; /** Something more for the back of a card. */ note?: (l: LexemeEntry) => ReactNode; /** Once for each card, when it leaves the pile. */ onPassed?: (id: string, again: boolean, ms: number) => void; onDone: () => void }) {
  const { adapters } = useApp();
  const [pile, setPile] = useState(() => cards.map((_, i) => i));
  const [k, setK] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [since, setSince] = useState(() => Date.now());
  const moved = useRef(-1);
  useEffect(() => fetchPics(cards.map((c) => c.lexeme)), [cards]);
  const { tts } = adapters;
  const [lines] = useState(() => cards.flatMap((c) => cardLines(c.lexeme)));
  // The voices of the whole pile at once, so a lost connection half way is not heard.
  useEffect(() => void tts.prepare?.(lines), [tts, lines]);
  const at = pile[k];
  const card = at === undefined ? undefined : cards[at]!;

  const go = (again: boolean) => {
    // A double press must not pass two cards.
    if (!card || moved.current === k) return;
    moved.current = k;
    if (again) setPile([...pile, at!]);
    else onPassed?.(card.id, pile.indexOf(at!) < k, Date.now() - since);
    if (!again && k + 1 >= pile.length) return onDone();
    setK(k + 1);
    setFlipped(false);
    setSince(Date.now());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') go(false);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') go(true);
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) setFlipped((f) => !f);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!card) return null;
  const { lexeme: l, id } = card;
  const left = pile.length - k;
  const face = teacherFor(adapters.tts, lemmaLabel(l));
  return (
    <div className="card play">
      <div className="play-body deck">
        <CardVoice value={face.gender}>
            <div className="teach">
              <Teacher tts={adapters.tts} face={face} word={lemmaLabel(l)} doing={flipped ? 'explain' : 'meet'} />
        <div className="table" data-left={Math.min(3, left)}>
          <FlipCard
            key={k}
            flipped={flipped}
            onFlip={() => setFlipped(!flipped)}
            onPush={(to) => go(to === 'back')}
            corner={<Star id={id} label={lemmaLabel(l)} />}
            front={
              <>
                <span className="badge accent">{badge(l)}</span>
                <Pic l={l} size="l" />
                <p className={`headword${lemmaLabel(l).length > 18 ? ' long' : ''}`}>
                  <Lemma l={l} />
                </p>
                <Speak text={lemmaLabel(l)} autoPlay />
                <p className="example">
                  <Dutch text={l.example.nl} />
                </p>
              </>
            }
            back={
              <>
                <WordBack l={l} />
                {note?.(l)}
              </>
            }
          />
        </div>
            </div>
        </CardVoice>
        <p className="small muted center deck-help">
          {left === 1 ? 'Last card' : `${left} cards`}. Tap to turn. Swipe right or up for the next one, left to see it again.
        </p>
      </div>
      <Dock
        // The buttons change where they stand, so the second half of a double click (detail 2) does nothing.
        actions={
          <>
            <button type="button" onClick={(e) => e.detail !== 2 && go(flipped)}>
              {flipped ? 'Show again later' : 'I know this one'}
            </button>
            <button type="button" className="primary" autoFocus onClick={(e) => e.detail !== 2 && (flipped ? go(false) : setFlipped(true))}>
              {flipped ? 'Next' : 'Turn over'}
            </button>
          </>
        }
      />
    </div>
  );
}

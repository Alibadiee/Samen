import { useState } from 'react';
import { useApp } from '../context';

/** Save a word or phrase to your own list. `id` is the card id without a direction. */
export function Star({ id, label }: { id: string; /** The word, for screen readers. */ label: string }) {
  const { learning, profileId, starred, notice } = useApp();
  // Shown at once; the saved state follows.
  const [mine, setMine] = useState<boolean | null>(null);
  const on = mine ?? !!starred?.has(id);
  return (
    <button
      type="button"
      className="star"
      aria-pressed={on}
      aria-label={on ? `Remove ${label} from your saved words` : `Save ${label}`}
      title={on ? 'Saved' : 'Save this one'}
      onClick={() => {
        setMine(!on);
        learning.star(profileId, id, !on).catch((e: Error) => {
          setMine(on);
          notice(e.message);
        });
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" />
      </svg>
    </button>
  );
}

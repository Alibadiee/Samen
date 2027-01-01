import type { Mood, Pose } from '../../content/stories';
import { isMilestone } from '../streak';
import { FACES, nameHash } from './look';
import { Person } from './Person';
import { Gull } from './Thing';

export type Tone = 'good' | 'bad' | 'warn';

/** What a Dutch friend would say. Short, because the next task comes soon. */
export const COACH_SAYS: Record<Tone, readonly (readonly [nl: string, en: string])[]> = {
  good: [
    ['Goed zo!', 'Well done'],
    ['Helemaal goed!', 'Exactly right'],
    ['Lekker bezig!', 'You are on a roll'],
    ['Netjes!', 'Nicely done'],
    ['Knap hoor!', 'Clever!'],
    ['Ja, precies!', 'Yes, exactly'],
  ],
  bad: [
    ['Geeft niet!', 'Never mind'],
    ['Volgende keer beter!', 'Better next time'],
    ['Kijk nog even goed.', 'Have another good look'],
    ['Van fouten leer je.', 'You learn from mistakes'],
  ],
  warn: [
    ['Bijna!', 'Almost'],
    ['Denk nog even na.', 'Think a little longer'],
  ],
};

const ACTS: Record<Tone, readonly (readonly [Pose, Mood])[]> = {
  good: [
    ['cheer', 'happy'],
    ['wave', 'happy'],
    ['hips', 'happy'],
  ],
  bad: [
    ['shrug', 'neutral'],
    ['explain', 'neutral'],
  ],
  warn: [['think', 'neutral']],
};

const PEOPLE = Object.values(FACES);

/**
 * Someone from the street who looks over the answer bar when an answer is in. A screen reader already hears the marking,
 * so this is only for the eye.
 */
export function Coach({ tone, seed, row = 0 }: { tone: Tone; /** Keeps the same person and words while the answer is shown. */ seed: string; /** Right answers in a row. */ row?: number }) {
  const n = nameHash(`${seed}${row}`);
  const party = tone === 'good' && isMilestone(row);
  const who = PEOPLE[n % PEOPLE.length]!;
  const [nl, en] = party ? [`${row} op een rij!`, `${row} in a row`] : COACH_SAYS[tone][(n >>> 3) % COACH_SAYS[tone].length]!;
  const [pose, mood] = party ? (['cheer', 'happy'] as const) : ACTS[tone][(n >>> 6) % ACTS[tone].length]!;
  return (
    <div className={`coach ${tone}${party ? ' party' : ''}`} aria-hidden="true">
      <div className="teacher-says">
        <strong lang="nl">{nl}</strong>
        <span>{en}</span>
      </div>
      <div className="coach-who" key={tone}>
        {party && (
          <span className="sparks">
            {Array.from({ length: 12 }, (_, i) => (
              <i key={i} style={{ rotate: `${i * 30}deg` }} />
            ))}
          </span>
        )}
        <svg viewBox="0 0 215 230">
          <Person name={who.name} voice={who.gender} look={-1} pose={pose} mood={mood} />
        </svg>
      </div>
      {party && row % 10 === 0 && (
        <svg className="flyover" viewBox="-10 -25 140 130">
          <Gull flying mood="happy" />
        </svg>
      )}
    </div>
  );
}

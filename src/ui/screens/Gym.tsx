import { LADDERS, type Ladder } from '../../content/gym';
import { GRAMMAR_TAGS } from '../../content/taxonomy';
import { ladderKey } from '../../learn/gym';
import { useApp } from '../context';
import { Built, LadderPlayer } from '../players/LadderPlayer';
import { useLive } from '../useService';

/** A few steps of a ladder, as a picture of what the gym is. */
export function LadderPicture({ ladder }: { ladder: Ladder }) {
  return (
    <div className="still ladder-picture" aria-hidden="true">
      {[0, 2, 4].map((i) => (
        <span key={i}>
          <Built nl={ladder.steps[i]!.nl} />
        </span>
      ))}
    </div>
  );
}

const LEVELS: Ladder['level'][] = ['A1.2', 'A2.1', 'A2.2', 'B1'];

/** The sentence gym: all ladders, by level. */
export function Gym({ id }: { id?: string }) {
  const { go, profileId } = useApp();
  const st = useLive((s) => s.profileState(profileId), [profileId]);
  const ladder = LADDERS.find((l) => l.id === id);
  const all = () => go({ name: 'gym' });
  if (ladder)
    return (
      <section className="stack runner">
        <LadderPlayer ladder={ladder} onClose={all} onDone={all} />
      </section>
    );
  return (
    <section className="wide levels">
      <h1>Sentence gym</h1>
      <p className="lead">Start with two words and build up. The words stay easy, so you feel how a Dutch sentence is made. Two minutes each.</p>
      {LEVELS.map((level) => (
        <div key={level}>
          <h2>{level}</h2>
          <ul className="gym-list">
            {LADDERS.filter((l) => l.level === level).map((l) => (
              <li key={l.id}>
                <button type="button" onClick={() => go({ name: 'gym', id: l.id })}>
                  <strong lang="nl">{l.title}</strong>
                  <span className="muted small">{GRAMMAR_TAGS[l.tags[0]!]}</span>
                  {st?.exerciseLastWall[ladderKey(l.id)] !== undefined && <span className="badge good">Done</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

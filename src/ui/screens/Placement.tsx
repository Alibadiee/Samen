import { useMemo, useState } from 'react';
import { placedAt, PlacementSession, type Placing } from '../../learn/placement';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { ExercisePlayer } from '../players/ExercisePlayer';

export function Placement() {
  const { learning, profileId, go } = useApp();
  const [seed] = useState(() => `${profileId}-${Date.now()}`);
  const [quick, setQuick] = useState(true);
  /** Another house than the suggested one. */
  const [moved, setMoved] = useState<number | null>(null);
  const session = useMemo(() => new PlacementSession(learning.units, seed, quick), [learning.units, seed, quick]);
  const [stage, setStage] = useState<'intro' | 'choose' | 'test' | 'result'>('intro');
  const [, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const item = stage === 'test' ? session.next() : undefined;

  const save = async (r: Placing) => {
    try {
      await learning.savePlacement(profileId, r);
      go({ name: 'home' });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const begin = (q: boolean) => {
    setQuick(q);
    setStage('test');
  };

  if (stage === 'intro') {
    return (
      <section className="wide stack">
        <h1>Find my house</h1>
        <p className="lead">Where you start decides if the lessons feel right: a little new every evening, never all of it. You can change it at any time, and nothing you did is lost.</p>
        <div className="start">
          <button type="button" className="way" autoFocus onClick={() => begin(true)}>
            <strong>Quick check</strong>
            <span>12 questions, about 4 minutes. They get harder when you are right and easier when you are not.</span>
          </button>
          <button type="button" className="way" onClick={() => setStage('choose')}>
            <strong>Choose it myself</strong>
            <span>Look at what each house teaches, and pick the first one you can’t do yet.</span>
          </button>
          <button type="button" className="way" onClick={() => begin(false)}>
            <strong>Full test</strong>
            <span>30 questions, 15 to 20 minutes, with a level for each skill.</span>
          </button>
        </div>
        <p className="small muted">In both tests, say “I don’t know” rather than guess. You see no right or wrong until the end.</p>
      </section>
    );
  }

  if (stage === 'choose') {
    return (
      <section className="wide levels">
        <h1>Choose my house</h1>
        <p className="lead">Go down the list. Stop at the first house where you think: I can’t do that easily yet.</p>
        {error && <p role="alert" className="feedback bad">{error}</p>}
        {[...new Set(learning.units.map((u) => u.level))].map((level) => (
          <div key={level}>
            <h2>{level}</h2>
            <ul className="house-list">
              {learning.units.filter((u) => u.level === level).map((u) => (
                <li key={u.id}>
                  <button type="button" onClick={() => void save(placedAt(learning.units, u.number))}>
                    <strong>
                      {u.number}. {u.title}
                    </strong>
                    <span className="muted small">{u.canDo[0]!.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    );
  }

  if (stage === 'result' || !item) {
    const r = session.result();
    const first = learning.unit(r.startUnitId).number;
    const start = learning.units.find((u) => u.number === (moved ?? first))!;
    return (
      <section className="card stack">
        <h1>Your starting point</h1>
        <p className="big">
          House {start.number}: <strong>{start.title}</strong> <span className="badge">{start.level}</span>
        </p>
        <p>{start.canDo[0]!.text}</p>
        {start.number > 1 && <p className="muted">You skip houses 1 to {start.number - 1}. They stay open, for when you want them.</p>}
        <div className="row">
          <button type="button" disabled={start.number <= 1} onClick={() => setMoved(start.number - 1)}>
            A house easier
          </button>
          <button type="button" disabled={start.number >= learning.units.length} onClick={() => setMoved(start.number + 1)}>
            A house harder
          </button>
        </div>
        {!quick && (
          <table>
            <tbody>
              {Object.entries(r.perSkill).map(([skill, v]) => (
                <tr key={skill}>
                  <td>{skill}</td>
                  <td>
                    <strong>{v.level}</strong>
                  </td>
                  <td className="small muted">{Math.round(v.confidence * 100)}% sure</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {error && <p role="alert" className="feedback bad">{error}</p>}
        <div className="row">
          <button type="button" className="primary" onClick={() => void save(placedAt(learning.units, start.number, r))}>
            Save and start
          </button>
          <button type="button" className="ghost" onClick={() => go({ name: 'home' })}>
            Don’t save
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="stack runner">
      <div className="runner-top">
        <button type="button" onClick={() => go({ name: 'home' })}>
          Stop
        </button>
        <ProgressBar value={session.answered / session.total} label="Placement progress" />
        <span className="count small muted">
          {session.answered + 1} / {session.total}
        </span>
      </div>
      <div className="runner-title">
        <h1>{quick ? 'Quick check' : 'Full test'}</h1>
      </div>
      <div key={session.answered} className="step">
        <ExercisePlayer
          exercise={item.exercise}
          test
          onDone={(o) => {
            session.answer(o.score >= 0.75);
            if (session.done) setStage('result');
            else setTick((t) => t + 1);
          }}
        />
      </div>
      {(item.exercise.kind === 'dictation' || item.exercise.kind === 'listenChoose') && (
        <button type="button" className="ghost" onClick={() => (session.skip(), session.done ? setStage('result') : setTick((t) => t + 1))}>
          Can’t play audio here: skip
        </button>
      )}
    </section>
  );
}

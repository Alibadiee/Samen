import { useMemo, useState } from 'react';
import { PlacementSession } from '../../learn/placement';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { ExercisePlayer } from '../players/ExercisePlayer';

export function Placement() {
  const { learning, profileId, go } = useApp();
  const [seed] = useState(() => `${profileId}-${Date.now()}`);
  const session = useMemo(() => new PlacementSession(learning.units, seed), [learning.units, seed]);
  const [stage, setStage] = useState<'intro' | 'test' | 'result'>('intro');
  const [, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const item = stage === 'test' ? session.next() : undefined;

  if (stage === 'intro') {
    return (
      <section className="card stack">
        <h1>Placement test</h1>
        <p>About 30 questions across grammar, reading, listening, writing and speaking. They get harder when you answer right and easier when you don’t.</p>
        <p>No feedback during the test. Say “I don’t know” rather than guess. Speaking questions can be answered by typing what you would say.</p>
        <p className="small muted">Takes 15 to 20 minutes. You can take it again later; if you take it on both computers, Samen asks which result to keep.</p>
        <button type="button" className="primary big" onClick={() => setStage('test')}>
          Start
        </button>
      </section>
    );
  }

  if (stage === 'result' || !item) {
    const r = session.result();
    const start = learning.unit(r.startUnitId);
    return (
      <section className="card stack">
        <h1>Your starting point</h1>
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
        <p>
          Suggested start: <strong>unit {start.number}, {start.title}</strong>
          {r.testedOutUnitIds.length > 0 && <> (units 1 to {start.number - 1} marked as known; their words still come up in reviews)</>}.
        </p>
        {error && <p role="alert" className="feedback bad">{error}</p>}
        <div className="row">
          <button
            type="button"
            className="primary"
            onClick={async () => {
              try {
                await learning.savePlacement(profileId, session);
                go({ name: 'home' });
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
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
        <h1>Placement test</h1>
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

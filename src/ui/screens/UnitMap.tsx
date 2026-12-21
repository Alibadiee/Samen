import { lessonKey, nextLesson } from '../../learn/planner';
import { PASS_SCORE } from '../../learn/readiness';
import { useApp } from '../context';
import { useLive } from '../useService';

const LEVEL_NAMES: Record<string, string> = { 'A1.2': 'A1.2 · Getting started', 'A2.1': 'A2.1 · Everyday life', 'A2.2': 'A2.2 · Getting things done', B1: 'B1 · Independent' };

export function UnitMap() {
  const { learning, profileId, go } = useApp();
  const state = useLive((s) => s.profileState(profileId), [profileId]);
  if (!state) return null;
  const done = new Set(Object.keys(state.lessons));
  const tested = new Set(state.placement?.testedOutUnitIds ?? []);
  const current = nextLesson({ units: learning.units, completedLessonIds: done, startUnitId: state.placement?.startUnitId ?? state.settings.startUnitId ?? 'u01', testedOutUnitIds: [...tested] });
  const levels = [...new Set(learning.units.map((u) => u.level))];
  return (
    <section>
      <h1>Units</h1>
      <p className="muted">32 units from A1.2 to B1. Every unit: a conversation, words, grammar, reading and listening, writing, speaking, and a unit test.</p>
      {levels.map((lv) => (
        <div key={lv}>
          <h2 className="level-head">{LEVEL_NAMES[lv] ?? lv}</h2>
          <div className="unitmap">
            {learning.units
              .filter((u) => u.level === lv)
              .map((u) => {
                const lessonsDone = u.lessons.filter((l) => done.has(lessonKey(u.id, l.id))).length;
                const test = state.lessons[lessonKey(u.id, 'test')];
                const passed = (test?.bestScore ?? 0) >= PASS_SCORE;
                const isCurrent = current?.unit.id === u.id;
                const cls = passed || tested.has(u.id) ? 'done' : isCurrent ? 'current' : '';
                return (
                  <details key={u.id} className={`card unit ${cls}`} open={isCurrent}>
                    <summary>
                      <strong>
                        {u.number}. {u.title}
                      </strong>
                      <div className="small muted" lang="nl">
                        {u.titleNl}
                      </div>
                      <div className="small">
                        {passed ? <span className="badge good">passed {Math.round(test!.bestScore * 100)}%</span> : tested.has(u.id) ? <span className="badge good">skipped by placement</span> : <span className="badge">{lessonsDone}/{u.lessons.length} lessons</span>}
                      </div>
                    </summary>
                    <p className="small">{u.scenario}</p>
                    <ul className="small">
                      {u.canDo.map((c) => (
                        <li key={c.id}>{c.text}</li>
                      ))}
                    </ul>
                    <div className="stack">
                      {u.lessons.map((l) => (
                        <button type="button" key={l.id} className="option" onClick={() => go({ name: 'lesson', unitId: u.id, lessonId: l.id })}>
                          {done.has(lessonKey(u.id, l.id)) ? '✅' : '▫️'} {l.title} <span className="muted small">· {l.estMinutes} min</span>
                        </button>
                      ))}
                      <button type="button" className="option" onClick={() => go({ name: 'lesson', unitId: u.id, lessonId: 'test' })}>
                        🏁 Unit test <span className="muted small">· {u.unitTest.length} questions, 70% to pass</span>
                      </button>
                    </div>
                  </details>
                );
              })}
          </div>
        </div>
      ))}
    </section>
  );
}

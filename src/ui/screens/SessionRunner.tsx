import { useEffect, useRef, useState } from 'react';
import { XP } from '../../app/learning';
import type { Exercise } from '../../content/schema';
import { GRAMMAR_TAGS, type GrammarTag } from '../../content/taxonomy';
import { lexemeForCard, type SessionPlan } from '../../learn/planner';
import { parseCardId } from '../../learn/srs';
import { ProgressBar, XpBurst } from '../components/bits';
import { useApp } from '../context';
import { ExercisePlayer } from '../players/ExercisePlayer';
import { Arrival } from '../street/Finish';
import { WordCard } from '../players/WordCard';

type Item = { kind: 'card'; cardId: string; isNew: boolean; again?: boolean } | { kind: 'exercise'; unitId: string; exercise: Exercise; tag: GrammarTag };

function itemsOf(plan: SessionPlan): Item[] {
  return [
    ...plan.reviews.map((cardId): Item => ({ kind: 'card', cardId, isNew: false })),
    ...plan.newCards.map((cardId): Item => ({ kind: 'card', cardId, isNew: true })),
    ...plan.weak.flatMap((w) => w.exercises.map((x): Item => ({ kind: 'exercise', unitId: x.unitId, exercise: x.exercise, tag: w.tag }))),
  ];
}

/** Tonight's session: due reviews, new words, weak-point practice, then the next lesson. */
export function SessionRunner({ minutes }: { minutes: number }) {
  const { learning, profileId, go } = useApp();
  const [plan, setPlan] = useState<SessionPlan | null>(null);
  const [queue, setQueue] = useState<Item[]>([]);
  const [i, setI] = useState(0);
  const [xp, setXp] = useState(0);
  const [right, setRight] = useState(0);
  const [burst, setBurst] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  // XP earned so far, kept in a ref so leaving the screen mid-session (nav, switch learner) still banks it.
  const pendingXp = useRef(0);
  useEffect(() => {
    pendingXp.current = finished ? 0 : xp;
  }, [xp, finished]);
  useEffect(
    () => () => {
      if (pendingXp.current > 0) void learning.awardXp(profileId, pendingXp.current, 'Practice session (left early)');
    },
    [learning, profileId],
  );

  useEffect(() => {
    let alive = true;
    void learning.plan(profileId, minutes).then(({ plan }) => {
      if (!alive) return;
      setPlan(plan);
      setQueue(itemsOf(plan));
    });
    return () => {
      alive = false;
    };
  }, [learning, profileId, minutes]);

  const next = async (gained: number, ok: boolean, requeue?: Item) => {
    const q = requeue ? [...queue, requeue] : queue;
    setQueue(q);
    setXp((x) => x + gained);
    if (ok) setRight((r) => r + 1);
    if (i + 1 < q.length) setI(i + 1);
    else {
      setFinished(true);
      const total = xp + gained;
      if (total > 0) await learning.awardXp(profileId, total, 'Practice session');
      setBurst(total);
    }
  };

  if (!plan) return <p>Planning tonight’s session…</p>;
  if (!queue.length || finished) {
    return (
      <section className="stack">
        {burst !== null && burst > 0 && <XpBurst amount={burst} onDone={() => setBurst(null)} />}
        <div className="center stack">
          <Arrival />
          <h1>{queue.length ? 'Practice done!' : 'Nothing due right now'}</h1>
          {queue.length > 0 && (
            <p>
              {right} of {queue.length} right · +{xp} XP
            </p>
          )}
          {plan.deferredDue > 0 && <p className="muted">{plan.deferredDue} reviews were left for tomorrow so tonight stays manageable.</p>}
          {plan.nextLesson ? (
            <>
              <p>
                Next: <strong>{plan.nextLesson.lesson.title}</strong> (unit {plan.nextLesson.unit.number}, about {plan.nextLesson.lesson.estMinutes} min)
              </p>
              <div className="row middle">
                <button type="button" className="primary big" onClick={() => go({ name: 'lesson', unitId: plan.nextLesson!.unit.id, lessonId: plan.nextLesson!.lesson.id })}>
                  Start the lesson
                </button>
                <button type="button" onClick={() => go({ name: 'home' })}>
                  Home
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="primary" onClick={() => go({ name: 'home' })}>
              Home
            </button>
          )}
        </div>
      </section>
    );
  }

  const item = queue[i]!;
  const label = item.kind === 'card' ? (item.isNew ? 'New words' : 'Review') : `Weak point: ${GRAMMAR_TAGS[item.tag]}`;
  return (
    <section className="stack runner">
      <div className="runner-top">
        <button
          type="button"
          onClick={async () => {
            setFinished(true);
            if (xp > 0) await learning.awardXp(profileId, xp, 'Practice session');
            setBurst(xp);
          }}
        >
          Finish early
        </button>
        <ProgressBar value={i / queue.length} label="Session progress" />
      </div>
      <h1>Tonight’s practice</h1>
      <div className="between small muted">
        <span>{label}</span>
        <span>
          {i + 1} / {queue.length} · {xp} XP
        </span>
      </div>
      <div key={`${i}`}>
        {item.kind === 'card' &&
          (() => {
            const found = lexemeForCard(learning.units, item.cardId);
            const ref = parseCardId(item.cardId);
            if (!found || !ref) return <button type="button" onClick={() => void next(0, false)}>Skip (word not found)</button>;
            return (
              <WordCard
                lexeme={found.lexeme}
                direction={ref.direction}
                isNew={item.isNew && !item.again}
                onRated={async (g, ms) => {
                  // A card you didn't know comes back once at the end of the session (FSRS's short learning step).
                  await learning.review(profileId, item.cardId, g, ms);
                  const ok = g >= 3;
                  await next(ok ? XP.reviewCorrect : 0, ok, g === 1 && !item.again ? { ...item, again: true, isNew: false } : undefined);
                }}
              />
            );
          })()}
        {item.kind === 'exercise' && (
          <ExercisePlayer
            exercise={item.exercise}
            grammar={learning.unit(item.unitId).grammar.find((g) => g.tag === item.tag)}
            onDone={async (o) => {
              await learning.attempt(profileId, { unitId: item.unitId, exercise: item.exercise, score: o.score, errorTags: o.errorTags, durationMs: o.durationMs, evaluator: o.evaluator });
              await next(XP.attempt(o.score), o.correct);
            }}
          />
        )}
      </div>
    </section>
  );
}

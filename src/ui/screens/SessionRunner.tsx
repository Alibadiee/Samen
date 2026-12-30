import { useCallback, useEffect, useRef, useState } from 'react';
import { XP } from '../../app/learning';
import type { Exercise, LexemeEntry } from '../../content/schema';
import { GRAMMAR_TAGS, type GrammarTag } from '../../content/taxonomy';
import { lexemeForCard, type SessionPlan } from '../../learn/planner';
import { parseCardId } from '../../learn/srs';
import { ProgressBar, XpBurst } from '../components/bits';
import { Lemma } from '../components/Lemma';
import { useApp } from '../context';
import { ExercisePlayer } from '../players/ExercisePlayer';
import { Arrival } from '../street/Finish';
import { playSound } from '../sound';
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
  const [answered, setAnswered] = useState(0);
  const [burst, setBurst] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  // XP earned so far, kept in a ref so leaving the screen mid-session (nav, switch learner) still banks it.
  // Closing the laptop or the tab banks it too; `banked` is what has been paid already.
  const earned = useRef(0);
  const banked = useRef(0);
  const bank = useCallback(
    async (total: number, reason = 'Practice session') => {
      const due = total - banked.current;
      if (due <= 0) return;
      banked.current = total;
      await learning.awardXp(profileId, due, reason);
    },
    [learning, profileId],
  );
  useEffect(() => {
    earned.current = xp;
  }, [xp]);
  useEffect(() => {
    const leave = () => void bank(earned.current, 'Practice session (left early)');
    const onHide = () => document.visibilityState === 'hidden' && leave();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      leave();
    };
  }, [bank]);
  /** Words met or missed tonight, to look back at when the session is done. */
  const [met, setMet] = useState<{ lexeme: LexemeEntry; missed: boolean }[]>([]);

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
    setAnswered((a) => a + 1);
    if (ok) setRight((r) => r + 1);
    if (i + 1 < q.length) setI(i + 1);
    else {
      setFinished(true);
      const total = xp + gained;
      await bank(total);
      setBurst(total);
      playSound('done');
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
          {answered > 0 && (
            <p>
              {right} of {answered} right · +{xp} XP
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
          {met.length > 0 && (
            <div className="misses">
              <h2>Your words tonight</h2>
              <ul className="met-words">
                {[...met].sort((a, b) => Number(b.missed) - Number(a.missed)).map(({ lexeme, missed }) => (
                  <li key={lexeme.id}>
                    <strong>
                      <Lemma l={lexeme} />
                    </strong>
                    <span className="muted">{lexeme.en}</span>
                    {missed && <span className="small">will come back soon</span>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    );
  }

  const item = queue[i]!;
  const found = item.kind === 'card' ? lexemeForCard(learning.units, item.cardId) : undefined;
  const ref = item.kind === 'card' ? parseCardId(item.cardId) : null;
  const label = item.kind === 'card' ? (item.isNew ? 'New words' : 'Review') : `Weak point: ${GRAMMAR_TAGS[item.tag]}`;
  return (
    <section className="stack runner">
      <div className="runner-top">
        <button
          type="button"
          onClick={async () => {
            setFinished(true);
            await bank(xp);
            setBurst(xp);
          }}
        >
          Finish early
        </button>
        <ProgressBar value={i / queue.length} label="Session progress" />
      </div>
      <div className="between runner-title">
        <h1>
          Tonight’s practice <span className="muted small">{label}</span>
        </h1>
        <span className="small muted">
          {i + 1} / {queue.length} · {xp} XP
        </span>
      </div>
      <div key={`${i}`} className="step">
        {item.kind === 'card' && !(found && ref) && (
          <button type="button" onClick={() => void next(0, false)}>
            Skip (word not found)
          </button>
        )}
        {item.kind === 'card' && found && ref && (
              <WordCard
                lexeme={found.lexeme}
                direction={ref.direction}
                isNew={item.isNew && !item.again}
                onRated={async (g, ms) => {
                  // A card you didn't know comes back once at the end of the session (FSRS's short learning step).
                  await learning.review(profileId, item.cardId, g, ms);
                  const ok = g >= 3;
                  if (g === 1 || (item.isNew && !item.again)) setMet((m) => [...m.filter((x) => x.lexeme !== found.lexeme), { lexeme: found.lexeme, missed: g === 1 }]);
                  await next(ok ? XP.reviewCorrect : 0, ok, g === 1 && !item.again ? { ...item, again: true, isNew: false } : undefined);
                }}
              />
        )}
        {item.kind === 'exercise' && (
          <ExercisePlayer
            exercise={item.exercise}
            level={learning.unit(item.unitId).level}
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

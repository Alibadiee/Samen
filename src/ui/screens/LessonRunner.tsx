import { useEffect, useMemo, useRef, useState } from 'react';
import type { Exercise, Unit } from '../../content/schema';
import { spokenLines } from '../../content/spoken';
import type { GrammarTag } from '../../content/taxonomy';
import { ProgressBar, XpBurst } from '../components/bits';
import { useApp } from '../context';
import { DialogueView, GrammarView, ReadingView, RoleplayView, WritingView, type ContentOutcome } from '../players/ContentViews';
import { ExercisePlayer, type ExerciseOutcome } from '../players/ExercisePlayer';

type Step =
  | { kind: 'dialogue'; id: string }
  | { kind: 'grammar'; id: string }
  | { kind: 'reading'; id: string }
  | { kind: 'writing'; id: string }
  | { kind: 'roleplay'; id: string }
  | { kind: 'exercise'; id: string; exercise: Exercise };

export function lessonSteps(unit: Unit, lessonId: string): Step[] {
  const ids = lessonId === 'test' ? unit.unitTest : (unit.lessons.find((l) => l.id === lessonId)?.steps ?? []);
  const out: Step[] = [];
  for (const id of ids) {
    if (unit.dialogue.id === id) out.push({ kind: 'dialogue', id });
    else if (unit.grammar.some((g) => g.id === id)) out.push({ kind: 'grammar', id });
    else if (unit.readings.some((r) => r.id === id)) out.push({ kind: 'reading', id });
    else if (unit.writing.some((w) => w.id === id)) out.push({ kind: 'writing', id });
    else if (unit.roleplay.id === id) out.push({ kind: 'roleplay', id });
    else {
      const exercise = unit.exercises.find((e) => e.id === id);
      if (exercise) out.push({ kind: 'exercise', id, exercise });
    }
  }
  return out;
}

/** Runs one lesson, or the unit test (lessonId "test"), and records every answer. */
export function LessonRunner({ unitId, lessonId }: { unitId: string; lessonId: string }) {
  const { learning, profileId, go, adapters } = useApp();
  const unit = learning.unit(unitId);
  useEffect(() => void adapters.tts.prepare?.(spokenLines(unit)), [adapters.tts, unit]);
  const isTest = lessonId === 'test';
  const lesson = unit.lessons.find((l) => l.id === lessonId);
  const steps = useMemo(() => lessonSteps(unit, lessonId), [unit, lessonId]);
  const [i, setI] = useState(0);
  const [scores, setScores] = useState<number[]>([]);
  const [start] = useState(() => Date.now());
  const [result, setResult] = useState<{ xp: number; passedUnit: boolean; score: number } | null>(null);
  const [burst, setBurst] = useState<number | null>(null);
  const grammarFor = (tags: GrammarTag[]) => unit.grammar.find((g) => tags.includes(g.tag));
  // Each step is recorded once, even if a Continue button is pressed twice before the next step appears.
  const claimed = useRef(-1);
  const claim = () => {
    if (claimed.current >= i) return false;
    claimed.current = i;
    return true;
  };

  const advance = async (score: number | null) => {
    const next = score === null ? scores : [...scores, score];
    setScores(next);
    if (i + 1 < steps.length) {
      setI(i + 1);
      return;
    }
    const total = next.length ? next.reduce((a, b) => a + b, 0) / next.length : 1;
    const r = await learning.completeLesson(profileId, unitId, lessonId, total, Date.now() - start);
    setResult({ ...r, score: total });
    setBurst(r.xp);
  };

  const onExercise = async (step: Extract<Step, { kind: 'exercise' }>, o: ExerciseOutcome) => {
    if (!claim()) return;
    await learning.attempt(profileId, { unitId, exercise: step.exercise, score: o.score, errorTags: o.errorTags, durationMs: o.durationMs, evaluator: o.evaluator });
    await advance(o.score);
  };
  const onContent = async (step: Step, skill: 'listening' | 'reading' | 'writing' | 'speaking', tags: GrammarTag[], o: ContentOutcome) => {
    if (!claim()) return;
    await learning.attempt(profileId, { unitId, exercise: { id: step.id, skill, tags }, score: o.score, errorTags: o.errorTags as GrammarTag[], durationMs: o.durationMs, evaluator: skill === 'writing' || skill === 'speaking' ? 'llm' : 'exact' });
    await advance(o.score);
  };

  if (result) {
    const passed = result.score >= 0.7;
    return (
      <section className="stack">
        {burst !== null && <XpBurst amount={burst} onDone={() => setBurst(null)} />}
        <div className="card center stack">
          <h1>{isTest ? (passed ? 'Unit test passed! 🎉' : 'Unit test done') : 'Lesson complete!'}</h1>
          <p className="big">{Math.round(result.score * 100)}%</p>
          <p>+{result.xp} XP{result.passedUnit && ' (including the unit bonus)'}</p>
          {isTest && !passed && <p className="muted">70% passes. Practise the weak points on the home screen and try again any time.</p>}
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="primary" onClick={() => go({ name: 'home' })}>
              Home
            </button>
            <button type="button" onClick={() => go({ name: 'units' })}>
              Units
            </button>
          </div>
        </div>
      </section>
    );
  }

  const step = steps[i];
  if (!step) return <p>This lesson has no steps.</p>;
  const writingTask = step.kind === 'writing' ? unit.writing.find((x) => x.id === step.id) : undefined;
  return (
    <section className="stack">
      <div className="between">
        <div>
          <p className="muted small">
            Unit {unit.number} · {unit.title}
          </p>
          <h1>{isTest ? 'Unit test' : lesson?.title}</h1>
        </div>
        <button type="button" className="ghost" onClick={() => go({ name: 'home' })}>
          Stop
        </button>
      </div>
      <ProgressBar value={i / steps.length} label="Lesson progress" />
      <div key={`${step.id}-${i}`}>
        {step.kind === 'exercise' && <ExercisePlayer exercise={step.exercise} grammar={grammarFor(step.exercise.tags)} test={isTest} onDone={(o) => void onExercise(step, o)} />}
        {step.kind === 'dialogue' && <DialogueView d={unit.dialogue} onDone={(o) => void onContent(step, 'listening', [], o)} />}
        {step.kind === 'grammar' && <GrammarView g={unit.grammar.find((g) => g.id === step.id)!} onDone={() => claim() && void advance(null)} />}
        {step.kind === 'reading' && <ReadingView r={unit.readings.find((r) => r.id === step.id)!} onDone={(o) => void onContent(step, 'reading', [], o)} />}
        {step.kind === 'writing' && writingTask && <WritingView w={writingTask} onDone={(o) => void onContent(step, 'writing', writingTask.targetTags, o)} />}
        {step.kind === 'roleplay' && <RoleplayView rp={unit.roleplay} onDone={(o) => void onContent(step, 'speaking', [], o)} />}
      </div>
    </section>
  );
}

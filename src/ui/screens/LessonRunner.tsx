import { useEffect, useMemo, useRef, useState } from 'react';
import type { Exercise, Unit } from '../../content/schema';
import { spokenLines } from '../../content/spoken';
import type { GrammarTag } from '../../content/taxonomy';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { DialogueView, GrammarView, ReadingView, RoleplayView, WritingView, type ContentOutcome } from '../players/ContentViews';
import { readPlace, savePlace, type Inner } from '../lessonPlace';
import { playSound } from '../sound';
import { useLive } from '../useService';
import { Finish, type Miss } from '../street/Finish';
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

/** What the exercise asked, in one line, for the summary. */
function askedIn(e: Exercise): string {
  switch (e.kind) {
    case 'translate':
    case 'wordOrder':
      return e.en;
    case 'gapFill':
      return e.en ?? e.text.replace(/___/g, '…');
    case 'transform':
      return e.source;
    case 'multipleChoice':
    case 'listenChoose':
    case 'speakAnswer':
      return e.question;
    case 'conjugate':
      return `${e.verb}, ${e.subject}, ${e.tense}`;
    case 'errorSpot':
      return e.sentence;
    default:
      return e.prompt;
  }
}

/** Runs one lesson, or the unit test (lessonId "test"), and records every answer. */
export function LessonRunner({ unitId, lessonId }: { unitId: string; lessonId: string }) {
  const { learning, profileId, go, adapters, service } = useApp();
  const unit = learning.unit(unitId);
  useEffect(() => void adapters.tts.prepare?.(spokenLines(unit)), [adapters.tts, unit]);
  const me = useLive((s) => s.profileState(profileId), [profileId]);
  const isTest = lessonId === 'test';
  const lesson = unit.lessons.find((l) => l.id === lessonId);
  const steps = useMemo(() => lessonSteps(unit, lessonId), [unit, lessonId]);
  const [place] = useState(() => readPlace(profileId, unitId, lessonId, steps.length));
  const [i, setI] = useState(place?.step ?? 0);
  const [scores, setScores] = useState<number[]>(place?.scores ?? []);
  /** Exercises answered wrong: they come back once after the last step. Their first answer is the one that counts. */
  const [again, setAgain] = useState<string[]>(place?.again ?? []);
  const [misses, setMisses] = useState<Miss[]>([]);
  const [inRow, setInRow] = useState(0);
  const [start] = useState(() => Date.now() - (place?.ms ?? 0));
  const [result, setResult] = useState<{ xp: number; passedUnit: boolean; score: number } | null>(null);
  const grammarFor = (tags: GrammarTag[]) => unit.grammar.find((g) => tags.includes(g.tag));
  // Each step is recorded once, even if a Continue button is pressed twice before the next step appears.
  const claimed = useRef(-1);
  const claim = () => {
    if (claimed.current >= i) return false;
    claimed.current = i;
    return true;
  };
  const queue = useMemo<Step[]>(() => [...steps, ...again.flatMap((id) => steps.filter((s) => s.kind === 'exercise' && s.id === id))], [steps, again]);

  /** Keep the place inside a longer step, so a phone can carry on in the middle of a text. */
  const keepInner = (inner: Inner) => {
    if (i >= steps.length) return;
    savePlace(profileId, unitId, lessonId, { step: i, of: steps.length, scores, again, ms: Date.now() - start, at: Date.now(), inner });
    service.nudge();
  };
  const inner = i === (place?.step ?? 0) ? place?.inner : undefined;

  const advance = async (score: number | null, retry?: string) => {
    const next = score === null || i >= steps.length ? scores : [...scores, score];
    const back = retry && i < steps.length ? [...again, retry] : again;
    setScores(next);
    setAgain(back);
    if (i + 1 < steps.length + back.length) {
      savePlace(profileId, unitId, lessonId, { step: i + 1, of: steps.length, scores: next, again: back, ms: Date.now() - start, at: Date.now() });
      setI(i + 1);
      globalThis.scrollTo?.({ top: 0 });
      return;
    }
    const total = next.length ? next.reduce((a, b) => a + b, 0) / next.length : 1;
    const r = await learning.completeLesson(profileId, unitId, lessonId, total, Date.now() - start);
    savePlace(profileId, unitId, lessonId, null);
    service.nudge(true);
    playSound('done');
    setResult({ ...r, score: total });
  };

  const onExercise = async (step: Extract<Step, { kind: 'exercise' }>, o: ExerciseOutcome) => {
    if (!claim()) return;
    await learning.attempt(profileId, { unitId, exercise: step.exercise, score: o.score, errorTags: o.errorTags, durationMs: o.durationMs, evaluator: o.evaluator });
    setInRow(o.correct ? inRow + 1 : 0);
    if (!o.correct && o.answer) setMisses((m) => (m.some((x) => x.id === step.id) ? m : [...m, { id: step.id, prompt: askedIn(step.exercise), answer: o.answer! }]));
    // Speaking tasks are judged by the learner, so "Hard" there is an honest answer and not a mistake to repeat.
    await advance(o.score, !isTest && !o.correct && step.exercise.kind !== 'shadowing' ? step.id : undefined);
  };
  const onContent = async (step: Step, skill: 'listening' | 'reading' | 'writing' | 'speaking', tags: GrammarTag[], o: ContentOutcome) => {
    if (!claim()) return;
    await learning.attempt(profileId, { unitId, exercise: { id: step.id, skill, tags }, score: o.score, errorTags: o.errorTags as GrammarTag[], durationMs: o.durationMs, evaluator: skill === 'writing' || skill === 'speaking' ? 'llm' : 'exact' });
    await advance(o.score);
  };

  if (result) return <Finish unitId={unitId} lessonId={lessonId} score={result.score} xp={result.xp} passedUnit={result.passedUnit} misses={misses} />;

  const step = queue[i];
  if (!step) return <p>This lesson has no steps.</p>;
  const writingTask = step.kind === 'writing' ? unit.writing.find((x) => x.id === step.id) : undefined;
  return (
    <section className="stack runner">
      <div className="runner-top">
        <button type="button" onClick={() => go({ name: 'home' })}>
          Stop
        </button>
        <ProgressBar value={Math.min(1, i / steps.length)} label="Lesson progress" />
        <span className="count small muted">{i >= steps.length ? 'One more try' : steps.length > 1 ? `${i + 1} of ${steps.length}` : ''}</span>
      </div>
      <div className="between runner-title">
        <h1>
          {isTest ? 'Unit test' : lesson?.title} <span className="muted small">Unit {unit.number}</span>
        </h1>
        {!isTest && inRow >= 3 && <span className="badge lamp" key={inRow}>{inRow} right in a row</span>}
      </div>
      <div key={`${step.id}-${i}`} className="step">
        {step.kind === 'exercise' && <ExercisePlayer exercise={step.exercise} grammar={grammarFor(step.exercise.tags)} level={unit.level} test={isTest} onDone={(o) => void onExercise(step, o)} />}
        {step.kind === 'dialogue' && <DialogueView d={unit.dialogue} saved={inner} onKeep={keepInner} onDone={(o) => void onContent(step, 'listening', [], o)} />}
        {step.kind === 'grammar' && <GrammarView g={unit.grammar.find((g) => g.id === step.id)!} onDone={() => claim() && void advance(null)} />}
        {step.kind === 'reading' && <ReadingView r={unit.readings.find((r) => r.id === step.id)!} saved={inner} onKeep={keepInner} onDone={(o) => void onContent(step, 'reading', [], o)} />}
        {step.kind === 'writing' && writingTask && <WritingView w={writingTask} level={unit.level} saved={inner} onKeep={keepInner} onDone={(o) => void onContent(step, 'writing', writingTask.targetTags, o)} />}
        {step.kind === 'roleplay' && <RoleplayView rp={unit.roleplay} level={unit.level} saved={inner} onKeep={keepInner} me={me?.settings.displayName} onDone={(o) => void onContent(step, 'speaking', [], o)} />}
      </div>
    </section>
  );
}

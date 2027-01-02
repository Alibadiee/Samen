import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Exercise } from '../../content/schema';
import { spokenLines } from '../../content/spoken';
import type { GrammarTag } from '../../content/taxonomy';
import { partEnds, PART_STEPS, STEP_SECONDS, type Step } from '../../learn/lesson';
import { PASS_SCORE } from '../../learn/readiness';
import { ProgressBar } from '../components/bits';
import { useApp } from '../context';
import { Dock } from '../components/Dock';
import { byPhone, placeOfUnit } from '../cast/places';
import { DialogueView, GrammarView, ReadingView, RoleplayView, type ContentOutcome } from '../players/ContentViews';
import { LessonTalk } from '../players/LessonTalk';
import { WritingView } from '../players/WritingView';
import { openLesson, savePlace, type Inner } from '../lessonPlace';
import { playSound } from '../sound';
import { useLive } from '../useService';
import { Finish, type Miss } from '../street/Finish';
import { ExercisePlayer, type ExerciseOutcome } from '../players/ExercisePlayer';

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

/** How a lesson works inside the evening: the clock decides when it stops, and the evening goes on after it. */
export interface InEvening {
  top: ReactNode;
  leave: (at: 'task' | 'part', nextMs: number) => boolean;
  onStep: (r: { id: string; ok: boolean }) => void;
  onFixed: (id: string) => void;
  onFinished: (lessonKey: string) => void;
  onLeave: () => void;
  onCarryOn: () => void;
}

/**
 * Runs one lesson, or the unit test (lessonId "test"), and records every answer. Lessons come in parts of at most twelve
 * steps with a pause between them.
 */
export function LessonRunner({ unitId, lessonId, evening }: { unitId: string; lessonId: string; evening?: InEvening }) {
  const { learning, profileId, go, adapters, service } = useApp();
  const unit = learning.unit(unitId);
  useEffect(() => void adapters.tts.prepare?.(spokenLines(unit)), [adapters.tts, unit]);
  const me = useLive((s) => s.profileState(profileId), [profileId]);
  const isTest = lessonId === 'test';
  const lesson = unit.lessons.find((l) => l.id === lessonId);
  const [{ steps, place, v }] = useState(() => openLesson(profileId, unit, lessonId));
  const [i, setI] = useState(place?.step ?? 0);
  const [scores, setScores] = useState<number[]>(place?.scores ?? []);
  /** Exercises answered wrong: they come back once after the last step. Their first answer is the one that counts. */
  const [again, setAgain] = useState<string[]>(place?.again ?? []);
  /** Still wrong: missed and not yet put right. */
  const [open, setOpen] = useState<string[]>(place?.open ?? place?.again ?? []);
  const [bonus, setBonus] = useState(place?.bonus ?? 0);
  const [paused, setPaused] = useState(false);
  const [misses, setMisses] = useState<Miss[]>([]);
  const [start, setStart] = useState(() => Date.now() - (place?.ms ?? 0));
  const [rounds, setRounds] = useState(0);
  const [result, setResult] = useState<{ xp: number; passedUnit: boolean; newlyLit: boolean; score: number } | null>(null);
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
    savePlace(profileId, unitId, lessonId, { ...(v && { v }), step: i, of: steps.length, scores, again, open, bonus, ms: Date.now() - start, at: Date.now(), inner });
    service.nudge();
  };
  const inner = i === (place?.step ?? 0) ? place?.inner : undefined;

  /** Between two parts: at the ends worked out for the lesson, before the mistakes come back, and every twelve of those. */
  const ends = useMemo(() => partEnds(steps), [steps]);
  const partEnd = (at: number, last: number) => !isTest && at < last && (ends.includes(at) || (at > steps.length && (at - steps.length) % PART_STEPS === 0));

  const advance = async (score: number | null, retry?: string, fixed?: { id: string; score: number }) => {
    const first = i < steps.length;
    const next = score === null || !first ? scores : [...scores, score];
    const back = retry && first ? [...again, retry] : again;
    const left = fixed ? open.filter((id) => id !== fixed.id) : retry && first ? [...open, retry] : open;
    // The first answer counts in full, a mistake put right counts for half.
    const extra = bonus + (fixed ? fixed.score / 2 : 0);
    setScores(next);
    setAgain(back);
    setOpen(left);
    setBonus(extra);
    const at = i + 1;
    const last = steps.length + back.length;
    if (at < last) {
      // Another round after the lesson was finished is not a place to come back to.
      if (!rounds) savePlace(profileId, unitId, lessonId, { ...(v && { v }), step: at, of: steps.length, scores: next, again: back, open: left, bonus: extra, ms: Date.now() - start, at: Date.now() });
      const end = partEnd(at, last);
      const coming = steps[at]?.kind ?? 'exercise';
      if (evening?.leave(end ? 'part' : 'task', STEP_SECONDS[coming] * 1000)) return evening.onLeave();
      setPaused(end);
      setI(at);
      globalThis.scrollTo?.({ top: 0 });
      return;
    }
    const total = next.length ? Math.min(1, (next.reduce((a, b) => a + b, 0) + extra) / next.length) : 1;
    const r = await learning.completeLesson(profileId, unitId, lessonId, total, Date.now() - start, rounds > 0);
    savePlace(profileId, unitId, lessonId, null);
    if (rounds === 0) evening?.onFinished(`${unitId}/${lessonId}`);
    service.nudge(true);
    playSound('done');
    setResult({ ...r, score: total });
  };

  /** Straight from the last screen: once more what is still wrong. */
  const anotherRound = () => {
    setAgain([...again, ...open]);
    setI(i + 1);
    setPaused(false);
    setRounds(rounds + 1);
    setStart(Date.now());
    setResult(null);
  };

  const onExercise = async (step: Extract<Step, { kind: 'exercise' }>, o: ExerciseOutcome) => {
    if (!claim()) return;
    await learning.attempt(profileId, { unitId, exercise: step.exercise, score: o.score, errorTags: o.errorTags, durationMs: o.durationMs, evaluator: o.evaluator });
    if (!o.correct && o.answer) setMisses((m) => (m.some((x) => x.id === step.id) ? m : [...m, { id: step.id, prompt: askedIn(step.exercise), answer: o.answer! }]));
    const id = `${unitId}/${step.id}`;
    if (i < steps.length) evening?.onStep({ id, ok: o.correct || step.exercise.kind === 'shadowing' });
    else if (o.correct) evening?.onFixed(id);
    // Speaking tasks are judged by the learner, so "Hard" there is an honest answer and not a mistake to repeat.
    await advance(o.score, !isTest && !o.correct && step.exercise.kind !== 'shadowing' ? step.id : undefined, i >= steps.length && o.correct && open.includes(step.id) ? { id: step.id, score: o.score } : undefined);
  };
  const onContent = async (step: Step, skill: 'listening' | 'reading' | 'writing' | 'speaking', tags: GrammarTag[], o: ContentOutcome) => {
    if (!claim()) return;
    await learning.attempt(profileId, { unitId, exercise: { id: step.id, skill, tags }, score: o.score, errorTags: o.errorTags as GrammarTag[], durationMs: o.durationMs, evaluator: skill === 'writing' || skill === 'speaking' ? 'llm' : 'exact' });
    evening?.onStep({ id: `${unitId}/${step.id}`, ok: o.score >= 0.6 });
    await advance(o.score);
  };

  if (result)
    return (
      <Finish
        unitId={unitId}
        lessonId={lessonId}
        score={result.score}
        xp={result.xp}
        passedUnit={result.passedUnit}
        newlyLit={result.newlyLit}
        misses={misses.filter((m) => !rounds || open.includes(m.id))}
        {...(!isTest && open.length > 0 && result.score < PASS_SCORE && { onRetry: anotherRound, retries: open.length })}
        {...(evening && { onCarryOn: evening.onCarryOn })}
      />
    );

  const step = queue[i];
  if (!step) return <p>This lesson has no steps.</p>;
  const stop = () => go({ name: 'home' });
  const top = evening?.top ?? (
    <div className="runner-top">
      <button type="button" onClick={stop}>
        Stop
      </button>
      <ProgressBar value={Math.min(1, i / steps.length)} label="Lesson progress" />
      <span className="count small muted">{i >= steps.length ? 'One more try' : steps.length > 1 ? `${i + 1} of ${steps.length}` : ''}</span>
    </div>
  );
  if (paused) {
    const missed = i === steps.length;
    return (
      <section className="stack runner">
        {top}
        <div className="card play">
          <div className="play-body stack center pause">
            <h1>{missed ? 'Now the ones you missed' : i > steps.length ? 'Keep going' : `Part ${ends.indexOf(i) + 1} of ${ends.length} done`}</h1>
            <p className="big">{missed ? `${again.length === 1 ? 'One question comes' : `${again.length} questions come`} back. Each one you get right now counts for half.` : `Your place is kept if you stop here.`}</p>
          </div>
          <Dock
            actions={
              <>
                {!evening && (
                  <button type="button" onClick={stop}>
                    Stop here
                  </button>
                )}
                <button type="button" className="primary" autoFocus onClick={() => setPaused(false)}>
                  Carry on
                </button>
              </>
            }
          />
        </div>
      </section>
    );
  }
  const writingTask = step.kind === 'writing' ? unit.writing.find((x) => x.id === step.id) : undefined;
  return (
    <section className="stack runner">
      {top}
      <div className="between runner-title">
        <h1>
          {isTest ? 'Unit test' : lesson?.title} <span className="muted small unit-nr">Unit {unit.number}</span>
        </h1>
        {evening && steps.length > 1 && <span className="count small muted">{i >= steps.length ? 'One more try' : `${i + 1} of ${steps.length}`}</span>}
      </div>
      <div key={`${step.id}-${i}`} className="step">
        {step.kind === 'exercise' && <ExercisePlayer exercise={step.exercise} grammar={grammarFor(step.exercise.tags)} level={unit.level} test={isTest} onDone={(o) => void onExercise(step, o)} />}
        {step.kind === 'dialogue' && <DialogueView d={unit.dialogue} scene={{ place: placeOfUnit(unit.number), phone: byPhone(unit.number) }} saved={inner} onKeep={keepInner} onDone={(o) => void onContent(step, 'listening', [], o)} />}
        {step.kind === 'grammar' && <GrammarView g={unit.grammar.find((g) => g.id === step.id)!} onDone={() => claim() && void advance(null)} />}
        {step.kind === 'reading' && <ReadingView r={unit.readings.find((r) => r.id === step.id)!} saved={inner} onKeep={keepInner} onDone={(o) => void onContent(step, 'reading', [], o)} />}
        {step.kind === 'writing' && writingTask && <WritingView w={writingTask} level={unit.level} saved={inner} onKeep={keepInner} onDone={(o) => void onContent(step, 'writing', writingTask.targetTags, o)} />}
        {step.kind === 'roleplay' && adapters.llm.name === 'offline' && <LessonTalk unit={unit} saved={inner} onKeep={keepInner} onDone={(o) => void onContent(step, 'speaking', [], o)} />}
        {step.kind === 'roleplay' && adapters.llm.name !== 'offline' && <RoleplayView rp={unit.roleplay} level={unit.level} saved={inner} onKeep={keepInner} me={me?.settings.displayName} onDone={(o) => void onContent(step, 'speaking', [], o)} />}
      </div>
    </section>
  );
}

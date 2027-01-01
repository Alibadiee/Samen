import type { Exercise, Unit } from '../content/schema';

export type Step =
  | { kind: 'dialogue'; id: string }
  | { kind: 'grammar'; id: string }
  | { kind: 'reading'; id: string }
  | { kind: 'writing'; id: string }
  | { kind: 'roleplay'; id: string }
  | { kind: 'exercise'; id: string; exercise: Exercise };

/** Every step of a lesson or test, as the course file has them. */
export function allSteps(unit: Unit, lessonId: string): Step[] {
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

/** Longest lesson, in steps. What does not fit is practised on later evenings (`pickExercises`), where it is worth more. */
export const LESSON_STEPS = 18;
/** At most this many of one kind in a row, and about this share of a lesson. */
const KIND_RUN = 3;

/** From picking the right answer to making a whole sentence. */
const EASY_FIRST: Exercise['kind'][] = ['multipleChoice', 'listenChoose', 'minimalPair', 'gapFill', 'conjugate', 'wordOrder', 'dictation', 'transform', 'errorSpot', 'translate', 'dialogueComplete', 'shadowing', 'speakAnswer'];

type ExerciseStep = Extract<Step, { kind: 'exercise' }>;
/** De or het, spelling and writing down what was said: worth a little, not a whole row of them. */
const isSmall = (e: Exercise) => e.kind === 'dictation' || e.tags.every((t) => t === 'article' || t === 'spelling');

/** A varied choice from a run of exercises: one of each kind in turn, easier kinds first. */
function varied(run: ExerciseStep[], max: number): ExerciseStep[] {
  const small = run.filter((s) => isSmall(s.exercise)).slice(0, 1);
  const pool = run.filter((s) => !isSmall(s.exercise) || small.includes(s));
  const piles = EASY_FIRST.map((k) => pool.filter((s) => s.exercise.kind === k)).filter((p) => p.length > 0);
  const out: ExerciseStep[] = [];
  for (let round = 0; piles.some((p) => p.length > round); round++) {
    // One kind left over would be a long row of the same thing.
    const left = piles.filter((p) => p.length > round);
    if (left.length === 1 && round >= KIND_RUN - (piles.length > 1 ? 1 : 0)) break;
    for (const p of left) if (out.length < max) out.push(p[round]!);
  }
  return out;
}

/**
 * The steps of a lesson as it is played: at most eighteen, kinds of exercise taking turns, and each explanation followed by
 * practice on its own point before the next one comes. Writing and acting come after their warm-up. Tests stay as they are.
 */
export function lessonSteps(unit: Unit, lessonId: string): Step[] {
  const inFile = allSteps(unit, lessonId);
  if (lessonId === 'test') return inFile;
  // First the sentences you will need, then the text or the conversation that uses them.
  const isLast = (s: Step) => s.kind === 'writing' || s.kind === 'roleplay';
  const all = [...inFile.filter((s) => !isLast(s)), ...inFile.filter(isLast)];
  const room = LESSON_STEPS - all.filter((s) => s.kind !== 'exercise').length;
  const total = all.length - (LESSON_STEPS - room);
  const out: Step[] = [];
  let i = 0;
  while (i < all.length) {
    const points: Step[] = [];
    while (i < all.length && all[i]!.kind !== 'exercise') points.push(all[i++]!);
    const run: ExerciseStep[] = [];
    for (let s = all[i]; s?.kind === 'exercise'; s = all[++i]) run.push(s);
    const max = Math.max(1, Math.floor((room * run.length) / Math.max(1, total)));
    const tagOf = (s: Step) => unit.grammar.find((g) => g.id === s.id)?.tag;
    const rules = points.filter((s) => s.kind === 'grammar');
    if (rules.length < 2 || !run.length) {
      out.push(...points, ...varied(run, max));
      continue;
    }
    out.push(...points.filter((s) => s.kind !== 'grammar'));
    let left = run;
    rules.forEach((rule, k) => {
      out.push(rule);
      const last = k === rules.length - 1;
      // After the last explanation everything is mixed, which is what makes you choose the rule yourself.
      const mine = last ? left : left.filter((s) => s.exercise.tags.includes(tagOf(rule)!));
      const taken = varied(mine, last ? max - (run.length - left.length) : Math.floor(max / (rules.length + 1)));
      left = left.filter((s) => !taken.includes(s));
      out.push(...taken);
    });
  }
  return out;
}

/** Usual time for one step, for planning only. */
export const STEP_SECONDS: Record<Step['kind'], number> = { dialogue: 240, grammar: 120, reading: 240, writing: 480, roleplay: 300, exercise: 40 };

/** Longest run of steps before a pause. */
export const PART_STEPS = 12;

/**
 * Where the parts of a lesson end: even parts of at most twelve steps. An explanation is never the last thing before a
 * pause, because it belongs with the practice after it.
 */
export function partEnds(steps: readonly Pick<Step, 'kind'>[]): number[] {
  const parts = Math.max(1, Math.ceil(steps.length / (PART_STEPS - 1)));
  return Array.from({ length: parts }, (_, k) => {
    const end = Math.round(((k + 1) * steps.length) / parts);
    return end < steps.length && steps[end - 1]!.kind === 'grammar' ? end - 1 : end;
  });
}

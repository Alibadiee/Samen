import type { Exercise, Unit } from '../content/schema';

export type Step =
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

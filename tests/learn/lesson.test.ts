import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UNITS } from '../../src/content/load';
import { allSteps, lessonSteps, LESSON_STEPS } from '../../src/learn/lesson';

const lessons = UNITS.flatMap((u) => u.lessons.map((l) => ({ u, l, steps: lessonSteps(u, l.id) })));

describe('lessons as they are played', () => {
  it('are short, varied, and lose no explanation, text or conversation', () => {
    for (const { u, l, steps } of lessons) {
      const at = `${u.id}/${l.id}`;
      expect(steps.length, at).toBeLessThanOrEqual(LESSON_STEPS);
      expect(new Set(steps.map((s) => s.id)).size, at).toBe(steps.length);
      const content = (all: typeof steps) => all.filter((s) => s.kind !== 'exercise').map((s) => s.id).sort();
      expect(content(steps), at).toEqual(content(allSteps(u, l.id)));
      let run = 0;
      steps.forEach((s, i) => {
        const before = steps[i - 1];
        run = s.kind === 'exercise' && before?.kind === 'exercise' && before.exercise.kind === s.exercise.kind ? run + 1 : 1;
        expect(run, `${at} step ${i + 1}`).toBeLessThanOrEqual(3);
      });
    }
    if (process.env.SIM_DEBUG)
      for (const { u, l, steps } of lessons.filter((x) => ['u01', 'u10', 'u25'].includes(x.u.id)))
        console.log(u.id, l.id, `${steps.length} of ${l.steps.length}`, steps.map((s) => (s.kind === 'exercise' ? s.exercise.kind : s.kind.toUpperCase())).join(' '));
  });

  it('follow an explanation with practice on that point', () => {
    for (const { u, l, steps } of lessons)
      steps.forEach((s, i) => {
        if (s.kind !== 'grammar') return;
        const next = steps[i + 1];
        expect(next?.kind, `${u.id}/${l.id}`).toBe('exercise');
      });
  });

  it('a unit test keeps every question', () => {
    for (const u of UNITS) expect(lessonSteps(u, 'test')).toEqual(allSteps(u, 'test'));
  });
});

it('no animation in the style sheet is defined twice: the second would quietly replace the first', () => {
  const names = [...readFileSync('src/ui/base.css', 'utf8').matchAll(/@keyframes ([\w-]+)/g)].map((m) => m[1]);
  expect(new Set(names).size).toBe(names.length);
});

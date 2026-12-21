import { checkAll, unitFiles } from '../../scripts/content-node';

describe('course content', () => {
  it('has 32 units and every unit passes validation with no warnings', () => {
    expect(unitFiles()).toHaveLength(32);
    const { issues, unitCount } = checkAll();
    expect(issues.map((i) => `${i.unitId} ${i.where}: ${i.message}`)).toEqual([]);
    expect(unitCount).toBe(32);
  }, 60_000);
});

import { lessonSteps } from '../../src/ui/screens/LessonRunner';
import { UNITS } from '../../src/content/load';

describe('lessons', () => {
  it('every lesson step and unit-test item resolves to content', () => {
    for (const u of UNITS) {
      for (const l of u.lessons) expect(lessonSteps(u, l.id).length, `${u.id}/${l.id}`).toBe(l.steps.length);
      expect(lessonSteps(u, 'test').length, `${u.id} test`).toBe(u.unitTest.length);
      expect(lessonSteps(u, 'test').every((s) => s.kind === 'exercise')).toBe(true);
    }
  });
});

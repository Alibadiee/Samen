import { checkAll, unitFiles } from '../../scripts/content-node';

describe('course content', () => {
  it('has 32 units and every unit passes validation with no warnings', () => {
    expect(unitFiles()).toHaveLength(32);
    const { issues, unitCount } = checkAll();
    expect(issues.map((i) => `${i.unitId} ${i.where}: ${i.message}`)).toEqual([]);
    expect(unitCount).toBe(32);
  }, 60_000);
});

import { allSteps } from '../../src/learn/lesson';
import { UNITS } from '../../src/content/load';

describe('lessons', () => {
  it('every lesson step and unit-test item resolves to content', () => {
    for (const u of UNITS) {
      for (const l of u.lessons) expect(allSteps(u, l.id).length, `${u.id}/${l.id}`).toBe(l.steps.length);
      expect(allSteps(u, 'test').length, `${u.id} test`).toBe(u.unitTest.length);
      expect(allSteps(u, 'test').every((s) => s.kind === 'exercise')).toBe(true);
    }
  });
});

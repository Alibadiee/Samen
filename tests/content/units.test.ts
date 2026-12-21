import { checkAll, unitFiles } from '../../scripts/content-node';

describe('course content', () => {
  it('has 32 units and every unit passes validation with no warnings', () => {
    expect(unitFiles()).toHaveLength(32);
    const { issues, unitCount } = checkAll();
    expect(issues.map((i) => `${i.unitId} ${i.where}: ${i.message}`)).toEqual([]);
    expect(unitCount).toBe(32);
  }, 60_000);
});

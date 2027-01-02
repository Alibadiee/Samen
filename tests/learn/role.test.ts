import { expect, it } from 'vitest';
import { UNITS } from '../../src/content/load';
import { hearsRole, partnerLabel, roleTalk } from '../../src/learn/role';

const turn = (unit: number, i: number) => roleTalk(UNITS[unit - 1]!.roleplay, 'office', false).turns[`t${i}`]!;
const hears = (unit: number, i: number, said: string) => hearsRole(UNITS, turn(unit, i), [said]);

it('every example of every roleplay is understood, and leads on to the last turn', () => {
  for (const u of UNITS) {
    const t = roleTalk(u.roleplay, 'office', false);
    for (const x of Object.values(t.turns)) for (const say of x.replies![0]!.say) expect(hearsRole(UNITS, x, [say]), say).toMatchObject({ text: say });
    expect(Object.values(t.turns).filter((x) => x.replies![0]!.to === '')).toHaveLength(1);
    expect(partnerLabel(u.roleplay)).toMatch(/^\p{Lu}.{1,30}$/u);
  }
});

it('understands another answer in Dutch, and nothing that is not', () => {
  // "En wanneer lever je het verslag in?"
  expect(hears(12, 1, 'Op vrijdag')).toBeTruthy();
  expect(hears(12, 1, 'Morgen ben ik klaar')).toBeTruthy();
  for (const no of ['bla bla', 'x', 'I do not know', 'asdf qwer zxcv']) expect(hears(12, 1, no), no).toBeNull();
  expect(hears(12, 1, 'Kunt u dat herhalen?')).toBe('again');
});

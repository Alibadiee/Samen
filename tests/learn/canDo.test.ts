import 'fake-indexeddb/auto';
import { existsSync } from 'node:fs';
import { UNITS } from '../../src/content/load';
import { questionOf, TABLE_QUESTIONS, TREATS, treatOf } from '../../src/content/together';
import { addDays, isoWeek } from '../../src/core/days';
import { SamenService } from '../../src/app/service';
import { Learning } from '../../src/app/learning';
import { canDoReport, canDoText } from '../../src/learn/canDo';

describe('what you can do now', () => {
  it('grows house by house, newest first', async () => {
    const svc = await SamenService.start(`can-${Math.random()}`, { autoSyncMs: 0 });
    const learning = new Learning(svc, UNITS);
    const p = await svc.createProfile('Ali', 'tulip');
    expect(canDoReport(UNITS, await svc.profileState(p))).toMatchObject({ done: [], skipped: [], next: { unit: { id: 'u01' }, done: 0 } });
    for (const u of UNITS.slice(0, 2)) for (const l of u.lessons) await learning.completeLesson(p, u.id, l.id, 0.9, 1000);
    const r = canDoReport(UNITS, await svc.profileState(p));
    expect(r.done.map((u) => u.id)).toEqual(['u02', 'u01']);
    expect(r.next?.unit.id).toBe('u03');
  });

  it('reads as a list about you', () => {
    expect(canDoText('Can order a coffee.')).toBe('Order a coffee');
    for (const u of UNITS) for (const c of u.canDo) expect(c.text, `${u.id} ${c.id}`).toMatch(/^Can /);
  });
});

describe('together, away from the screen', () => {
  it('has one treat from Monday to Sunday and another one the week after', () => {
    for (let k = 0; k < 40; k++) {
      const day = addDays('2026-12-28', k);
      expect(treatOf(addDays(day, 1)) === treatOf(day)).toBe(isoWeek(addDays(day, 1)) === isoWeek(day));
    }
  });
  it('has a picture for every treat, and a new question every day', () => {
    for (const t of TREATS) expect(existsSync(`public/pics/${t.pic}.svg`), t.pic).toBe(true);
    expect(new Set(TABLE_QUESTIONS.map((_, k) => questionOf(addDays('2027-01-01', k)))).size).toBe(TABLE_QUESTIONS.length);
  });
});

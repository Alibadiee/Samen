import { UNITS } from '../../src/content/load';
import { lessonKey, nextLesson, openedUnits, type Course } from '../../src/learn/planner';

const baseInput = (over: Partial<Course> = {}): Course => ({ units: UNITS, completedLessonIds: new Set(), startUnitId: 'u01', testedOutUnitIds: [], ...over });

describe('lesson order', () => {
  it('starts at the placement unit and skips tested-out units', () => {
    expect(nextLesson(baseInput())!.unit.id).toBe('u01');
    const u5 = UNITS.find((u) => u.id === 'u05')!;
    const done = new Set(u5.lessons.map((l) => lessonKey('u05', l.id)));
    const n = nextLesson(baseInput({ startUnitId: 'u05', completedLessonIds: done, testedOutUnitIds: ['u06'] }))!;
    expect(n.unit.id).toBe('u07');
    expect(n.lesson.id).toBe(UNITS.find((u) => u.id === 'u07')!.lessons[0]!.id);
  });

  it('a lesson done in one unit does not count for another unit with the same lesson id', () => {
    const done = new Set([lessonKey('u02', 'les-1')]);
    expect(nextLesson(baseInput({ completedLessonIds: done }))!.lesson.id).toBe('les-1');
  });

  it('opened units run from the start unit to the furthest one touched', () => {
    const ids = openedUnits(baseInput({ startUnitId: 'u03', completedLessonIds: new Set([lessonKey('u05', 'les-1')]), testedOutUnitIds: ['u01'] })).map((u) => u.id);
    expect(ids).toEqual(['u01', 'u03', 'u04', 'u05']);
  });
});

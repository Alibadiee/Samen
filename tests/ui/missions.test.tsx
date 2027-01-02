// @vitest-environment jsdom
import { existsSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MISSIONS, phraseOf } from '../../src/content/missions';
import { foldProfile } from '../../src/core/fold';
import { doneSince, missionFor, missionKey } from '../../src/learn/missions';
import { AppContext, type AppCtx } from '../../src/ui/context';
import { MissionCard } from '../../src/ui/components/MissionCard';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('missions', () => {
  it('use phrases and pictures that exist, and every mission once', () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    for (const m of MISSIONS) {
      expect(existsSync(`public/pics/${m.pic}.svg`), m.pic).toBe(true);
      for (const id of m.say) expect(phraseOf(id), id).toBeTruthy();
    }
  });

  it('come in order, a skipped one later, and after the last the oldest again', () => {
    const st = foldProfile('p', []);
    expect(missionFor(st)).toBe(MISSIONS[0]);
    expect(missionFor(st, [MISSIONS[0]!.id])).toBe(MISSIONS[1]);
    expect(missionFor(st, MISSIONS.map((m) => m.id))).toBe(MISSIONS[0]);
    expect([0, 2, 3, 11, 12].map((day) => MISSIONS.indexOf(missionFor(st, [], day)))).toEqual([0, 0, 1, 3, 0]);
    MISSIONS.forEach((m, i) => (st.exerciseLastWall[missionKey(m.id)] = 1000 - i));
    expect(missionFor(st)).toBe(MISSIONS.at(-1));
    expect(doneSince(st, 1000)).toBe(MISSIONS[0]);
    expect(doneSince(st, 1001)).toBeUndefined();
  });

  it('can be changed and ticked off', async () => {
    const learning = { attempt: vi.fn(() => Promise.resolve()), awardXp: vi.fn(() => Promise.resolve()) };
    const st = foldProfile('p', []);
    const card = () => (
      <AppContext.Provider value={{ learning, profileId: 'p' } as unknown as AppCtx}>
        <MissionCard st={{ ...st }} dayStart={500} />
      </AppContext.Provider>
    );
    const { rerender } = render(card());
    fireEvent.click(screen.getByText('Another one'));
    expect(screen.getByText(MISSIONS[1]!.title)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByText('They answered in English')));
    expect(learning.attempt).toHaveBeenCalledExactlyOnceWith('p', expect.objectContaining({ unitId: 'mission', exercise: { id: MISSIONS[1]!.id, skill: 'speaking', tags: [] } }));
    st.exerciseLastWall[missionKey(MISSIONS[1]!.id)] = 600;
    rerender(card());
    expect(screen.getByText('Zullen we Nederlands praten?')).toBeTruthy();
    expect(screen.queryByText('I did it')).toBeNull();
  });
});

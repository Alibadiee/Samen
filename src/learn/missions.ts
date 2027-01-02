import { MISSIONS, type Mission } from '../content/missions';
import type { ProfileState } from '../core/fold';

/** Missions are kept as exercises of a unit that no file has. The learner says so, nobody checks, so they say nothing of a skill. */
export const MISSION_UNIT = 'mission';
export const missionKey = (id: string) => `${MISSION_UNIT}/${id}`;
export const MISSION_XP = 15;

type Done = Pick<ProfileState, 'exerciseLastWall'>;
export const missionsDone = (st: Done) => MISSIONS.filter((m) => st.exerciseLastWall[missionKey(m.id)] !== undefined).length;

/** The one that was done since this moment, if any. */
export const doneSince = (st: Done, since: number): Mission | undefined => MISSIONS.find((m) => (st.exerciseLastWall[missionKey(m.id)] ?? 0) >= since);

/**
 * What to do on a day: in order, and after the last one the one done longest ago. A skipped one waits until the others are
 * done. One that is left alone makes way after three days, and returns when three others have had their turn.
 */
export function missionFor(st: Done, skipped: readonly string[] = [], day = 0): Mission {
  const last = (m: Mission) => st.exerciseLastWall[missionKey(m.id)] ?? 0;
  const at = (m: Mission) => skipped.indexOf(m.id);
  return [...MISSIONS].sort((a, b) => last(a) - last(b) || at(a) - at(b) || MISSIONS.indexOf(a) - MISSIONS.indexOf(b))[Math.floor(day / 3) % 4]!;
}

import { SOUNDS, type Sound } from '../content/sounds';
import type { ProfileState } from '../core/fold';

/** Recorded like exercises, in a unit of their own that no unit file has. */
export const SOUND_UNIT = 'sounds';
export const soundKey = (id: string) => `${SOUND_UNIT}/${id}`;

/** The sound of tonight, one a day until all are done. After that they wait on the page, for whoever wants them again. */
export function soundFor(st: Pick<ProfileState, 'exerciseLastWall'>, before = Infinity): Sound | undefined {
  const last = (s: Sound) => st.exerciseLastWall[soundKey(s.id)];
  if (SOUNDS.some((s) => (last(s) ?? 0) >= before)) return undefined;
  return SOUNDS.find((s) => last(s) === undefined);
}

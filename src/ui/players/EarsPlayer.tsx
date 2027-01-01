import type { Real } from '../../content/real';
import type { Sound } from '../../content/sounds';
import { RealPlayer } from './RealPlayer';
import { SoundPlayer } from './SoundPlayer';

/** A lesson for the ears, whichever kind it is. */
export function EarsPlayer({ lesson, ...rest }: { lesson: Sound | Real; inEvening?: boolean; onClose: () => void; onDone: (xp: number) => void }) {
  return 'lines' in lesson ? <RealPlayer real={lesson} {...rest} /> : <SoundPlayer sound={lesson} {...rest} />;
}

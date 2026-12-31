import type { Doing, ActorState, Mood, Pose, StoryLine } from '../../content/stories';

/** Someone on the stage at one moment. */
export interface Placed extends ActorState {
  name: string;
  pose: Pose;
  mood: Mood;
  /** Looks left (-1), at you (0) or right (1). */
  look: number;
}

const GREETING = /^(hoi|hallo|hé|hey|goedemorgen|goedemiddag|goedenavond|goedendag|dag|doei|tot (ziens|straks|morgen|zo|dan))\b/i;
const CALM: Pose[] = ['explain', 'rest', 'hips', 'explain', 'rest', 'think'];

/** A gesture that fits a line, for lines without stage directions. The same line always gets the same one. */
export function gesture(text: string, i: number): { pose: Pose; mood: Mood } {
  if (GREETING.test(text)) return { pose: 'wave', mood: 'happy' };
  if (/\b(helaas|jammer|sorry|pijn|ziek|kapot|kwijt)\b/i.test(text)) return { pose: 'shrug', mood: 'sad' };
  if (text.trim().endsWith('?')) return { pose: i % 2 ? 'shrug' : 'explain', mood: 'neutral' };
  if (text.includes('!')) return { pose: 'cheer', mood: 'happy' };
  return { pose: CALM[i % CALM.length]!, mood: 'happy' };
}

type Scene = { start: Record<string, Doing>; lines: Pick<StoryLine, 'speaker' | 'nl' | 'do'>[] };

/**
 * Where everyone is and what they do while line `at` is said; -1 is before the first line. Places, clothes and things in
 * hands stay until they change. Gestures, moods and looks last one line, and people look at whoever is speaking.
 */
export function stageAt({ start, lines }: Scene, at: number): Placed[] {
  const lasting = new Map(Object.entries(start).map(([name, d]) => [name, { ...d }]));
  for (const l of lines.slice(0, at + 1))
    for (const [name, d] of Object.entries(l.do ?? {})) {
      const s = lasting.get(name);
      if (s) for (const k of ['x', 'y', 'hold', 'wear', 'away'] as const) if (d[k] !== undefined) Object.assign(s, { [k]: d[k] });
    }
  const line = lines[at];
  const xOf = (name?: string) => (name ? lasting.get(name)?.x : undefined);
  // The speaker turns to whoever spoke last, or to the next one at the start.
  const other = line && ([...lines.slice(0, at)].reverse().find((l) => l.speaker !== line.speaker) ?? lines.slice(at + 1).find((l) => l.speaker !== line.speaker))?.speaker;
  return [...lasting].map(([name, s]) => {
    const now = at < 0 ? start[name]! : (line?.do?.[name] ?? {});
    const own = line?.speaker === name ? gesture(line.nl, at) : null;
    const to = xOf(own ? other : line?.speaker);
    return {
      ...s,
      name,
      x: s.x ?? 0,
      pose: now.pose ?? (s.hold === 'phone' ? 'eat' : s.hold ? 'hold' : (own?.pose ?? 'rest')),
      mood: now.mood ?? own?.mood ?? s.mood ?? 'happy',
      look: now.look ?? (to === undefined || to === s.x ? 0 : Math.sign(to - (s.x ?? 0))),
    };
  });
}

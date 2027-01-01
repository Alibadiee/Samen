import { z } from 'zod';
import raw from '../../content/stories.json';
import { Dialogue } from './schema';
import type { SpokenLine } from './spoken';

/**
 * Little animated stories: a funny everyday conversation, acted out by the characters. A story is a conversation as in the
 * units (so it can be recorded and acted out in the same way) with stage directions. The stage is 640 wide and 400 high.
 */
export const Pose = z.enum(['rest', 'wave', 'point', 'explain', 'shrug', 'hips', 'think', 'hold', 'give', 'eat', 'cheer', 'phone']);
export const Mood = z.enum(['happy', 'neutral', 'surprised', 'angry', 'sad', 'sly']);
export const Item = z.enum(['wafels', 'cheese', 'phone', 'fries', 'umbrella', 'brokenUmbrella', 'cake', 'tin', 'cup', 'bitterbal', 'flowers']);
export const Wear = z.enum(['apron', 'raincoat', 'helmet', 'partyhat', 'headphones']);
export const Place = z.enum(['supermarket', 'cheese', 'cafe', 'street', 'bikes', 'home', 'party', 'office', 'beach', 'train']);

export const Doing = z.strictObject({
  x: z.number().min(-120).max(760).optional(),
  /** Above the ground: for a flying gull, or someone sitting. */
  y: z.number().min(-60).max(300).optional(),
  hold: Item.or(z.literal('')).optional(),
  wear: Wear.optional(),
  /** Not on the stage. */
  away: z.boolean().optional(),
  pose: Pose.optional(),
  mood: Mood.optional(),
  look: z.number().min(-1).max(1).optional(),
});

/** The gull. He says nothing, but he is often there. */
export const GULL = 'Meeuw';

export const Story = Dialogue.extend({
  /** What the title means. */
  titleEn: z.string(),
  level: z.enum(['A1.2', 'A2.1', 'A2.2']),
  place: Place,
  rain: z.boolean().optional(),
  /** Two things to say yourself. */
  tips: z.array(z.object({ nl: z.string(), en: z.string(), fa: z.string() })).min(1).max(3),
  /** Everyone who appears, and where they start. A thing that stands somewhere by itself is listed by its kind. */
  start: z.record(z.string(), Doing.required({ x: true })),
  lines: z
    .array(
      z.object({
        speaker: z.string(),
        nl: z.string().min(1).max(160),
        en: z.string().min(1).max(200),
        do: z.record(z.string(), Doing).optional(),
        /** Heard just before the line. */
        sound: z.enum(['ping', 'gull', 'pop']).optional(),
      }),
    )
    .min(8)
    .max(16),
});
export const StoryFile = z.array(Story);

export type Pose = z.infer<typeof Pose>;
export type Mood = z.infer<typeof Mood>;
export type Item = z.infer<typeof Item>;
export type Wear = z.infer<typeof Wear>;
export type Place = z.infer<typeof Place>;
export type Doing = z.infer<typeof Doing>;
export type Story = z.infer<typeof Story>;
export type StoryLine = Story['lines'][number];
export type ActorState = Pick<Doing, 'y' | 'hold' | 'wear' | 'away'> & { x: number };

/** From easy to harder. Checked by content:check and the tests, so parsing here is light. */
export const STORIES = raw as unknown as Story[];

export const storyLines = (s: Story): SpokenLine[] => s.lines.map((l) => ({ text: l.nl, speaker: l.speaker, voice: s.speakers.find((x) => x.name === l.speaker)?.voice }));

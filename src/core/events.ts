import { z } from 'zod';

export const SCHEMA_VERSION = 1;

export const SKILLS = ['listening', 'speaking', 'reading', 'writing', 'grammar'] as const;
export const Skill = z.enum(SKILLS);
export type Skill = z.infer<typeof Skill>;

export const LEVELS = ['A1.1', 'A1.2', 'A2.1', 'A2.2', 'B1.1', 'B1.2'] as const;
export const CefrLevel = z.enum(LEVELS);
export type CefrLevel = z.infer<typeof CefrLevel>;

const Id = z.string().min(1).max(200);
const Uuid = z.uuid();

/** Settings that can be edited, and therefore can conflict between devices. */
export const SettingValueSchemas = {
  displayName: z.string().trim().min(1).max(40),
  avatar: z.string().min(1).max(40),
  dailyGoalMinutes: z.number().int().min(10).max(120),
  showPersianNotes: z.boolean(),
  startUnitId: z.string().min(1).max(40),
  targetRetention: z.number().min(0.8).max(0.97),
} as const;
export type SettingField = keyof typeof SettingValueSchemas;
export const SETTING_FIELDS = Object.keys(SettingValueSchemas) as SettingField[];
export const SettingField = z.enum(SETTING_FIELDS as [SettingField, ...SettingField[]]);

/** Conflicts can also arise on the placement choice. */
export const ConflictField = z.union([SettingField, z.literal('placement')]);
export type ConflictField = z.infer<typeof ConflictField>;

export const ProfileCreatedPayload = z.object({
  displayName: SettingValueSchemas.displayName,
  avatar: SettingValueSchemas.avatar,
  showPersianNotes: z.boolean(),
  dailyGoalMinutes: SettingValueSchemas.dailyGoalMinutes,
});

export const SettingChangedPayload = z
  .object({
    field: SettingField,
    value: z.unknown(),
    /** Id of the latest event for this field that this device had seen when the change was made. */
    base: Id.nullable(),
  })
  .superRefine((p, ctx) => {
    const r = SettingValueSchemas[p.field].safeParse(p.value);
    if (!r.success) ctx.addIssue({ code: 'custom', message: `Invalid value for ${p.field}` });
  });

export const ConflictResolvedPayload = z.object({
  field: ConflictField,
  chosenEventId: Id,
  discardedEventIds: z.array(Id).min(1),
});

export const SkillEstimate = z.object({ level: CefrLevel, confidence: z.number().min(0).max(1) });

export const PlacementTakenPayload = z.object({
  perSkill: z.record(Skill, SkillEstimate),
  startUnitId: z.string().min(1),
  testedOutUnitIds: z.array(z.string()),
  base: Id.nullable(),
});

export const Rating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

export const ReviewPayload = z.object({
  cardId: z.string().min(1).max(200),
  rating: Rating,
  durationMs: z.number().int().min(0).max(3_600_000),
});

export const Evaluator = z.enum(['rule', 'llm', 'self', 'exact']);
export const AttemptPayload = z.object({
  exerciseId: z.string().min(1),
  skill: Skill,
  score: z.number().min(0).max(1),
  errorTags: z.array(z.string()).max(50),
  durationMs: z.number().int().min(0).max(3_600_000),
  evaluator: Evaluator,
  /** Grammar tags the exercise practises (added after schema v1 shipped; optional so old events stay valid). */
  tags: z.array(z.string()).max(10).optional(),
});

export const LessonCompletedPayload = z.object({
  lessonId: z.string().min(1),
  unitId: z.string().min(1),
  score: z.number().min(0).max(1),
  durationMs: z.number().int().min(0).max(4 * 3_600_000),
  /** Finished with too many mistakes: the window is only half lit (added later; without it a lesson is fully lit). */
  half: z.boolean().optional(),
});

export const XpAwardedPayload = z.object({
  amount: z.number().int().min(0).max(10_000),
  reason: z.string().min(1).max(100),
  /** Minutes of Dutch listened to without answering anything (added later). They count as practice. */
  listened: z.number().min(0).max(240).optional(),
});

export const CoopResultPayload = z.object({
  sessionId: z.string().min(1),
  mode: z.enum(['wordDuel', 'grammarRelay', 'spotTheError', 'coopQuiz', 'roleplay', 'dictationSwap', 'flashcards']),
  partnerProfileId: Uuid,
  score: z.number().min(0),
  partnerScore: z.number().min(0),
});

/** A word or phrase saved with the star, or taken off the list again (added later). */
export const StarredPayload = z.object({
  /** "w:<unit>:<lexeme>", the card id without its direction. */
  item: z.string().min(1).max(200),
  on: z.boolean(),
});

/** A word the learner brought in, changed or took away again (added later). */
export const OwnWordPayload = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/),
  nl: z.string().min(1).max(60),
  article: z.enum(['de', 'het']).optional(),
  /** What it means, in any language. */
  en: z.string().min(1).max(120),
  example: z.object({ nl: z.string().min(1).max(200), en: z.string().min(1).max(200) }).optional(),
  on: z.boolean(),
});

/** A few sentences for the partner, on the fridge: the newest one hangs there, an empty one takes it off (added later). */
export const NotePayload = z.object({ text: z.string().max(280) });
/** A heart on the partner's note. */
export const NoteLikedPayload = z.object({ noteId: z.string().min(1).max(80) });

export const RolledBackPayload = z.object({
  /** Events of this profile after this stamp and before the rollback itself are ignored. */
  toHlc: z.string().regex(/^\d{15}:\d{5}:.+$/),
  reason: z.string().max(200),
});

const envelope = {
  id: Uuid,
  profileId: Uuid,
  deviceId: Uuid,
  hlc: z.string().regex(/^\d{15}:\d{5}:.+$/),
  seq: z.number().int().min(1),
  /** Minutes east of UTC on the device when the event was made, for local-day streaks. */
  tz: z.number().int().min(-840).max(840),
  schemaVersion: z.number().int().min(1),
};

export const EventSchema = z.discriminatedUnion('type', [
  z.object({ ...envelope, type: z.literal('profileCreated'), payload: ProfileCreatedPayload }),
  z.object({ ...envelope, type: z.literal('settingChanged'), payload: SettingChangedPayload }),
  z.object({ ...envelope, type: z.literal('conflictResolved'), payload: ConflictResolvedPayload }),
  z.object({ ...envelope, type: z.literal('placementTaken'), payload: PlacementTakenPayload }),
  z.object({ ...envelope, type: z.literal('review'), payload: ReviewPayload }),
  z.object({ ...envelope, type: z.literal('attempt'), payload: AttemptPayload }),
  z.object({ ...envelope, type: z.literal('lessonCompleted'), payload: LessonCompletedPayload }),
  z.object({ ...envelope, type: z.literal('xpAwarded'), payload: XpAwardedPayload }),
  z.object({ ...envelope, type: z.literal('coopResult'), payload: CoopResultPayload }),
  z.object({ ...envelope, type: z.literal('starred'), payload: StarredPayload }),
  z.object({ ...envelope, type: z.literal('ownWord'), payload: OwnWordPayload }),
  z.object({ ...envelope, type: z.literal('note'), payload: NotePayload }),
  z.object({ ...envelope, type: z.literal('noteLiked'), payload: NoteLikedPayload }),
  z.object({ ...envelope, type: z.literal('rolledBack'), payload: RolledBackPayload }),
]);

export type SamenEvent = z.infer<typeof EventSchema>;
export type EventType = SamenEvent['type'];
export type PayloadOf<T extends EventType> = Extract<SamenEvent, { type: T }>['payload'];

export class EventValidationError extends Error {
  constructor(
    message: string,
    readonly issues: unknown,
  ) {
    super(message);
  }
}

/** Validate an untrusted event (from Drive, an import, or storage written by an older app). */
export function parseEvent(raw: unknown): SamenEvent {
  const r = EventSchema.safeParse(raw);
  if (!r.success) throw new EventValidationError(`Invalid event: ${r.error.message}`, r.error.issues);
  return r.data;
}

/** Deterministic JSON (sorted keys) so two copies of the same event compare and hash identically. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const val = (v as Record<string, unknown>)[k];
      if (val !== undefined) out[k] = sortKeys(val);
    }
    return out;
  }
  return v;
}

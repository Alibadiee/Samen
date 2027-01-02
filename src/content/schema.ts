import { z } from 'zod';
import { GRAMMAR_TAG_IDS, type GrammarTag } from './taxonomy';

/** Course levels. A unit belongs to one. B1 is split into B1.1 and B1.2 only for readiness reporting. */
export const UnitLevel = z.enum(['A1.2', 'A2.1', 'A2.2', 'B1']);
export type UnitLevel = z.infer<typeof UnitLevel>;
export const SkillId = z.enum(['listening', 'speaking', 'reading', 'writing', 'grammar']);

const Tag = z.enum(GRAMMAR_TAG_IDS as [GrammarTag, ...GrammarTag[]]);
const Nl = z.string().min(1).max(600);
const En = z.string().min(1).max(600);
/** Optional short Persian note: a pronunciation tip, a false friend or a structural comparison. English text, Persian script allowed. */
const Fa = z.string().min(1).max(300).optional();
const LocalId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(60);
/** Accepted answers. The first is the model answer shown after a mistake. */
const Answers = z.array(z.string().min(1).max(300)).min(1).max(12);

export const LexemeEntry = z
  .object({
    id: LocalId,
    lemma: z.string().min(1).max(60),
    pos: z.enum(['noun', 'verb', 'adj', 'adv', 'prep', 'pron', 'conj', 'num', 'phrase', 'interj', 'det']),
    article: z.enum(['de', 'het']).optional(),
    plural: z.string().max(60).optional(),
    /** Verbs: present 3rd person singular, simple past singular, past participle, and perfect auxiliary. */
    verb: z
      .object({
        present3: z.string(),
        pastSg: z.string(),
        pastPl: z.string(),
        participle: z.string(),
        aux: z.enum(['hebben', 'zijn', 'hebben/zijn']),
        separablePrefix: z.string().optional(),
        reflexive: z.boolean().optional(),
        irregular: z.boolean(),
      })
      .optional(),
    /** Picture that shows the meaning: a file in `public/pics`. Left out where a picture would mislead. */
    pic: z.string().regex(/^[a-z0-9-]+$/).optional(),
    en: z.string().min(1).max(120),
    fa: z.string().max(120).optional(),
    example: z.object({ nl: Nl, en: En }),
    /** More sentences with the word, shown on its card. */
    more: z.array(z.object({ nl: Nl, en: En })).max(3).optional(),
    note: z.string().max(200).optional(),
    /** A word taught earlier, taught again here with a different meaning. */
    newSense: z.boolean().optional(),
  })
  .superRefine((x, ctx) => {
    if (x.pos === 'noun' && !x.article) ctx.addIssue({ code: 'custom', message: `noun ${x.lemma} needs an article` });
    if (x.pos === 'verb' && !x.verb) ctx.addIssue({ code: 'custom', message: `verb ${x.lemma} needs verb forms` });
  });
export type LexemeEntry = z.infer<typeof LexemeEntry>;

export const GrammarPoint = z.object({
  id: LocalId,
  tag: Tag,
  title: z.string().min(1).max(100),
  /** Markdown-light explanation in English, 60 to 250 words, with Dutch examples in *italics*. */
  explanation: z.string().min(80).max(2000),
  examples: z.array(z.object({ nl: Nl, en: En })).min(3).max(10),
  commonErrors: z.array(z.object({ wrong: Nl, right: Nl, why: En })).min(1).max(6),
  fa: Fa,
});

const Base = {
  id: LocalId,
  skill: SkillId,
  tags: z.array(Tag).min(1).max(4),
  /** Instruction shown to the learner, in English. */
  prompt: z.string().min(1).max(300),
  hint: z.string().max(200).optional(),
  fa: Fa,
};

export const Exercise = z.discriminatedUnion('kind', [
  /** Sentence with one or more gaps written as ___ ; answers[i] lists accepted words for gap i. */
  z.object({ ...Base, kind: z.literal('gapFill'), text: Nl, en: En.optional(), gaps: z.array(Answers).min(1).max(4) }),
  /** Build a sentence from tiles. answers holds every accepted full sentence. */
  z.object({ ...Base, kind: z.literal('wordOrder'), tiles: z.array(z.string().min(1)).min(3).max(14), en: En, answers: Answers }),
  z.object({ ...Base, kind: z.literal('conjugate'), verb: z.string(), subject: z.string(), tense: z.enum(['present', 'perfect', 'imperfect', 'future', 'conditional', 'pluperfect']), sentence: Nl.optional(), answers: Answers }),
  z.object({ ...Base, kind: z.literal('translate'), en: En, answers: Answers }),
  /** Rewrite a sentence following an instruction (e.g. start with "Morgen", join with "omdat"). */
  z.object({ ...Base, kind: z.literal('transform'), source: Nl, answers: Answers }),
  /** One word or phrase in the sentence is wrong. wrong = the exact wrong text; answers = corrected full sentence. */
  z.object({ ...Base, kind: z.literal('errorSpot'), sentence: Nl, wrong: z.string().min(1), answers: Answers, why: En }),
  z.object({ ...Base, kind: z.literal('multipleChoice'), question: z.string().min(1).max(400), options: z.array(z.string().min(1)).min(2).max(5), correct: z.number().int().min(0) }),
  /** Hear audioText (TTS) and type it. */
  z.object({ ...Base, kind: z.literal('dictation'), audioText: Nl, answers: Answers }),
  /** Hear audioText and answer a question about it. */
  z.object({ ...Base, kind: z.literal('listenChoose'), audioText: Nl, question: z.string().min(1).max(300), options: z.array(z.string().min(1)).min(2).max(5), correct: z.number().int().min(0) }),
  /** Fill the missing line of a short exchange. */
  z.object({ ...Base, kind: z.literal('dialogueComplete'), lines: z.array(z.object({ speaker: z.string(), nl: z.string() })).min(2).max(8), gapIndex: z.number().int().min(0), answers: Answers }),
  /** Listen, repeat, compare. */
  z.object({ ...Base, kind: z.literal('shadowing'), text: Nl, en: En, focus: z.string().max(200) }),
  /** Hear one word of a pair, pick which. */
  z.object({ ...Base, kind: z.literal('minimalPair'), pair: z.tuple([z.string(), z.string()]), say: z.union([z.literal(0), z.literal(1)]), focus: z.string().max(200) }),
  /** Answer a spoken question aloud (checked by STT if available, else self-rated against the model answers). */
  z.object({ ...Base, kind: z.literal('speakAnswer'), question: Nl, questionEn: En, answers: Answers }),
]).superRefine((x, ctx) => {
  if ((x.kind === 'multipleChoice' || x.kind === 'listenChoose') && x.correct >= x.options.length) {
    ctx.addIssue({ code: 'custom', message: `${x.id}: correct index out of range` });
  }
  if (x.kind === 'gapFill' && (x.text.match(/___/g) ?? []).length !== x.gaps.length) {
    ctx.addIssue({ code: 'custom', message: `${x.id}: number of ___ gaps does not match gaps` });
  }
  if (x.kind === 'dialogueComplete' && (x.gapIndex >= x.lines.length || x.lines[x.gapIndex]!.nl !== '___')) {
    ctx.addIssue({ code: 'custom', message: `${x.id}: the gap line must have nl "___"` });
  }
  if (x.kind === 'errorSpot' && !x.sentence.includes(x.wrong)) {
    ctx.addIssue({ code: 'custom', message: `${x.id}: "wrong" must appear in the sentence` });
  }
  if (x.kind === 'wordOrder') {
    const norm = (s: string) => s.toLowerCase().replace(/[.,!?]/g, '').split(/\s+/).filter(Boolean).sort().join(' ');
    const tiles = norm(x.tiles.join(' '));
    for (const a of x.answers) if (norm(a) !== tiles) ctx.addIssue({ code: 'custom', message: `${x.id}: answer "${a}" doesn't use exactly the tiles` });
  }
});
export type Exercise = z.infer<typeof Exercise>;

const Question = z.object({
  id: LocalId,
  question: z.string().min(1).max(300),
  options: z.array(z.string().min(1)).min(2).max(4),
  correct: z.number().int().min(0),
});
/** Where the answer stands: lines by number, or the words of a text. It comes back after a wrong answer. */
const Heard = Question.extend({ from: z.array(z.number().int().min(0)).min(1).max(4) });
const Read = Question.extend({ from: z.array(z.string().min(1)).min(1).max(3) });

export const Dialogue = z.object({
  id: LocalId,
  title: z.string(),
  setting: En,
  speakers: z.array(z.object({ name: z.string(), role: z.string(), voice: z.enum(['female', 'male']) })).min(2).max(3),
  lines: z.array(z.object({ speaker: z.string(), nl: Nl, en: En })).min(8).max(30),
  questions: z.array(Heard).min(3).max(6),
});

export const Reading = z.object({
  id: LocalId,
  title: z.string(),
  /** Real-life text type: notice, email, message, article, form, advert, letter, menu… */
  genre: z.string(),
  text: z.string().min(150).max(3500),
  questions: z.array(Read).min(3).max(6),
  glossary: z.array(z.object({ nl: z.string(), en: z.string() })).max(15),
});

export const WritingTask = z.object({
  id: LocalId,
  prompt: En,
  promptNl: Nl.optional(),
  register: z.enum(['informal', 'formal']),
  minWords: z.number().int().min(15),
  maxWords: z.number().int().max(250),
  contentPoints: z.array(En).min(2).max(5),
  modelAnswer: z.string().min(30).max(1800),
  targetTags: z.array(Tag).min(1).max(5),
});

export const Roleplay = z.object({
  id: LocalId,
  setting: En,
  learnerRole: En,
  partnerRole: En,
  goals: z.array(En).min(2).max(5),
  /** Scripted fallback when no AI key: partner lines, each followed by the learner's expected reply options. */
  script: z
    .array(z.object({ partner: Nl, partnerEn: En, expected: z.array(Nl).min(1).max(4), hintEn: En }))
    .min(4)
    .max(12),
});

export const LessonType = z.enum(['dialogue', 'words', 'grammar', 'readListen', 'write', 'speak', 'review']);

export const Lesson = z.object({
  id: LocalId,
  type: LessonType,
  title: z.string().min(1).max(80),
  estMinutes: z.number().int().min(5).max(30),
  /** Ids of items in this unit: dialogue, grammar point, reading, writing task, roleplay or exercise ids, in order. */
  steps: z.array(LocalId).min(1).max(40),
});

export const CanDo = z.object({ id: LocalId, skill: SkillId, text: En });

export const Unit = z.object({
  id: z.string().regex(/^u\d{2}$/),
  number: z.number().int().min(1).max(32),
  level: UnitLevel,
  title: z.string().min(1).max(60),
  titleNl: z.string().min(1).max(60),
  scenario: En,
  canDo: z.array(CanDo).min(3).max(8),
  lexicon: z.array(LexemeEntry).min(25).max(70),
  grammar: z.array(GrammarPoint).min(1).max(3),
  dialogue: Dialogue,
  readings: z.array(Reading).min(1).max(3),
  writing: z.array(WritingTask).min(1).max(2),
  roleplay: Roleplay,
  exercises: z.array(Exercise).min(40).max(140),
  /** Exercise ids that make up the unit test (15 to 30 items covering all five skills). */
  unitTest: z.array(LocalId).min(15).max(30),
  lessons: z.array(Lesson).min(6).max(8),
  faNotes: z.array(z.object({ topic: z.string(), note: z.string().max(400) })).max(6),
});
export type Unit = z.infer<typeof Unit>;
export type Dialogue = z.infer<typeof Dialogue>;
export type Reading = z.infer<typeof Reading>;
export type WritingTask = z.infer<typeof WritingTask>;
export type Roleplay = z.infer<typeof Roleplay>;
export type Lesson = z.infer<typeof Lesson>;
export type GrammarPoint = z.infer<typeof GrammarPoint>;

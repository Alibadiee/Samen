import { z } from 'zod';
import { CORE_WORDS } from '../content/coreWords';
import { Exercise, type GrammarPoint, type LexemeEntry, type Roleplay, type Unit, type WritingTask } from '../content/schema';
import { GRAMMAR_TAG_IDS, type GrammarTag } from '../content/taxonomy';
import { tokenize } from '../content/text';
import { lexemeForms } from '../content/validate';
import { checkAnswer } from '../learn/checker';
import { WRITING_RUBRIC, RUBRIC_CRITERIA } from './rubric';

/**
 * Language-model features, behind one interface so the app works the same with a key, without one, and in tests.
 * Model routing (see docs/adr): quick hints use Haiku, marking/generation/roleplay use Sonnet, the monthly review uses Opus.
 */
export const MODELS = {
  hint: 'claude-haiku-5-5',
  evaluate: 'claude-sonnet-5-5',
  generate: 'claude-sonnet-5-5',
  roleplay: 'claude-sonnet-5-5',
  review: 'claude-opus-5-5',
} as const;
export type LlmTask = keyof typeof MODELS;

const Tag = z.enum(GRAMMAR_TAG_IDS as [GrammarTag, ...GrammarTag[]]);

export const Correction = z.object({
  original: z.string(),
  corrected: z.string(),
  tag: Tag,
  explanation: z.string(),
});
export type Correction = z.infer<typeof Correction>;

export const WritingEvaluation = z.object({
  /** 0 to 4 per rubric criterion. */
  scores: z.object({ task: z.number(), vocabulary: z.number(), grammar: z.number(), coherence: z.number(), register: z.number() }),
  cefr: z.enum(['A1', 'A2', 'B1', 'B2']),
  corrections: z.array(Correction),
  correctedText: z.string(),
  summary: z.string(),
  nextFocus: z.array(Tag),
});
export type WritingEvaluation = z.infer<typeof WritingEvaluation>;

export const OpenAnswerEvaluation = z.object({
  acceptable: z.boolean(),
  /** 0 to 1. */
  score: z.number(),
  corrections: z.array(Correction),
  feedback: z.string(),
});
export type OpenAnswerEvaluation = z.infer<typeof OpenAnswerEvaluation>;

export const RoleplayTurn = z.object({
  reply: z.string(),
  replyEn: z.string(),
  /** Indexes of roleplay goals reached so far. */
  goalsMet: z.array(z.number()),
  correction: Correction.nullable(),
  done: z.boolean(),
});
export type RoleplayTurn = z.infer<typeof RoleplayTurn>;

export const MonthlyReview = z.object({
  summary: z.string(),
  strengths: z.array(z.string()),
  focus: z.array(z.object({ tag: Tag, why: z.string(), howToPractise: z.string() })),
  nextMonthPlan: z.array(z.string()),
});
export type MonthlyReview = z.infer<typeof MonthlyReview>;

/** Flat shape for structured output (one object type, unused fields null); validated against the real Exercise schema after. */
const GeneratedItem = z.object({
  kind: z.enum(['gapFill', 'wordOrder', 'translate', 'transform', 'errorSpot', 'multipleChoice']),
  skill: z.enum(['listening', 'speaking', 'reading', 'writing', 'grammar']),
  tags: z.array(z.string()),
  prompt: z.string(),
  text: z.string().nullable(),
  en: z.string().nullable(),
  source: z.string().nullable(),
  sentence: z.string().nullable(),
  wrong: z.string().nullable(),
  why: z.string().nullable(),
  question: z.string().nullable(),
  gaps: z.array(z.array(z.string())).nullable(),
  tiles: z.array(z.string()).nullable(),
  answers: z.array(z.string()).nullable(),
  options: z.array(z.string()).nullable(),
  correct: z.number().nullable(),
});
const GeneratedSet = z.object({ exercises: z.array(GeneratedItem) });

/** Drop null fields so the item can be checked against the Exercise schema. */
export function stripNulls(item: unknown): unknown {
  if (typeof item !== 'object' || item === null) return item;
  return Object.fromEntries(Object.entries(item).filter(([, v]) => v !== null));
}

export interface LearnerContext {
  level: string;
  /** Words the learner has met: used to keep AI Dutch inside what they know. */
  knownLemmas: string[];
  showPersian: boolean;
}

export interface LlmAdapter {
  readonly name: 'anthropic' | 'offline';
  hint(req: { prompt: string; given: string; accepted: string[]; tags: GrammarTag[]; grammar?: GrammarPoint }): Promise<string>;
  evaluateAnswer(req: { question: string; given: string; models: string[]; tags: GrammarTag[]; learner: LearnerContext }): Promise<OpenAnswerEvaluation>;
  evaluateWriting(req: { task: WritingTask; text: string; learner: LearnerContext }): Promise<WritingEvaluation>;
  generateExercises(req: { unit: Unit; tags: GrammarTag[]; count: number; learner: LearnerContext }): Promise<GeneratedExercises>;
  roleplayTurn(req: { roleplay: Roleplay; history: { role: 'partner' | 'learner'; text: string }[]; learner: LearnerContext }): Promise<RoleplayTurn>;
  monthlyReview(req: { learnerName: string; stats: string; errorTags: Record<string, number>; learner: LearnerContext }): Promise<MonthlyReview>;
}

export interface GeneratedExercises {
  exercises: Exercise[];
  /** Generated items that failed validation, with why. They are never shown. */
  rejected: { item: unknown; reason: string }[];
}

// ---------- shared checks ----------

export function knownWordSet(units: readonly Unit[], upToNumber: number): Set<string> {
  const known = new Set<string>(CORE_WORDS);
  for (const u of units) if (u.number <= upToNumber) for (const l of u.lexicon) lexemeForms(l).forEach((f) => known.add(f));
  return known;
}

/** Dutch strings inside an exercise, for the vocabulary check. */
function exerciseDutch(e: Exercise): string[] {
  switch (e.kind) {
    case 'gapFill':
      return [e.text.replace(/___/g, ' '), ...e.gaps.flat()];
    case 'wordOrder':
      return [...e.answers];
    case 'conjugate':
      return [e.sentence ?? '', ...e.answers];
    case 'translate':
    case 'transform':
    case 'dictation':
    case 'speakAnswer':
      return [...e.answers, 'source' in e ? e.source : '', 'audioText' in e ? e.audioText : '', 'question' in e ? e.question : ''];
    case 'errorSpot':
      return [e.sentence, ...e.answers];
    case 'multipleChoice':
      return [e.question, ...e.options];
    case 'listenChoose':
      return [e.audioText, ...e.options];
    case 'dialogueComplete':
      return [...e.lines.map((l) => l.nl), ...e.answers];
    case 'shadowing':
      return [e.text];
    case 'minimalPair':
      return [...e.pair];
  }
}

/**
 * Validate AI-made exercises: the content schema, tags limited to what was asked for, at most 5% of Dutch words
 * outside what the learner has met, and an errorSpot's correction must actually differ from the sentence.
 */
export function validateGenerated(items: unknown[], opts: { known: Set<string>; tags: GrammarTag[]; idPrefix: string }): GeneratedExercises {
  const exercises: Exercise[] = [];
  const rejected: { item: unknown; reason: string }[] = [];
  items.forEach((item, i) => {
    const clean = stripNulls(item);
    const withId = typeof clean === 'object' && clean ? { ...clean, id: `${opts.idPrefix}-${i + 1}` } : clean;
    const parsed = Exercise.safeParse(withId);
    if (!parsed.success) {
      rejected.push({ item, reason: parsed.error.issues.map((x) => x.message).join('; ').slice(0, 200) });
      return;
    }
    const e = parsed.data;
    if (!e.tags.some((t) => opts.tags.includes(t))) {
      rejected.push({ item, reason: 'does not practise the requested point' });
      return;
    }
    const tokens = exerciseDutch(e).flatMap((t) => tokenize(t));
    const unknown = tokens.filter((t) => !opts.known.has(t) && !/^\d/.test(t));
    if (tokens.length && unknown.length / tokens.length > 0.05 && unknown.length > 1) {
      rejected.push({ item, reason: `uses words not taught yet: ${[...new Set(unknown)].slice(0, 5).join(', ')}` });
      return;
    }
    if (e.kind === 'errorSpot' && checkAnswer(e.sentence, e.answers).verdict !== 'wrong') {
      rejected.push({ item, reason: 'the "wrong" sentence is already right' });
      return;
    }
    exercises.push(e);
  });
  return { exercises, rejected };
}

/** Clamp model scores into range; models occasionally return 5 or -1. */
export function clampEvaluation(e: WritingEvaluation): WritingEvaluation {
  const c = (n: number) => Math.max(0, Math.min(4, Math.round(n)));
  return { ...e, scores: { task: c(e.scores.task), vocabulary: c(e.scores.vocabulary), grammar: c(e.scores.grammar), coherence: c(e.scores.coherence), register: c(e.scores.register) } };
}

export function totalScore(e: WritingEvaluation): number {
  const s = e.scores;
  return (s.task + s.vocabulary + s.grammar + s.coherence + s.register) / 20;
}

// ---------- offline adapter ----------

/**
 * Works with no key and no network. Deterministic, so it is also the test double.
 * Hints come from the grammar point and the checker; open answers are marked by the checker against model answers;
 * writing gets a word-count and content-point check plus checker corrections on sentences close to the model answer;
 * roleplay follows the unit's script.
 */
export class OfflineLlm implements LlmAdapter {
  readonly name = 'offline' as const;

  hint(req: { given: string; accepted: string[]; tags: GrammarTag[]; grammar?: GrammarPoint }): Promise<string> {
    if (req.given.trim()) {
      const r = checkAnswer(req.given, req.accepted, req.tags);
      if (r.issues[0]) return Promise.resolve(r.issues[0].message);
    }
    const ce = req.grammar?.commonErrors[0];
    if (ce) return Promise.resolve(`Watch out: not "${ce.wrong}" but "${ce.right}". ${ce.why}`);
    const first = req.accepted[0] ?? '';
    const words = first.split(/\s+/);
    return Promise.resolve(words.length > 1 ? `It starts with "${words[0]}" and has ${words.length} words.` : `It starts with "${first.slice(0, 2)}".`);
  }

  evaluateAnswer(req: { given: string; models: string[]; tags: GrammarTag[] }): Promise<OpenAnswerEvaluation> {
    const r = checkAnswer(req.given, req.models, req.tags);
    const ok = r.verdict !== 'wrong' || r.issues.every((i) => i.tags.includes('spelling'));
    const score = r.verdict === 'correct' ? 1 : r.verdict === 'accentOnly' ? 0.9 : Math.max(0, 1 - 0.25 * r.issues.length);
    return Promise.resolve({
      acceptable: ok,
      score,
      corrections: r.issues.filter((i) => i.given || i.expected).map((i) => ({ original: i.given ?? '', corrected: i.expected ?? '', tag: i.tags[0] ?? 'wordChoice', explanation: i.message })),
      feedback: ok ? 'Good.' : `Compare with: ${r.closest}`,
    });
  }

  evaluateWriting(req: { task: WritingTask; text: string }): Promise<WritingEvaluation> {
    const words = tokenize(req.text);
    const n = words.length;
    const lengthOk = n >= req.task.minWords && n <= req.task.maxWords * 1.2;
    const modelWords = new Set(tokenize(req.task.modelAnswer));
    const overlap = words.filter((w) => modelWords.has(w)).length / Math.max(1, n);
    // Sentences close to a model sentence get checked against it.
    const modelSentences = req.task.modelAnswer.split(/(?<=[.!?])\s+/);
    const corrections: Correction[] = [];
    for (const s of req.text.split(/(?<=[.!?])\s+/).filter(Boolean)) {
      const r = checkAnswer(s, modelSentences);
      if (r.verdict === 'wrong' && r.issues.length <= 2) {
        for (const i of r.issues) if (i.given || i.expected) corrections.push({ original: i.given ?? '', corrected: i.expected ?? '', tag: i.tags[0] ?? 'wordChoice', explanation: i.message });
      }
    }
    const task = n === 0 ? 0 : lengthOk ? (overlap > 0.3 ? 3 : 2) : 1;
    const vocabulary = n === 0 ? 0 : Math.min(3, 1 + Math.floor(new Set(words).size / 25));
    const grammar = n === 0 ? 0 : Math.max(1, 3 - Math.floor(corrections.length / 2));
    const coherence = n === 0 ? 0 : /\b(en|maar|want|omdat|dus|daarna|eerst|toen)\b/i.test(req.text) ? 3 : 2;
    const register = n === 0 ? 0 : req.task.register === 'formal' ? (/\b(u|uw|geachte)\b/i.test(req.text) ? 3 : 1) : 3;
    return Promise.resolve({
      scores: { task, vocabulary, grammar, coherence, register },
      cefr: n < 20 ? 'A1' : 'A2',
      corrections,
      correctedText: req.text,
      summary: `Offline check (no AI key): ${n} words${lengthOk ? '' : `, aim for ${req.task.minWords} to ${req.task.maxWords}`}. Compare your text with the model answer.`,
      nextFocus: [...new Set(corrections.map((c) => c.tag))].slice(0, 2),
    });
  }

  generateExercises(): Promise<GeneratedExercises> {
    // Offline there is nothing to generate: the planner falls back to the course's own exercises.
    return Promise.resolve({ exercises: [], rejected: [] });
  }

  roleplayTurn(req: { roleplay: Roleplay; history: { role: 'partner' | 'learner'; text: string }[] }): Promise<RoleplayTurn> {
    const script = req.roleplay.script;
    const learnerTurns = req.history.filter((h) => h.role === 'learner');
    const turn = learnerTurns.length;
    let correction: Correction | null = null;
    const last = learnerTurns.at(-1);
    const expectedPrev = script[turn - 1]?.expected;
    if (last && expectedPrev) {
      const r = checkAnswer(last.text, expectedPrev);
      const i = r.issues[0];
      if (r.verdict === 'wrong' && i && r.issues.length <= 2) correction = { original: i.given ?? last.text, corrected: i.expected ?? r.closest, tag: i.tags[0] ?? 'wordChoice', explanation: i.message };
    }
    const line = script[turn];
    const goalsMet = req.roleplay.goals.map((_, k) => k).filter((k) => k < Math.floor((turn / script.length) * req.roleplay.goals.length + 1e-9));
    if (!line) return Promise.resolve({ reply: 'Dank je wel, tot ziens!', replyEn: 'Thank you, goodbye!', goalsMet: req.roleplay.goals.map((_, k) => k), correction, done: true });
    return Promise.resolve({ reply: line.partner, replyEn: line.partnerEn, goalsMet, correction, done: false });
  }

  monthlyReview(req: { learnerName: string; stats: string; errorTags: Record<string, number> }): Promise<MonthlyReview> {
    const top = Object.entries(req.errorTags).sort((a, b) => b[1] - a[1]).slice(0, 3) as [GrammarTag, number][];
    return Promise.resolve({
      summary: `${req.learnerName}, here is your month in numbers. ${req.stats}`,
      strengths: ['You kept practising.'],
      focus: top.map(([tag, n]) => ({ tag, why: `${n} mistakes logged.`, howToPractise: 'Use "Practise weak points" on the home screen.' })),
      nextMonthPlan: ['Keep your daily reviews short and regular.', 'Finish the next unit test.'],
    });
  }
}

// ---------- prompts ----------

export function learnerBrief(l: LearnerContext): string {
  return [
    `The learner is an adult Persian speaker living in the Netherlands, currently around CEFR ${l.level}, aiming for B1 (Staatsexamen NT2 programma I).`,
    'Explain in short, plain English. Dutch examples in quotes.',
    l.showPersian ? 'You may add one short Persian note when it really helps (a false friend or a structure that differs from Persian).' : 'Do not use Persian.',
  ].join(' ');
}

export const SYSTEM = {
  hint: 'You are a Dutch tutor giving a single hint for an exercise. Do not reveal the full answer. One or two sentences.',
  evaluateAnswer: `You mark a short Dutch answer to an open question. Accept any natural, correct Dutch answer that fits the question, not only the model answers. Corrections only for real errors; tag each with one of: ${GRAMMAR_TAG_IDS.join(', ')}.`,
  evaluateWriting: `You are an examiner marking a Dutch writing task with this rubric:\n${WRITING_RUBRIC}\nScore each criterion 0-4 (${RUBRIC_CRITERIA.join(', ')}). List every real error as a correction with one tag from: ${GRAMMAR_TAG_IDS.join(', ')}. correctedText is the learner's text with minimal corrections. nextFocus: up to 2 tags to practise.`,
  generate: 'You write Dutch practice exercises in the exact JSON shape given. Use only the vocabulary listed plus very common words. Every sentence must be natural, correct Dutch that a Dutch speaker would say.',
  roleplay: 'You play the partner in a Dutch roleplay for a learner. Speak simple Dutch at the learner level, one or two short sentences per turn. Stay in role. If the learner made one clear error, give one correction; otherwise correction is null. Set done when all goals are met or after 12 turns.',
  review: 'You write a warm, specific monthly progress review for a Dutch learner, based only on the data given. No invented numbers.',
} as const;

export function exerciseShapeGuide(): string {
  return `Each exercise is an object with "kind" and fields:
gapFill {skill, tags, prompt, text with ___ for each gap, gaps: [[accepted answers]...], en?}
wordOrder {skill, tags, prompt, tiles: [words], en, answers: [full sentences using exactly the tiles]}
translate {skill:"writing", tags, prompt, en, answers}
transform {skill, tags, prompt, source, answers}
errorSpot {skill:"grammar", tags, prompt, sentence (contains one error), wrong (exact wrong text), answers: [corrected sentence], why}
multipleChoice {skill, tags, prompt, question, options, correct (index)}
skill is one of listening, speaking, reading, writing, grammar. tags from: ${GRAMMAR_TAG_IDS.join(', ')}.`;
}

export function vocabularyList(unit: Unit, known: Iterable<LexemeEntry>): string {
  return [...known, ...unit.lexicon].map((l) => (l.article ? `${l.article} ${l.lemma}` : l.lemma)).join(', ');
}

export { GeneratedSet };

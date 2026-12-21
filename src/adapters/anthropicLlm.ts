import type Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import type { GrammarPoint, Roleplay, Unit, WritingTask } from '../content/schema';
import type { GrammarTag } from '../content/taxonomy';
import {
  clampEvaluation,
  exerciseShapeGuide,
  GeneratedSet,
  knownWordSet,
  learnerBrief,
  MODELS,
  MonthlyReview,
  OfflineLlm,
  OpenAnswerEvaluation,
  RoleplayTurn,
  SYSTEM,
  validateGenerated,
  WritingEvaluation,
  type GeneratedExercises,
  type LearnerContext,
  type LlmAdapter,
  type LlmTask,
} from './llm';

/** The part of the SDK client this adapter uses; tests pass a recorded fake. */
export interface MessagesParser {
  messages: { parse: Anthropic['messages']['parse'] };
}

export class AiUnavailableError extends Error {
  constructor(
    message: string,
    readonly reason: 'auth' | 'limit' | 'network' | 'refusal' | 'invalid' | 'budget',
  ) {
    super(message);
  }
}

/** Counts AI calls per local day so a bug or a long session can't run up a bill. */
export class CallBudget {
  constructor(
    private readonly limit: number,
    private readonly storage: { getItem(k: string): string | null; setItem(k: string, v: string): void } | undefined,
    private readonly today: () => string,
  ) {}

  private key() {
    return `samen.aicalls.${this.today()}`;
  }

  used(): number {
    return Number(this.storage?.getItem(this.key()) ?? '0') || 0;
  }

  take(): void {
    const n = this.used();
    if (n >= this.limit) throw new AiUnavailableError(`Daily AI limit of ${this.limit} calls reached. Offline checking is used until tomorrow.`, 'budget');
    this.storage?.setItem(this.key(), String(n + 1));
  }
}

const EFFORT: Record<LlmTask, 'low' | 'medium' | 'high'> = { hint: 'low', evaluate: 'medium', generate: 'medium', roleplay: 'low', review: 'medium' };
const MAX_TOKENS: Record<LlmTask, number> = { hint: 2000, evaluate: 8000, generate: 16000, roleplay: 4000, review: 16000 };

/** Create the browser client. Keys are the learner's own and stay on this device (see docs/BYOK.md). */
export async function createAnthropicClient(apiKey: string): Promise<MessagesParser> {
  const { default: AnthropicCtor } = await import('@anthropic-ai/sdk');
  return new AnthropicCtor({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 120_000 });
}

/**
 * Claude-backed features. Any failure (no network, bad key, refusal, invalid output) falls back to the offline
 * adapter for that call and reports why through onFallback, so a session never stops because of the AI.
 */
export class AnthropicLlm implements LlmAdapter {
  readonly name = 'anthropic' as const;
  private readonly offline = new OfflineLlm();

  constructor(
    private readonly client: MessagesParser,
    private readonly opts: { units: readonly Unit[]; budget?: CallBudget; onFallback?: (task: LlmTask, err: AiUnavailableError) => void },
  ) {}

  private async call<T extends z.ZodType>(task: LlmTask, system: string, user: string, schema: T): Promise<z.infer<T>> {
    this.opts.budget?.take();
    let res;
    try {
      res = await this.client.messages.parse({
        model: MODELS[task],
        max_tokens: MAX_TOKENS[task],
        system,
        messages: [{ role: 'user', content: user }],
        output_config: { effort: EFFORT[task], format: zodOutputFormat(schema) },
      });
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 401 || status === 403) throw new AiUnavailableError('The Anthropic key was rejected. Check it in Settings.', 'auth');
      if (status === 429) throw new AiUnavailableError('Anthropic rate limit reached. Try again in a minute.', 'limit');
      throw new AiUnavailableError(`Could not reach Claude: ${(e as Error).message}`, 'network');
    }
    if (res.stop_reason === 'refusal') throw new AiUnavailableError('Claude declined this request.', 'refusal');
    if (res.parsed_output == null) throw new AiUnavailableError('Claude returned an answer in the wrong shape.', 'invalid');
    return res.parsed_output as z.infer<T>;
  }

  private async withFallback<T>(task: LlmTask, ai: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    try {
      return await ai();
    } catch (e) {
      const err = e instanceof AiUnavailableError ? e : new AiUnavailableError((e as Error).message, 'invalid');
      this.opts.onFallback?.(task, err);
      return fallback();
    }
  }

  hint(req: { prompt: string; given: string; accepted: string[]; tags: GrammarTag[]; grammar?: GrammarPoint }): Promise<string> {
    return this.withFallback(
      'hint',
      async () => {
        const { z } = await import('zod');
        const out = await this.call(
          'hint',
          SYSTEM.hint,
          `Exercise: ${req.prompt}\nAccepted answers (do not reveal): ${req.accepted.join(' | ')}\nLearner typed so far: "${req.given}"\nGrammar point: ${req.grammar?.title ?? req.tags.join(', ')}`,
          z.object({ hint: z.string() }),
        );
        // Never let a hint give the answer away.
        if (req.accepted.some((a) => a.length > 3 && out.hint.toLowerCase().includes(a.toLowerCase().replace(/[.!?]$/, '')))) throw new AiUnavailableError('hint revealed the answer', 'invalid');
        return out.hint;
      },
      () => this.offline.hint(req),
    );
  }

  evaluateAnswer(req: { question: string; given: string; models: string[]; tags: GrammarTag[]; learner: LearnerContext }) {
    return this.withFallback(
      'evaluate',
      async () => {
        const out = await this.call('evaluate', `${SYSTEM.evaluateAnswer}\n${learnerBrief(req.learner)}`, `Question: ${req.question}\nModel answers: ${req.models.join(' | ')}\nLearner answer: ${req.given}`, OpenAnswerEvaluation);
        return { ...out, score: Math.max(0, Math.min(1, out.score)) };
      },
      () => this.offline.evaluateAnswer(req),
    );
  }

  evaluateWriting(req: { task: WritingTask; text: string; learner: LearnerContext }) {
    return this.withFallback(
      'evaluate',
      async () => {
        const t = req.task;
        const out = await this.call(
          'evaluate',
          `${SYSTEM.evaluateWriting}\n${learnerBrief(req.learner)}`,
          `Task: ${t.prompt}\nRegister: ${t.register}\nLength: ${t.minWords}-${t.maxWords} words\nContent points:\n- ${t.contentPoints.join('\n- ')}\nModel answer (for reference only): ${t.modelAnswer}\n\nLearner text:\n${req.text}`,
          WritingEvaluation,
        );
        return clampEvaluation(out);
      },
      () => this.offline.evaluateWriting(req),
    );
  }

  generateExercises(req: { unit: Unit; tags: GrammarTag[]; count: number; learner: LearnerContext }): Promise<GeneratedExercises> {
    return this.withFallback(
      'generate',
      async () => {
        const known = knownWordSet(this.opts.units, req.unit.number);
        const vocab = this.opts.units.filter((u) => u.number <= req.unit.number).flatMap((u) => u.lexicon.map((l) => (l.article ? `${l.article} ${l.lemma}` : l.lemma)));
        const out = await this.call(
          'generate',
          `${SYSTEM.generate}\n${exerciseShapeGuide()}`,
          `Write ${req.count} new exercises practising: ${req.tags.join(', ')}. Topic: ${req.unit.scenario}\nLevel: ${req.unit.level}.\nVocabulary the learner knows:\n${vocab.join(', ')}`,
          GeneratedSet,
        );
        return validateGenerated(out.exercises, { known, tags: req.tags, idPrefix: `ai-${req.unit.id}-${Date.now().toString(36)}` });
      },
      () => this.offline.generateExercises(),
    );
  }

  roleplayTurn(req: { roleplay: Roleplay; history: { role: 'partner' | 'learner'; text: string }[]; learner: LearnerContext }) {
    return this.withFallback(
      'roleplay',
      async () => {
        const r = req.roleplay;
        const out = await this.call(
          'roleplay',
          `${SYSTEM.roleplay}\n${learnerBrief(req.learner)}\nSetting: ${r.setting}\nYou are: ${r.partnerRole}\nLearner is: ${r.learnerRole}\nGoals (indexes from 0): ${r.goals.map((g, i) => `${i}. ${g}`).join(' ')}\nExample lines: ${r.script.map((s) => s.partner).join(' / ')}`,
          req.history.length ? req.history.map((h) => `${h.role === 'partner' ? 'You' : 'Learner'}: ${h.text}`).join('\n') : 'Start the conversation.',
          RoleplayTurn,
        );
        return { ...out, goalsMet: out.goalsMet.filter((g) => Number.isInteger(g) && g >= 0 && g < r.goals.length) };
      },
      () => this.offline.roleplayTurn(req),
    );
  }

  monthlyReview(req: { learnerName: string; stats: string; errorTags: Record<string, number>; learner: LearnerContext }) {
    return this.withFallback(
      'review',
      () => this.call('review', `${SYSTEM.review}\n${learnerBrief(req.learner)}`, `Learner: ${req.learnerName}\nThis month: ${req.stats}\nMistakes by tag: ${JSON.stringify(req.errorTags)}`, MonthlyReview),
      () => this.offline.monthlyReview(req),
    );
  }
}

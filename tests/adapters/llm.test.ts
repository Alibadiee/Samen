import { AnthropicLlm, AiUnavailableError, CallBudget, type MessagesParser } from '../../src/adapters/anthropicLlm';
import { knownWordSet, MODELS, OfflineLlm, totalScore, validateGenerated, type LearnerContext, type LlmAdapter } from '../../src/adapters/llm';
import { UNITS } from '../../src/content/load';

const learner: LearnerContext = { level: 'A2.1', knownLemmas: [], showPersian: true };
const u1 = UNITS[0]!;
const u5 = UNITS.find((u) => u.id === 'u05')!;

/** A fake SDK client that replays recorded responses and records the requests. */
function recorded(responses: (object | Error)[]) {
  const requests: Record<string, unknown>[] = [];
  const client = {
    messages: {
      parse: (params: Record<string, unknown>) => {
        requests.push(params);
        const r = responses.shift();
        if (!r) throw new Error('no recorded response left');
        if (r instanceof Error) return Promise.reject(r);
        return Promise.resolve(r);
      },
    },
  } as unknown as MessagesParser;
  return { client, requests };
}
const ok = (parsed_output: unknown) => ({ stop_reason: 'end_turn', parsed_output, content: [] });
const httpErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

describe('offline adapter', () => {
  const off: LlmAdapter = new OfflineLlm();

  it('hints from the checker, then from the grammar point', async () => {
    expect(await off.hint({ prompt: 'p', given: 'Ik zie het man', accepted: ['Ik zie de man.'], tags: ['article'] })).toMatch(/de-word or a het-word/);
    const g = u1.grammar[0]!;
    expect(await off.hint({ prompt: 'p', given: '', accepted: ['x'], tags: [g.tag], grammar: g })).toContain(g.commonErrors[0]!.right);
    expect(await off.hint({ prompt: 'p', given: '', accepted: ['Ik woon hier.'], tags: [] })).toMatch(/starts with "Ik" and has 3 words/);
  });

  it('marks open answers with the checker', async () => {
    const good = await off.evaluateAnswer({ question: 'Waar woon je?', given: 'ik woon in Delft', models: ['Ik woon in Delft.'], tags: [], learner });
    expect(good).toMatchObject({ acceptable: true, score: 1 });
    const bad = await off.evaluateAnswer({ question: 'Waar woon je?', given: 'Ik woon op Delft', models: ['Ik woon in Delft.'], tags: [], learner });
    expect(bad.acceptable).toBe(false);
    expect(bad.corrections[0]).toMatchObject({ original: 'op', corrected: 'in', tag: 'prepositions' });
  });

  it('gives an honest offline writing check', async () => {
    const task = u5.writing[0]!;
    const empty = await off.evaluateWriting({ task, text: '', learner });
    expect(totalScore(empty)).toBe(0);
    const r = await off.evaluateWriting({ task, text: task.modelAnswer, learner });
    expect(r.scores.task).toBeGreaterThanOrEqual(2);
    expect(r.summary).toMatch(/Offline check/);
  });

  it('follows the roleplay script and finishes', async () => {
    const rp = u1.roleplay;
    const history: { role: 'partner' | 'learner'; text: string }[] = [];
    let turn = await off.roleplayTurn({ roleplay: rp, history, learner });
    expect(turn.reply).toBe(rp.script[0]!.partner);
    for (let i = 0; i < rp.script.length; i++) {
      history.push({ role: 'partner', text: turn.reply }, { role: 'learner', text: rp.script[i]!.expected[0]! });
      turn = await off.roleplayTurn({ roleplay: rp, history, learner });
      expect(turn.correction).toBeNull();
    }
    expect(turn.done).toBe(true);
    expect(turn.goalsMet).toHaveLength(rp.goals.length);
  });
});

describe('generated exercise validation', () => {
  const known = knownWordSet(UNITS, 1);
  it('keeps good items and rejects bad ones with reasons', () => {
    const items = [
      { kind: 'gapFill', skill: 'grammar', tags: ['presentTense'], prompt: 'Fill in.', text: 'Ik ___ in Nederland.', gaps: [['woon']], en: null },
      { kind: 'gapFill', skill: 'grammar', tags: ['presentTense'], prompt: 'Fill in.', text: 'Ik ___ in Nederland.', gaps: [['woon'], ['x']] },
      { kind: 'gapFill', skill: 'grammar', tags: ['article'], prompt: 'Fill in.', text: 'Ik ___ hier.', gaps: [['woon']] },
      { kind: 'translate', skill: 'writing', tags: ['presentTense'], prompt: 'Translate.', en: 'The archaeologist excavates.', answers: ['De archeoloog graaft opgravingen uit.'] },
      { kind: 'errorSpot', skill: 'grammar', tags: ['presentTense'], prompt: 'Fix it.', sentence: 'Ik woon in Nederland.', wrong: 'woon', answers: ['Ik woon in Nederland.'], why: 'x' },
    ];
    const r = validateGenerated(items, { known, tags: ['presentTense'], idPrefix: 'ai-t' });
    expect(r.exercises).toHaveLength(1);
    expect(r.exercises[0]!.id).toBe('ai-t-1');
    expect(r.rejected.map((x) => x.reason)).toEqual([
      expect.stringMatching(/gaps/),
      'does not practise the requested point',
      expect.stringMatching(/^uses words not taught yet: .*archeoloog/),
      'the "wrong" sentence is already right',
    ]);
  });
});

describe('Claude adapter (recorded responses)', () => {
  it('routes tasks to the planned models with structured output', async () => {
    const { client, requests } = recorded([
      ok({ hint: 'Think about which verb form goes with "ik".' }),
      ok({ acceptable: true, score: 1.4, corrections: [], feedback: 'Natural answer.' }),
      ok({ summary: 'Good month.', strengths: ['Daily reviews'], focus: [{ tag: 'inversion', why: 'Often after Morgen', howToPractise: 'Weak points' }], nextMonthPlan: ['Unit 9'] }),
    ]);
    const ai = new AnthropicLlm(client, { units: UNITS });
    expect(await ai.hint({ prompt: 'Fill in', given: '', accepted: ['woon'], tags: ['presentTense'] })).toMatch(/verb form/);
    const ev = await ai.evaluateAnswer({ question: 'Waar woon je?', given: 'In Delft, al drie jaar.', models: ['Ik woon in Delft.'], tags: [], learner });
    expect(ev.score).toBe(1);
    await ai.monthlyReview({ learnerName: 'Negar', stats: '20 days', errorTags: { inversion: 5 }, learner });
    expect(requests.map((r) => r.model)).toEqual([MODELS.hint, MODELS.evaluate, MODELS.review]);
    expect(requests.map((r) => r.model)).toEqual(['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5']);
    for (const r of requests) {
      expect(r).toHaveProperty('output_config.format');
      expect(r).not.toHaveProperty('thinking');
      expect(r).not.toHaveProperty('temperature');
    }
    expect(String(requests[1]!.system)).toMatch(/Persian speaker/);
  });

  it('clamps writing scores and keeps only valid roleplay goals', async () => {
    const { client } = recorded([
      ok({ scores: { task: 5, vocabulary: 3.4, grammar: -1, coherence: 2, register: 4 }, cefr: 'A2', corrections: [{ original: 'ik heb gegaan', corrected: 'ik ben gegaan', tag: 'perfectZijn', explanation: 'gaan takes zijn' }], correctedText: 'x', summary: 's', nextFocus: ['perfectZijn'] }),
      ok({ reply: 'Goedemiddag! Waarmee kan ik u helpen?', replyEn: 'Good afternoon!', goalsMet: [0, 7, -1], correction: null, done: false }),
    ]);
    const ai = new AnthropicLlm(client, { units: UNITS });
    const w = await ai.evaluateWriting({ task: u5.writing[0]!, text: 'Ik heb gegaan.', learner });
    expect(w.scores).toEqual({ task: 4, vocabulary: 3, grammar: 0, coherence: 2, register: 4 });
    const t = await ai.roleplayTurn({ roleplay: u5.roleplay, history: [], learner });
    expect(t.goalsMet).toEqual([0]);
  });

  it('falls back to offline marking on refusal, bad key, network error or wrong shape, and says why', async () => {
    const reasons: string[] = [];
    const { client } = recorded([{ stop_reason: 'refusal', parsed_output: null }, httpErr(401), new Error('fetch failed'), ok(null), httpErr(429)]);
    const ai = new AnthropicLlm(client, { units: UNITS, onFallback: (_t, e) => reasons.push(e.reason) });
    for (let i = 0; i < 5; i++) {
      const r = await ai.evaluateAnswer({ question: 'q', given: 'Ik woon in Delft', models: ['Ik woon in Delft.'], tags: [], learner });
      expect(r.acceptable).toBe(true);
    }
    expect(reasons).toEqual(['refusal', 'auth', 'network', 'invalid', 'limit']);
  });

  it('rejects a hint that gives the answer away', async () => {
    const reasons: string[] = [];
    const { client } = recorded([ok({ hint: 'The answer is: Ik woon in Delft' })]);
    const ai = new AnthropicLlm(client, { units: UNITS, onFallback: (_t, e) => reasons.push(e.reason) });
    const h = await ai.hint({ prompt: 'p', given: '', accepted: ['Ik woon in Delft.'], tags: [] });
    expect(h).not.toMatch(/Ik woon in Delft/);
    expect(reasons).toEqual(['invalid']);
  });

  it('validates generated exercises and stops at the daily budget', async () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const budget = new CallBudget(1, storage, () => '2027-01-05');
    const reasons: string[] = [];
    const { client, requests } = recorded([
      ok({ exercises: [{ kind: 'gapFill', skill: 'grammar', tags: ['presentTense'], prompt: 'Fill in.', text: 'Ik ___ in Nederland.', gaps: [['woon']], en: null, source: null, sentence: null, wrong: null, why: null, question: null, tiles: null, answers: null, options: null, correct: null }] }),
    ]);
    const ai = new AnthropicLlm(client, { units: UNITS, budget, onFallback: (_t, e) => reasons.push(e.reason) });
    const g = await ai.generateExercises({ unit: u1, tags: ['presentTense'], count: 1, learner });
    expect(g.exercises).toHaveLength(1);
    expect(g.rejected).toEqual([]);
    expect(String((requests[0]!.messages as { content: string }[])[0]!.content)).toContain('wonen');
    const again = await ai.generateExercises({ unit: u1, tags: ['presentTense'], count: 1, learner });
    expect(again.exercises).toEqual([]);
    expect(reasons).toEqual(['budget']);
    expect(budget.used()).toBe(1);
    expect(new AiUnavailableError('x', 'auth').reason).toBe('auth');
  });
});

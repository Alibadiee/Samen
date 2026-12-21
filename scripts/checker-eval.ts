/** Measures the rule-based checker on every known mistake in the course (errorSpot exercises and grammar "common errors"). */
import { readFileSync } from 'node:fs';
import { checkAnswer } from '../src/learn/checker';
import type { GrammarTag } from '../src/content/taxonomy';
import type { Unit } from '../src/content/schema';
import { unitFiles } from './content-node';

export interface EvalCase { unitId: string; wrong: string; right: string[]; expected: GrammarTag[]; source: string }

export function errorCases(): EvalCase[] {
  const out: EvalCase[] = [];
  for (const f of unitFiles()) {
    const u = JSON.parse(readFileSync(new URL(`../content/units/${f}`, import.meta.url), 'utf8')) as Unit;
    for (const e of u.exercises) if (e.kind === 'errorSpot') out.push({ unitId: u.id, wrong: e.sentence, right: e.answers, expected: e.tags, source: e.id });
    for (const g of u.grammar) for (const ce of g.commonErrors) out.push({ unitId: u.id, wrong: ce.wrong, right: [ce.right], expected: [g.tag], source: g.id });
  }
  return out;
}

export function evaluate(withContext: boolean) {
  const cases = errorCases();
  const misses: { c: EvalCase; got: GrammarTag[]; verdict: string }[] = [];
  let hit = 0;
  let notWrong = 0;
  for (const c of cases) {
    const r = checkAnswer(c.wrong, c.right, withContext ? c.expected : []);
    if (r.verdict !== 'wrong') { notWrong++; continue; }
    if (r.tags.some((t) => c.expected.includes(t))) hit++;
    else misses.push({ c, got: r.tags, verdict: r.verdict });
  }
  const scored = cases.length - notWrong;
  return { total: cases.length, scored, notWrong, hit, accuracy: hit / scored, misses };
}

if (process.argv[1]?.endsWith('checker-eval.ts')) {
  for (const ctx of [true, false]) {
    const r = evaluate(ctx);
    console.log(`${ctx ? 'with exercise tags' : 'blind'}: ${r.hit}/${r.scored} = ${(r.accuracy * 100).toFixed(1)}% (${r.notWrong} cases where wrong == right after normalising)`);
    if (process.argv.includes('--misses') && ctx === process.argv.includes('--ctx')) for (const m of r.misses) console.log(`  ${m.c.unitId} [${m.c.expected}] got [${m.got}]  "${m.c.wrong}" -> "${m.c.right[0]}"`);
  }
}

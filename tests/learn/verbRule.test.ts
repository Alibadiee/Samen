import type { Exercise } from '../../src/content/schema';
import { UNITS } from '../../src/content/load';
import { checkAnswer } from '../../src/learn/checker';
import { verbRule } from '../../src/learn/verbRule';

type Verb = Extract<Exercise, { kind: 'conjugate' }>;
const ask = (verb: string, subject: string, answer: string, tense: Verb['tense'] = 'present', sentence = 'Nu ___ dat.') => ({ id: 'x', kind: 'conjugate', skill: 'grammar', tags: ['presentTense'], prompt: '', verb, subject, tense, sentence, answers: [answer] }) as unknown as Verb;
const why = (e: Exercise, given = '') => verbRule(e, given)?.why ?? '';

describe('the rule behind a verb form', () => {
  it('says who gets which ending, and what the spelling does', () => {
    expect(why(ask('verhuizen', 'ik', 'verhuis'))).toBe('With ik you need only the stem: the verb without -en. The z becomes an s.');
    expect(why(ask('lezen', 'zij', 'leest'))).toMatch(/the stem and a -t.*written twice, and the z becomes an s/);
    expect(why(ask('betalen', 'jij', 'betaal', 'present', 'Hoe ___ jij?'))).toMatch(/^When je or jij comes after the verb, there is no -t/);
    expect(why(ask('heten', 'jij', 'heet'))).toMatch(/already ends in one/);
    expect(why(ask('opstaan', 'jij', 'staat op'))).toMatch(/“op” stands at the end/);
    expect(why(ask('kosten', 'de tomaten', 'kosten'))).toMatch(/stays whole/);
  });

  it('knows the past forms', () => {
    expect(why(ask('verhuizen', 'wij', 'zijn verhuisd', 'perfect'))).toMatch(/no extra ge-\. The whole verb has a z, so it gets -d/);
    expect(why(ask('opruimen', 'Negar', 'heeft opgeruimd', 'perfect'))).toMatch(/^The ge- comes after “op”/);
    expect(why(ask('bellen', 'ik', 'had gebeld', 'pluperfect'))).toMatch(/^It starts with ge-/);
    expect(why(ask('leven', 'zij', 'leefden', 'imperfect'))).toMatch(/has a v, so it gets -de/);
    expect(why(ask('krijgen', 'ik', 'kreeg', 'imperfect'))).toMatch(/irregular: another vowel/);
  });

  it('leaves the helper verb to the general marking', () => {
    expect(verbRule(ask('gaan', 'Ali', 'is gegaan', 'perfect'), 'heeft gegaan')).toBeNull();
  });

  it('never gives the answer away before the second try', () => {
    for (const u of UNITS)
      for (const e of u.exercises) {
        const hint = verbRule(e, '')?.hint;
        if (!hint) continue;
        const answer = e.kind === 'conjugate' ? e.answers[0]! : e.kind === 'gapFill' ? e.gaps[0]![0]! : '';
        const form = answer.toLowerCase().split(' ').at(e.kind === 'conjugate' && (e.tense === 'perfect' || e.tense === 'pluperfect') ? -1 : 0)!;
        // A verb that stays whole is in the question already, and so are the parts of a separable one.
        if (form.length > 3 && !(e.kind === 'conjugate' && e.verb.endsWith(form))) expect(hint.toLowerCase().split(/[^a-zë]+/)).not.toContain(form);
      }
  });
});

it('a missing -t is the present tense, not a comparative or a participle', () => {
  for (const [given, right] of [['Zij lees de krant.', 'Zij leest de krant.'], ['De bus vertrek nu.', 'De bus vertrekt nu.'], ['Ik verhuist morgen.', 'Ik verhuis morgen.']] as const) {
    expect(checkAnswer(given, [right], ['presentTense']).issues[0]!.tags[0]).toBe('presentTense');
  }
});

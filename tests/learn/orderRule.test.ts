import { UNITS } from '../../src/content/load';
import { orderRule } from '../../src/learn/orderRule';

const why = (given: string, right: string) => orderRule(given, right, UNITS)?.why;

describe('what is wrong with the order', () => {
  it('names the words it is about', () => {
    const cases: [string, string, RegExp, string?][] = [
      ['Morgen ik koppel het terug', 'Morgen koppel ik het terug.', /starts with “morgen”.*“koppel ik”/, 'inversion'],
      ['Ik morgen wil vroeg opstaan', 'Ik wil morgen vroeg opstaan.', /“wil” comes right after “ik”/, 'v2'],
      ['We doen een samen cursus', 'We doen samen een cursus.', /“een” comes right before “cursus”/],
      ['Je hoeft niet werken te', 'Je hoeft niet te werken.', /“te werken”/],
      ['Ik weet dat hij is ziek', 'Ik weet dat hij ziek is.', /“dat” the verb waits until the end: “is”/, 'verbFinal'],
      ['Ik ben moe omdat ik heb gewerkt hard', 'Ik ben moe omdat ik hard gewerkt heb.', /“omdat” the verb waits/, 'omdatWant'],
      ['Zij kan vandaag komen niet', 'Zij kan vandaag niet komen.', /other verb goes to the end: “komen”/, 'modalInf'],
      ['Ik voel me lekker niet', 'Ik voel me niet lekker.', /“niet” comes right before “lekker”/, 'negationPosition'],
      ['Kunt dit u oplossen', 'Kunt u dit oplossen?', /right after the verb in a question: “kunt u”/, 'questions'],
    ];
    for (const [given, right, say, tag] of cases) {
      expect(why(given, right), given).toMatch(say);
      if (tag) expect(orderRule(given, right, UNITS)!.tags, given).toContain(tag);
    }
  });

  it('does not take the thing for the person, or the second word of “hoe laat” for the verb', () => {
    expect(why('De docent het heeft uitgelegd', 'De docent heeft het uitgelegd.')).toMatch(/“heeft” comes right after “de docent”/);
    expect(why('Hoe sta laat je op', 'Hoe laat sta je op?')).not.toMatch(/verb comes next: “laat”/);
  });

  it('is silent when a word is wrong or the order is right', () => {
    expect(orderRule('Morgen ik ga werk', 'Morgen ga ik werken.', UNITS)).toBeNull();
    expect(orderRule('morgen ga ik werken', 'Morgen ga ik werken.', UNITS)).toBeNull();
  });

  it('quotes only words of the sentence, for every sentence of the course', () => {
    for (const u of UNITS)
      for (const e of u.exercises) {
        if (e.kind !== 'wordOrder') continue;
        const w = e.answers[0]!.replace(/[.?!]$/, '').split(' ');
        for (let i = 0; i + 1 < w.length; i++) {
          const x = [...w];
          [x[i], x[i + 1]] = [x[i + 1]!, x[i]!];
          const r = orderRule(x.join(' '), e.answers[0]!, UNITS);
          if (!r) continue;
          const plain = ` ${e.answers[0]!.toLowerCase().replace(/[.,?!]/g, '')} `;
          for (const m of r.why.matchAll(/“([^”]*)”/g)) expect(plain, `${x.join(' ')}: ${r.why}`).toContain(` ${m[1]!.toLowerCase()} `);
        }
      }
  });
});

import { UNITS } from '../../src/content/load';
import { checkAnswer, retryHint } from '../../src/learn/checker';
import { wordRule } from '../../src/learn/wordRule';

const why = (given: string, right: string, tags: Parameters<typeof checkAnswer>[2] = []) => checkAnswer(given, [right], tags).issues.map((i) => wordRule(i, right, UNITS).message).join(' ');
const hint = (given: string, right: string) => retryHint(given, checkAnswer(given, [right]));

describe('what is said about a wrong word', () => {
  it('names the noun, the person or the meanings', () => {
    expect(why('Ik ben moe na de werk.', 'Ik ben moe na het werk.')).toBe('“werk” is a het-word. Learn them together: “het werk”.');
    expect(why('Hoeveel kosten het appels?', 'Hoeveel kosten de appels?')).toMatch(/“appels” is more than one/);
    expect(why('Ja, de was heel lekker.', 'Ja, het was heel lekker.')).toBe('“het” means “it” here.');
    expect(why('Ik st om zeven uur op.', 'Ik sta om zeven uur op.', ['separable'])).toBe('With “ik” it is “sta”.');
    expect(why('Het toilet is boven.', 'Het toilet is beneden.')).toMatch(/“boven” means “.+”, and “beneden” means “downstairs”/);
  });

  it('does not give a rule for verbs or adjectives to another word', () => {
    expect(why('Hoe laa begint de les?', 'Hoe laat begint de les?', ['numbersTime', 'questions'])).toBe('Spelling: "laat".');
    expect(why('Is e een lift?', 'Is er een lift?')).toBe('Spelling: "er".');
    expect(why('Ik heb een nieuw fiets.', 'Ik heb een nieuwe fiets.')).toMatch(/with -e/);
    expect(why('Kun je dat nog een kee zeggen?', 'Kun je dat nog een keer zeggen?', ['comparative'])).toBe('Spelling: "keer".');
    expect(why('Ik denk da het goed is.', 'Ik denk dat het goed is.')).toBe('Spelling: "dat".');
    expect(why('Het weer was mooie.', 'Het weer was mooi.')).toMatch(/no noun after it/);
    expect(why('Zal ik het et maken?', 'Zal ik het eten maken?')).not.toMatch(/wij/);
  });

  it('the push after a first mistake says where', () => {
    expect(hint('Ik spreek beetje Nederlands', 'Ik spreek een beetje Nederlands.')).toBe('One word is missing after “spreek”.');
    expect(hint('Nu wonen we', 'Nu wonen we in Utrecht.')).toBe('Right so far. 2 more words.');
    expect(hint('Kom uit Iran', 'Ik kom uit Iran.')).toBe('One word is missing at the start.');
    expect(hint('Wat voo werk doe je?', 'Wat voor werk doe je?')).toBe('“voo” is almost right: one letter is missing.');
    expect(hint('Hij werkt hier', 'Zij werkt hier.')).not.toMatch(/almost/);
  });
});

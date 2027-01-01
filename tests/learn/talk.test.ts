import raw from '../../content/talks.json';
import { loadDictionary } from '../../scripts/content-node';
import { TALKS, type Talk } from '../../src/content/talks';
import { validateTalks } from '../../src/content/validate';
import { closestSay, numberWord, sameMeaning, talkFor, talkKey, turnsLeft, understand, withName, wordsOf } from '../../src/learn/talk';

const turn = (talk: string, id: string) => TALKS.find((t) => t.id === talk)!.turns[id]!;
const to = (talk: string, id: string, ...said: string[]) => {
  const u = understand(turn(talk, id), said);
  return u && u !== 'again' ? u.reply.to : u;
};

describe('conversations', () => {
  it('are complete, lead to an end and are spelled right', () => {
    expect(validateTalks(raw, loadDictionary())).toEqual([]);
    const bad = structuredClone(raw) as unknown as Talk[];
    bad[0]!.turns.hi!.replies![0]!.to = 'nowhere';
    expect(validateTalks(bad).some((i) => i.message.includes('nowhere'))).toBe(true);
  });

  it('every sentence offered as an example is itself understood, and as that answer', () => {
    for (const t of TALKS)
      for (const [id, x] of Object.entries(t.turns))
        for (const r of x.replies ?? [])
          for (const s of r.say) {
            const u = understand(x, [withName(s, 'Negar')]);
            expect(u && u !== 'again' ? u.reply.to : u, `${t.id} ${id}: ${s}`).toBe(r.to);
          }
  });

  it('understands the meaning, with mistakes, other words and numbers in digits', () => {
    expect(to('tk-terras', 'hi', 'ik wil koffie')).toBe('melk');
    expect(to('tk-terras', 'hi', 'Een kofie graag')).toBe('melk');
    expect(to('tk-terras', 'melk', 'nee geen melk')).toBe('erbij');
    expect(to('tk-terras', 'erbij', 'een appel taart', 'een appeltaart')).toBe('op');
    expect(to('tk-station', 'bus', 'dus om 15:15 uur')).toBe('laat');
    expect(to('tk-huisarts', 'koorts', 'ja 39 graden')).toBe('morgen');
    expect(to('tk-mening', 'hi', 'ik vind het niet goed')).toBe('tegen');
    expect(to('tk-mening', 'hi', 'ik vind het goed want dan zijn er geen autos')).toBe('voor');
  });

  it('does not pretend to understand, and hears a request to say it again', () => {
    expect(to('tk-terras', 'hi', 'mijn fiets is blauw')).toBeNull();
    expect(to('tk-terras', 'hi', '')).toBeNull();
    expect(to('tk-terras', 'hi', 'Kunt u dat herhalen?')).toBe('again');
    expect(to('tk-eten', 'nederlands', 'Sorry, kun je dat nog een keer zeggen?')).toBe('again');
    // Asking for it to be said slowly is an answer of its own here.
    expect(to('tk-station', 'route', 'Kunt u dat nog een keer zeggen?')).toBe('rustig');
  });

  it('writes numbers and times as they are said', () => {
    expect([8, 21, 38, 50].map(numberWord)).toEqual(['acht', 'eenentwintig', 'achtendertig', 'vijftig']);
    expect(wordsOf('om 9:30 uur')).toEqual(['om', 'half', 'tien']);
    expect(wordsOf('om 12:45')).toEqual(['om', 'kwart', 'voor', 'een']);
    expect(wordsOf('om 16.10 uur')).toEqual(['om', 'tien', 'over', 'vier']);
    expect(wordsOf('om 7:35')).toEqual(['om', 'vijf', 'over', 'half', 'acht']);
  });

  it('shows the natural sentence closest to what was said', () => {
    const r = turn('tk-terras', 'hi').replies![0]!;
    expect(closestSay(r, 'ik wil een koffie', 'Ali')).toBe('Ik wil graag een koffie.');
    expect(closestSay(turn('tk-buurman', 'hi').replies![0]!, 'ik ben ali', 'Ali')).toBe('Hoi Daan! Ik ben Ali.');
  });

  it('marks a spoken sentence by what it says, not word by word', () => {
    expect(sameMeaning('ik kom van iran', ['Ik kom uit Iran.'])).toBe('Ik kom uit Iran.');
    expect(sameMeaning('wat werk doe jij', ['Wat is je beroep?', 'Wat voor werk doe je?'])).toBe('Wat voor werk doe je?');
    expect(sameMeaning('ik ben het met je eens', ['Ik ben het niet met je eens.'])).toBeUndefined();
    expect(sameMeaning('ik hou van kaas', ['Ik kom uit Iran.'])).toBeUndefined();
    expect(sameMeaning('', ['Ja.'])).toBeUndefined();
  });

  it('knows how far the end is', () => {
    const t = TALKS[0]!;
    expect(turnsLeft(t, 'dag')).toBe(0);
    expect(turnsLeft(t, 'pin')).toBe(1);
    expect(turnsLeft(t, t.start)).toBeGreaterThan(4);
  });

  it('picks one of the right level: a new one first, then the one done longest ago', () => {
    const a1 = TALKS.filter((t) => t.level === 'A1.2');
    expect(talkFor({ exerciseLastWall: {} }, 'A1.2')).toBe(a1[0]);
    const all = Object.fromEntries(a1.map((t, i) => [talkKey(t.id), 100 - i]));
    expect(talkFor({ exerciseLastWall: { [talkKey(a1[0]!.id)]: 5 } }, 'A1.2')).toBe(a1[1]);
    expect(talkFor({ exerciseLastWall: all }, 'A1.2')).toBe(a1.at(-1));
    expect(talkFor({ exerciseLastWall: all }, 'A1.2', 50)).toBeUndefined();
    expect(talkFor({ exerciseLastWall: all }, 'A2.1')!.level).toBe('A2.1');
  });
});

import type { Exercise, LexemeEntry, Unit } from './schema';

/** Which Dutch the app says aloud, and in whose voice. Shared by the app (playback) and scripts/record-course.ts (recording). */

export interface SpokenLine {
  text: string;
  voice?: 'female' | 'male';
  speaker?: string;
}

export function lemmaLabel(l: LexemeEntry): string {
  return l.article ? `${l.article} ${l.lemma}` : l.lemma;
}

/** The ElevenLabs voices of the course (ids from their Voice Library), all from the Netherlands and at the normal price. */
export const VOICES = {
  Emma: 'OlBRrVAItyi00MuGMbna',
  Melanie: 'SXBL9NbvTrjsJQYay2kT',
  Lotte: '8B6lPskx1bcErhNkFdqo',
  Ido: 'dLPO5AsXc3FZDbTh1IKa',
  Thomas: 'tvFp0BgJPrEXGoDhDIA4',
  Arjen: '62klqbsYqbynbr66ypRt',
  Marceles: 'fzC7H9Y1bPn3gzVLtghe',
};

/** Who says the English while the hands are busy: Sarah, a British voice from the same library. */
export const ENGLISH_VOICE = '5TRppDPuxBF23owe37hG';
const ENGLISH = 'English';
/** An English line, to be heard instead of read. */
export const englishLine = (text: string): SpokenLine => ({ text, speaker: ENGLISH });

/** English as it is said: "(male) neighbour; man" has no brackets or semicolons aloud, and "to deal + met" no grammar. */
export const aloud = (en: string) => en.replace(/\s*\+ .*$/, '').replace(/[()“”]/g, '').replace(/\s*[;/]\s*/g, ', ').trim();
/** Said before a round of a drill, so nobody has to look. */
export const DRILL_CUES = { say: 'Now you. Say it in Dutch.', line: 'Now in a sentence.', again: 'These once more.' };

/** The main characters keep one voice through the whole course. */
const CAST: Record<string, string> = { Negar: VOICES.Melanie, Marieke: VOICES.Emma, Ali: VOICES.Thomas, Daan: VOICES.Ido, [ENGLISH]: ENGLISH_VOICE };
/** Everyone else in a conversation, in voices that no main character has. */
const GUESTS = { female: [VOICES.Lotte], male: [VOICES.Arjen, VOICES.Marceles] };

/** A 53-bit hash (cyrb53). */
function hash(s: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/**
 * Whose voice a line is in. Someone in a conversation always sounds the same. Words, examples and other loose lines are
 * spread over all the voices, by their text, so a line has the same voice on every screen and in the recordings.
 */
export function castVoice({ text, speaker, voice = 'female' }: SpokenLine): string {
  if (speaker && Object.hasOwn(CAST, speaker)) return CAST[speaker]!;
  const pool = speaker ? GUESTS[voice] : Object.values(VOICES);
  return pool[hash(speaker ?? text) % pool.length]!;
}

/** File name of a recording, from its voice and text. New wording or a new voice gives a new file. */
export const recordingId = (l: SpokenLine): string => hash(`${castVoice(l)}|${l.text}`).toString(36).padStart(11, '0');

/** Who the partner in a roleplay is: one of the characters where the role names one, and in one voice throughout. */
export function rolePartner({ partnerRole }: Pick<Unit['roleplay'], 'partnerRole'>): { speaker: string; voice: 'female' | 'male' } {
  return {
    speaker: /\b(Marieke|Negar|Ali|Daan|Karin|De Vries)\b(?!’s)/.exec(partnerRole)?.[0] ?? partnerRole,
    voice: /\b(woman|mrs|mevrouw|assistant|receptionist|neighbour|Marieke(?!’s)|Negar|Karin)\b/i.test(partnerRole) ? 'female' : 'male',
  };
}

/** What a flashcard says: the word and its examples. */
export const cardLines = (l: LexemeEntry): SpokenLine[] => [lemmaLabel(l), l.example.nl, ...(l.more ?? []).map((x) => x.nl)].map((text) => ({ text }));

/** A hint such as "(leren)" stands in the text, but nobody says it. */
export const withoutHints = (text: string) => text.replace(/\s*\([^)]*\)/g, '').trim();
const MEN = ['Ali', 'Daan', 'Dokter Jansen'];

/** The whole Dutch sentence that a right answer makes, as it is heard after answering. Null where there is none, or where it was the question. */
export function answerLine(e: Exercise, answer?: string): SpokenLine | null {
  switch (e.kind) {
    case 'gapFill': {
      let k = 0;
      return { text: withoutHints(answer ?? e.text.replace(/___/g, () => e.gaps[k++]![0]!)) };
    }
    case 'conjugate':
      return e.sentence?.split('___').length === 2 ? { text: withoutHints(e.sentence.replace('___', answer ?? e.answers[0]!)) } : null;
    case 'dialogueComplete': {
      const { speaker } = e.lines[e.gapIndex]!;
      return { text: answer ?? e.answers[0]!, speaker, voice: MEN.includes(speaker) ? 'male' : 'female' };
    }
    case 'translate':
    case 'transform':
    case 'wordOrder':
    case 'errorSpot':
    case 'speakAnswer':
      return { text: answer ?? e.answers[0]! };
    default:
      return null;
  }
}

/** Everything `answerLine` can say without a learner, and the second example of a question about yourself. */
export const answerLines = (u: Unit): SpokenLine[] => u.exercises.flatMap((e) => [answerLine(e), e.kind === 'speakAnswer' && e.answers[1] ? { text: e.answers[1] } : null]).filter((l) => l !== null);

/** The good example of each writing task, to hear after writing your own. */
export const modelLines = (u: Pick<Unit, 'writing'>): SpokenLine[] => u.writing.map((w) => ({ text: w.modelAnswer }));

export function spokenLines(u: Unit): SpokenLine[] {
  const out = u.lexicon.flatMap(cardLines);
  for (const l of u.dialogue.lines) out.push({ text: l.nl, speaker: l.speaker, voice: u.dialogue.speakers.find((s) => s.name === l.speaker)?.voice });
  for (const g of u.grammar) for (const x of g.examples) out.push({ text: x.nl });
  for (const r of u.readings) out.push({ text: r.text });
  for (const s of u.roleplay.script) out.push({ text: s.partner, ...rolePartner(u.roleplay) });
  for (const e of u.exercises) {
    if (e.kind === 'dictation') out.push({ text: e.audioText });
    else if (e.kind === 'listenChoose') out.push({ text: e.audioText });
    else if (e.kind === 'shadowing') out.push({ text: e.text });
    else if (e.kind === 'minimalPair') out.push({ text: e.pair[e.say] });
    else if (e.kind === 'speakAnswer') out.push({ text: e.question });
  }
  return out;
}

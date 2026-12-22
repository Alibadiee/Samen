import type { LexemeEntry, Unit } from './schema';

/** Which Dutch the app says aloud, and in whose voice. Shared by the app (playback) and scripts/record-course.ts (recording). */

export interface SpokenLine {
  text: string;
  voice?: 'female' | 'male';
  speaker?: string;
  /** Also recorded slowly, for listening closely. */
  slow?: boolean;
}

export function lemmaLabel(l: LexemeEntry): string {
  return l.article ? `${l.article} ${l.lemma}` : l.lemma;
}

/** Google Chirp 3 HD voices, `gm:<name>` for Google Gemini, or `el:<voice id>` for ElevenLabs. Main characters keep one voice through the whole course. */
const CAST: Record<string, string> = { Ali: 'Puck', Negar: 'Leda', Marieke: 'Gacrux', Daan: 'Achird', 'Dokter Jansen': 'Charon', 'De Vries': 'Vindemiatrix', Karin: 'Aoede' };
const NARRATOR = { female: 'Kore', male: 'Orus' } as const;

export function castVoice(speaker?: string, voice: 'female' | 'male' = 'female'): string {
  return (speaker && CAST[speaker]) || NARRATOR[voice];
}

/** File name of a recording: a 53-bit hash (cyrb53) of voice and text. New wording or a new voice gives a new file. */
export function recordingId(text: string, castName: string, slow = false): string {
  const s = `${castName}|${text}`;
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0') + (slow ? '-s' : '');
}

export function spokenLines(u: Unit): SpokenLine[] {
  const out: SpokenLine[] = u.lexicon.map((l) => ({ text: lemmaLabel(l) }));
  for (const l of u.dialogue.lines) out.push({ text: l.nl, speaker: l.speaker, voice: u.dialogue.speakers.find((s) => s.name === l.speaker)?.voice });
  for (const g of u.grammar) for (const x of g.examples) out.push({ text: x.nl });
  for (const r of u.readings) out.push({ text: r.text });
  for (const s of u.roleplay.script) out.push({ text: s.partner });
  for (const e of u.exercises) {
    if (e.kind === 'dictation') out.push({ text: e.audioText, slow: true });
    else if (e.kind === 'listenChoose') out.push({ text: e.audioText });
    else if (e.kind === 'shadowing') out.push({ text: e.text, slow: true });
    else if (e.kind === 'minimalPair') out.push({ text: e.pair[e.say] });
    else if (e.kind === 'speakAnswer') out.push({ text: e.question });
  }
  return out;
}

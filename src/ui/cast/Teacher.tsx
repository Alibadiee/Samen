import type { TtsAdapter } from '../../adapters/speech';
import { FACES, nameHash } from './look';
import { useSpeaking } from './live';
import { Person } from './Person';

export interface Face {
  name: string;
  gender: 'female' | 'male';
}

/**
 * Who presents a word: the character whose voice it was recorded in. With the browser's voice it is someone who sounds
 * like that voice, and always the same person for the same word.
 */
export function teacherFor(tts: Pick<TtsAdapter, 'recordedVoice' | 'genders'>, text: string): Face {
  const recorded = tts.recordedVoice?.(text);
  if (recorded && FACES[recorded]) return FACES[recorded];
  const can = tts.genders?.() ?? ['female', 'male'];
  const pool = Object.values(FACES).filter((f) => !can.length || can.includes(f.gender));
  return pool[nameHash(text) % pool.length]!;
}

const SAYS = {
  meet: [
    ['Zeg het na!', 'Say it after me'],
    ['Luister goed!', 'Listen carefully'],
    ['Let op!', 'Pay attention'],
  ],
  explain: [['Kijk, een voorbeeld!', 'Look, an example']],
  ask: [['Weet je het nog?', 'Do you remember?']],
  check: [['En? Wist je het?', 'Well? Did you know it?']],
} as const;

/** A character beside the flashcards who says the words, points at the card and asks for your attention. */
export function Teacher({ tts, face, word, doing }: { tts: TtsAdapter; face: Face; word: string; doing: keyof typeof SAYS }) {
  const speaking = useSpeaking();
  // An example can be recorded by someone else: then that person comes to say it.
  const other = speaking && !speaking.speaker ? FACES[tts.recordedVoice?.(speaking.text) ?? ''] : undefined;
  const who = other ?? face;
  const says = SAYS[doing];
  const [nl, en] = says[nameHash(word) % says.length]!;
  return (
    <div className="teacher" aria-hidden="true">
      <div className="teacher-says" key={nl}>
        <strong lang="nl">{nl}</strong>
        <span>{en}</span>
      </div>
      <div className="teacher-who" key={who.name}>
        <svg viewBox="0 0 215 356">
          <Person name={who.name} voice={who.gender} look={1} pose={doing === 'ask' ? 'think' : doing === 'check' ? 'explain' : doing === 'explain' ? 'point' : speaking ? 'point' : 'wave'} mood={doing === 'ask' ? 'neutral' : 'happy'} line={speaking} />
        </svg>
      </div>
    </div>
  );
}

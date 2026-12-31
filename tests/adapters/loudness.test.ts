import { heardAt, loudness, Pace, PER_SECOND } from '../../src/adapters/loudness';
import { pitchFor, WebSpeechTts } from '../../src/adapters/speech';

const RATE = 8000;
/** One second of sound, one of silence, one of sound. */
const clip = () => Float32Array.from({ length: 3 * RATE }, (_, i) => (i < RATE || i >= 2 * RATE ? Math.sin(i / 3) * 0.5 : 0));

describe('following a voice', () => {
  it('a recording opens the mouth while there is sound, and waits in a pause', () => {
    const l = loudness(clip(), RATE);
    expect(l.level).toHaveLength(3 * PER_SECOND);
    expect(heardAt(l, 0.5, 100).open).toBeGreaterThan(0.8);
    expect(heardAt(l, 1.5, 100).open).toBe(0);
    expect(heardAt(l, 0.5, 100).at).toBeCloseTo(25, -1);
    expect(heardAt(l, 1.1, 100).at).toBe(heardAt(l, 1.9, 100).at);
    expect(heardAt(l, 1.5, 100).at).toBeCloseTo(50, -1);
    expect(heardAt(l, 99, 100).at).toBe(100);
    expect(heardAt(loudness(new Float32Array(0), RATE), 0, 10)).toEqual({ at: 0 });
  });

  it('a voice that says which word it is at is followed word by word', () => {
    let ms = 0;
    const p = new Pace('Hoi Marieke, wat', 10, () => ms);
    ms = 500;
    expect(p.probe().at).toBe(5);
    p.told(4);
    expect(p.probe().at).toBe(4);
    ms = 5000;
    // Never past the word it is at.
    expect(p.probe().at).toBe(12);
  });

  it('the browser voice reports its start and words, and sounds lower for a man when there is only a woman', async () => {
    class U {
      lang = '';
      voice: unknown;
      rate = 1;
      pitch = 1;
      onstart?: () => void;
      onend?: () => void;
      onboundary?: (e: { name: string; charIndex: number }) => void;
      constructor(readonly text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', U);
    const said: U[] = [];
    const synth = { getVoices: () => [{ name: 'Google Nederlands', lang: 'nl-NL' }], cancel: () => {}, speak: (u: U) => void said.push(u) } as unknown as SpeechSynthesis;
    const tts = new WebSpeechTts(synth);
    expect(tts.genders()).toEqual(['female']);
    let at = -1;
    const done = tts.speak('Hoi Marieke', { voice: 'male', speaker: 'Daan', onSound: (probe) => (at = probe().at) && undefined });
    await Promise.resolve();
    const u = said[0]!;
    u.onstart!();
    expect(at).toBeCloseTo(0, 0);
    u.onboundary!({ name: 'word', charIndex: 4 });
    u.onend!();
    await done;
    expect(u.pitch).toBeLessThan(1);
    // A loose word is never bent.
    void tts.speak('de naam', { voice: 'male' });
    await Promise.resolve();
    expect(said[1]!.pitch).toBe(1);
    expect(pitchFor('Microsoft Maarten Online (Natural)', 'male')).toBe(1);
    vi.unstubAllGlobals();
  });
});

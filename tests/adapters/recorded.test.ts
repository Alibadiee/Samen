import { loadRecordings, RecordedTts } from '../../src/adapters/recorded';
import { SilentTts, voiceScore, type AudioPlayer } from '../../src/adapters/speech';
import { UNITS } from '../../src/content/load';
import { castVoice, recordingId, spokenLines } from '../../src/content/spoken';

const audio = () => new Response(new Blob(['mp3']), { headers: { 'content-type': 'audio/mpeg' } });
function setup(ids: string[], answer: (url: string) => Response | Promise<Response> = audio) {
  const urls: string[] = [];
  const rates: number[] = [];
  const player: AudioPlayer = { play: (_b, r) => (rates.push(r), Promise.resolve()), stop: () => {} };
  const fallback = new SilentTts();
  const fetchFn = ((u: string) => (urls.push(u), Promise.resolve(answer(u)))) as unknown as typeof fetch;
  return { tts: new RecordedTts(new Set(ids), fallback, player, fetchFn), urls, rates, fallback };
}

describe('recorded course audio', () => {
  it('plays the character’s own recording, and the slow recording when there is one', async () => {
    const ids = [recordingId('Hoi!', castVoice('Marieke')), recordingId('Hoi!', castVoice()), recordingId('Hoi!', castVoice(), true)];
    const { tts, urls, rates, fallback } = setup(ids);
    await tts.speak('Hoi!', { speaker: 'Marieke' });
    await tts.speak('Hoi!', { rate: 0.7 });
    await tts.speak('Hoi!', { speaker: 'Marieke', rate: 0.7 });
    expect(urls.map((u) => u.split('/').at(-1))).toEqual([`${ids[0]}.mp3`, `${ids[2]}.mp3`, `${ids[0]}.mp3`]);
    expect(rates).toEqual([1, 1, 0.7]);
    expect(fallback.spoken).toEqual([]);
  });

  it('uses the fallback voice for anything unrecorded, missing, or offline', async () => {
    const id = recordingId('Hoi!', castVoice());
    const html = setup([id], () => new Response('<html>', { headers: { 'content-type': 'text/html' } }));
    await html.tts.speak('Hoi!');
    await html.tts.speak('Iets nieuws');
    expect(html.fallback.spoken).toEqual(['Hoi!', 'Iets nieuws']);
    const off = setup([id], () => Promise.reject(new TypeError('offline')));
    await off.tts.speak('Hoi!');
    expect(off.fallback.spoken).toEqual(['Hoi!']);
  });

  it('a line that was replaced while loading stays silent', async () => {
    const { tts, rates } = setup(['a', 'b'].map((t) => recordingId(t, castVoice())));
    await Promise.all([tts.speak('a'), tts.speak('b')]);
    expect(rates).toHaveLength(1);
  });

  it('loads the list, treating a missing or odd one as no recordings', async () => {
    const f = (r: Response) => (() => Promise.resolve(r)) as unknown as typeof fetch;
    expect((await loadRecordings(f(Response.json({ files: ['x'] })))).size).toBe(1);
    expect((await loadRecordings(f(new Response('<html>')))).size).toBe(0);
    expect((await loadRecordings(f(new Response('', { status: 404 })))).size).toBe(0);
  });

  it('gives every spoken line in the course its own id', () => {
    const seen = new Map<string, string>();
    for (const u of UNITS)
      for (const l of spokenLines(u)) {
        const cast = castVoice(l.speaker, l.voice);
        const id = recordingId(l.text, cast);
        expect(id).toMatch(/^[0-9a-z]{11}$/);
        expect(seen.get(id) ?? `${cast}|${l.text}`).toBe(`${cast}|${l.text}`);
        seen.set(id, `${cast}|${l.text}`);
      }
    expect(seen.size).toBeGreaterThan(2000);
  });
});

describe('browser voice choice', () => {
  const v = (name: string, lang = 'nl-NL') => ({ name, lang });
  const best = (want: 'female' | 'male', ...l: ReturnType<typeof v>[]) => l.sort((a, b) => voiceScore(b, want) - voiceScore(a, want))[0]!.name;
  it('prefers natural voices, then the Netherlands, then the asked gender', () => {
    const fenna = v('Microsoft Fenna Online (Natural) - Dutch (Netherlands)');
    const maarten = v('Microsoft Maarten Online (Natural) - Dutch (Netherlands)');
    const frank = v('Microsoft Frank - Dutch (Netherlands)');
    expect(best('male', frank, fenna, maarten)).toBe(maarten.name);
    expect(best('male', frank, fenna)).toBe(fenna.name);
    expect(best('female', frank, v('Google Nederlands'))).toBe('Google Nederlands');
    expect(best('female', v('Ellen', 'nl-BE'), v('Xander'))).toBe('Xander');
    expect(best('male', v('Claire'), v('Xander'))).toBe('Xander');
  });
});

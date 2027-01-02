import { buildAdapters } from '../../src/adapters/registry';
import { DEFAULT_CONFIG } from '../../src/adapters/keys';
import { OfflineLlm } from '../../src/adapters/llm';
import { AnthropicLlm, type MessagesParser } from '../../src/adapters/anthropicLlm';
import { AZURE_VOICES, AzureStt, AzureTts, downsample, encodeWav, NoStt, OpenAiStt, OpenAiTts, SilentTts, SpeechError, WebSpeechStt, WebSpeechTts, wordMatch, type AudioPlayer } from '../../src/adapters/speech';
import { UNITS } from '../../src/content/load';

const wav = () => encodeWav(new Float32Array(1600), 16000);
function fakeFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Promise.resolve(handler(url, init));
  }) as unknown as typeof fetch;
  return { fn, calls };
}
function player() {
  const played: number[] = [];
  const p: AudioPlayer = { play: (b, rate) => (played.push(b.size * 10 + rate), Promise.resolve()), stop: () => {} };
  return { p, played };
}

describe('word matching', () => {
  it('scores what was heard against the sentence', () => {
    expect(wordMatch('Ik woon in Delft.', 'ik woon in delft')).toMatchObject({ accuracy: 100, completeness: 100, source: 'wordMatch' });
    const r = wordMatch('Ik woon in Delft.', 'ik woom delft');
    expect(r.words.map((w) => w.error)).toEqual(['none', 'mispronounced', 'omitted', 'none']);
    expect(r.completeness).toBe(75);
    const extra = wordMatch('Goedemorgen', 'goedemorgen hoor');
    expect(extra.words.at(-1)).toMatchObject({ word: 'hoor', error: 'inserted' });
    expect(wordMatch('', '').accuracy).toBe(0);
  });
});

describe('wav', () => {
  it('writes a valid 16-bit mono header and downsamples', async () => {
    const b = encodeWav(new Float32Array([0, 1, -1]), 16000);
    const v = new DataView(await b.arrayBuffer());
    expect(String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3))).toBe('RIFF');
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getInt16(46, true)).toBe(32767);
    expect(v.getInt16(48, true)).toBe(-32768);
    expect(downsample(new Float32Array(48000), 48000).length).toBe(16000);
  });
});

describe('Azure', () => {
  const cfg = { key: 'k'.repeat(20), region: 'westeurope' };

  it('speaks with neural Dutch voices, escapes text and caches', async () => {
    const { fn, calls } = fakeFetch(() => new Response(new Blob(['mp3']), { status: 200 }));
    const { p, played } = player();
    const tts = new AzureTts(cfg, p, fn);
    await tts.speak('Jan & <Piet>', { voice: 'male', rate: 0.8 });
    await tts.speak('Jan & <Piet>', { voice: 'male', rate: 0.8 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1');
    expect(String(calls[0]!.init.body)).toContain(AZURE_VOICES.male);
    expect(String(calls[0]!.init.body)).toContain('Jan &amp; &lt;Piet&gt;');
    expect(played).toHaveLength(2);
  });

  it('maps errors', async () => {
    const { fn } = fakeFetch(() => new Response('', { status: 401 }));
    await expect(new AzureTts(cfg, player().p, fn).speak('Hoi')).rejects.toMatchObject({ reason: 'auth' });
  });

  it('uses pronunciation scores when Azure returns them', async () => {
    const { fn, calls } = fakeFetch(() =>
      Response.json({
        RecognitionStatus: 'Success',
        NBest: [{ Display: 'Ik woon in Delft.', PronunciationAssessment: { AccuracyScore: 82.4, FluencyScore: 90, CompletenessScore: 100 }, Words: [{ Word: 'ik', PronunciationAssessment: { AccuracyScore: 95, ErrorType: 'None' } }, { Word: 'woon', PronunciationAssessment: { AccuracyScore: 40, ErrorType: 'Mispronunciation' } }] }],
      }),
    );
    const r = await new AzureStt(cfg, fn).transcribe(wav(), { expected: 'Ik woon in Delft.' });
    expect(r.pronunciation).toMatchObject({ accuracy: 82, fluency: 90, source: 'azure' });
    expect(r.pronunciation!.words[1]).toEqual({ word: 'woon', accuracy: 40, error: 'mispronounced' });
    expect(calls[0]!.url).toContain('language=nl-NL');
    const header = (calls[0]!.init.headers as Record<string, string>)['Pronunciation-Assessment']!;
    expect(JSON.parse(atob(header))).toMatchObject({ ReferenceText: 'Ik woon in Delft.' });
  });

  it('falls back to word matching when no scores come back, and reports silence', async () => {
    const { fn } = fakeFetch(() => Response.json({ RecognitionStatus: 'Success', NBest: [{ Display: 'Ik woon in Delft.' }] }));
    const r = await new AzureStt(cfg, fn).transcribe(wav(), { expected: 'Ik woon in Delft.' });
    expect(r.pronunciation?.source).toBe('wordMatch');
    const silent = fakeFetch(() => Response.json({ RecognitionStatus: 'InitialSilenceTimeout' }));
    await expect(new AzureStt(cfg, silent.fn).transcribe(wav())).rejects.toMatchObject({ reason: 'noSpeech' });
  });
});

describe('OpenAI', () => {
  it('transcribes in Dutch, retrying without the language field if refused', async () => {
    let n = 0;
    const { fn, calls } = fakeFetch(() => (n++ === 0 ? new Response('bad', { status: 400 }) : Response.json({ text: ' Ik woon in Delft. ' })));
    const r = await new OpenAiStt('sk-test-123456', fn).transcribe(wav(), { expected: 'Ik woon in Delft.' });
    expect(r.text).toBe('Ik woon in Delft.');
    expect(r.pronunciation?.accuracy).toBe(100);
    expect(calls).toHaveLength(2);
    expect((calls[0]!.init.body as FormData).get('languages[]')).toBe('nl');
    expect((calls[1]!.init.body as FormData).get('languages[]')).toBeNull();
  });

  it('speaks', async () => {
    const { fn, calls } = fakeFetch(() => new Response(new Blob(['mp3'])));
    await new OpenAiTts('sk-test-123456', player().p, fn).speak('Hallo');
    expect(JSON.parse(String(calls[0]!.init.body))).toMatchObject({ input: 'Hallo', model: 'gpt-4o-mini-tts' });
  });
});

describe('Web Speech', () => {
  it('needs a Dutch voice', async () => {
    const utterances: SpeechSynthesisUtterance[] = [];
    const voices = [{ lang: 'en-US', name: 'Alex' }, { lang: 'nl-NL', name: 'Xander' }, { lang: 'nl-BE', name: 'Ellen' }] as SpeechSynthesisVoice[];
    globalThis.SpeechSynthesisUtterance ??= class {
      voice: SpeechSynthesisVoice | null = null;
      lang = '';
      rate = 1;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(public text: string) {}
    } as unknown as typeof SpeechSynthesisUtterance;
    const synth = { getVoices: () => voices, cancel: () => {}, speak: (u: SpeechSynthesisUtterance) => (utterances.push(u), setTimeout(() => u.onend?.(new Event('end') as SpeechSynthesisEvent), 0)) } as unknown as SpeechSynthesis;
    const tts = new WebSpeechTts(synth);
    expect(tts.available()).toBe(true);
    await tts.speak('Hoi', { voice: 'female' });
    expect(utterances[0]!.voice!.name).toBe('Xander');
    const none = new WebSpeechTts({ getVoices: () => [voices[0]!] } as unknown as SpeechSynthesis);
    expect(none.available()).toBe(false);
    await expect(none.speak('Hoi')).rejects.toBeInstanceOf(SpeechError);
  });

  it('live recognition picks the alternative closest to the expected sentence', async () => {
    const make = () => {
      const rec = { lang: '', interimResults: true, maxAlternatives: 1, onresult: null as null | ((e: unknown) => void), onerror: null, onend: null, stop() {}, start() {
        setTimeout(() => rec.onresult?.({ results: [[{ transcript: 'ik wil een kop', confidence: 0.9 }, { transcript: 'ik woon in delft', confidence: 0.5 }]] }), 0);
      } };
      return rec;
    };
    const stt = new WebSpeechStt(make as never);
    const r = await stt.listen({ expected: 'Ik woon in Delft.' });
    expect(r.text).toBe('ik woon in delft');
    expect(new WebSpeechStt(undefined).available()).toBe(false);
  });

  it('tells the words so far, and takes them when the browser stops without a final answer', async () => {
    const part = (text: string, isFinal: boolean) => Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal });
    const rec = { lang: '', interimResults: false, maxAlternatives: 1, start: () => {}, stop: () => rec.onend!(), onresult: null as ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal?: boolean }> }) => void) | null, onerror: null as ((e: { error: string }) => void) | null, onend: null as (() => void) | null };
    const stt = new WebSpeechStt(() => rec);
    const words: string[] = [];
    let finish = () => {};
    const result = stt.listen({ onWords: (t) => words.push(t), onStart: (f) => (finish = f) });
    rec.onresult!({ results: [part('ik', false)] });
    rec.onresult!({ results: [part('ik woon', true), part('in Delft', false)] });
    finish();
    expect(words).toEqual(['ik', 'ik woon in Delft']);
    expect((await result).text).toBe('ik woon in Delft');

    const stop = new AbortController();
    const dropped = stt.listen({ signal: stop.signal });
    stop.abort();
    await expect(dropped).rejects.toMatchObject({ reason: 'stopped' });
  });
});

describe('registry', () => {
  it('builds offline defaults and keyed adapters', async () => {
    const off = await buildAdapters(DEFAULT_CONFIG, { units: UNITS });
    expect(off.llm).toBeInstanceOf(OfflineLlm);
    expect(off.tts).toBeInstanceOf(WebSpeechTts);
    const fakeClient = (() => Promise.resolve({ messages: { parse: () => Promise.reject(new Error('x')) } } as unknown as MessagesParser));
    const keyed = await buildAdapters(
      { ...DEFAULT_CONFIG, anthropic: { apiKey: 'sk-ant-xxxxxxxxxx' }, azure: { key: 'k'.repeat(20), region: 'westeurope' }, tts: 'azure', stt: 'azure' },
      { units: UNITS, anthropicClient: fakeClient, player: player().p },
    );
    expect(keyed.llm).toBeInstanceOf(AnthropicLlm);
    expect(keyed.tts).toBeInstanceOf(AzureTts);
    expect(keyed.stt).toBeInstanceOf(AzureStt);
    const disabled = await buildAdapters({ ...DEFAULT_CONFIG, anthropic: { apiKey: 'sk-ant-xxxxxxxxxx' }, aiEnabled: false, tts: 'off', stt: 'off' }, { units: UNITS });
    expect(disabled.llm).toBeInstanceOf(OfflineLlm);
    expect(disabled.tts).toBeInstanceOf(SilentTts);
    expect(disabled.stt).toBeInstanceOf(NoStt);
    // A provider picked without its key falls back to the browser.
    expect((await buildAdapters({ ...DEFAULT_CONFIG, tts: 'azure' }, { units: UNITS })).tts).toBeInstanceOf(WebSpeechTts);
  });
});

import { normalizeAnswer, stripAccents, tokenize } from '../content/text';
import { levenshtein } from '../learn/checker';
import { heardAt, LETTERS_PER_SECOND, loudnessOf, Pace, type Loudness, type Probe } from './loudness';

/**
 * Speech: text-to-speech for listening practice and speech-to-text for speaking practice.
 * Default is the browser's own Web Speech (free, quality depends on the browser and installed voices).
 * With a key, Azure (neural Dutch voices, recognition with optional pronunciation scores) or OpenAI can be used.
 * Without any of these the app still works: listening items show the text after a reveal, speaking is self-rated.
 */

export type VoiceGender = 'female' | 'male';
type Fetch = typeof fetch;

export interface SpeakOptions {
  voice?: VoiceGender;
  rate?: number;
  speaker?: string;
  /** Called when the line starts to sound, with a way to ask how far it is: this moves the mouths of the characters. */
  onSound?: (probe: Probe) => void;
}

export interface TtsAdapter {
  readonly name: 'webspeech' | 'azure' | 'openai' | 'silent';
  /** Whether it can say this line; without a line, whether it can say any Dutch at all. */
  available(line?: { text: string; voice?: VoiceGender; speaker?: string }): boolean;
  /** `speaker` is the character's name, used to pick that character's own recorded voice. */
  speak(text: string, opts?: SpeakOptions): Promise<void>;
  stop(): void;
  /** The recorded voice (from VOICES) that this line has, if it was recorded. */
  recordedVoice?(text: string): string | undefined;
  /** Whether it can sound like a woman, a man, or both. Both when not said. */
  genders?(): VoiceGender[];
  /** Fetch recordings ahead of time so they play at once and work offline. */
  prepare?(lines: { text: string; voice?: VoiceGender; speaker?: string }[]): Promise<void>;
  /** Whether this very line was recorded. */
  recorded?(line: { text: string; voice?: VoiceGender; speaker?: string }): boolean;
  /** The recording of a line itself, where there is one. */
  clip?(line: { text: string; voice?: VoiceGender; speaker?: string }): Promise<Blob | null>;
}

export interface WordScore {
  word: string;
  /** 0 to 100. */
  accuracy: number;
  error: 'none' | 'mispronounced' | 'omitted' | 'inserted';
}

export interface SpeechResult {
  text: string;
  /** Everything it may have been, the likeliest first, where the recogniser says so. */
  alternatives?: string[];
  /** Scores 0 to 100. From Azure pronunciation assessment when the service returns it, otherwise from word matching. */
  pronunciation: { accuracy: number; fluency: number | undefined; completeness: number; words: WordScore[]; source: 'azure' | 'wordMatch' } | undefined;
}

export interface ListenOptions {
  expected?: string;
  maxMs?: number;
  /** The words so far, while someone is still speaking. */
  onWords?: (text: string) => void;
  /** Gives the way to say "that was it", for who does not want to wait for the silence. */
  onStart?: (finish: () => void) => void;
  /** Stops listening and drops what was heard. */
  signal?: AbortSignal;
}

export interface SttAdapter {
  readonly name: 'webspeech' | 'azure' | 'openai' | 'none';
  available(): boolean;
  /** Recorded audio (16 kHz mono WAV from the app's recorder). Not used by Web Speech, which listens live. */
  transcribe?(audio: Blob, opts?: { expected?: string }): Promise<SpeechResult>;
  /** Live recognition from the microphone (Web Speech only). */
  listen?(opts?: ListenOptions): Promise<SpeechResult>;
}

export class SpeechError extends Error {
  constructor(
    message: string,
    readonly reason: 'auth' | 'network' | 'unsupported' | 'noSpeech' | 'limit' | 'stopped',
  ) {
    super(message);
  }
}

// ---------- word matching (fallback pronunciation score) ----------

/** Align what was heard with what was expected, word by word. Close words (one letter off) count as mispronounced. */
export function wordMatch(expected: string, heard: string): NonNullable<SpeechResult['pronunciation']> {
  const exp = tokenize(expected).map(stripAccents);
  const got = tokenize(heard).map(stripAccents);
  const n = exp.length;
  const m = got.length;
  // LCS-style alignment with near-matches.
  const sim = (a: string, b: string) => (a === b ? 1 : levenshtein(a, b) <= Math.max(1, Math.floor(a.length / 5)) ? 0.6 : 0);
  const dp = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) dp[i]![j] = Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!, dp[i - 1]![j - 1]! + sim(exp[i - 1]!, got[j - 1]!));
  const words: WordScore[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && sim(exp[i - 1]!, got[j - 1]!) > 0 && dp[i]![j] === dp[i - 1]![j - 1]! + sim(exp[i - 1]!, got[j - 1]!)) {
      const s = sim(exp[i - 1]!, got[j - 1]!);
      words.unshift({ word: exp[i - 1]!, accuracy: s === 1 ? 100 : 60, error: s === 1 ? 'none' : 'mispronounced' });
      i--;
      j--;
    } else if (i > 0 && (j === 0 || dp[i - 1]![j]! >= dp[i]![j - 1]!)) {
      words.unshift({ word: exp[i - 1]!, accuracy: 0, error: 'omitted' });
      i--;
    } else {
      words.unshift({ word: got[j - 1]!, accuracy: 0, error: 'inserted' });
      j--;
    }
  }
  const expectedWords = words.filter((w) => w.error !== 'inserted');
  const accuracy = expectedWords.length ? expectedWords.reduce((a, w) => a + w.accuracy, 0) / expectedWords.length : 0;
  const completeness = expectedWords.length ? (100 * expectedWords.filter((w) => w.error !== 'omitted').length) / expectedWords.length : 0;
  return { accuracy: Math.round(accuracy), fluency: undefined, completeness: Math.round(completeness), words, source: 'wordMatch' };
}

// ---------- WAV ----------

/** 16-bit PCM mono WAV, the format Azure's short-audio endpoint and OpenAI both accept. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buffer);
  const str = (o: number, s: string) => [...s].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let k = 0; k < samples.length; k++) {
    const s = Math.max(-1, Math.min(1, samples[k]!));
    v.setInt16(44 + k * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

/** Downsample to 16 kHz by averaging. */
export function downsample(samples: Float32Array, from: number, to = 16000): Float32Array {
  if (from === to) return samples;
  const ratio = from / to;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let k = 0; k < out.length; k++) {
    const start = Math.floor(k * ratio);
    const end = Math.min(samples.length, Math.floor((k + 1) * ratio));
    let sum = 0;
    for (let x = start; x < end; x++) sum += samples[x]!;
    out[k] = sum / Math.max(1, end - start);
  }
  return out;
}

// ---------- audio playback ----------

export interface AudioPlayer {
  /** `sound` is for lines that someone on the screen says: their text, and what to call when it starts. */
  play(blob: Blob, rate: number, sound?: Sound): Promise<void>;
  stop(): void;
}

export interface Sound {
  text: string;
  onSound: NonNullable<SpeakOptions['onSound']>;
}
export const soundOf = (text: string, opts: SpeakOptions): Sound | undefined => (opts.onSound ? { text, onSound: opts.onSound } : undefined);

export function browserAudioPlayer(): AudioPlayer {
  let current: HTMLAudioElement | undefined;
  let finish: (() => void) | undefined;
  let turn = 0;
  // Listening to a line again does not measure it again.
  const measured = new WeakMap<Blob, Loudness | null>();
  return {
    async play(blob, rate, sound) {
      this.stop();
      const mine = turn;
      let loud: Loudness | null = null;
      if (sound) {
        loud = measured.get(blob) ?? (await loudnessOf(blob));
        measured.set(blob, loud);
        // Stopped, or another line started, while this one was being measured.
        if (mine !== turn) return;
      }
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      a.playbackRate = rate;
      current = a;
      return new Promise((resolve, reject) => {
        // Stopping counts as finished, so a waiting button or conversation is released.
        finish = () => {
          URL.revokeObjectURL(url);
          resolve();
        };
        a.onended = finish;
        a.onerror = () => reject(new SpeechError('Could not play the audio.', 'unsupported'));
        if (sound)
          a.onplaying = () => {
            const part = () => (Number.isFinite(a.duration) && a.duration > 0 ? a.currentTime / a.duration : 0);
            sound.onSound(() => (loud ? heardAt(loud, a.currentTime, sound.text.length) : { at: part() * sound.text.length }));
          };
        a.play().catch((e: Error) => (e.name === 'AbortError' ? resolve() : reject(e)));
      });
    },
    stop() {
      turn++;
      current?.pause();
      current = undefined;
      finish?.();
      finish = undefined;
    },
  };
}

/** Small cache so replaying a sentence doesn't call the service again. */
class BlobCache {
  private map = new Map<string, Blob>();
  constructor(private readonly max = 200) {}
  get(k: string) {
    const b = this.map.get(k);
    if (b) {
      this.map.delete(k);
      this.map.set(k, b);
    }
    return b;
  }
  set(k: string, b: Blob) {
    this.map.set(k, b);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }
}

// ---------- Web Speech ----------

const FEMALE = /female|fenna|colette|claire|ellen|dena|hanna|anna|lotte/i;
const MALE = /\bmale\b|maarten|xander|frank|arnaud|ruben/i;

/** How good a Dutch voice is likely to sound: natural (online) voices first, Netherlands before Belgium, then the asked gender. */
export function voiceScore(v: Pick<SpeechSynthesisVoice, 'name' | 'lang'>, want: VoiceGender): number {
  const quality = /natural|neural|online/i.test(v.name) ? 100 : /premium|enhanced|verbeterd/i.test(v.name) ? 60 : /google/i.test(v.name) ? 40 : 0;
  const region = /^nl[-_]NL/i.test(v.lang) ? 50 : 0;
  const is = FEMALE.test(v.name) ? 'female' : MALE.test(v.name) ? 'male' : null;
  return quality + region + (is === null ? 0 : is === want ? 20 : -20);
}

/**
 * Many devices have one Dutch voice. In a conversation it is made lower for a man, or higher for a woman, so you can hear
 * who is speaking. Voices that do not say what they are, such as Google's, are women's.
 */
export function pitchFor(voiceName: string, want: VoiceGender): number {
  const is = MALE.test(voiceName) ? 'male' : 'female';
  return is === want ? 1 : want === 'male' ? 0.7 : 1.35;
}

export class WebSpeechTts implements TtsAdapter {
  readonly name = 'webspeech' as const;
  /** Letters a second at normal speed, learned from the lines each voice has said. */
  private readonly speed = new Map<string, number>();
  constructor(private readonly synth: SpeechSynthesis | undefined = typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis) {}

  private voices(): SpeechSynthesisVoice[] {
    return (this.synth?.getVoices() ?? []).filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('nl'));
  }

  available(): boolean {
    return this.voices().length > 0;
  }

  genders(): VoiceGender[] {
    const men = this.voices().filter((v) => MALE.test(v.name)).length;
    return [...(men && men === this.voices().length ? [] : ['female' as const]), ...(men ? ['male' as const] : [])];
  }

  /** Browsers load their voice list in the background; give it a moment the first time. */
  private async loaded(): Promise<SpeechSynthesisVoice[]> {
    const s = this.synth;
    if (s && !s.getVoices().length && typeof s.addEventListener === 'function') {
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 1000);
        s.addEventListener('voiceschanged', () => (clearTimeout(t), resolve()), { once: true });
      });
    }
    return this.voices();
  }

  async speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    const synth = this.synth;
    const voices = await this.loaded();
    if (!synth || !voices.length) throw new SpeechError('No Dutch voice in this browser. Try Microsoft Edge, or add a speech key in Settings.', 'unsupported');
    const want = opts.voice ?? 'female';
    const best = voices.reduce((a, b) => (voiceScore(b, want) > voiceScore(a, want) ? b : a));
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'nl-NL';
    u.voice = best;
    u.rate = opts.rate ?? 1;
    if (opts.speaker) u.pitch = pitchFor(best.name, want);
    let began = 0;
    u.onstart = () => {
      began = performance.now();
      if (!opts.onSound) return;
      const pace = new Pace(text, (this.speed.get(best.name) ?? LETTERS_PER_SECOND) * u.rate);
      // Most installed voices say which word they are at; online ones often do not.
      u.onboundary = (e) => e.name !== 'sentence' && pace.told(e.charIndex);
      opts.onSound(pace.probe);
    };
    return new Promise((resolve, reject) => {
      u.onend = () => {
        const seconds = (performance.now() - began) / 1000;
        // Very short lines, and ones that were cut off, say little about the speed.
        const speed = text.length / seconds / u.rate;
        if (began && text.length > 12 && speed > 6 && speed < 30) this.speed.set(best.name, speed);
        resolve();
      };
      u.onerror = (e) => (e.error === 'interrupted' || e.error === 'canceled' ? resolve() : reject(new SpeechError(`Speech failed: ${e.error}`, 'unsupported')));
      synth.speak(u);
    });
  }

  stop(): void {
    this.synth?.cancel();
  }
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort?(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

export class WebSpeechStt implements SttAdapter {
  readonly name = 'webspeech' as const;
  constructor(private readonly make: (() => RecognitionLike) | undefined = browserRecognition()) {}

  available(): boolean {
    return Boolean(this.make);
  }

  listen(opts: ListenOptions = {}): Promise<SpeechResult> {
    if (!this.make) return Promise.reject(new SpeechError('This browser has no speech recognition. Use Chrome or Edge, or add a speech key.', 'unsupported'));
    const rec = this.make();
    rec.lang = 'nl-NL';
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    return new Promise((resolve, reject) => {
      let done = false;
      /** The latest guess. Some browsers stop without ever calling it final. */
      let heard: { transcript: string }[] = [];
      const timer = setTimeout(() => rec.stop(), opts.maxMs ?? 15_000);
      const over = (end: () => void) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        opts.signal?.removeEventListener('abort', cancel);
        end();
      };
      const take = () =>
        over(() => {
          const alternatives = heard.map((a) => a.transcript);
          // With an expected sentence, take the alternative closest to it (recognisers often hear learners "almost right").
          const best = opts.expected ? [...heard].sort((a, b) => wordMatch(opts.expected!, b.transcript).accuracy - wordMatch(opts.expected!, a.transcript).accuracy)[0] : heard[0];
          const text = best?.transcript ?? '';
          resolve({ text, alternatives, pronunciation: opts.expected ? wordMatch(opts.expected, text) : undefined });
        });
      const silence = () => over(() => reject(new SpeechError('I heard nothing. Try once more.', 'noSpeech')));
      const cancel = () => {
        over(() => reject(new SpeechError('Stopped.', 'stopped')));
        if (rec.abort) rec.abort();
        else rec.stop();
      };
      rec.onresult = (e) => {
        const parts = Array.from(e.results);
        const final = parts.every((r) => r.isFinal !== false);
        // One sentence can come in pieces; the other guesses are only for a sentence in one piece.
        heard = parts.length === 1 ? Array.from(parts[0]!) : [{ transcript: parts.map((r) => r[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' ').trim() }];
        if (final) take();
        else if (!done && heard[0]?.transcript) opts.onWords?.(heard[0].transcript.trim());
      };
      rec.onerror = (e) => {
        if (e.error === 'no-speech') return heard.length ? take() : silence();
        over(() => reject(new SpeechError(e.error === 'not-allowed' ? 'Microphone access was blocked. Allow it in the address bar of the browser, or type.' : `Recognition failed: ${e.error}`, 'unsupported')));
      };
      rec.onend = () => (heard.length ? take() : silence());
      if (opts.signal?.aborted) return cancel();
      opts.signal?.addEventListener('abort', cancel, { once: true });
      opts.onStart?.(() => rec.stop());
      rec.start();
    });
  }
}

function browserRecognition(): (() => RecognitionLike) | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return Ctor ? () => new Ctor() : undefined;
}

// ---------- Azure ----------

export const AZURE_VOICES: Record<VoiceGender, string> = { female: 'nl-NL-FennaNeural', male: 'nl-NL-MaartenNeural' };

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function httpError(status: number, service: string): SpeechError {
  if (status === 401 || status === 403) return new SpeechError(`${service} rejected the key. Check key and region in Settings.`, 'auth');
  if (status === 429) return new SpeechError(`${service} rate limit reached.`, 'limit');
  return new SpeechError(`${service} error ${status}.`, 'network');
}

export class AzureTts implements TtsAdapter {
  readonly name = 'azure' as const;
  private cache = new BlobCache();
  constructor(
    private readonly cfg: { key: string; region: string },
    private readonly player: AudioPlayer,
    private readonly fetchFn: Fetch = (...a) => fetch(...a),
  ) {}

  available(): boolean {
    return true;
  }

  async synth(text: string, voice: VoiceGender = 'female'): Promise<Blob> {
    const k = `${voice}|${text}`;
    const hit = this.cache.get(k);
    if (hit) return hit;
    const ssml = `<speak version="1.0" xml:lang="nl-NL"><voice name="${AZURE_VOICES[voice]}">${escapeXml(text)}</voice></speak>`;
    let res: Response;
    try {
      res = await this.fetchFn(`https://${this.cfg.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: 'POST',
        headers: { 'Ocp-Apim-Subscription-Key': this.cfg.key, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3' },
        body: ssml,
      });
    } catch {
      throw new SpeechError('Could not reach Azure speech.', 'network');
    }
    if (!res.ok) throw httpError(res.status, 'Azure speech');
    const blob = await res.blob();
    this.cache.set(k, blob);
    return blob;
  }

  async speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    await this.player.play(await this.synth(text, opts.voice), opts.rate ?? 1, soundOf(text, opts));
  }

  stop(): void {
    this.player.stop();
  }
}

interface AzureSttResponse {
  RecognitionStatus: string;
  DisplayText?: string;
  NBest?: {
    Display: string;
    AccuracyScore?: number;
    FluencyScore?: number;
    CompletenessScore?: number;
    PronScore?: number;
    PronunciationAssessment?: { AccuracyScore: number; FluencyScore: number; CompletenessScore: number };
    Words?: { Word: string; AccuracyScore?: number; ErrorType?: string; PronunciationAssessment?: { AccuracyScore: number; ErrorType: string } }[];
  }[];
}

/**
 * Azure short-audio recognition (up to 60 s), nl-NL. With an expected sentence it asks for pronunciation assessment.
 * Whether Azure scores Dutch pronunciation has not been confirmed: if the response has no scores, word matching is used.
 */
export class AzureStt implements SttAdapter {
  readonly name = 'azure' as const;
  constructor(
    private readonly cfg: { key: string; region: string },
    private readonly fetchFn: Fetch = (...a) => fetch(...a),
  ) {}

  available(): boolean {
    return true;
  }

  async transcribe(audio: Blob, opts: { expected?: string } = {}): Promise<SpeechResult> {
    const headers: Record<string, string> = { 'Ocp-Apim-Subscription-Key': this.cfg.key, 'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000', Accept: 'application/json' };
    if (opts.expected) {
      const pa = { ReferenceText: opts.expected, GradingSystem: 'HundredMark', Granularity: 'Word', Dimension: 'Comprehensive', EnableMiscue: true };
      headers['Pronunciation-Assessment'] = btoa(unescape(encodeURIComponent(JSON.stringify(pa))));
    }
    let res: Response;
    try {
      res = await this.fetchFn(`https://${this.cfg.region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=nl-NL&format=detailed`, { method: 'POST', headers, body: audio });
    } catch {
      throw new SpeechError('Could not reach Azure speech.', 'network');
    }
    if (!res.ok) throw httpError(res.status, 'Azure speech');
    const json = (await res.json()) as AzureSttResponse;
    if (json.RecognitionStatus === 'NoMatch' || json.RecognitionStatus === 'InitialSilenceTimeout') throw new SpeechError('No speech heard.', 'noSpeech');
    if (json.RecognitionStatus !== 'Success') throw new SpeechError(`Recognition failed: ${json.RecognitionStatus}`, 'network');
    const best = json.NBest?.[0];
    const text = best?.Display ?? json.DisplayText ?? '';
    if (!opts.expected) return { text, pronunciation: undefined };
    const acc = best?.PronunciationAssessment?.AccuracyScore ?? best?.AccuracyScore;
    if (best && acc !== undefined) {
      const words: WordScore[] = (best.Words ?? []).map((w) => {
        const e = (w.PronunciationAssessment?.ErrorType ?? w.ErrorType ?? 'None').toLowerCase();
        return {
          word: w.Word,
          accuracy: Math.round(w.PronunciationAssessment?.AccuracyScore ?? w.AccuracyScore ?? 0),
          error: e === 'mispronunciation' ? 'mispronounced' : e === 'omission' ? 'omitted' : e === 'insertion' ? 'inserted' : 'none',
        };
      });
      return {
        text,
        pronunciation: {
          accuracy: Math.round(acc),
          fluency: best.PronunciationAssessment?.FluencyScore ?? best.FluencyScore,
          completeness: Math.round(best.PronunciationAssessment?.CompletenessScore ?? best.CompletenessScore ?? 0),
          words,
          source: 'azure',
        },
      };
    }
    return { text, pronunciation: wordMatch(opts.expected, text) };
  }
}

// ---------- OpenAI ----------

export const OPENAI_MODELS = { tts: 'gpt-4o-mini-tts', stt: 'gpt-transcribe' };
const OPENAI_VOICES: Record<VoiceGender, string> = { female: 'coral', male: 'ash' };

export class OpenAiTts implements TtsAdapter {
  readonly name = 'openai' as const;
  private cache = new BlobCache();
  constructor(
    private readonly apiKey: string,
    private readonly player: AudioPlayer,
    private readonly fetchFn: Fetch = (...a) => fetch(...a),
    private readonly model = OPENAI_MODELS.tts,
  ) {}

  available(): boolean {
    return true;
  }

  async synth(text: string, voice: VoiceGender = 'female'): Promise<Blob> {
    const k = `${voice}|${text}`;
    const hit = this.cache.get(k);
    if (hit) return hit;
    let res: Response;
    try {
      res = await this.fetchFn('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model, voice: OPENAI_VOICES[voice], input: text, response_format: 'mp3', instructions: 'Speak standard Netherlands Dutch, clearly, at a natural pace.' }),
      });
    } catch {
      throw new SpeechError('Could not reach OpenAI.', 'network');
    }
    if (!res.ok) throw httpError(res.status, 'OpenAI');
    const blob = await res.blob();
    this.cache.set(k, blob);
    return blob;
  }

  async speak(text: string, opts: SpeakOptions = {}): Promise<void> {
    await this.player.play(await this.synth(text, opts.voice), opts.rate ?? 1, soundOf(text, opts));
  }

  stop(): void {
    this.player.stop();
  }
}

export class OpenAiStt implements SttAdapter {
  readonly name = 'openai' as const;
  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: Fetch = (...a) => fetch(...a),
    private readonly model = OPENAI_MODELS.stt,
  ) {}

  available(): boolean {
    return true;
  }

  private form(audio: Blob, withLanguage: boolean): FormData {
    const f = new FormData();
    f.append('file', audio, 'speech.wav');
    f.append('model', this.model);
    // Newer models take a list of languages, older ones a single language code.
    if (withLanguage) f.append(this.model === 'gpt-transcribe' ? 'languages[]' : 'language', 'nl');
    return f;
  }

  async transcribe(audio: Blob, opts: { expected?: string } = {}): Promise<SpeechResult> {
    const send = (withLanguage: boolean) =>
      this.fetchFn('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${this.apiKey}` }, body: this.form(audio, withLanguage) });
    let res: Response;
    try {
      res = await send(true);
      // If the language field is refused, try once without it (the model then detects the language itself).
      if (res.status === 400) res = await send(false);
    } catch {
      throw new SpeechError('Could not reach OpenAI.', 'network');
    }
    if (!res.ok) throw httpError(res.status, 'OpenAI');
    const json = (await res.json()) as { text?: string };
    const text = (json.text ?? '').trim();
    if (!text) throw new SpeechError('No speech heard.', 'noSpeech');
    return { text, pronunciation: opts.expected ? wordMatch(opts.expected, text) : undefined };
  }
}

// ---------- test and offline doubles ----------

export class SilentTts implements TtsAdapter {
  readonly name = 'silent' as const;
  readonly spoken: string[] = [];
  available(): boolean {
    return false;
  }
  speak(text: string): Promise<void> {
    this.spoken.push(text);
    return Promise.resolve();
  }
  stop(): void {}
}

export class NoStt implements SttAdapter {
  readonly name = 'none' as const;
  available(): boolean {
    return false;
  }
}

/** Speaking answers without recognition are self-rated: compare these to decide "said it right". */
export function selfCheckText(expected: string): string {
  return normalizeAnswer(expected);
}

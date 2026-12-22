/** ElevenLabs calls for scripts/record-course.ts. Course voices from here are written `el:<voice id>` in the cast. */

const API = 'https://api.elevenlabs.io/v1';
/** Their most expressive model. It ignores the speed setting; pace and feeling come from tags in square brackets. */
const MODEL = 'eleven_v4';
/** List price in dollars per 1,000 characters, seen 2026-12-22 at elevenlabs.io/pricing/api. Without tax. */
export const PRICE_PER_1000 = 0.08;

export interface LibraryVoice {
  voice_id: string;
  public_owner_id: string;
  name: string;
  gender?: string;
  accent?: string;
  locale?: string | null;
  /** Price multiplier chosen by the voice's owner. */
  rate?: number;
}

export const isElevenLabs = (voice: string) => voice.startsWith('el:');

/** What is sent, and paid for. */
export const elevenText = (text: string, slow: boolean) => (slow ? `[slowly and clearly] ${text}` : text);

export class ElevenLabs {
  constructor(
    /** Empty when the key is added on the way out (a network secret). */
    private readonly key = '',
    private readonly fetchFn: typeof fetch = fetch,
    private readonly wait: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private async call(path: string, body?: unknown): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      let res: Response | null = null;
      let failure: unknown;
      try {
        res = await this.fetchFn(API + path, {
          method: body ? 'POST' : 'GET',
          headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(this.key && { 'xi-api-key': this.key }) },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
      } catch (e) {
        failure = e;
      }
      if (res?.ok) return res;
      if (attempt < 6 && (!res || res.status === 429 || res.status >= 500)) {
        await this.wait(1000 * 2 ** attempt);
        continue;
      }
      if (!res) throw failure;
      const detail = ((await res.json().catch(() => null)) as { detail?: string | { message?: string } } | null)?.detail;
      throw new Error(`ElevenLabs answered ${res.status}: ${(typeof detail === 'string' ? detail : detail?.message) ?? 'no details'}`);
    }
  }

  async synthesize(text: string, voiceId: string, slow = false): Promise<Buffer> {
    const res = await this.call(`/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_64`, {
      text: elevenText(text, slow),
      model_id: MODEL,
      language_code: 'nl',
    });
    const audio = Buffer.from(await res.arrayBuffer());
    if (audio.length < 500) throw new Error(`ElevenLabs returned an empty recording for "${text.slice(0, 60)}"`);
    return audio;
  }

  /** The most used Dutch voices from the Netherlands at the normal price. */
  async dutchVoices(gender: 'female' | 'male', count: number): Promise<LibraryVoice[]> {
    const q = new URLSearchParams({ language: 'nl', gender, category: 'professional', page_size: '100', sort: 'usage_character_count_1y' });
    const { voices } = (await (await this.call(`/shared-voices?${q}`)).json()) as { voices: LibraryVoice[] };
    return voices.filter((v) => (v.rate ?? 1) <= 1 && !/flemish|belgi/i.test(v.accent ?? '') && v.locale !== 'nl-BE').slice(0, count);
  }
}

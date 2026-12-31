import { ElevenLabs } from '../../scripts/elevenlabs';

const mp3 = () => new Response(new Uint8Array(900));
function setup(...answers: (() => Response)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const waits: number[] = [];
  const f = (async (url: string, init: RequestInit) => (calls.push({ url, init }), answers[Math.min(calls.length, answers.length) - 1]!())) as unknown as typeof fetch;
  return { calls, waits, make: (key?: string) => new ElevenLabs(key, f, async (ms) => waits.push(ms)) };
}

describe('ElevenLabs recordings', () => {
  it('asks for Dutch from the expressive model, or the cheaper one', async () => {
    const { calls, make } = setup(mp3);
    await make('KEY').synthesize('Hoi!', 'v1');
    expect(calls[0]!.url).toContain('/text-to-speech/v1?');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ text: 'Hoi!', model_id: 'eleven_v4', language_code: 'nl' });
    expect(calls[0]!.init.headers).toMatchObject({ 'xi-api-key': 'KEY' });
    await make('KEY').synthesize('Hoi!', 'v1', 'turbo');
    expect(JSON.parse(calls[1]!.init.body as string)).toMatchObject({ model_id: 'eleven_v4_turbo' });
  });

  it('leaves the key out when a network secret adds it', async () => {
    const { calls, make } = setup(mp3);
    await make().synthesize('Hoi!', 'v1');
    expect(calls[0]!.init.headers).not.toHaveProperty('xi-api-key');
  });

  it('waits and retries when busy, and explains a refusal at once', async () => {
    const busy = setup(() => new Response('', { status: 429 }), mp3);
    await busy.make().synthesize('Hoi!', 'v1');
    expect(busy.waits).toEqual([1000]);
    const refused = setup(() => Response.json({ detail: { message: 'Not enough credits' } }, { status: 401 }));
    await expect(refused.make().synthesize('Hoi!', 'v1')).rejects.toThrow('401: Not enough credits');
    expect(refused.calls).toHaveLength(1);
  });

  it('offers voices from the Netherlands without a surcharge', async () => {
    const v = (voice_id: string, extra: object) => ({ voice_id, public_owner_id: 'o', name: voice_id, rate: 1, ...extra });
    const { make } = setup(() => Response.json({ voices: [v('dear', { rate: 2 }), v('be', { locale: 'nl-BE' }), v('vl', { accent: 'flemish' }), v('a', {}), v('b', {}), v('c', {})] }));
    expect((await make().dutchVoices('female', 2)).map((x) => x.voice_id)).toEqual(['a', 'b']);
  });
});

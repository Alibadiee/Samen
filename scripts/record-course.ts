/**
 * Records the course once, as MP3 files in public/audio. The cast in src/content/spoken.ts decides the service:
 * `el:<voice id>` is ElevenLabs, `gm:<name>` a Google Gemini voice, a plain name a Google Chirp 3 HD voice.
 *
 *   npm run audio:record -- --dry-run              count what would be recorded (no key needed)
 *   npm run audio:record -- --samples google       lines with feeling, in Chirp 3 HD and Gemini voices (audio-samples/)
 *   npm run audio:record -- --samples elevenlabs   the same lines in the most used Dutch ElevenLabs voices
 *   npm run audio:record                           record everything that is missing, then drop recordings no longer used
 *   npm run audio:record -- --units u01,u02        only these units (nothing is dropped)
 *
 * Keys come from GOOGLE_TTS_KEY and ELEVENLABS_API_KEY. Leave them unset when a network secret adds the key (then set
 * NODE_USE_ENV_PROXY=1). See docs/AUDIO.md. Safe to stop and run again.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Unit } from '../src/content/schema';
import { castVoice, recordingId, spokenLines } from '../src/content/spoken';
import { unitFiles } from './content-node';
import { ElevenLabs, elevenText, isElevenLabs, PRICE_PER_1000 } from './elevenlabs';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'public/audio');
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);

/** A brake on cost. The whole course is about 140,000; Google's free allowance is 1,000,000 a month. */
const MAX_CHARS = Number(value('max-chars') ?? 200_000);
const SLOW_RATE = 0.75;

interface Job {
  id: string;
  text: string;
  voice: string;
  rate: number;
}

function collect(units: Unit[]): Map<string, Job> {
  const jobs = new Map<string, Job>();
  for (const u of units) {
    for (const l of spokenLines(u)) {
      const voice = castVoice(l.speaker, l.voice);
      for (const slow of l.slow ? [false, true] : [false]) {
        const job = { id: recordingId(l.text, voice, slow), text: l.text, voice, rate: slow ? SLOW_RATE : 1 };
        const same = jobs.get(job.id);
        if (same && (same.text !== job.text || same.voice !== voice)) throw new Error(`Two texts share the id ${job.id}`);
        jobs.set(job.id, job);
      }
    }
  }
  return jobs;
}

const eleven = new ElevenLabs(process.env.ELEVENLABS_API_KEY);

const GEMINI_MODEL = 'gemini-2.5-pro-tts';
const GEMINI_PROMPT = 'You are a native speaker from the Netherlands. Speak natural, clearly pronounced Dutch, with the feeling that fits the words.';

function googleRequest(text: string, voice: string, rate: number, prompt = GEMINI_PROMPT) {
  if (!voice.startsWith('gm:')) {
    return { input: { text }, voice: { languageCode: 'nl-NL', name: `nl-NL-Chirp3-HD-${voice}` }, audioConfig: { audioEncoding: 'MP3', speakingRate: rate } };
  }
  return {
    input: { text, prompt: rate < 1 ? `${prompt} Speak slowly, for a beginner.` : prompt },
    voice: { languageCode: 'nl-NL', name: voice.slice(3), modelName: GEMINI_MODEL },
    audioConfig: { audioEncoding: 'MP3' },
  };
}

const googleKey = process.env.GOOGLE_TTS_KEY;

async function synthesize(text: string, voice: string, rate: number, prompt?: string): Promise<Buffer> {
  if (isElevenLabs(voice)) return eleven.synthesize(text, voice.slice(3), rate < 1);
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(googleKey && { 'x-goog-api-key': googleKey }) },
        body: JSON.stringify(googleRequest(text, voice, rate, prompt)),
      });
    } catch (e) {
      if (attempt >= 6) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    if (res.ok) {
      const audio = Buffer.from(((await res.json()) as { audioContent: string }).audioContent, 'base64');
      if (audio.length < 500) throw new Error(`Google returned an empty recording for "${text.slice(0, 60)}"`);
      return audio;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    const message = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(`Google answered ${res.status}: ${message ?? 'no details'} (for "${text.slice(0, 60)}")`);
  }
}

const fileOf = (id: string) => join(outDir, id.slice(0, 2), `${id}.mp3`);

function onDisk(): string[] {
  return readdirSync(outDir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.mp3'))
    .map((f) => f.replace(/^.*[\\/]/, '').slice(0, -4))
    .sort();
}

/** Everyday lines with feeling in them, plus one plain sentence for judging pronunciation. */
const FEELING_SAMPLES = [
  '[cheerful] Goedemorgen, Negar! Heb je lekker geslapen?',
  '[excited] Ik heb de baan! Echt waar, ik mag in maart beginnen!',
  '[worried] O nee, er komt water uit het plafond. Bel jij de verhuurder?',
  '[warm] Geeft niets, hoor. Iedereen maakt wel eens een foutje.',
  'Mijn buurvrouw woont al dertig jaar in een smal huis aan de gracht in Utrecht.',
];

async function elevenLabsSamples() {
  const dir = join(root, 'audio-samples/elevenlabs');
  mkdirSync(dir, { recursive: true });
  const voices = [];
  for (const gender of ['female', 'male'] as const) {
    for (const v of await eleven.dutchVoices(gender, 4)) {
      writeFileSync(join(dir, `${v.voice_id}.mp3`), await eleven.synthesize(FEELING_SAMPLES.join('\n\n'), v.voice_id));
      voices.push({ id: v.voice_id, name: v.name, gender, accent: v.accent });
    }
  }
  writeFileSync(join(dir, 'voices.json'), `${JSON.stringify(voices, null, 1)}\n`);
  console.log(`${voices.length} samples are in ${dir}`);
}

async function googleSamples() {
  const dir = join(root, 'audio-samples/google');
  mkdirSync(dir, { recursive: true });
  // Neither service is told the feeling in the text itself: Chirp has no such control, and Gemini takes it as directions.
  const text = FEELING_SAMPLES.map((l) => l.replace(/^\[.*?\] /, '')).join('\n\n');
  const feelings = FEELING_SAMPLES.map((l, i) => `paragraph ${i + 1} ${/^\[(.*?)\]/.exec(l)?.[1] ?? 'neutral'}`).join(', ');
  let failed = false;
  for (const model of ['', 'gm:']) {
    for (const name of ['Kore', 'Leda', 'Puck', 'Orus']) {
      try {
        const audio = await synthesize(text, model + name, 1, `${GEMINI_PROMPT} Say ${feelings}.`);
        writeFileSync(join(dir, `${model ? 'gemini' : 'chirp'}-${name}.mp3`), audio);
      } catch (e) {
        // A key can allow one model and not the other.
        console.error(`${model ? 'Gemini' : 'Chirp'}: ${(e as Error).message}`);
        failed = true;
        break;
      }
    }
  }
  console.log(`Samples are in ${dir}`);
  if (failed) process.exitCode = 1;
}

async function main() {
  const samples = value('samples');
  if (samples === 'elevenlabs') return elevenLabsSamples();
  if (samples === 'google') return googleSamples();
  if (flag('samples')) throw new Error('Use --samples google or --samples elevenlabs.');

  const only = value('units')?.split(',');
  const units = unitFiles()
    .map((f) => JSON.parse(readFileSync(join(root, 'content/units', f), 'utf8')) as Unit)
    .filter((u) => !only || only.includes(u.id));
  const jobs = collect(units);
  const todo = [...jobs.values()].filter((j) => !existsSync(fileOf(j.id)));
  const size = (j: Job) => (isElevenLabs(j.voice) ? elevenText(j.text, j.rate < 1) : j.text).length;
  const count = (list: Job[]) => list.reduce((n, j) => n + size(j), 0);
  const chars = count(todo);
  const dollars = (count(todo.filter((j) => isElevenLabs(j.voice))) / 1000) * PRICE_PER_1000;
  console.log(`${units.length} units, ${jobs.size} recordings, ${todo.length} still to make (${chars.toLocaleString('en')} characters${dollars ? `, about $${dollars.toFixed(2)} at ElevenLabs` : ''}).`);
  if (flag('dry-run')) return;
  if (chars > MAX_CHARS) throw new Error(`That is over the limit of ${MAX_CHARS} characters. Pass --max-chars to allow more.`);

  let done = 0;
  let failure: unknown;
  await Promise.all(
    // ElevenLabs allows three requests at a time on pay as you go.
    Array.from({ length: 3 }, async () => {
      for (let j = todo.shift(); j && !failure; j = todo.shift()) {
        try {
          const audio = await synthesize(j.text, j.voice, j.rate);
          mkdirSync(dirname(fileOf(j.id)), { recursive: true });
          // Written under another name first, so a stopped run never leaves half a recording.
          writeFileSync(`${fileOf(j.id)}.part`, audio);
          renameSync(`${fileOf(j.id)}.part`, fileOf(j.id));
          if (++done % 100 === 0) console.log(`${done} made`);
        } catch (e) {
          failure ??= e;
        }
      }
    }),
  );
  if (!only && !failure) for (const id of onDisk()) if (!jobs.has(id)) rmSync(fileOf(id));
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify({ files: onDisk() })}\n`);
  if (failure) throw failure;
  console.log(`Done: ${done} new recordings.`);
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});

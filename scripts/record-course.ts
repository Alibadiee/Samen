/**
 * Records the course once, as MP3 files in public/audio. The cast in src/content/spoken.ts decides the service:
 * `el:<voice id>` is ElevenLabs, a plain name is a Google Chirp 3 HD voice.
 *
 *   npm run audio:record -- --dry-run              count what would be recorded (no key needed)
 *   npm run audio:record -- --samples              six sentences in several voices, to choose by ear (audio-samples/)
 *   npm run audio:record -- --samples elevenlabs   the same, with the most used Dutch ElevenLabs voices
 *   npm run audio:record                           record everything that is missing, then drop recordings no longer used
 *   npm run audio:record -- --units u01,u02        only these units (nothing is dropped)
 *
 * Google needs GOOGLE_TTS_KEY. ElevenLabs reads ELEVENLABS_API_KEY, or uses none when a network secret adds it (then
 * also set NODE_USE_ENV_PROXY=1). See docs/AUDIO.md. Safe to stop and run again.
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

async function synthesize(key: string, text: string, voice: string, rate: number): Promise<Buffer> {
  if (isElevenLabs(voice)) return eleven.synthesize(text, voice.slice(3), rate < 1);
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ input: { text }, voice: { languageCode: 'nl-NL', name: `nl-NL-Chirp3-HD-${voice}` }, audioConfig: { audioEncoding: 'MP3', speakingRate: rate } }),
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

const SAMPLES = [
  'Goedemorgen! Hoe gaat het met jullie?',
  'Ik heb gisteren een nieuwe fiets gekocht.',
  'Zullen we morgen samen koffie gaan drinken?',
  'Mijn buurvrouw woont al dertig jaar in Utrecht.',
  'Omdat het regende, zijn we met de trein gegaan.',
  'Kunt u dat alstublieft nog een keer herhalen?',
];
const SAMPLE_VOICES = ['Kore', 'Leda', 'Aoede', 'Gacrux', 'Puck', 'Charon', 'Orus', 'Achird'];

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

async function main() {
  const key = process.env.GOOGLE_TTS_KEY ?? '';
  const needKey = () => {
    if (!key) throw new Error('Set GOOGLE_TTS_KEY first. See docs/AUDIO.md.');
  };
  if (value('samples') === 'elevenlabs') return elevenLabsSamples();
  if (flag('samples')) {
    needKey();
    const dir = join(root, 'audio-samples');
    mkdirSync(dir, { recursive: true });
    for (const v of SAMPLE_VOICES) writeFileSync(join(dir, `${v}.mp3`), await synthesize(key, SAMPLES.join(' '), v, 1));
    console.log(`Samples are in ${dir}`);
    return;
  }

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
  if (todo.some((j) => !isElevenLabs(j.voice))) needKey();
  if (chars > MAX_CHARS) throw new Error(`That is over the limit of ${MAX_CHARS} characters. Pass --max-chars to allow more.`);

  let done = 0;
  let failure: unknown;
  await Promise.all(
    // ElevenLabs allows three requests at a time on pay as you go.
    Array.from({ length: 3 }, async () => {
      for (let j = todo.shift(); j && !failure; j = todo.shift()) {
        try {
          const audio = await synthesize(key, j.text, j.voice, j.rate);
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

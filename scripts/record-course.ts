/**
 * Records the course with Google's Chirp 3 HD Dutch voices, once, as MP3 files in public/audio.
 *
 *   npm run audio:record -- --dry-run              count what would be recorded (no key needed)
 *   npm run audio:record -- --samples              six sentences in several voices, to choose by ear (audio-samples/)
 *   npm run audio:record                           record everything that is missing, then drop recordings no longer used
 *   npm run audio:record -- --units u01,u02        only these units (nothing is dropped)
 *
 * Needs GOOGLE_TTS_KEY: a Google Cloud API key limited to the Cloud Text-to-Speech API. Safe to stop and run again.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Unit } from '../src/content/schema';
import { castVoice, recordingId, spokenLines } from '../src/content/spoken';
import { unitFiles } from './content-node';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'public/audio');
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : undefined);

/** Google gives 1,000,000 characters a month free for these voices; stop well before that unless told otherwise. */
const MAX_CHARS = Number(value('max-chars') ?? 900_000);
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

async function synthesize(key: string, text: string, voice: string, rate: number): Promise<Buffer> {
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

async function main() {
  const key = process.env.GOOGLE_TTS_KEY ?? '';
  const needKey = () => {
    if (!key) throw new Error('Set GOOGLE_TTS_KEY first. See docs/AUDIO.md.');
  };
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
  const chars = todo.reduce((n, j) => n + j.text.length, 0);
  console.log(`${units.length} units, ${jobs.size} recordings, ${todo.length} still to make (${chars.toLocaleString('en')} characters).`);
  if (flag('dry-run')) return;
  if (todo.length) needKey();
  if (chars > MAX_CHARS) throw new Error(`That is over the limit of ${MAX_CHARS} characters. Pass --max-chars to allow more.`);

  let done = 0;
  let failure: unknown;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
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

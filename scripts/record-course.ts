/**
 * Records the course once with ElevenLabs, as MP3 files in public/audio. Who speaks with which voice is in
 * src/content/spoken.ts.
 *
 *   npm run audio:record -- --dry-run            what is still to be made, and what it costs (no key needed)
 *   npm run audio:record -- --samples            the same lines in the most used Dutch voices, in both models (audio-samples/)
 *   npm run audio:record -- --max-dollars 5      record until this much is spent, from the first unit on
 *   npm run audio:record -- --parts u01,u02      only these units (also: phrases, stories, roles, models, en-words, en-lines)
 *   npm run audio:record                         record everything that is missing, then drop recordings no longer used
 *
 * Add `--model turbo` for the cheaper model. The key comes from ELEVENLABS_API_KEY. Leave it unset when a network secret
 * adds the key (then set NODE_USE_ENV_PROXY=1). See docs/AUDIO.md. Safe to stop and run again.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHRASES } from '../src/content/phrases';
import type { Unit } from '../src/content/schema';
import { aloud, answerLines, cardLines, castVoice, DRILL_CUES, englishLine, ENGLISH_VOICE, modelLines, recordingId, spokenLines, VOICES, type SpokenLine } from '../src/content/spoken';
import { STORIES, storyLines } from '../src/content/stories';
import { TALKS, talkLines } from '../src/content/talks';
import { CHAPTERS, chapterLines } from '../src/content/book';
import { roleLines } from '../src/learn/role';
import { REAL, realLines } from '../src/content/real';
import { LADDERS, ladderLines } from '../src/content/gym';
import { togetherLines } from '../src/content/together';
import { unitFiles } from './content-node';
import { ElevenLabs, MODELS, type Model } from './elevenlabs';
import { gainMp3 } from './mp3gain';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = join(root, 'public/audio');
const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const value = (n: string) => (flag(n) ? args[args.indexOf(`--${n}`) + 1] : undefined);

/** A brake on cost for a run without --max-dollars. */
const LIMIT = 30;

/** Brings the voices to the same loudness, in steps of 1.5 dB. Measured over about 100 recordings of each. */
const LEVEL: Record<string, number> = { [VOICES.Arjen]: 1, [VOICES.Emma]: -4, [VOICES.Ido]: 1, [VOICES.Lotte]: 1, [VOICES.Marceles]: 5, [ENGLISH_VOICE]: 7 };

interface Job {
  id: string;
  text: string;
  voice: string;
  /** The unit it first comes up in. */
  part: string;
}

/** The everyday phrases, the stories and then unit by unit, so a small budget makes the first lessons complete. */
function collect(units: Unit[]): Job[] {
  const jobs = new Map<string, Job>();
  const parts: [string, SpokenLine[]][] = [['phrases', PHRASES.flatMap(cardLines)], ['stories', STORIES.flatMap(storyLines)], ['together', togetherLines()], ['talks', TALKS.flatMap(talkLines)], ['book', CHAPTERS.flatMap(chapterLines)], ['gym', LADDERS.flatMap(ladderLines)], ['real', REAL.flatMap(realLines)], ['answers', units.flatMap(answerLines)], ['roles', units.flatMap(roleLines)], ['models', units.flatMap(modelLines)], ['en-words', [...Object.values(DRILL_CUES), ...[...PHRASES, ...units.flatMap((u) => u.lexicon)].map((l) => aloud(l.en))].map(englishLine)], ['en-lines', [...units.slice(0, 2).flatMap((u) => u.lexicon), ...PHRASES, ...units.slice(2).flatMap((u) => u.lexicon)].map((l) => englishLine(aloud(l.example.en)))], ...units.map((u): [string, SpokenLine[]] => [u.id, spokenLines(u)])];
  for (const [part, lines] of parts)
    for (const l of lines) {
      const id = recordingId(l);
      const same = jobs.get(id);
      if (same && same.text !== l.text) throw new Error(`Two texts share the id ${id}`);
      if (!same) jobs.set(id, { id, text: l.text, voice: castVoice(l), part });
    }
  return [...jobs.values()];
}

const eleven = new ElevenLabs(process.env.ELEVENLABS_API_KEY);
const fileOf = (id: string) => join(outDir, id.slice(0, 2), `${id}.mp3`);

function onDisk(): string[] {
  return readdirSync(outDir, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.mp3'))
    .map((f) => f.replace(/^.*[\\/]/, '').slice(0, -4))
    .sort();
}

/** Everyday lines with feeling in them, plus one plain sentence for judging pronunciation. */
const SAMPLE = [
  '[cheerful] Goedemorgen, Negar! Heb je lekker geslapen?',
  '[excited] Ik heb de baan! Echt waar, ik mag in maart beginnen!',
  '[worried] O nee, er komt water uit het plafond. Bel jij de verhuurder?',
  'Mijn buurvrouw woont al dertig jaar in een smal huis aan de gracht in Utrecht.',
].join('\n\n');

async function samples() {
  const dir = join(root, 'audio-samples');
  mkdirSync(dir, { recursive: true });
  const voices = [];
  for (const gender of ['female', 'male'] as const) {
    for (const v of await eleven.dutchVoices(gender, 4)) {
      for (const model of Object.keys(MODELS) as Model[]) writeFileSync(join(dir, `${gender}-${v.name.replace(/\W+/g, '-')}-${model}.mp3`), await eleven.synthesize(SAMPLE, v.voice_id, model));
      voices.push({ id: v.voice_id, name: v.name, gender, accent: v.accent });
    }
  }
  writeFileSync(join(dir, 'voices.json'), `${JSON.stringify(voices, null, 1)}\n`);
  console.log(`Samples of ${voices.length} voices are in ${dir}`);
}

async function main() {
  if (flag('samples')) return samples();
  const model = (value('model') ?? 'v4') as Model;
  if (!(model in MODELS)) throw new Error(`Use --model ${Object.keys(MODELS).join(' or --model ')}.`);
  const budget = flag('max-dollars') ? Number(value('max-dollars')) : undefined;
  if (budget !== undefined && !(budget > 0)) throw new Error('Use --max-dollars with an amount, such as --max-dollars 5.');

  const units = unitFiles().map((f) => JSON.parse(readFileSync(join(root, 'content/units', f), 'utf8')) as Unit);
  const jobs = collect(units);
  const only = value('parts')?.split(',');
  const missing = jobs.filter((j) => !existsSync(fileOf(j.id)) && (!only || only.includes(j.part)));
  const cost = (list: Job[], m: Model) => (list.reduce((n, j) => n + j.text.length, 0) / 1000) * MODELS[m].price;
  const chars = missing.reduce((n, j) => n + j.text.length, 0);
  console.log(`${jobs.length} recordings, ${missing.length} still to make: ${chars.toLocaleString('en')} characters, $${cost(missing, 'v4').toFixed(2)} with v4 or $${cost(missing, 'turbo').toFixed(2)} with v4 Turbo, without tax.`);
  let spent = 0;
  const todo = budget === undefined ? [...missing] : missing.filter((j) => (spent += cost([j], model)) <= budget);
  if (budget !== undefined) console.log(`$${budget} covers ${todo.length} of them with ${MODELS[model].id}, up to ${todo.at(-1)?.part ?? 'none'}.`);
  if (flag('dry-run')) return;
  if (budget === undefined && cost(todo, model) > LIMIT) throw new Error(`That costs more than $${LIMIT}. Pass --max-dollars to allow it.`);

  const complete = !only && todo.length === missing.length;
  let done = 0;
  let failure: unknown;
  await Promise.all(
    // Three requests at a time are allowed on pay as you go.
    Array.from({ length: 3 }, async () => {
      for (let j = todo.shift(); j && !failure; j = todo.shift()) {
        try {
          const audio = gainMp3(await eleven.synthesize(j.text, j.voice, model, j.voice === ENGLISH_VOICE ? 'en' : 'nl'), LEVEL[j.voice] ?? 0);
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
  const wanted = new Set(jobs.map((j) => j.id));
  if (complete && !failure) for (const id of onDisk()) if (!wanted.has(id)) rmSync(fileOf(id));
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify({ files: onDisk() })}\n`);
  if (failure) throw failure;
  console.log(`Done: ${done} new recordings.`);
}

main().catch((e: Error) => {
  console.error(e.message);
  process.exit(1);
});

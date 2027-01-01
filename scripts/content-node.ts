import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { LexemeEntry } from '../src/content/schema';
import { validateBook, validateLadders, validateSounds, validateReal, validatePhrases, validateStories, validateTalks, validateUnit, type ContentIssue } from '../src/content/validate';

const root = new URL('../content/', import.meta.url);

export function loadDictionary(): Set<string> {
  const words = gunzipSync(readFileSync(new URL('wordlists/opentaal-wordlist.txt.gz', root))).toString('utf8').split('\n');
  const dict = new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean));
  const allowPath = new URL('wordlists/spelling-allow.txt', root);
  if (existsSync(allowPath)) for (const w of readFileSync(allowPath, 'utf8').split(/\s+/)) if (w) dict.add(w.toLowerCase());
  return dict;
}

export function unitFiles(): string[] {
  return readdirSync(new URL('units/', root)).filter((f) => /^u\d{2}\.json$/.test(f)).sort();
}

export function checkAll(only?: string[]): { issues: ContentIssue[]; unitCount: number } {
  const dictionary = loadDictionary();
  const earlier: LexemeEntry[] = [];
  const issues: ContentIssue[] = [];
  let unitCount = 0;
  for (const f of unitFiles()) {
    let raw: unknown;
    try {
      raw = JSON.parse(readFileSync(new URL(`units/${f}`, root), 'utf8'));
    } catch (e) {
      issues.push({ unitId: f, severity: 'error', where: 'file', message: `invalid JSON: ${(e as Error).message}` });
      continue;
    }
    const { unit, issues: iss } = validateUnit(raw, { dictionary, earlierLexicon: [...earlier] });
    if (!only || only.includes(f.replace('.json', ''))) issues.push(...iss);
    if (unit) {
      earlier.push(...unit.lexicon);
      unitCount++;
    }
  }
  const read = (file: string): unknown => JSON.parse(readFileSync(new URL(file, root), 'utf8'));
  if (!only) issues.push(...validatePhrases(read('phrases.json'), dictionary), ...validateStories(read('stories.json'), dictionary), ...validateTalks(read('talks.json'), dictionary), ...validateBook(read('book.json'), dictionary), ...validateLadders(read('gym.json'), dictionary), ...validateSounds(read('sounds.json')), ...validateReal(read('real.json')));
  return { issues, unitCount };
}

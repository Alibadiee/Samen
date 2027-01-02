import { CORE_WORDS } from './coreWords';
import { z } from 'zod';
import { LexemeEntry, Unit, type Exercise } from './schema';
import { GULL, Item, StoryFile } from './stories';
import { Book, BOOK_NAMES } from './book';
import { allAnswers, answersOf, LadderFile, plain } from './gym';
import { RealFile } from './real';
import { SoundFile } from './sounds';
import { TalkFile } from './talks';
import { tokenize } from './text';

export interface ContentIssue {
  unitId: string;
  severity: 'error' | 'warning';
  where: string;
  message: string;
}

/** Every inflected form a lexeme entry licenses. Regular verb present forms are derived. */
export function lexemeForms(l: LexemeEntry): string[] {
  const forms = new Set<string>([...tokenize(l.lemma)]);
  if (l.plural) tokenize(l.plural).forEach((t) => forms.add(t));
  if (l.verb) {
    const v = l.verb;
    for (const f of [v.present3, v.pastSg, v.pastPl, v.participle]) tokenize(f).forEach((t) => forms.add(t));
    // Stem: the present 3rd person without final t (werkt -> werk), plus the infinitive.
    const p3 = tokenize(v.present3).at(-1) ?? '';
    const stem = p3.endsWith('t') ? p3.slice(0, -1) : p3;
    if (stem) {
      forms.add(stem);
      forms.add(`${stem}t`);
    }
    if (v.separablePrefix) forms.add(v.separablePrefix.toLowerCase());
  }
  if (l.pos === 'adj') {
    const a = l.lemma.toLowerCase();
    // Inflected and comparative forms are hard to derive perfectly; accept the common patterns.
    for (const suf of ['e', 'er', 'ere', 'st', 'ste']) forms.add(a + suf);
    const doubled = a + a.at(-1);
    for (const suf of ['e', 'er', 'ere']) forms.add(doubled + suf);
  }
  if (l.pos === 'noun') {
    const a = l.lemma.toLowerCase();
    for (const suf of ['je', 'tje', 'pje', 'etje', 'jes', 'tjes']) forms.add(a + suf);
  }
  return [...forms];
}

/** All Dutch text a learner sees in a unit, with where it came from. */
export function dutchTexts(u: Unit): { where: string; text: string; kind: 'core' | 'reading' | 'extra' }[] {
  const out: { where: string; text: string; kind: 'core' | 'reading' | 'extra' }[] = [];
  u.dialogue.lines.forEach((l, i) => out.push({ where: `dialogue line ${i + 1}`, text: l.nl, kind: 'core' }));
  for (const l of u.lexicon) l.more?.forEach((x) => out.push({ where: `examples of ${l.lemma}`, text: x.nl, kind: 'extra' }));
  for (const r of u.readings) out.push({ where: `reading ${r.id}`, text: r.text, kind: 'reading' });
  for (const e of u.exercises) out.push({ where: `exercise ${e.id}`, text: exerciseDutch(e), kind: 'core' });
  for (const g of u.grammar) g.examples.forEach((x) => out.push({ where: `grammar ${g.id}`, text: x.nl, kind: 'core' }));
  u.roleplay.script.forEach((s, i) => out.push({ where: `roleplay ${i + 1}`, text: `${s.partner} ${s.expected.join(' ')}`, kind: 'core' }));
  return out;
}

function exerciseDutch(e: Exercise): string {
  switch (e.kind) {
    case 'gapFill':
      return `${e.text.replace(/___/g, ' ')} ${e.gaps.map((g) => g[0]).join(' ')}`;
    case 'wordOrder':
    case 'conjugate':
    case 'translate':
    case 'dictation':
      return e.answers[0]!;
    case 'transform':
      return `${e.source} ${e.answers[0]}`;
    case 'errorSpot':
      return e.answers[0]!;
    case 'multipleChoice':
      return '';
    case 'listenChoose':
      return e.audioText;
    case 'dialogueComplete':
      return `${e.lines.map((l) => l.nl).join(' ')} ${e.answers[0]}`;
    case 'shadowing':
      return e.text;
    case 'minimalPair':
      return e.pair.join(' ');
    case 'speakAnswer':
      return `${e.question} ${e.answers[0]}`;
  }
}

export interface ValidateOptions {
  /** Lowercased spelling dictionary (OpenTaal). If absent, spelling is not checked. */
  dictionary?: Set<string>;
  /** Lexicons of earlier units, for the vocabulary rule. */
  earlierLexicon?: LexemeEntry[];
  /** Max share of unknown word tokens allowed in core material and in readings. */
  maxUnknownCore?: number;
  maxUnknownReading?: number;
}

export function validateUnit(raw: unknown, opts: ValidateOptions = {}): { unit: Unit | null; issues: ContentIssue[] } {
  const issues: ContentIssue[] = [];
  const id = (raw as { id?: string })?.id ?? '?';
  const parsed = Unit.safeParse(raw);
  if (!parsed.success) {
    for (const iss of parsed.error.issues.slice(0, 50)) {
      issues.push({ unitId: id, severity: 'error', where: iss.path.join('.'), message: iss.message });
    }
    return { unit: null, issues };
  }
  const u = parsed.data;
  const err = (where: string, message: string) => issues.push({ unitId: u.id, severity: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ unitId: u.id, severity: 'warning', where, message });

  if (u.id !== `u${String(u.number).padStart(2, '0')}`) err('id', 'id must match number');

  // Ids unique inside the unit.
  const ids = new Map<string, string>();
  const reg = (localId: string, what: string) => {
    if (ids.has(localId)) err(what, `duplicate id "${localId}" (also used by ${ids.get(localId)})`);
    ids.set(localId, what);
  };
  u.lexicon.forEach((l) => reg(l.id, `lexeme ${l.lemma}`));
  u.grammar.forEach((g) => reg(g.id, 'grammar'));
  reg(u.dialogue.id, 'dialogue');
  u.readings.forEach((r) => reg(r.id, 'reading'));
  u.writing.forEach((w) => reg(w.id, 'writing'));
  reg(u.roleplay.id, 'roleplay');
  u.exercises.forEach((e) => reg(e.id, `exercise (${e.kind})`));
  u.lessons.forEach((l) => reg(l.id, 'lesson'));
  u.canDo.forEach((c) => reg(c.id, 'canDo'));

  // Lemmas unique (case-insensitive) within the unit and not re-taught from earlier units.
  const lemmaSeen = new Set<string>();
  const earlierLemmas = new Set((opts.earlierLexicon ?? []).map((l) => `${l.lemma.toLowerCase()}|${l.pos}`));
  for (const l of u.lexicon) {
    const k = `${l.lemma.toLowerCase()}|${l.pos}`;
    if (lemmaSeen.has(k)) err(`lexeme ${l.lemma}`, 'lemma listed twice');
    if (earlierLemmas.has(k) && !l.newSense) warn(`lexeme ${l.lemma}`, 'already taught in an earlier unit');
    lemmaSeen.add(k);
  }

  // Lessons reference real items; every exercise appears in some lesson or the unit test.
  const exerciseIds = new Set(u.exercises.map((e) => e.id));
  const used = new Set<string>();
  for (const lesson of u.lessons) {
    for (const s of lesson.steps) {
      if (!ids.has(s) || ids.get(s) === 'lesson' || ids.get(s) === 'canDo' || ids.get(s)?.startsWith('lexeme')) err(`lesson ${lesson.id}`, `step "${s}" is not a dialogue, grammar point, reading, writing task, roleplay or exercise`);
      used.add(s);
    }
  }
  for (const t of u.unitTest) {
    if (!exerciseIds.has(t)) err('unitTest', `"${t}" is not an exercise`);
    used.add(t);
  }
  for (const e of u.exercises) if (!used.has(e.id)) warn(`exercise ${e.id}`, 'not used in any lesson or the unit test');
  for (const item of [u.dialogue.id, ...u.grammar.map((g) => g.id), ...u.readings.map((r) => r.id), ...u.writing.map((w) => w.id), u.roleplay.id]) {
    if (!used.has(item)) err(item, 'not used in any lesson');
  }
  const lessonTypes = new Set(u.lessons.map((l) => l.type));
  for (const t of ['dialogue', 'words', 'grammar', 'readListen', 'write', 'speak'] as const) if (!lessonTypes.has(t)) err('lessons', `missing a ${t} lesson`);

  // Unit test covers the skills; the unit as a whole has enough of each kind.
  const testSkills = new Set(u.exercises.filter((e) => u.unitTest.includes(e.id)).map((e) => e.skill));
  if (testSkills.size < 4) err('unitTest', `covers only ${[...testSkills].join(', ')}; needs at least 4 skills`);
  const bySkill = (s: string) => u.exercises.filter((e) => e.skill === s).length;
  for (const s of ['listening', 'speaking', 'reading', 'writing', 'grammar']) if (bySkill(s) < 4) warn('exercises', `only ${bySkill(s)} ${s} exercises`);
  const kinds = new Set(u.exercises.map((e) => e.kind));
  if (kinds.size < 9) warn('exercises', `only ${kinds.size} exercise kinds used; aim for 10 or more`);

  // Dialogue speakers exist.
  const speakers = new Set(u.dialogue.speakers.map((s) => s.name));
  u.dialogue.lines.forEach((l, i) => !speakers.has(l.speaker) && err(`dialogue line ${i + 1}`, `unknown speaker ${l.speaker}`));
  for (const q of [...u.dialogue.questions, ...u.readings.flatMap((r) => r.questions)]) {
    if (q.correct >= q.options.length) err(`question ${q.id}`, 'correct index out of range');
  }
  for (const q of u.dialogue.questions) if (q.from.some((i) => i >= u.dialogue.lines.length)) err(`question ${q.id}`, 'its answer is in a line that is not there');
  for (const r of u.readings) for (const q of r.questions) for (const s of q.from) if (!r.text.includes(s)) err(`question ${q.id}`, `"${s}" is not in the text`);
  for (const w of u.writing) if (w.minWords >= w.maxWords) err(`writing ${w.id}`, 'minWords must be below maxWords');

  // Nouns of the same lemma must not disagree on article between units.
  for (const l of u.lexicon) {
    const prev = (opts.earlierLexicon ?? []).find((p) => p.pos === 'noun' && l.pos === 'noun' && p.lemma.toLowerCase() === l.lemma.toLowerCase());
    if (prev && prev.article !== l.article) err(`lexeme ${l.lemma}`, `article ${l.article} disagrees with earlier unit (${prev.article})`);
    const rule = articleRule(l);
    if (rule && rule !== l.article) warn(`lexeme ${l.lemma}`, `ending suggests "${rule}"; check the article`);
  }

  // Spelling against OpenTaal; names (capitalised in the text) and lexicon forms are allowed.
  const known = new Set<string>(CORE_WORDS);
  for (const l of [...(opts.earlierLexicon ?? []), ...u.lexicon]) lexemeForms(l).forEach((f) => known.add(f));
  const names = new Set<string>([...speakers].map((s) => s.toLowerCase()));
  const texts = dutchTexts(u);
  for (const t of texts) for (const m of t.text.matchAll(/(?<![.!?]\s|^)\b([A-Z][a-zà-ÿ]+)/g)) names.add(m[1]!.toLowerCase());
  if (opts.dictionary) {
    const bad = new Map<string, string>();
    for (const t of texts) {
      for (const tok of tokenize(t.text)) {
        if (names.has(tok) || known.has(tok)) continue;
        if (!opts.dictionary.has(tok) && !tok.includes("'") && !tok.includes('-')) bad.set(tok, t.where);
      }
    }
    for (const [tok, where] of bad) warn(where, `"${tok}" is not in the OpenTaal word list (typo?)`);
  }

  // Vocabulary rule: core material should use mostly words that are taught or already known.
  const unknownShare = (kind: 'core' | 'reading') => {
    let total = 0;
    const unknown = new Map<string, number>();
    for (const t of texts.filter((x) => x.kind === kind)) {
      for (const tok of tokenize(t.text)) {
        total++;
        if (!known.has(tok) && !names.has(tok)) unknown.set(tok, (unknown.get(tok) ?? 0) + 1);
      }
    }
    const n = [...unknown.values()].reduce((a, b) => a + b, 0);
    return { share: total ? n / total : 0, top: [...unknown.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([w]) => w) };
  };
  const levelSlack = { 'A1.2': 0, 'A2.1': 0.02, 'A2.2': 0.04, B1: 0.06 }[u.level];
  const core = unknownShare('core');
  const maxCore = (opts.maxUnknownCore ?? 0.22) + levelSlack;
  if (core.share > maxCore) warn('vocabulary', `${Math.round(core.share * 100)}% of words in core material are not taught or assumed known (limit ${Math.round(maxCore * 100)}%). Most frequent: ${core.top.join(', ')}`);
  const reading = unknownShare('reading');
  const maxReading = (opts.maxUnknownReading ?? 0.3) + levelSlack;
  if (reading.share > maxReading) warn('vocabulary', `${Math.round(reading.share * 100)}% of words in readings are not taught or glossed (limit ${Math.round(maxReading * 100)}%). Most frequent: ${reading.top.join(', ')}`);

  return { unit: u, issues };
}

/** Article rules that hold without exception for these endings. */
export function articleRule(l: LexemeEntry): 'de' | 'het' | null {
  if (l.pos !== 'noun') return null;
  const w = l.lemma.toLowerCase();
  if (/(je|tje|pje|kje)$/.test(w) && w.length > 4) return 'het';
  if (/(heid|ing|teit|tie|sie|ij|nis|schap|euse|ica)$/.test(w) && !/^(het)/.test(w)) {
    // -nis and -schap have well-known het exceptions (het getuigenis, het landschap, het gezelschap); don't assert those.
    if (/(nis|schap)$/.test(w)) return null;
    return 'de';
  }
  if (/isme$/.test(w)) return 'het';
  return null;
}

const PhraseFile = z.array(z.object({ title: z.string().min(1).max(60), phrases: z.array(LexemeEntry).min(1) })).min(1);

/** The everyday phrases, which stand outside the units: shape, unique ids and phrases, two more examples each, spelling. */
/** The stories: their shape, who is in them, and spelling. */
export function validateStories(raw: unknown, dictionary?: Set<string>): ContentIssue[] {
  const issue = (severity: ContentIssue['severity'], where: string, message: string): ContentIssue => ({ unitId: 'stories', severity, where, message });
  const parsed = StoryFile.safeParse(raw);
  if (!parsed.success) return parsed.error.issues.slice(0, 50).map((i) => issue('error', i.path.join('.'), i.message));
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  for (const s of parsed.data) {
    if (seen.has(s.id)) issues.push(issue('error', s.id, 'is listed twice'));
    seen.add(s.id);
    const speakers = new Set(s.speakers.map((x) => x.name));
    for (const n of speakers) if (!s.start[n]) issues.push(issue('error', s.id, `${n} has no place on the stage`));
    for (const n of Object.keys(s.start)) if (!speakers.has(n) && n !== GULL && !Item.safeParse(n).success) issues.push(issue('error', s.id, `${n} is not a speaker, the gull or a thing`));
    s.lines.forEach((l, i) => {
      if (!speakers.has(l.speaker)) issues.push(issue('error', `${s.id} line ${i + 1}`, `unknown speaker ${l.speaker}`));
      for (const n of Object.keys(l.do ?? {})) if (!s.start[n]) issues.push(issue('error', `${s.id} line ${i + 1}`, `${n} is not in this story`));
      for (const tok of tokenize(l.nl)) if (dictionary && !dictionary.has(tok) && ![...speakers].some((n) => n.toLowerCase() === tok) && !/['-]/.test(tok)) issues.push(issue('warning', `${s.id} line ${i + 1}`, `"${tok}" is not in the OpenTaal word list (typo?)`));
    });
    for (const q of s.questions) if (q.correct >= q.options.length) issues.push(issue('error', `${s.id} ${q.id}`, 'correct is out of range'));
    for (const q of s.questions) if (q.from.some((i) => i >= s.lines.length)) issues.push(issue('error', `${s.id} ${q.id}`, 'its answer is in a line that is not there'));
  }
  return issues;
}

/** The sentence ladders: shape and spelling. */
export function validateLadders(raw: unknown, dictionary?: Set<string>): ContentIssue[] {
  const parsed = LadderFile.safeParse(raw);
  const issue = (severity: ContentIssue['severity'], where: string, message: string): ContentIssue => ({ unitId: 'gym', severity, where, message });
  if (!parsed.success) return parsed.error.issues.slice(0, 50).map((i) => issue('error', i.path.join('.'), i.message));
  const names = new Set(['amsterdam', 'utrecht', 'spanje']);
  return parsed.data.flatMap((l, i) => [
    ...(parsed.data.findIndex((x) => x.id === l.id) !== i ? [issue('error', l.id, 'is listed twice')] : []),
    ...l.steps.flatMap((s) => [
      ...(new Set(allAnswers(s).map((a) => a.toLowerCase())).size !== allAnswers(s).length ? [issue('error', l.id, `"${plain(s.nl)}" has the same answer twice`)] : []),
      ...(answersOf(s)[0] !== plain(s.nl) ? [issue('error', l.id, `"${plain(s.nl)}" does not do what "${s.cue}" asks`)] : []),
      ...[...new Set(allAnswers(s).flatMap(tokenize))].filter((w) => dictionary && !dictionary.has(w) && !names.has(w) && !/['-]/.test(w)).map((w) => issue('warning', l.id, `"${w}" is not in the OpenTaal word list (typo?)`)),
    ]),
  ]);
}

/** The hard sounds: their shape. That every word is recorded is checked in the tests. */
export function validateSounds(raw: unknown): ContentIssue[] {
  const parsed = SoundFile.safeParse(raw);
  return parsed.success ? [] : parsed.error.issues.slice(0, 50).map((i) => ({ unitId: 'sounds', severity: 'error', where: i.path.join('.'), message: i.message }));
}

/** Spoken Dutch: shape, and no option twice. */
export function validateReal(raw: unknown): ContentIssue[] {
  const parsed = RealFile.safeParse(raw);
  const issue = (where: string, message: string): ContentIssue => ({ unitId: 'real', severity: 'error', where, message });
  if (!parsed.success) return parsed.error.issues.slice(0, 50).map((i) => issue(i.path.join('.'), i.message));
  return parsed.data.flatMap((r) => r.lines.filter((l) => new Set([l.en, ...l.wrong]).size < 3).map((l) => issue(r.id, `"${l.nl}" has the same meaning twice`)));
}

/** The book: its shape and its spelling. */
export function validateBook(raw: unknown, dictionary?: Set<string>): ContentIssue[] {
  const parsed = Book.safeParse(raw);
  const issue = (severity: ContentIssue['severity'], where: string, message: string): ContentIssue => ({ unitId: 'book', severity, where, message });
  if (!parsed.success) return parsed.error.issues.slice(0, 50).map((i) => issue('error', i.path.join('.'), i.message));
  const names = new Set(BOOK_NAMES.map((n) => n.toLowerCase()));
  const ids = parsed.data.map((c) => c.id);
  return [
    ...ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => issue('error', id, 'is listed twice')),
    ...parsed.data.flatMap((c) => {
      const words = new Set(tokenize([c.title, ...c.text.flat().map((s) => s.nl)].join(' ')));
      return [...words].filter((w) => dictionary && !dictionary.has(w) && !names.has(w) && !names.has(w.replace(/s$/, '')) && !/['-]/.test(w)).map((w) => issue('warning', c.id, `"${w}" is not in the OpenTaal word list (typo?)`));
    }),
  ];
}

/** The conversations: their shape, that every way leads to an end, and spelling. */
export function validateTalks(raw: unknown, dictionary?: Set<string>): ContentIssue[] {
  const issue = (severity: ContentIssue['severity'], where: string, message: string): ContentIssue => ({ unitId: 'talks', severity, where, message });
  const parsed = TalkFile.safeParse(raw);
  if (!parsed.success) return parsed.error.issues.slice(0, 50).map((i) => issue('error', i.path.join('.'), i.message));
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  for (const t of parsed.data) {
    if (seen.has(t.id)) issues.push(issue('error', t.id, 'is listed twice'));
    seen.add(t.id);
    const reached = new Set([t.start]);
    for (const id of reached) for (const r of t.turns[id]?.replies ?? []) reached.add(r.to);
    for (const id of reached) if (!t.turns[id]) issues.push(issue('error', t.id, `leads to "${id}", which does not exist`));
    for (const [id, x] of Object.entries(t.turns)) {
      const where = `${t.id} ${id}`;
      if (!reached.has(id)) issues.push(issue('error', where, 'is never reached'));
      if (!x.task !== !x.replies) issues.push(issue('error', where, 'needs both a task and replies, or neither'));
      for (const r of x.replies ?? []) if (!r.keys.length && !r.words) issues.push(issue('error', where, 'a reply without words to look for needs a length'));
      const said = [x.nl, ...(x.replies ?? []).flatMap((r) => r.say)].join(' ');
      const names = new Set([...said.matchAll(/(?<![.!?…] |^)\b([A-Z][a-zà-ÿ]+)/g)].map((m) => m[1]!.toLowerCase()));
      for (const tok of tokenize(said.replaceAll('{me}', ''))) if (dictionary && !dictionary.has(tok) && !names.has(tok) && !/['-]/.test(tok)) issues.push(issue('warning', where, `"${tok}" is not in the OpenTaal word list (typo?)`));
    }
    // From every turn some way goes to an end.
    const ends = new Set(Object.keys(t.turns).filter((id) => !t.turns[id]!.replies));
    for (let grew = true; grew; ) {
      grew = false;
      for (const [id, x] of Object.entries(t.turns)) if (!ends.has(id) && x.replies?.some((r) => ends.has(r.to))) grew = !!ends.add(id);
    }
    for (const id of Object.keys(t.turns)) if (!ends.has(id)) issues.push(issue('error', `${t.id} ${id}`, 'never comes to an end'));
  }
  return issues;
}

export function validatePhrases(raw: unknown, dictionary?: Set<string>): ContentIssue[] {
  const issue = (severity: ContentIssue['severity'], where: string, message: string): ContentIssue => ({ unitId: 'phrases', severity, where, message });
  const parsed = PhraseFile.safeParse(raw);
  if (!parsed.success) return parsed.error.issues.slice(0, 50).map((i) => issue('error', i.path.join('.'), i.message));
  const issues: ContentIssue[] = [];
  const seen = new Set<string>();
  for (const l of parsed.data.flatMap((t) => t.phrases)) {
    for (const k of [l.id, l.lemma.toLowerCase()]) {
      if (seen.has(k)) issues.push(issue('error', l.lemma, `"${k}" is listed twice`));
      seen.add(k);
    }
    if (l.pos !== 'phrase') issues.push(issue('error', l.lemma, 'must have pos "phrase"'));
    if ((l.more?.length ?? 0) < 2) issues.push(issue('warning', l.lemma, 'needs two more example sentences'));
    const text = [l.lemma, l.example.nl, ...(l.more ?? []).map((x) => x.nl)].join(' ');
    const names = new Set([...text.matchAll(/(?<![.!?]\s|^)\b([A-Z][a-zà-ÿ]+)/g)].map((m) => m[1]!.toLowerCase()));
    for (const tok of tokenize(text)) {
      if (dictionary && !dictionary.has(tok) && !names.has(tok) && !/['-]/.test(tok)) issues.push(issue('warning', l.lemma, `"${tok}" is not in the OpenTaal word list (typo?)`));
    }
  }
  return issues;
}

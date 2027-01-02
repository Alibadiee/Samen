# Writing course units

Each unit is one JSON file, `content/units/uNN.json`, that must validate against `Unit` in
`src/content/schema.ts`. Read that file first: it is the contract. Then run

    npm run content:check -- uNN

until it reports **0 errors**, and fix every spelling warning (real typos) and vocabulary warning
(teach the word in the lexicon, gloss it in a reading, or use a simpler word). Other warnings should be rare.

## Who it is for
Two adult learners in the Netherlands, native Persian speakers, UI in English. They know about 1,000 words from
years of Duolingo but their sentence structure is weak. They want to reach solid B1 (Staatsexamen NT2 Programma I).
Content must be **correct, natural, current Netherlands Dutch** (not Flemish), the kind of Dutch they hear at the
GP, the gemeente, the supermarket and at work. No textbook stiltedness, no slang that would confuse.

## Size of each unit (validated)
- `canDo`: 4 to 6 CEFR-style can-do statements across skills ("Can ask for the price of items at a market").
- `lexicon`: 35 to 55 entries. Nouns with correct `article` and `plural`. Verbs with all forms; `aux` correct
  (`zijn` for change of place/state: gaan, komen, worden, blijven, vertrekken, verhuizen…; `hebben/zijn` only for
  verbs like lopen/fietsen/rijden that take both). Each entry has a natural example sentence, and two more in
  `more` that use the word in the same sense and at the same level. `fa` = Persian
  translation in Persian script, only when you're confident.
- `grammar`: 1 to 2 points from the unit plan below, each with explanation (aimed at adults, concrete, 80 to 250
  words), 4 to 8 examples and 2 to 4 common errors. Explain *why* (word order positions, not just rules of thumb).
- `dialogue`: 14 to 24 lines, realistic, in the unit's scenario, 2 or 3 speakers, 3 to 5 comprehension questions.
- `readings`: 1 or 2 authentic-style texts (email, WhatsApp message, notice from the gemeente, product page,
  news item, letter…). A1.2: 120 to 200 words. A2: 180 to 300. B1: 250 to 450. 3 to 5 questions each.
- Every question has `from`: where its answer is. Line numbers (from 0) for a dialogue, the exact words for a reading.
- `writing`: 1 or 2 tasks with content points and a model answer at the target level.
- `roleplay`: 6 to 10 scripted turns plus goals.
- `exercises`: 55 to 90 items. Use at least 11 kinds. Every exercise targets the unit's grammar or vocabulary,
  and earlier units' grammar for review (about 20%). Rough mix:
  gapFill 10 to 14, wordOrder 8 to 12, conjugate 4 to 8, translate 6 to 10, transform 4 to 8, errorSpot 4 to 6,
  multipleChoice 4 to 6, dictation 4 to 6, listenChoose 4 to 6, dialogueComplete 3 to 5, shadowing 3 to 5,
  minimalPair 2 to 4, speakAnswer 3 to 5.
  Skills: `listening` for dictation, listenChoose, minimalPair; `speaking` for shadowing, speakAnswer and spoken
  dialogueComplete; `writing` for translate and free production; `reading` for multipleChoice about meaning;
  `grammar` for gapFill, wordOrder, conjugate, transform, errorSpot.
- `unitTest`: 18 to 25 exercise ids covering at least 4 skills.
- `lessons`: exactly these 7 types in this order: dialogue, words, grammar, readListen, write, speak, review.
  Each 6 to 15 minutes. Steps reference dialogue/grammar/reading/writing/roleplay/exercise ids. Every exercise
  should appear in at least one lesson or the unit test.
- `faNotes`: 0 to 3 notes, only where genuinely useful for Persian speakers (see below).

## Answer rules (very important: learners are marked wrong if you get this wrong)
- `answers` must list **every** natural correct variant a learner might type: word order alternatives that are
  correct (e.g. *Morgen ga ik naar Utrecht.* and *Ik ga morgen naar Utrecht.* for a translate item), je/jij,
  contracted and full forms where both are fine. Don't list incorrect ones.
- Each item must have exactly one intended solution set. If several words fit a gap, list them all or rewrite.
- `wordOrder`: tiles are the exact words (punctuation stays attached to the last tile: "Utrecht."), every accepted
  answer uses exactly the tiles. Keep the first letter capitalised only on the tile that must be first, or make
  every ordering in `answers` valid.
- `errorSpot`: exactly one error; `wrong` is the exact wrong text as it appears in `sentence`.
- `minimalPair`: real Dutch words that differ in one sound (e.g. *man*/*maan*, *wet*/*vet*, *uil*/*ijl*).
- `dictation` and `listenChoose` text is read aloud by TTS: write it out fully, no abbreviations.

## Ids
Lowercase with hyphens, unique inside the unit: `l-markt` (lexeme), `g-plural` (grammar), `d-main`, `r-email`,
`w-message`, `rp-market`, `x01`…`x90` (exercises), `les-1`… (lessons), `cd-1`… (can-do).

## Persian notes (`fa` fields and `faNotes`)
Short, in English, Persian script allowed. Only where it helps, for example:
- Dutch g/ch are close to Persian غ/خ (easy for them). Dutch w ([ʋ]) is softer than Persian و ([v]).
- Initial clusters st-, sp-, str-, sch-: Persian speakers tend to add a vowel (estraat). Practise without it.
- Long/short vowel pairs (a/aa, e/ee, o/oo, u/uu) change meaning; Persian has fewer vowels.
- ui, eu, ij/ei, ou/au have no Persian equivalent.
- Subordinate clauses put the verb at the end, like Persian; main clauses need the verb second.
- No grammatical gender in Persian: de/het must simply be learned with each noun.
- Persian has no articles like de/het; "een" vs zero article usage.
- Real false friends only (don't invent them).

## Unit plan
| Unit | Level | Scenario | Grammar (tags) |
| --- | --- | --- | --- |
| u01 | A1.2 | Introducing yourself and others | presentTense, zijnHebben, v2 |
| u02 | A1.2 | Supermarket and market | plural, article, numbersTime |
| u03 | A1.2 | My day and telling time | inversion, separable (first look), numbersTime |
| u04 | A1.2 | Home, neighbourhood, directions | erUses (er is/er zijn), prepositions, imperative |
| u05 | A1.2 | Café and restaurant | modalInf (willen, kunnen, mogen), politeRegister |
| u06 | A1.2 | Family and friends | possessive, nietGeen, adjEnding (intro) |
| u07 | A2.1 | Making appointments by phone | modalInf, gaanFuture, numbersTime |
| u08 | A2.1 | At the GP | reflexive, modalInf (moeten), pronouns |
| u09 | A2.1 | Telling about your weekend | perfectHebben, participle |
| u10 | A2.1 | Trains, buses and the OV-chipkaart | perfectZijn, participle (irregular) |
| u11 | A2.1 | Shopping and returns | comparative, demonstrative, adjEnding |
| u12 | A2.1 | Work and study | separable (all positions), omTe |
| u13 | A2.1 | Asking what something means | questions, indirectSpeech (intro: weet u wat … betekent?) |
| u14 | A2.1 | Weather, seasons and holidays | erUses, imperfect (was/had), diminutive |
| u15 | A2.2 | Making a complaint | omdatWant, verbFinal, coordinators |
| u16 | A2.2 | Municipality, BSN and DigiD | politeRegister, passive (intro), teInfinitive |
| u17 | A2.2 | When I was young | imperfect |
| u18 | A2.2 | Pharmacy and hospital | timeClauses, subordinators |
| u19 | A2.2 | Renting and repairs | relativeClause, erPreposition |
| u20 | A2.2 | Plans and the future | zullen, subordinators (dat), gaanFuture |
| u21 | A2.2 | News and media | indirectSpeech, subordinators (of) |
| u22 | A2.2 | Invitations and social life | modalParticles, reflexive |
| u23 | B1 | Looking for work | perfectHebben with modals (heeft moeten werken), politeRegister (formal letter) |
| u24 | B1 | Job interview | conditional, politeRegister |
| u25 | B1 | Giving opinions and debating | subordinators (hoewel, terwijl, zodat), discourse |
| u26 | B1 | School and parents' evening | passive, erUses (all four) |
| u27 | B1 | Bank, insurance and bills | discourse, relativeClause, teInfinitive |
| u28 | B1 | Dutch society and customs | relativeClause (waar + prep), erPreposition |
| u29 | B1 | Solving problems by phone | conditional (als … dan), pluperfect |
| u30 | B1 | Narrating a complex story | pluperfect, imperfect, discourse |
| u31 | B1 | Current affairs and sustainability | modalParticles, passive, discourse |
| u32 | B1 | Exam training (Staatsexamen NT2 I style) | mixed review of all tags; readings and writing in exam format |

Recurring characters (use them so the course feels like one story): **Ali** and **Negar**, a married couple who
moved to Utrecht; their neighbour **Marieke** (60s, friendly); Negar's colleague **Daan**; Ali's manager
**mevrouw De Vries**; the GP **dokter Jansen**; shop and service staff as needed.

## Everyday phrases (`content/phrases.json`)
Themes with phrases, in teaching order. Each is a lexicon entry with pos `phrase`: something people really say, its English
and Persian, an `example` that shows when to say it, two in `more`, and a `note` for tone or a literal meaning where it helps.
Add new ones at the end of a theme and never change an `id`: progress is kept under it.

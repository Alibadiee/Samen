# Handoff notes

Last updated: 2027-01-01 (all four milestones built; see [READINESS.md](READINESS.md) for what is verified)

## Where things stand
- Plan approved 2026-12-21 (Claude Doc "Dutch learning app: build plan" in the project).
- Milestones A (architecture, sync), B (curriculum, SRS, AI), C (UI, co-op) and D (verification, docs) are implemented.
- Unit, integration, UI and Playwright tests pass; typecheck, lint, content check and build are clean.
  CI runs all of it on every push (`.github/workflows/ci.yml`).
- Sync moved from Google Apps Script to Supabase (ADR 0008).
- 2026-12-22, upgrade stage 1 and 2: recorded voices (docs/AUDIO.md, recordings started 2026-12-31) and connect links (ADR 0009).
- 2026-12-26, accounts (docs/ACCOUNTS.md, ADR 0010 and 0011): usernames and passwords, managing accounts, private storage per person, moving older progress, friends,
  partners, games without codes. Off until the two public build values are set.
- 2026-12-30, the one-hour evening (ADR 0012): blocks on a clock, resume anywhere, lesson parts, half-lit windows, speaking parts, ten minutes for two; no codes in view for accounts.
- 2026-12-31, flashcards (ADR 0013): new words as cards to swipe, everyday phrases, two more examples a word, stars, small slips accepted, flashcards for two; voices only from ElevenLabs, all recorded on 2027-01-01 (docs/AUDIO.md).
- 2026-12-31, characters (ADR 0014): eight animated stories, lesson conversations acted out, a character beside the flashcards, mouths in step with the voice.
- 2027-01-01, lighter lessons (ADR 0015): one tap answers a choice, a right answer goes on by itself, lessons have at most 18 varied steps.
- 2027-01-01, pictures and reactions (ADR 0016): most words have a picture (`pic`, files in `public/pics`), a character reacts to answers, and right answers in a row are counted through the evening.
- 2027-01-01, memory (ADR 0017): reviews change form each time (`src/learn/forms.ts`), new words are matched with their meaning, and an evening can be ten minutes.
- 2027-01-01, real Dutch (ADR 0018): listening along without hands (`src/learn/listen.ts`), and sixteen stories instead of eight.
- 2027-01-01, together and polish (ADR 0019): Progress says what you can do now (`src/learn/canDo.ts`), a treat for the week and a question for each evening (`src/content/together.ts`), four games to choose from instead of seven.
- 2027-01-01, the 24-hour upgrade (ADR 0020 to 0027): Just talk, a book of 20 chapters, the sentence gym, a quick starting check and hard sounds, words of your own, real spoken Dutch, one small thing a day to do in Dutch outside, and notes in Dutch for each other.
- Waiting on Ali: create the Supabase project (docs/SUPABASE-SETUP.md) and choose hosting (docs/SETUP.md, Cloudflare Pages recommended).

## How to run
```
npm install
npm run dev              # http://localhost:5173
npm test                 # vitest: unit, property, integration, UI
npm run test:e2e         # Playwright; set PW_CHROME=/path/to/chrome to use a local Chrome
npm run typecheck && npm run lint
npm run content:check    # validates all 32 units
npm run checker:eval     # accuracy of the rule-based checker on the course's own mistakes
npm run docs:schemas     # regenerate docs/SCHEMAS.md after changing src/core/events.ts
```

## Map of the code
| Path | What |
| --- | --- |
| `content/units/u01.json … u32.json` | The course. Schema in `src/content/schema.ts`, validated by `content:check` and tests |
| `content/phrases.json` | Everyday phrases by theme, taught three an evening |
| `content/stories.json` | The animated stories, with stage directions. Schema in `src/content/stories.ts` |
| `src/core/` | Events and schemas (`events.ts`, start here), HLC, merge, conflict registers, fold to state, backups, migrations |
| `src/store/` | IndexedDB (Dexie), device identity, sequence counter |
| `src/sync/` | Sync engine, `supabaseRelay.ts` (client), fake relay; `supabase/setup.sql` is the database setup |
| `src/account/` | Accounts: `auth.ts` (sign-in, session), `client.ts` (server calls), `hub.ts` (friends, games, after each sync), `move.ts` (older progress), `street.ts` (what a partner sees). SQL in `supabase/accounts.sql`; emulator in `tests/account/harness.ts` |
| `src/learn/` | SRS (ts-fsrs), the evening (`evening.ts`), lesson parts (`lesson.ts`), course order (`planner.ts`), rule checker, placement, readiness, co-op sets and channel |
| `src/adapters/` | Claude (`anthropicLlm.ts`), offline LLM, speech (Web Speech, Azure, OpenAI), key store, registry |
| `src/app/` | `service.ts` (data and sync API), `learning.ts` (learning API), `tabLock.ts` (one tab at a time) |
| `src/ui/` | `App.tsx` shell and nav, `screens/`, `players/` (exercises, word cards, content views), `components/`, `street/` (drawn houses, riders, faces; the state behind them is `src/learn/street.ts`) |
| `src/ui/cast/` | The characters: people, places and things on the stage, mouths (`live.ts`, `mouth.ts`), who does what in a line (`act.ts`) |
| `tests/` | Vitest suites; `tests/sync/supabaseHarness.ts` runs the real `setup.sql` in PGlite as the `anon` role |
| `e2e/` | Playwright specs; `e2e/fixtures.ts` routes the Supabase URL to the harness so two browser contexts sync for real |

## Decisions
`docs/adr/` 0001 to 0029. The ones to read first: event log (0002), sync without sign-in (0003, transport in 0008), adapters and
model routing (0005), one tab and offline (0007).

## Things that are easy to get wrong
- Lessons are keyed `unitId/lessonId` (lesson ids repeat across units).
- Card ids are `w:<unit>:<lexeme>:r|p`; `r` starts when its flashcard is passed, `p` on a later evening. Everyday phrases use the unit `u00` (`src/content/phrases.ts`).
- `setup.sql` must stay safe to re-run (keeps data and code). Change it with `create or replace`, and keep the
  revokes: only the ten granted `samen_*` functions are callable with the publishable key.
- Co-op games are not deleted at the end (the partner may still be reading the result); `CoopChannel.host` sweeps games
  idle for 24 hours.
- Answers and reviews are reported once per item even on double clicks (guards in the players); keep that when editing.
- Word help (`src/learn/glossary.ts`) comes from the course words, their forms and `src/content/coreGlosses.ts`; a word it does not know says so.
- Where a learner stopped in a lesson (`src/ui/lessonPlace.ts`) is synced for accounts (`src/account/places.ts`); the sound setting stays on that device.
- `lessonSteps` is the lesson as it is played, `allSteps` the one in the course file. Places in lessons without `v: 2` belong to `allSteps`.
- Conversations in your own words: `content/talks.json`, understood by `src/learn/talk.ts` (words that matter, no AI). Every example sentence must be understood as its own reply; `tests/learn/talk.test.ts` checks that.
- Talks are recorded as attempts on `talk/<id>`, a unit that does not exist in the course.
- The book: `content/book.json`, one chapter an evening in the second half of a long one (`src/learn/chapters.ts`). Every word must have a meaning, from the course or from the chapter's own list; `tests/content/book.test.ts` checks that. Read chapters are attempts on `book/<id>`.
- The sentence gym: `content/gym.json`, ladders of six steps, one an evening in the "fix" block (`src/learn/gym.ts`). Stars mark the verbs; `also` holds other good answers; a `cue` ("Start with …", "Use …") narrows what counts. Done ladders are attempts on `gym/<id>`.
- For the ears: hard sounds (`content/sounds.json`) and real spoken Dutch (`content/real.json`) by turns, one a long evening at the start of Speak (`src/learn/sounds.ts`), the sounds made only of words that are recorded (tested). Done ones are attempts on `sounds/<id>`.
- Listening with the screen off: `PocketPlayer.tsx` joins the recordings and silences into one MP3 (`src/adapters/joinMp3.ts`), because a locked phone stops a page that starts clips one by one. It needs every recording to be 64 kbit/s, mono, 44.1 kHz (tested).
- Starting point: quick check, full test or your own choice, all saved as `placementTaken` (`src/learn/placement.ts`, `placedAt`).
- Words of their own: event `ownWord`, cards `w:u99:<id>` (`src/learn/ownWords.ts`). They and starred words come first among the new words of an evening (`wanted` in `src/learn/evening.ts`).
- The evening's clock is tested with `e2e/evenings.spec.ts` (two evenings; `NIGHTS=14` before a release).
- The course content is its own build chunk (`vite.config.ts`), so app updates leave it cached.
- The street is worked out from recorded learning (`src/learn/street.ts`) and never stored, so it needs no sync of its own.
- A screen with the `runner` class hides the menu (CSS `:has`). Give every such screen its own Stop button.
- UI copy is plain English; Persian notes appear only where content has `fa` and the learner enabled them.

## Resuming after a break
1. `git pull && npm install && npm test && npm run test:e2e`.
2. Read READINESS.md "Open items" and pick from there.
3. After changing events or content schema: `npm run docs:schemas`, add a migration in `src/core/migrations.ts`,
   bump `SCHEMA_VERSION`, and add a test that old data still folds.

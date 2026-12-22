# Samen

A gamified web app for two people learning Dutch together, from about A1.2 to B1 (Staatsexamen NT2 programme I).
Each learner has their own progress on their own computer; progress syncs through a small database in your own free Supabase project,
with no sign-in in the app and no subscription. AI and neural voices are optional extras with your own keys.

## What is in it
- **Course:** 32 units (A1.2 to B1.2), 1,280 words, 2,332 exercises of 13 kinds, a conversation, grammar, reading,
  writing and roleplay per unit, and a unit test. Optional Persian notes.
- **Tonight's session:** due reviews (FSRS spaced repetition), new words, practice on your own repeated mistakes,
  then the next lesson. Sized to 20, 30, 45 or 60 minutes.
- **Placement test** per learner (adaptive, about 30 items over five skills) and a **Progress** report with a skill
  radar, known words, units passed and a B1 readiness score.
- **Lessons:** one task at a time with the answer bar at the bottom. Corrections mark the words that differ, wrong answers
  come back once at the end, and a stopped lesson carries on where you left it.
- **Words:** tap any Dutch word in a conversation or text for its meaning. The Words page shows how well you know each one,
  with search and a matching game.
- **The street:** each unit is a Dutch canal house. A lesson lights a window, the seventh opens the door, the unit test
  lights the lantern, and flower boxes appear when both of you finish it. Trouble words you master grow tulips, and games
  played together add a boat, lamps, bunting and swans. No ranking between the two of you.
- **Streaks:** XP, daily streak with rest days, days practised together, and a shared goal of six evenings a week.
- **Co-op:** word duel, grammar relay, spot the error, quiz, dictation swap and roleplay, on one laptop or two.
- **Marking without AI:** a Dutch rule checker names the mistake (verb second, de/het, word order, endings, …).
  With a Claude key, open answers, writing and roleplay get richer marking.
- **Sync and safety:** append-only progress log, conflicts shown as a choice (never overwritten silently), JSON
  backups, one tab at a time, works offline and installs as an app.

## Start here
| I want to… | Read |
| --- | --- |
| Put it online and set up both computers | [docs/SETUP.md](docs/SETUP.md) |
| Connect the two computers through Supabase | [docs/SUPABASE-SETUP.md](docs/SUPABASE-SETUP.md) |
| Make or change the recorded voices | [docs/AUDIO.md](docs/AUDIO.md) |
| Add AI or speech keys (optional) | [docs/BYOK.md](docs/BYOK.md) |
| Know what is finished and what is not | [docs/READINESS.md](docs/READINESS.md) |
| Continue development | [docs/HANDOFF.md](docs/HANDOFF.md), [docs/adr/](docs/adr/), [docs/SCHEMAS.md](docs/SCHEMAS.md) |

## Developer quick start
```
npm install
npm run dev            # http://localhost:5173
npm test               # 248 unit, property, integration and UI tests
npm run test:e2e       # Playwright in Chrome (builds and serves the app itself)
npm run typecheck && npm run lint
```

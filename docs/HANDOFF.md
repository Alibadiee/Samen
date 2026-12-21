# Handoff notes

Last updated: 2026-12-21 (all four milestones built; see [READINESS.md](READINESS.md) for what is verified)

## Where things stand
- Plan approved 2026-12-21 (Claude Doc "Dutch learning app: build plan" in the project).
- Milestones A (architecture, sync), B (curriculum, SRS, AI), C (UI, co-op) and D (verification, docs) are implemented.
- 207 unit/integration/UI tests and 8 Playwright E2E scenarios pass; typecheck, lint, content check and build are clean.
  CI runs all of it on every push (`.github/workflows/ci.yml`).
- Waiting on Ali: deploy the relay (docs/SYNC-SETUP.md) and choose hosting (docs/SETUP.md, Cloudflare Pages recommended).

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
| `src/core/` | Events and schemas (`events.ts`, start here), HLC, merge, conflict registers, fold to state, backups, migrations |
| `src/store/` | IndexedDB (Dexie), device identity, sequence counter |
| `src/sync/` | Sync engine, relay client, fake relay; `relay/Code.gs` is the Apps Script relay |
| `src/learn/` | SRS (ts-fsrs), session planner, rule checker, placement, readiness, co-op sets and channel |
| `src/adapters/` | Claude (`anthropicLlm.ts`), offline LLM, speech (Web Speech, Azure, OpenAI), key store, registry |
| `src/app/` | `service.ts` (data and sync API), `learning.ts` (learning API), `tabLock.ts` (one tab at a time) |
| `src/ui/` | `App.tsx` shell and nav, `screens/`, `players/` (exercises, word cards, content views), `components/` |
| `tests/` | Vitest suites; `tests/sync/appsScriptHarness.ts` runs the real `Code.gs` with fake Google services |
| `e2e/` | Playwright specs; `e2e/fixtures.ts` routes the relay URL to the harness so two browser contexts sync for real |

## Decisions
`docs/adr/` 0001 to 0007. The ones to read first: event log (0002), relay sync without sign-in (0003), adapters and
model routing (0005), one tab and offline (0007).

## Things that are easy to get wrong
- Lessons are keyed `unitId/lessonId` (lesson ids repeat across units).
- Card ids are `w:<unit>:<lexeme>:r|p`; produce cards appear only after the recognise card.
- DriveApp name lookups return trashed items; `Code.gs` skips them (`firstLive_`). Keep the harness faithful to that.
- Co-op games are not deleted at the end (the partner may still be reading the result); `CoopChannel.host` sweeps games
  idle for 24 hours.
- Answers and reviews are reported once per item even on double clicks (guards in the players); keep that when editing.
- UI copy is plain English; Persian notes appear only where content has `fa` and the learner enabled them.

## Resuming after a break
1. `git pull && npm install && npm test && npm run test:e2e`.
2. Read READINESS.md "Open items" and pick from there.
3. After changing events or content schema: `npm run docs:schemas`, add a migration in `src/core/migrations.ts`,
   bump `SCHEMA_VERSION`, and add a test that old data still folds.

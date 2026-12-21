# Handoff notes

Last updated: 2026-12-21 (Milestone A)

## Where things stand
- **Plan:** approved 2026-12-21 (Claude Doc "Dutch learning app: build plan" in the project).
- **Milestone A (architecture, schemas, sync): done.** 70 tests pass (`npm test`), typecheck and lint clean.
- **Milestone B (curriculum, SRS, AI):** next.
- **Milestone C (gamified UI, co-op), D (verification, docs):** not started. The current UI is a plain functional shell.

## How to run
```
npm install
npm run dev          # http://localhost:5173
npm test             # all unit, property, integration and component tests
npm run typecheck && npm run lint
npm run docs:schemas # regenerate docs/SCHEMAS.md after changing src/core/events.ts
```

## Map of the code
| Path | What |
| --- | --- |
| `src/core/events.ts` | Every event type and its Zod schema. Start here. |
| `src/core/hlc.ts` | Hybrid logical clock |
| `src/core/merge.ts` | Union merge, sequence gap detection |
| `src/core/registers.ts` | Conflict detection for editable fields |
| `src/core/fold.ts` | Events to profile state; rollbacks; streaks |
| `src/core/backup.ts` | Export, import, checksum, preview |
| `src/core/migrations.ts` | Schema migrations and read-only on newer data |
| `src/store/` | IndexedDB (Dexie), device identity, seq counter |
| `src/sync/engine.ts` | Push, pull, snapshots, weekly backups, self-repair |
| `src/sync/relayClient.ts`, `relay/Code.gs` | Client and the Apps Script relay |
| `src/app/service.ts` | The API the UI uses |
| `src/ui/` | React UI |
| `tests/sync/appsScriptHarness.ts` | Runs the real `Code.gs` in Node with fake Google services |

## Decisions
See `docs/adr/`. The big ones: event log (0002), relay sync without sign-in (0003).

## Known gaps after Milestone A
- Not yet tested against a live Apps Script deployment (needs Ali to deploy it; the script itself is tested in a VM harness).
- Encrypted API keys in backups waits for key storage in Milestone B.
- Two-laptop co-op files (`coop/`) are designed but built in Milestone C.
- Multiple browser tabs on one computer share IndexedDB; two tabs syncing at once is safe (same device files, idempotent writes)
  but `navigator.locks` coordination is planned for Milestone D.

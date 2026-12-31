# Readiness report

Date: 2026-12-21. Code: `main` of the private Samen repository.

**Update 2026-12-22:** connect links, a token per computer and recorded voices were added after this report (ADR 0009, AUDIO.md).
Still to verify live: `setup.sql` re-run in the real Supabase project, and the recordings themselves, which are not made yet.

## Summary
All four milestones of the approved plan are implemented and tested. The app runs fully offline with no keys: course,
spaced repetition, rule-based marking, placement, reports, streaks, co-op and backups. Three things have only been
tested against faithful stand-ins, because they need Ali's accounts or keys: a live Supabase project, the Claude
API, and Azure/OpenAI speech. Each has a fallback, so none of them blocks using the app.

## Verification
| Check | Result |
| --- | --- |
| Unit, property, integration and UI tests (`npm test`) | **208 passed**, 25 files |
| Browser E2E in Chrome (`npm run test:e2e`) | **8 scenarios passed**, repeated 3× with no flakes (24/24) |
| Typecheck, lint | Clean |
| Content check (`npm run content:check`) | 32 units valid, 0 errors, 0 warnings |
| Rule checker on the course's own 368 mistakes (`npm run checker:eval`) | 96.7% with exercise tags, 67.4% blind |
| Rule checker on 64 held-out mistakes (written after the rules) | 63/64 with tags, 58/64 blind |
| 180-day simulated learner (planner test) | ~2,086 cards, retention 0.84, no backlog days; a two-week break clears in 3 days |
| Production build | OK; 2.26 MB JS (630 KB gzipped), plus the Claude SDK loaded only when a key is set |
| CI (GitHub Actions) | Runs all of the above on every push |

E2E scenarios: first run and navigation; a session that earns XP which survives reload; placement test with no
feedback; backup download and restore on a fresh browser; two computers syncing through the real `supabase/setup.sql` in Postgres (Negar's
progress appears on Ali's computer); a wrong sync code; two tabs (second takes over, first steps aside); offline after
the first visit.

UI tests drive every one of the 13 exercise kinds right and wrong, word cards, a whole session, all seven lessons of
unit 1 (conversation, grammar, reading, exercises, writing, roleplay), a unit test passed and failed, and co-op on one
and on two laptops.

## Milestones against the plan
| Milestone | Status |
| --- | --- |
| A. Architecture, schemas, sync | Done. Event log with HLC, conflicts as choices, Supabase sync, snapshots, weekly backups, self-repair, migrations, read-only on newer data |
| B. Curriculum, SRS, AI | Done. 32 units / 1,280 words / 2,332 exercises; FSRS with leech handling; planner; rule checker; adaptive placement; readiness; Claude adapters with structured outputs and offline fallback; Azure/OpenAI/Web Speech adapters; encrypted key store |
| C. Gamified and co-op UI | Done. Tonight, session, canal street (course map), lessons, unit tests, placement, progress report with radar, trouble words, seven co-op modes on one or two laptops, settings, keys, sync, backups, conflict centre; audio playback, recording and recognition |
| D. Verification and docs | Done. E2E, UX/state audit (fixes below), one-tab lock, offline PWA, CI, setup/sync/BYOK/handoff guides, this report |

Fixed during the final audit: double clicks could record an answer or review twice; leaving a session early lost its
XP; the report named a "strongest skill" before anything was measured; the old relay treated trashed Drive files as
present; co-op cleaned up before the partner had read the result; two tabs could write with the same sequence
number; a content error taught "Ik sta op om zeven uur" (acceptable Dutch) as a mistake.

## Needs live accounts or keys (not yet verified)
| Item | Tested with | Fallback if it misbehaves |
| --- | --- | --- |
| Supabase project | The real `setup.sql` in PGlite (Postgres 19) as the `anon` role, through the real client, in unit tests and E2E; REST errors emulated | Data stays local; status shows *Offline*; JSON backups |
| Claude API (hints, marking, generation, roleplay, monthly review) | Recorded responses through a fake client; schemas and fallbacks tested | Offline marking and scripted roleplay for that item, with a small note |
| Azure pronunciation scores for nl-NL | Request and response parsing with recorded payloads | Word-match score from recognised text |
| OpenAI `gpt-transcribe` with `languages[]` | Request format from docs; retry without the field on 400 | Same, then browser recognition |
| Dutch voices and recognition in your browsers | Headless Chrome has no Dutch voice, so the no-voice paths are what E2E covers | Text shown instead of audio; dictation becomes "partner reads it aloud" |
| Microphone recording | WAV encoder and resampler unit-tested; not with a real microphone | Typed answers everywhere |

## Other known limits
- The course was written and machine-checked (schema, answers use the tiles, gaps match, word coverage, a proofread
  pass), but not reviewed by a native Dutch teacher. Wrong content can be fixed in `content/units/*.json`; mark answers
  "I was right" meanwhile.
- Placement and B1 readiness are calibrated from the course design, not from real learners. Retake the placement test
  any time; readiness is a guide, not an exam score.
- Two-laptop co-op polls Supabase every 3 seconds, so the partner's progress shows with a short delay.
- The whole course loads with the app (630 KB gzipped). Fine on home Wi-Fi; splitting it per unit is possible later.

## Exact next actions
1. **Ali, about 10 minutes:** create the Supabase project with [SUPABASE-SETUP.md](SUPABASE-SETUP.md) and note the
   Project URL, publishable key and sync code.
2. **Ali, about 10 minutes:** host the app with [SETUP.md](SETUP.md), Option A (Cloudflare Pages), or run it locally
   (Option B).
3. Pair both computers, add Ali and Negar, take the placement test on each.
4. Optional: add an Anthropic key (and Azure Speech for pronunciation scores) with [BYOK.md](BYOK.md); set a spend
   limit in the provider's console. The first evening with keys confirms the "not yet verified" items above. If
   anything there fails, the app falls back on its own; tell Claude what the note said.

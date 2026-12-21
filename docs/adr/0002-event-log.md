# ADR 0002: Progress is an append-only event log

Date: 2026-12-21 · Status: accepted

## Decision
Every change (a review, an attempt, a setting change, XP) is an immutable event with a UUID v7 id, a hybrid logical clock
stamp (`hlc`), and a per-device, per-profile sequence number (`seq`). All visible state is computed by `foldProfile`.

## Why
- Merging two computers is a set union: commutative, associative, idempotent (property-tested in `tests/core/merge.test.ts`).
- Nothing is ever overwritten, so "restore to a date" is just another event (`rolledBack`) that hides a time range.
- The hybrid clock orders events correctly even when the two laptops' clocks disagree by minutes.
- `seq` makes lost data visible: a hole in a device's numbers is reported as a gap.

## Consequences
- State is recomputed from events. At ~150 events per evening this stays well under a second for years; snapshots speed up first load.
- Schema changes need migrations (`src/core/migrations.ts`). Data from a newer app version switches older apps to read-only.

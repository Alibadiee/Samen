# 0007: One writing tab per computer, and an offline app

Date: 2026-12-21 · Status: accepted

## Context
Each computer is one "device" in the event log, with a per-device sequence number held in memory and saved after each
write (ADR 0002). Two tabs of Samen on the same computer share the IndexedDB database but would each hold their own
counter, so both could hand out the same sequence number for different events. The sync layer treats a device's
sequence as gap-free and unique, so that would look like corruption on the other computer.

The learners also want to open Samen without a network (train, bad Wi-Fi) and keep going.

## Decision
- **Web Locks** (`navigator.locks`, lock `samen-writer`): only the tab holding the lock starts the app. A second tab
  shows "Samen is open in another tab" with **Use Samen here instead**. That tab queues for the lock and asks the holder
  over a `BroadcastChannel` to let go; the holder stops its timers, waits for a running sync, closes the database
  (IndexedDB finishes pending writes first), shows "Samen moved to another tab", and only then releases the lock.
  Browsers without Web Locks run as before.
- `syncNow` is single-flight: overlapping calls share the running sync.
- **PWA:** web manifest, icons and a small service worker. Pages are network-first with a cached fallback; hashed build
  files are cache-first. Cross-origin requests (relay, AI and speech APIs) are never cached. Registered only in
  production builds.

## Consequences
- Two tabs can never write at once; switching tabs is one click.
- The app opens and runs offline after one online visit; sync resumes when the relay is reachable.
- A new deployment reaches users on the next online page load.

# ADR 0001: Local-first browser app, no backend

Date: 2026-12-21 · Status: accepted

## Decision
Samen is a static web app (React, TypeScript, Vite). All logic runs in the browser; data lives in IndexedDB on each computer.
Outside services are reached only through adapters: the sync storage (Supabase since ADR 0008), and (Milestone B) LLM, TTS and STT providers with your own keys.

## Why
- No paid server, nothing to keep running.
- Works offline; evening sessions never wait on the network.
- Core logic is plain TypeScript with no UI imports, so it is unit-testable and survives a UI rewrite.

## Consequences
- API keys sit in the browser. Acceptable for a personal app on your own computers; see the BYOK guide (Milestone B).
- Every computer holds a full copy of the data, which doubles as a backup.

# 0005 AI and speech behind adapters with offline fallbacks

Status: accepted, 2026-12-21

## Context
Two learners, own keys, browser app. AI must improve the course, never block it.

## Decision
- One `LlmAdapter` interface with task-level methods (hint, evaluateAnswer, evaluateWriting, generateExercises,
  roleplayTurn, monthlyReview). Two implementations: `AnthropicLlm` (browser SDK, structured outputs, model per task)
  and `OfflineLlm` (deterministic, built on the rule-based checker and unit scripts). The Claude adapter falls back to the
  offline one per call and reports why.
- Speech: `TtsAdapter` / `SttAdapter` with Web Speech (default), Azure, OpenAI, and silent/none doubles.
- Keys in a device-local `KeyStore`, optional passphrase encryption. Never in events or backups.
- Tests use recorded responses (a fake `messages.parse`) and fake `fetch`; no network in CI.

## Consequences
- The app is fully usable offline; AI quality is additive.
- Refusal fallbacks on the server side (`fallbacks` beta) are not used: a refusal is handled by the offline marker, which
  is a better fallback for a learner than another model's answer.

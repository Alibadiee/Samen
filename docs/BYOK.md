# Your own keys (AI and speech)

Samen works fully without any key. Keys add quality, not features you depend on.

| Without a key | With a key |
| --- | --- |
| Answers marked by the built-in Dutch checker (names the mistake, e.g. "verb second") | Claude also accepts any natural answer and explains in more depth |
| Writing gets an offline check (length, content points, corrections near the model answer) | Claude marks writing on the five-part exam rubric with corrections |
| Roleplay follows the unit script | Claude plays the partner freely and corrects one error per turn |
| Course recordings, otherwise browser voices (Edge has the best Dutch ones) | Azure neural voices (Fenna, Maarten) or OpenAI voices |
| Browser speech recognition, word-match score | Azure recognition with pronunciation scores, or OpenAI transcription |

## Which models do what
| Feature | Model | Why |
| --- | --- | --- |
| Hints | claude-haiku-5-5, effort low | Fast and cheap, many per session |
| Marking answers and writing, generating exercises, roleplay | claude-sonnet-5-5 | Good Dutch, good judgement, moderate cost |
| Monthly review | claude-opus-5-5 | Once a month, worth the best reasoning |

All calls use structured outputs, so replies are checked against a schema. Anything that fails (no network, wrong key,
refusal, wrong shape, daily limit) quietly uses the offline version for that one item and shows a small note.
Generated exercises are checked before you see them: the course schema, the grammar point asked for, at most 5% words you
have not met, and an "error" sentence must really contain an error.

## Getting keys
- **Anthropic:** console.anthropic.com, API keys. Add a small monthly spend limit there too.
- **Azure Speech:** Azure portal, create a "Speech" resource (free tier F0 is enough for two learners). Copy Key 1 and the region (e.g. `westeurope`).
- **OpenAI:** platform.openai.com, API keys.

## Where keys are kept
- Only on the computer where you enter them (browser local storage). Each of you enters your own, or the same key on both.
- Never in the progress log, never synced to Supabase, never in a normal backup.
- Optional passphrase: keys are then encrypted (PBKDF2-SHA256 310,000 rounds, AES-GCM 256) and unlocked once per session.
- To move keys to the other computer: Settings, "Export keys (encrypted)" with a passphrase, then import there.
- What the passphrase does not protect against: a malicious browser extension running in the page while keys are unlocked.
  Use a key with a spend limit.

## Spending guard
A daily limit on AI calls (default 150 per computer per day). A 45-minute session uses roughly 20 to 60 calls.

## Not yet verified with live keys
- Azure pronunciation scores for Dutch (nl-NL). If Azure returns no scores, the app uses word matching instead.
- OpenAI transcription request format for `gpt-transcribe` (`languages[]`); the app retries without the language field if refused.

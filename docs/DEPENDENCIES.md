# External dependencies

| Package | Licence | Used for |
| --- | --- | --- |
| react, react-dom | MIT | UI |
| zustand | MIT | UI state (Milestone C) |
| dexie | Apache-2.0 | IndexedDB wrapper |
| zod | MIT | Schemas and validation |
| ts-fsrs | MIT | Spaced repetition scheduler |
| @anthropic-ai/sdk | MIT | Claude API client, loaded only when a key is set (browser mode, structured outputs) |
| vite, @vitejs/plugin-react | MIT | Build |
| typescript, eslint, typescript-eslint | Apache-2.0 / MIT | Type checking and lint |
| vitest, fast-check, @testing-library/react, jsdom, fake-indexeddb | MIT / Apache-2.0 | Tests |
| tsx | MIT | Running build scripts |

External services (all optional except the relay for sync):

| Service | Needed for | Cost |
| --- | --- | --- |
| Google Apps Script + Drive (Ali's account) | Sync between computers | Free |
| Anthropic API (your key) | Hints, open-answer and writing marking, extra exercises, roleplay, monthly review | Pay per use; capped by a daily call limit |
| Azure Speech or OpenAI (your key) | Neural Dutch voices, speech recognition, pronunciation scores (Azure) | Pay per use, free tiers exist |
| Browser Web Speech | Default voices and live recognition | Free; quality depends on browser (Chrome/Edge best) |

Data files: `content/wordlists/opentaal-wordlist.txt.gz` from OpenTaal (BSD / CC BY 3.0), see the ATTRIBUTION file next to it.

# External dependencies

| Package | Licence | Used for |
| --- | --- | --- |
| react, react-dom | MIT | UI |
| zustand | MIT | UI state (Milestone C) |
| dexie | Apache-2.0 | IndexedDB wrapper |
| zod | MIT | Schemas and validation |
| ts-fsrs | MIT | Spaced repetition scheduler (Milestone B) |
| vite, @vitejs/plugin-react | MIT | Build |
| typescript, eslint, typescript-eslint | Apache-2.0 / MIT | Type checking and lint |
| vitest, fast-check, @testing-library/react, jsdom, fake-indexeddb | MIT / Apache-2.0 | Tests |
| tsx | MIT | Running build scripts |

External services (all optional except the relay for sync):

| Service | Needed for | Cost |
| --- | --- | --- |
| Google Apps Script + Drive (Ali's account) | Sync between computers | Free |
| Anthropic API (your key) | AI exercises, writing feedback, roleplay (Milestone B) | Pay per use |
| Azure Speech or OpenAI (your key) | Better voices, speech recognition, pronunciation (Milestone B) | Pay per use, free tiers exist |

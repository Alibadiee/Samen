# The course voices

Samen plays recordings that ship with the app (`public/audio`), made once with ElevenLabs. Every computer hears the same
audio, with no key and no waiting. Lines without a recording, such as free conversation with Claude, use the voice chosen in
Settings, or the best Dutch voice the browser has.

Until the recordings are made, `public/audio/manifest.json` is empty and everything uses the browser voice. Microsoft
Edge offers natural online voices; Chrome usually has only older ones.

## What it costs
Pay as you go, $5 minimum top-up, credits last 12 months, prices without tax (seen 2026-12-31). Once recorded, playing
costs nothing. The whole course is about 242,000 characters, two example sentences more for every word included:

| Model | Per 1,000 characters | Whole course |
| --- | --- | --- |
| `v4` (most expressive) | $0.08 | about $19.40 |
| `turbo` (v4 Turbo) | $0.04 | about $9.70 |

`--max-dollars 5` records the most useful lines first (phrases, words with their first sentence, lessons, unit by unit) and
stops there; the next run carries on. The extra example sentences come last.

## Making the recordings
1. Add credits in ElevenLabs under **Subscription** > **ElevenAPI**, and make a key under **Developers** > **API Keys**
   with a credit limit. Never commit the key, and never paste it in a chat.
2. The key is read from `ELEVENLABS_API_KEY`. In a Claude cloud environment, save it as a network secret for
   `api.elevenlabs.io` with the header `xi-api-key` instead, and run with `NODE_USE_ENV_PROXY=1`.
3. `npm run audio:record -- --samples` makes samples of the most used Dutch voices, in both models, in `audio-samples/`.
4. Put the chosen voice ids in `VOICE_IDS` in `src/content/spoken.ts`. Recording refuses to start before that.
5. `npm run audio:record -- --dry-run` shows what is missing and the price; without `--dry-run` it records. Add
   `--model turbo` for the cheaper model. Then commit `public/audio`.

Native Dutch voices come from the Voice Library, which ElevenLabs does not open to its free plan through the API. Whether
added credits lift that is not documented; if not, one month of the Starter plan does.

The run can be stopped and repeated: it makes only what is missing, and removes recordings no longer used.

## Changing things
- **Who sounds like whom:** `VOICE_IDS` in `src/content/spoken.ts`.
- **What is spoken:** `spokenLines` in the same file. If a screen says something new, add it there.
- **Course text changed:** run `npm run audio:record` again. A recording's name comes from its text and voice, so a
  changed sentence never plays old audio.
- The slow button plays the same recording slower, so nothing is recorded twice.

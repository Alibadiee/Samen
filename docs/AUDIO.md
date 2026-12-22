# The course voices

Samen plays recordings that ship with the app (`public/audio`), made once with ElevenLabs or Google
voices. Every computer hears the same audio, with no key and no waiting. Lines without a recording, such as free conversation with
Claude, use the voice chosen in Settings, or the best Dutch voice the browser has.

Until the recordings are made, `public/audio/manifest.json` is empty and everything uses the browser voice. Microsoft
Edge offers natural online voices; Chrome usually has only older ones.

## With ElevenLabs (more expressive, about $12)
Pay as you go: $0.08 per 1,000 characters for the `eleven_v4` model, $5 minimum top-up, credits last 12 months (seen
2026-12-22). Once recorded, playing costs nothing.
1. Add credits in ElevenLabs under **Subscription** > **ElevenAPI**, and make a key under **Developers** > **API Keys**
   with a credit limit. Never commit the key.
2. `npm run audio:record -- --samples elevenlabs` makes samples of the most used Dutch voices in `audio-samples/elevenlabs/`.
3. Put the chosen voice ids in `CAST` and `NARRATOR` in `src/content/spoken.ts` as `el:<voice id>`.
4. `npm run audio:record -- --dry-run` shows the price; without `--dry-run` it records. Then commit `public/audio`.

The key is read from `ELEVENLABS_API_KEY`. In a Claude cloud environment, save it as a network secret for
`api.elevenlabs.io` with the header `xi-api-key` instead, and run with `NODE_USE_ENV_PROXY=1`.
Native Dutch voices come from the Voice Library, which ElevenLabs does not open to its free plan through the API. Whether
added credits lift that is not documented; if not, one month of the Starter plan does.

## With Google
Two kinds of voices. **Chirp 3 HD** is free for a course this size but takes no directions. **Gemini** (`gm:<name>` in the
cast) follows directions about feeling and pace, has no free tier, and costs roughly $5 for the course. Google's docs ask
for an account login for Gemini voices, so an API key may be refused; `--samples google` shows which ones a key allows.

1. In [Google Cloud](https://console.cloud.google.com), create a project and turn on **Cloud Text-to-Speech API**
   (billing must be on; the first 1 million characters a month are free, and the whole course is about 140,000).
2. **APIs & Services** > **Credentials** > **Create credentials** > **API key**, then restrict it to the
   Cloud Text-to-Speech API. Never commit the key.
3. Run, with the key in `GOOGLE_TTS_KEY`, or saved as a network secret for `texttospeech.googleapis.com` with the header
   `x-goog-api-key` and `NODE_USE_ENV_PROXY=1` set:
   ```
   npm run audio:record -- --dry-run     # what is missing, no key needed
   npm run audio:record -- --samples google   # the same lines in Chirp 3 HD and Gemini voices
   npm run audio:record                  # record what is missing
   ```
4. Commit `public/audio`.

The run can be stopped and repeated: it makes only what is missing, and removes recordings no longer used.

## Changing things
- **Who sounds like whom:** `CAST` and `NARRATOR` in `src/content/spoken.ts`.
- **What is spoken:** `spokenLines` in the same file. If a screen says something new, add it there.
- **Course text changed:** run `npm run audio:record` again. A recording's name comes from its text and voice, so a
  changed sentence never plays old audio.
- Dictation and shadowing sentences are also recorded slowly, for the slow button.

# The course voices

Samen plays recordings that ship with the app (`public/audio`), made once with Google's Chirp 3 HD Dutch voices. Every
computer hears the same audio, with no key and no waiting. Lines without a recording, such as free conversation with
Claude, use the voice chosen in Settings, or the best Dutch voice the browser has.

Until the recordings are made, `public/audio/manifest.json` is empty and everything uses the browser voice. Microsoft
Edge offers natural online voices; Chrome usually has only older ones.

## Making the recordings
1. In [Google Cloud](https://console.cloud.google.com), create a project and turn on **Cloud Text-to-Speech API**
   (billing must be on; the first 1 million characters a month are free, and the whole course is about 140,000).
2. **APIs & Services** > **Credentials** > **Create credentials** > **API key**, then restrict it to the
   Cloud Text-to-Speech API. Never commit the key.
3. Run, with the key in `GOOGLE_TTS_KEY`:
   ```
   npm run audio:record -- --dry-run     # what is missing, no key needed
   npm run audio:record -- --samples     # the same sentences in eight voices, in audio-samples/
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

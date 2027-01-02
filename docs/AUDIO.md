# The course voices

Samen plays recordings that ship with the app (`public/audio`), made once with ElevenLabs. Every computer hears the same
audio, with no key and no waiting. Lines without a recording, such as free conversation with Claude, use the voice chosen in
Settings, or the best Dutch voice the browser has.

Recorded (2027-01-02): everything the app says by itself, which is the whole course, the right answers after an exercise, the example answers of roleplays and writing tasks, the phrases, the stories, the talks, the
book and the sentence gym. Units 1 to 4 are in `v4`, the rest in `turbo`. New text uses the browser voice until it is recorded.

In English, for the gym and car modes (part `en-words`): the meaning of every word and phrase. Of `en-lines`, the English example sentences, the
phrases and units 1 to 7 are done and part of unit 8; 949 are left, about 3,400 credits with `turbo`.

Microsoft Edge offers natural online voices; Chrome usually has only older ones.

## What it costs
Pay as you go, $5 minimum top-up, credits last 12 months, prices without tax (seen 2026-12-31). Once recorded, playing
costs nothing. The whole course is about 242,000 characters, two example sentences more for every word included:

| Model | Per 1,000 characters | Whole course |
| --- | --- | --- |
| `v4` (most expressive) | $0.08 | about $19.40 |
| `turbo` (v4 Turbo) | $0.04 | about $9.70 |

`--max-dollars 5` records the everyday phrases, the little stories and then unit by unit, says up to which unit the money goes, and stops
there; the next run carries on. Lines without a recording keep the browser voice.

## Who sounds like whom
Seven Dutch voices take turns, for variety. A loose line (a word, an example, an exercise) gets one of them by its text, so
it sounds the same on every screen. Negar, Marieke, Ali and Daan each keep one voice, and everyone else in a conversation
has a voice that none of them has. It is all in `castVoice` in `src/content/spoken.ts`.

## Making the recordings
1. Add credits in ElevenLabs under **Subscription** > **ElevenAPI**, and make a key under **Developers** > **API Keys**
   with a credit limit. Never commit the key, and never paste it in a chat.
2. The key is read from `ELEVENLABS_API_KEY`. In a Claude cloud environment, save it as a network secret for
   `api.elevenlabs.io` with the header `xi-api-key` instead, and run with `NODE_USE_ENV_PROXY=1`.
3. `npm run audio:record -- --dry-run` shows what is missing and the price; without `--dry-run` it records. Add
   `--model turbo` for the cheaper model. Then commit `public/audio`.

`--parts u05,u06` records only those units (`phrases` and `stories` work too). Through the API, `v4` took about 0.22 credit a
character and `turbo` half of that (2027-01-01). Ali listened to samples of both and chose the cheaper one. The balance in ElevenLabs can lag a few minutes behind.

The voices differ in loudness, so each recording is brought to one level without encoding it again (`LEVEL` in
`scripts/record-course.ts`).

The run can be stopped and repeated: it makes only what is missing, and removes recordings no longer used.

## Changing things
- **Other voices:** `npm run audio:record -- --samples` makes samples of the most used Dutch voices, in both models, in
  `audio-samples/`. Put the ids in `VOICES` in `src/content/spoken.ts` and record again.
- **What is spoken:** `spokenLines` in the same file. If a screen says something new, add it there.
- **Course text changed:** run `npm run audio:record` again. A recording's name comes from its text and voice, so a
  changed sentence never plays old audio.
- The slow button plays the same recording slower, so nothing is recorded twice.

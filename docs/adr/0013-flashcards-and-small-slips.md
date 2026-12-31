# 0013. New words as flashcards, and small slips are not failures

Date: 2026-12-31. Status: accepted (asked for by Ali after using the evening).

## Context
A new word took a meeting, a multiple-choice question and typing, with several presses each. One wrong letter failed a whole
sentence, and the evening then drilled articles, spelling and dictation. There were no everyday phrases, one example per
word, and no way to keep a word for later.

## Decision
- **Flashcards.** New words come as decks (`Deck.tsx`, `FlipCard.tsx`): the word with its sound, turned over for meaning,
  forms and three examples. One push (swipe, scroll, arrow key or button) goes to the next. Passing a card is its first
  review (`:r`). The other direction (`:p`, English to Dutch) is first asked on a later evening (`recall`).
- **Phrases.** `content/phrases.json` holds everyday phrases outside the 32 units, three an evening. Their card ids use the
  unit `u00`, which no unit file has. Their English to Dutch cards are said aloud and self-rated, because most have more than one
  good wording.
- **Examples.** A lexicon entry has `more`: two sentences besides `example`.
- **Stars.** A `starred` event (`item`, `on`) keeps a word; the last one wins. An older app reports the unknown event and
  keeps it, so no schema version changed.
- **Slips.** `checkAnswer` marks an answer wrong only by one or two letters, or de/het, as `slip` unless the exercise is
  about exactly that. A slip is accepted (0.9). Any other wrong answer gets a hint and one more try (0.7). Unit tests,
  placement and games give one try.
- **No drills of small things.** `article` and `spelling` no longer make a point weak or due, and dictation is only in lessons.
- **Two players.** The game `flashcards` shows both the same cards and then who can explain which one to whom.
- **Voices.** ElevenLabs only; the Google code is gone (docs/AUDIO.md).

## Consequences
- The evening earns fewer XP for new words than before (one each).
- The course file grew by about 2,600 sentences; it is its own build chunk and stays cached.

# 0028. Listening in your pocket, and the book for the ears

Date: 2027-01-02. Status: accepted.

## Context
*Luister mee* (0018) stopped when the phone was locked, so it needed a lit screen on the kitchen table. The reason was that
most lines had no recording. Since 2027-01-01 the whole course has. The book (0021) was heard once, while hearing the same
story again is one of the cheapest ways to understand more.

## Decision
- *Screen off*: the recordings and the silences between them are joined into one MP3 on the device and played by one audio
  element, which phones keep playing when they are locked. Frames are copied, nothing is encoded (`src/adapters/joinMp3.ts`).
- The element is made and played by the press on Start; phones refuse sound from one that was not.
- It is all in Dutch. The English voice belongs to the device and stops with the screen.
- Lines without a recording are left out. If nothing can be fetched, it says so.
- The minutes come from what the element says it played, so skipped parts do not count.
- Chapters that were read come back in *Luister mee* between the conversations. *The book* plays only those: the last ones
  that fit in the time, in the order of the story.

## Consequences
- All recordings must keep one form (64 kbit/s, mono, 44.1 kHz). A test checks every file.
- Ten minutes are about 5 MB in memory. They come from the same files as everywhere else, so they are cached once.
- Tried in Chromium, not on a real locked iPhone or Android phone.

# 0014. Characters that act out conversations

Date: 2026-12-31. Status: accepted (asked for by Ali: small funny animations of everyday conversations, in step with the
sound, and characters who seem to teach the flashcards).

## Context
Samen had faces beside the text, but nothing moved. The course voices are not recorded yet, so whatever moves has to follow
the browser's voice now and the recordings later. Ready-made characters of other apps cannot be used.

## Decision
- **Drawn in code.** The characters are SVG (`src/ui/cast/`): the course's own people from head to toe (`Person.tsx`), a gull,
  things in hands (`Thing.tsx`) and places (`Backdrop.tsx`), moved by CSS. No video, no library, sharp on every screen.
- **Mouths follow the voice.** `speak` calls `onSound` with a probe that says where in the text the voice is, and for audio
  files how loud it is (`src/adapters/loudness.ts`). Files are measured before they play. The browser's voice tells which word it is
  at, or its speed is estimated and learned. `withMouths` (`cast/live.ts`) wraps the voice once, so every line spoken anywhere
  moves the right mouth, and the story marks the word that sounds.
- **Stories.** `content/stories.json`: eight conversations in the shape of a unit's dialogue, with stage directions (`do`) for
  each line. Places and things in hands last; gestures, moods and looks last one line (`cast/act.ts`). They are on the home screen, on
  their own screen and in the evening's break. Watching marks are kept per device.
- **Lessons.** The conversation of every unit is acted out too, with gestures picked from the text.
- **Flashcards.** A character stands beside the card. With recordings it is the one whose voice the word has; with the browser's
  voice, someone who can sound like it.
- **One voice, two people.** In a conversation the browser's voice is made lower or higher when the device has no voice of the
  speaker's gender. Loose words are never changed.

## Consequences
- With the browser's voice the mouths are close, not exact; with recordings they follow the sound itself.
- Without a Dutch voice, stories are acted out silently at reading speed.
- "Reduce motion" on a device stops the movement; the text still follows.
- `audio:record` makes the stories after the phrases: 84 lines, about 2,700 characters.
